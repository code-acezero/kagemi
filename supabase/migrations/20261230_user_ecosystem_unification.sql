-- ============================================================================
-- Kagemi Unified User / Profile / Social / Watch Ecosystem Migration
-- 2026-12-30
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Normalized `user_social_links` Table (replaces messy JSON inside `website`)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_social_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('website', 'instagram', 'twitter', 'github', 'telegram', 'discord', 'youtube', 'tiktok')),
  value text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, platform)
);

CREATE INDEX IF NOT EXISTS idx_user_social_links_user
  ON public.user_social_links (user_id, sort_order);

ALTER TABLE public.user_social_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_social_links_select_public" ON public.user_social_links;
DROP POLICY IF EXISTS "user_social_links_manage_self" ON public.user_social_links;

CREATE POLICY "user_social_links_select_public"
  ON public.user_social_links FOR SELECT
  TO authenticated, anon
  USING (true);

CREATE POLICY "user_social_links_manage_self"
  ON public.user_social_links FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Backfill from legacy `profiles` columns safely
INSERT INTO public.user_social_links (user_id, platform, value, sort_order)
SELECT p.id, 'instagram', trim(p.instagram_url), 1
FROM public.profiles p
WHERE COALESCE(trim(p.instagram_url), '') <> ''
ON CONFLICT (user_id, platform) DO NOTHING;

INSERT INTO public.user_social_links (user_id, platform, value, sort_order)
SELECT p.id, 'twitter', trim(p.twitter_url), 2
FROM public.profiles p
WHERE COALESCE(trim(p.twitter_url), '') <> ''
ON CONFLICT (user_id, platform) DO NOTHING;

INSERT INTO public.user_social_links (user_id, platform, value, sort_order)
SELECT p.id, 'github', trim(p.github_url), 3
FROM public.profiles p
WHERE COALESCE(trim(p.github_url), '') <> ''
ON CONFLICT (user_id, platform) DO NOTHING;

INSERT INTO public.user_social_links (user_id, platform, value, sort_order)
SELECT p.id, 'telegram', trim(p.telegram_handle), 4
FROM public.profiles p
WHERE COALESCE(trim(p.telegram_handle), '') <> ''
ON CONFLICT (user_id, platform) DO NOTHING;

INSERT INTO public.user_social_links (user_id, platform, value, sort_order)
SELECT p.id, 'discord', trim(p.discord_id), 5
FROM public.profiles p
WHERE COALESCE(trim(p.discord_id), '') <> ''
ON CONFLICT (user_id, platform) DO NOTHING;

-- Backfill JSON arrays previously shoved into `profiles.website`
INSERT INTO public.user_social_links (user_id, platform, value, sort_order)
SELECT
  p.id,
  CASE
    WHEN lower(elem->>'platform') IN ('website','instagram','twitter','github','telegram','discord','youtube','tiktok')
      THEN lower(elem->>'platform')
    WHEN lower(elem->>'platform') = 'x' THEN 'twitter'
    ELSE 'website'
  END,
  trim(elem->>'url'),
  10
FROM public.profiles p,
     jsonb_array_elements(
       CASE
         WHEN p.website IS NOT NULL AND left(trim(p.website), 1) = '['
           THEN p.website::jsonb
         ELSE '[]'::jsonb
       END
     ) AS elem
WHERE COALESCE(trim(elem->>'url'), '') <> ''
ON CONFLICT (user_id, platform) DO NOTHING;

-- Plain URL websites (non-JSON)
INSERT INTO public.user_social_links (user_id, platform, value, sort_order)
SELECT p.id, 'website', trim(p.website), 0
FROM public.profiles p
WHERE COALESCE(trim(p.website), '') <> ''
  AND left(trim(p.website), 1) <> '['
ON CONFLICT (user_id, platform) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Unified Foreign Key: Ensure `social_posts.user_id` -> `profiles.id` exists
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints tc
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name
     AND ccu.table_schema = tc.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'social_posts'
      AND tc.constraint_type = 'FOREIGN KEY'
      AND ccu.table_name = 'profiles'
  ) THEN
    -- Only add FK if all rows reference an existing profile
    IF NOT EXISTS (
      SELECT 1 FROM public.social_posts sp
      LEFT JOIN public.profiles p ON p.id = sp.user_id
      WHERE p.id IS NULL
    ) THEN
      ALTER TABLE public.social_posts
        ADD CONSTRAINT social_posts_user_id_fkey_profiles
        FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
    END IF;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Unified User Ecosystem Stats View (Social + Watch + Clans + Rooms)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_user_ecosystem_stats AS
SELECT
  p.id AS user_id,
  p.username,
  p.full_name,
  p.level,
  p.xp,
  p.daily_streak,
  COALESCE(p.follower_count, 0) AS followers_count,
  COALESCE(p.following_count, 0) AS following_count,
  COALESCE((SELECT COUNT(*)::int FROM public.social_posts sp WHERE sp.user_id = p.id), 0) AS posts_count,
  COALESCE((SELECT SUM(COALESCE(sp.likes_count, 0))::int FROM public.social_posts sp WHERE sp.user_id = p.id), 0) AS likes_received,
  COALESCE((SELECT COUNT(*)::int FROM public.social_comments sc WHERE sc.user_id = p.id), 0) AS comments_count,
  COALESCE((SELECT COUNT(*)::int FROM public.clan_members cm WHERE cm.user_id = p.id), 0) AS clans_count,
  COALESCE((SELECT COUNT(*)::int FROM public.watchlist w WHERE w.user_id = p.id), 0) AS library_total,
  COALESCE((SELECT COUNT(*)::int FROM public.watchlist w WHERE w.user_id = p.id AND lower(w.status) = 'completed'), 0) AS library_completed,
  COALESCE((SELECT COUNT(*)::int FROM public.watch_rooms wr WHERE wr.host_id = p.id), 0) AS rooms_hosted
FROM public.profiles p;

GRANT SELECT ON public.v_user_ecosystem_stats TO authenticated, anon;

-- ---------------------------------------------------------------------------
-- 4. Unified User Activity Timeline View (Social + Watch + Rooms)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_user_activity_feed AS
SELECT
  sp.id::text AS activity_id,
  sp.user_id,
  'post'::text AS activity_type,
  left(COALESCE(sp.content, ''), 160) AS title,
  COALESCE(sp.images[1], NULL) AS thumbnail,
  sp.created_at AS activity_at
FROM public.social_posts sp
UNION ALL
SELECT
  w.id::text AS activity_id,
  w.user_id,
  'watch'::text AS activity_type,
  COALESCE(w.anime_title, w.anime_id) AS title,
  w.anime_image AS thumbnail,
  w.updated_at AS activity_at
FROM public.watchlist w
WHERE w.updated_at IS NOT NULL
UNION ALL
SELECT
  wr.id::text AS activity_id,
  wr.host_id AS user_id,
  'room'::text AS activity_type,
  wr.title AS title,
  NULL::text AS thumbnail,
  wr.created_at AS activity_at
FROM public.watch_rooms wr
WHERE wr.host_id IS NOT NULL;

GRANT SELECT ON public.v_user_activity_feed TO authenticated, anon;

-- ---------------------------------------------------------------------------
-- 5. Record Migration
-- ---------------------------------------------------------------------------
INSERT INTO public._schema_migrations (version, executed_at)
VALUES ('20261230_user_ecosystem_unification', now())
ON CONFLICT (version) DO NOTHING;

COMMIT;
