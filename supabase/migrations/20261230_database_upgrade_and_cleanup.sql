-- ==============================================================================
-- KAGEMI DATABASE UPGRADE, PERFORMANCE & CLEANUP MIGRATION
-- Version: 20261230_database_upgrade_and_cleanup
-- Safe & Idempotent: uses IF NOT EXISTS, guarded cleanup, zero user data loss.
-- Run in Supabase Dashboard -> SQL Editor (or via `supabase db push`).
-- ==============================================================================

BEGIN;

-- ──────────────────────────────────────────────────────────────────────────────
-- 1. IDENTITY HARDENING (profiles)
--    - Display Name (`full_name`): editable anytime
--    - Username (`username`): lowercase, unique (ci), locked once every 6 months
-- ──────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS display_name_updated_at TIMESTAMPTZ;

-- Safely deduplicate any pre-existing case-insensitive username collisions
-- (keeps the oldest account's username untouched and appends a short suffix to newer duplicates)
DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT id, username
    FROM (
      SELECT
        id,
        username,
        ROW_NUMBER() OVER (PARTITION BY LOWER(TRIM(username)) ORDER BY created_at ASC, id ASC) AS rn
      FROM public.profiles
      WHERE username IS NOT NULL AND TRIM(username) <> ''
    ) t
    WHERE rn > 1
  LOOP
    UPDATE public.profiles
    SET username = LOWER(TRIM(rec.username)) || '_' || SUBSTRING(rec.id::text FROM 1 FOR 4)
    WHERE id = rec.id;
  END LOOP;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (LOWER(username))
  WHERE username IS NOT NULL AND TRIM(username) <> '';

CREATE OR REPLACE FUNCTION public.enforce_username_change_cooldown()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_username TEXT;
  v_old_username TEXT;
  v_next_allowed TIMESTAMPTZ;
BEGIN
  v_new_username := LOWER(TRIM(COALESCE(NEW.username, '')));
  v_old_username := LOWER(TRIM(COALESCE(OLD.username, '')));

  IF COALESCE(TRIM(NEW.full_name), '') IS DISTINCT FROM COALESCE(TRIM(OLD.full_name), '') THEN
    NEW.display_name_updated_at := NOW();
  END IF;

  IF v_new_username IS DISTINCT FROM v_old_username AND v_old_username <> '' THEN
    IF LENGTH(v_new_username) < 3 OR LENGTH(v_new_username) > 24 THEN
      RAISE EXCEPTION 'Username must be between 3 and 24 characters.'
        USING ERRCODE = '22023';
    END IF;

    IF v_new_username !~ '^[a-z0-9]([a-z0-9._]*[a-z0-9])?$' OR v_new_username ~ '[._]{2,}' THEN
      RAISE EXCEPTION 'Username format is invalid.'
        USING ERRCODE = '22023';
    END IF;

    IF OLD.username_changed_at IS NOT NULL THEN
      v_next_allowed := OLD.username_changed_at + INTERVAL '6 months';
      IF NOW() < v_next_allowed THEN
        RAISE EXCEPTION 'Username can only be changed once every 6 months. Next change available on %.',
          TO_CHAR(v_next_allowed, 'Mon DD, YYYY')
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    NEW.username := v_new_username;
    NEW.username_changed_at := NOW();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_username_change_cooldown ON public.profiles;
CREATE TRIGGER trg_enforce_username_change_cooldown
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_username_change_cooldown();

-- ──────────────────────────────────────────────────────────────────────────────
-- 2. SOCIAL SCHEMA UPGRADE (denormalized counters + persistent comment likes)
-- ──────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.social_posts
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS likes_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comments_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.social_comments
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS likes_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.social_comment_likes (
  comment_id UUID NOT NULL REFERENCES public.social_comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (comment_id, user_id)
);

ALTER TABLE public.social_comment_likes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_comment_likes_read_all" ON public.social_comment_likes;
CREATE POLICY "social_comment_likes_read_all"
  ON public.social_comment_likes FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "social_comment_likes_insert_own" ON public.social_comment_likes;
CREATE POLICY "social_comment_likes_insert_own"
  ON public.social_comment_likes FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "social_comment_likes_delete_own" ON public.social_comment_likes;
CREATE POLICY "social_comment_likes_delete_own"
  ON public.social_comment_likes FOR DELETE
  USING (auth.uid() = user_id);

-- Backfill live counters accurately
UPDATE public.social_posts p
SET
  likes_count = COALESCE(l.cnt, 0),
  comments_count = COALESCE(c.cnt, 0)
FROM (
  SELECT post_id, COUNT(*)::INT AS cnt FROM public.social_likes GROUP BY post_id
) l
FULL OUTER JOIN (
  SELECT post_id, COUNT(*)::INT AS cnt FROM public.social_comments GROUP BY post_id
) c ON l.post_id = c.post_id
WHERE p.id = COALESCE(l.post_id, c.post_id);

UPDATE public.profiles pr
SET
  post_count = COALESCE((SELECT COUNT(*)::INT FROM public.social_posts sp WHERE sp.user_id = pr.id), 0),
  follower_count = COALESCE((SELECT COUNT(*)::INT FROM public.follows f WHERE f.following_id = pr.id), 0),
  following_count = COALESCE((SELECT COUNT(*)::INT FROM public.follows f WHERE f.follower_id = pr.id), 0);

-- ──────────────────────────────────────────────────────────────────────────────
-- 3. AUTOMATIC COUNTER SYNC TRIGGERS (zero drift, eliminates N+1 counts)
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.sync_social_post_likes_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.social_posts SET likes_count = GREATEST(0, likes_count + 1) WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.social_posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_social_post_likes_count ON public.social_likes;
CREATE TRIGGER trg_sync_social_post_likes_count
  AFTER INSERT OR DELETE ON public.social_likes
  FOR EACH ROW EXECUTE FUNCTION public.sync_social_post_likes_count();

CREATE OR REPLACE FUNCTION public.sync_social_post_comments_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.social_posts SET comments_count = GREATEST(0, comments_count + 1) WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.social_posts SET comments_count = GREATEST(0, comments_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_social_post_comments_count ON public.social_comments;
CREATE TRIGGER trg_sync_social_post_comments_count
  AFTER INSERT OR DELETE ON public.social_comments
  FOR EACH ROW EXECUTE FUNCTION public.sync_social_post_comments_count();

CREATE OR REPLACE FUNCTION public.sync_social_comment_likes_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.social_comments SET likes_count = GREATEST(0, likes_count + 1) WHERE id = NEW.comment_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.social_comments SET likes_count = GREATEST(0, likes_count - 1) WHERE id = OLD.comment_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_social_comment_likes_count ON public.social_comment_likes;
CREATE TRIGGER trg_sync_social_comment_likes_count
  AFTER INSERT OR DELETE ON public.social_comment_likes
  FOR EACH ROW EXECUTE FUNCTION public.sync_social_comment_likes_count();

CREATE OR REPLACE FUNCTION public.sync_profile_post_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.profiles SET post_count = GREATEST(0, post_count + 1) WHERE id = NEW.user_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.profiles SET post_count = GREATEST(0, post_count - 1) WHERE id = OLD.user_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_post_count ON public.social_posts;
CREATE TRIGGER trg_sync_profile_post_count
  AFTER INSERT OR DELETE ON public.social_posts
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_post_count();

CREATE OR REPLACE FUNCTION public.sync_profile_follow_counts()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.profiles SET following_count = GREATEST(0, following_count + 1) WHERE id = NEW.follower_id;
    UPDATE public.profiles SET follower_count = GREATEST(0, follower_count + 1) WHERE id = NEW.following_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.profiles SET following_count = GREATEST(0, following_count - 1) WHERE id = OLD.follower_id;
    UPDATE public.profiles SET follower_count = GREATEST(0, follower_count - 1) WHERE id = OLD.following_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_follow_counts ON public.follows;
CREATE TRIGGER trg_sync_profile_follow_counts
  AFTER INSERT OR DELETE ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_follow_counts();

-- ──────────────────────────────────────────────────────────────────────────────
-- 4. HIGH-SPEED PERFORMANCE INDEXES
-- ──────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_social_posts_created_at
  ON public.social_posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_user_created
  ON public.social_posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_clan_created
  ON public.social_posts (clan_id, created_at DESC)
  WHERE clan_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_social_comments_post_created
  ON public.social_comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_social_comments_parent
  ON public.social_comments (parent_id)
  WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_social_likes_post
  ON public.social_likes (post_id);
CREATE INDEX IF NOT EXISTS idx_social_bookmarks_user_created
  ON public.social_bookmarks (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_episode_created
  ON public.comments (episode_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread_created
  ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_follows_follower
  ON public.follows (follower_id);
CREATE INDEX IF NOT EXISTS idx_follows_following
  ON public.follows (following_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_created
  ON public.chat_messages (conversation_id, created_at DESC);

-- ──────────────────────────────────────────────────────────────────────────────
-- 5. SAFE CLEANUP (only removes confirmed unused duplicate table when empty)
--    `clan_requests` is the active table used across app & cron routes.
-- ──────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_cnt BIGINT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'clan_join_requests'
  ) THEN
    EXECUTE 'SELECT COUNT(*) FROM public.clan_join_requests' INTO v_cnt;
    IF v_cnt = 0 THEN
      DROP TABLE public.clan_join_requests;
    END IF;
  END IF;
END;
$$;

-- ──────────────────────────────────────────────────────────────────────────────
-- 6. CLEAN ANALYTICS / TRENDING VIEWS
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW public.v_trending_social_posts AS
SELECT
  p.id,
  p.user_id,
  p.clan_id,
  p.content,
  p.images,
  p.created_at,
  p.likes_count,
  p.comments_count,
  (
    (1.5 + LOG(10, (p.likes_count * 1.0 + p.comments_count * 2.8) + 1) * 14
      + CASE WHEN COALESCE(ARRAY_LENGTH(p.images, 1), 0) > 0 THEN 2.6 ELSE 0 END)
    / POWER(GREATEST(0.05, EXTRACT(EPOCH FROM (NOW() - p.created_at)) / 3600.0) + 2.2, 1.38)
  ) AS trending_score
FROM public.social_posts p
ORDER BY trending_score DESC, p.created_at DESC;

-- ──────────────────────────────────────────────────────────────────────────────
-- 7. DOMAIN ORGANIZATION COMMENTS (visible in Supabase Dashboard)
-- ──────────────────────────────────────────────────────────────────────────────
COMMENT ON TABLE public.profiles IS '[Identity] User profiles — full_name changeable anytime; username locked once per 6 months.';
COMMENT ON TABLE public.social_posts IS '[Social / OtakuVerse] Community feed posts with trigger-maintained engagement counters.';
COMMENT ON TABLE public.social_comments IS '[Social / OtakuVerse] Threaded comments on social_posts.';
COMMENT ON TABLE public.social_comment_likes IS '[Social / OtakuVerse] Persistent likes for social_comments.';
COMMENT ON TABLE public.social_likes IS '[Social / OtakuVerse] Likes on social_posts.';
COMMENT ON TABLE public.social_bookmarks IS '[Social / OtakuVerse] Saved social_posts per user.';
COMMENT ON TABLE public.follows IS '[Social / Graph] Follower-following edges between profiles.';
COMMENT ON TABLE public.clans IS '[Social / Clans] Community guilds & clans.';
COMMENT ON TABLE public.clan_members IS '[Social / Clans] Clan memberships and roles.';
COMMENT ON TABLE public.clan_requests IS '[Social / Clans] Active join request queue (replaces removed clan_join_requests).';
COMMENT ON TABLE public.comments IS '[Media / Nholm Comment Engine] Comments for anime, drama, donghua, movies, shorts, and news.';
COMMENT ON TABLE public.watchlist IS '[Library] User anime/drama/movie watchlist.';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='readlist' AND table_type='BASE TABLE') THEN
    EXECUTE $c$COMMENT ON TABLE public.readlist IS '[Library] User manga/manhwa/novel readlist.'$c$;
  ELSIF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema='public' AND table_name='readlist') THEN
    EXECUTE $c$COMMENT ON VIEW public.readlist IS '[Library] User manga/manhwa/novel readlist view.'$c$;
  END IF;
END;
$$;
COMMENT ON TABLE public.user_continue_watching IS '[Library] Playback resume state.';
COMMENT ON TABLE public.user_continue_reading IS '[Library] Reading resume state.';
COMMENT ON TABLE public.chat_conversations IS '[Messaging] Direct and clan conversations.';
COMMENT ON TABLE public.chat_messages IS '[Messaging] Messages inside conversations.';
COMMENT ON TABLE public.notifications IS '[System] Real-time user notifications.';

-- Record migration version
INSERT INTO public._schema_migrations (version, executed_at)
VALUES ('20261230_database_upgrade_and_cleanup', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
