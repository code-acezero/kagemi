-- ==============================================================================
-- KAGEMI CLAN BACKEND, TRIGGERS, COUNTERS & ALGORITHM UPGRADE
-- Version: 20261230_clan_backend_upgrade
-- Safe & Idempotent: zero data loss, backfills founders, adds real-time sync.
-- ==============================================================================

BEGIN;

-- 1. Upgrade `clans` & `clan_members` schema with live counters & metadata
ALTER TABLE public.clans
  ADD COLUMN IF NOT EXISTS member_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS posts_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monet_accent TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.clan_members
  ADD COLUMN IF NOT EXISTS contribution_cp INTEGER NOT NULL DEFAULT 0;

-- 2. Backfill every existing clan founder into `clan_members` as 'owner'
INSERT INTO public.clan_members (clan_id, user_id, role, joined_at)
SELECT c.id, c.owner_id, 'owner', c.created_at
FROM public.clans c
WHERE c.owner_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.clan_members cm
    WHERE cm.clan_id = c.id AND cm.user_id = c.owner_id
  );

-- 3. Trigger: automatically add clan founder as owner on every new clan insert
CREATE OR REPLACE FUNCTION public.auto_add_clan_owner()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NEW.owner_id IS NOT NULL THEN
    INSERT INTO public.clan_members (clan_id, user_id, role, joined_at)
    VALUES (NEW.id, NEW.owner_id, 'owner', NOW())
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_add_clan_owner ON public.clans;
CREATE TRIGGER trg_auto_add_clan_owner
  AFTER INSERT ON public.clans
  FOR EACH ROW EXECUTE FUNCTION public.auto_add_clan_owner();

-- 4. Trigger: keep `clans.member_count` synced in real time
CREATE OR REPLACE FUNCTION public.sync_clan_member_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_clan_id UUID;
BEGIN
  v_clan_id := COALESCE(NEW.clan_id, OLD.clan_id);
  IF v_clan_id IS NOT NULL THEN
    UPDATE public.clans
    SET
      member_count = GREATEST(1, (SELECT COUNT(*)::INT FROM public.clan_members WHERE clan_id = v_clan_id)),
      updated_at = NOW()
    WHERE id = v_clan_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_clan_member_count ON public.clan_members;
CREATE TRIGGER trg_sync_clan_member_count
  AFTER INSERT OR DELETE ON public.clan_members
  FOR EACH ROW EXECUTE FUNCTION public.sync_clan_member_count();

-- 5. Trigger: keep `clans.posts_count` & member CP synced automatically on clan posts
CREATE OR REPLACE FUNCTION public.sync_clan_posts_and_cp()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.clan_id IS NOT NULL THEN
    UPDATE public.clans
    SET
      posts_count = GREATEST(0, posts_count + 1),
      updated_at = NOW()
    WHERE id = NEW.clan_id;

    UPDATE public.clan_members
    SET contribution_cp = GREATEST(0, contribution_cp + 50)
    WHERE clan_id = NEW.clan_id AND user_id = NEW.user_id;
  ELSIF TG_OP = 'DELETE' AND OLD.clan_id IS NOT NULL THEN
    UPDATE public.clans
    SET
      posts_count = GREATEST(0, posts_count - 1),
      updated_at = NOW()
    WHERE id = OLD.clan_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_clan_posts_and_cp ON public.social_posts;
CREATE TRIGGER trg_sync_clan_posts_and_cp
  AFTER INSERT OR DELETE ON public.social_posts
  FOR EACH ROW EXECUTE FUNCTION public.sync_clan_posts_and_cp();

-- 6. Backfill live `member_count` & `posts_count`
UPDATE public.clans c
SET
  member_count = GREATEST(1, COALESCE((SELECT COUNT(*)::INT FROM public.clan_members cm WHERE cm.clan_id = c.id), 1)),
  posts_count = COALESCE((SELECT COUNT(*)::INT FROM public.social_posts sp WHERE sp.clan_id = c.id), 0),
  updated_at = NOW();

-- 7. High-speed clan indexes
CREATE INDEX IF NOT EXISTS idx_clans_rank_activity
  ON public.clans (level DESC, xp DESC, member_count DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_clan_members_clan
  ON public.clan_members (clan_id, role);
CREATE INDEX IF NOT EXISTS idx_clan_members_user
  ON public.clan_members (user_id);
CREATE INDEX IF NOT EXISTS idx_clan_requests_clan_status
  ON public.clan_requests (clan_id, status, created_at DESC);

-- 8. Clean Ranked Clans View (single-query discovery & leaderboard)
CREATE OR REPLACE VIEW public.v_ranked_clans AS
SELECT
  c.id,
  c.name,
  c.description,
  c.avatar_url,
  c.banner_url,
  c.owner_id,
  c.privacy,
  c.is_auto_join,
  c.level,
  c.xp,
  c.member_count,
  c.posts_count,
  c.monet_accent,
  c.created_at,
  c.updated_at,
  (
    COALESCE(c.level, 1) * 1000.0
    + LOG(10, GREATEST(0, COALESCE(c.xp, 0)) + 1) * 120.0
    + COALESCE(c.member_count, 1) * 45.0
    + COALESCE(c.posts_count, 0) * 18.0
  ) AS clan_score
FROM public.clans c
ORDER BY clan_score DESC, c.created_at DESC;

-- 9. Record migration
INSERT INTO public._schema_migrations (version, executed_at)
VALUES ('20261230_clan_backend_upgrade', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
