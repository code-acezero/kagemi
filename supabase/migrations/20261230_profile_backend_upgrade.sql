-- ============================================================================
-- Kagemi Profile & Public Profile Backend Hardening & Optimization
-- 2026-12-30
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Data Hygiene & Anti-Self-Follow Constraint
-- ---------------------------------------------------------------------------
DELETE FROM public.follows WHERE follower_id = following_id;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'follows_no_self_follow'
      AND conrelid = 'public.follows'::regclass
  ) THEN
    ALTER TABLE public.follows
      ADD CONSTRAINT follows_no_self_follow CHECK (follower_id <> following_id);
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Backfill accurate profile counters
UPDATE public.profiles p
SET
  follower_count = COALESCE((SELECT COUNT(*)::int FROM public.follows f WHERE f.following_id = p.id), 0),
  following_count = COALESCE((SELECT COUNT(*)::int FROM public.follows f WHERE f.follower_id = p.id), 0),
  post_count = COALESCE((SELECT COUNT(*)::int FROM public.social_posts sp WHERE sp.user_id = p.id), 0);

-- ---------------------------------------------------------------------------
-- 2. Drop Duplicate / Redundant Indexes (faster writes & smaller footprint)
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_follows_composite;
DROP INDEX IF EXISTS public.idx_follows_follower;
DROP INDEX IF EXISTS public.idx_follows_following;
DROP INDEX IF EXISTS public.idx_social_posts_created_at;
DROP INDEX IF EXISTS public.idx_social_posts_user_id;
DROP INDEX IF EXISTS public.idx_watchlist_user_anime;
DROP INDEX IF EXISTS public.idx_watchlist_user_mediatype;
DROP INDEX IF EXISTS public.idx_watchlist_user_id;

-- Add fast case-insensitive lookup index for public profile routes
CREATE INDEX IF NOT EXISTS idx_profiles_level_xp_desc
  ON public.profiles (level DESC, xp DESC);

CREATE INDEX IF NOT EXISTS idx_profiles_last_seen_desc
  ON public.profiles (last_seen_at DESC NULLS LAST);

-- ---------------------------------------------------------------------------
-- 3. Privilege-Escalation Guard Trigger on `profiles`
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid uuid := auth.uid();
  v_is_admin boolean := false;
BEGIN
  -- Always refresh updated_at
  NEW.updated_at := now();

  -- Allow internal triggers (pg_trigger_depth > 1), SQL console (v_caller_uid IS NULL),
  -- or service_role to update privileged/computed fields safely.
  IF pg_trigger_depth() > 1
     OR v_caller_uid IS NULL
     OR current_setting('role', true) = 'service_role'
     OR COALESCE(auth.role(), '') = 'service_role'
  THEN
    RETURN NEW;
  END IF;

  -- Check if authenticated caller is an admin
  SELECT (role = 'admin'::app_role) INTO v_is_admin
  FROM public.profiles
  WHERE id = v_caller_uid;

  IF COALESCE(v_is_admin, false) THEN
    RETURN NEW;
  END IF;

  -- Prevent non-admin users from escalating privileges or forging counters
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    NEW.role := OLD.role;
  END IF;
  IF NEW.is_banned IS DISTINCT FROM OLD.is_banned THEN
    NEW.is_banned := OLD.is_banned;
  END IF;
  IF NEW.admin_title IS DISTINCT FROM OLD.admin_title THEN
    NEW.admin_title := OLD.admin_title;
  END IF;
  IF NEW.follower_count IS DISTINCT FROM OLD.follower_count THEN
    NEW.follower_count := OLD.follower_count;
  END IF;
  IF NEW.following_count IS DISTINCT FROM OLD.following_count THEN
    NEW.following_count := OLD.following_count;
  END IF;
  IF NEW.post_count IS DISTINCT FROM OLD.post_count THEN
    NEW.post_count := OLD.post_count;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_fields();

-- ---------------------------------------------------------------------------
-- 4. Clean Up Duplicate RLS Policies on `follows` & Harden `profiles` / `clan_members`
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can view follows" ON public.follows;
DROP POLICY IF EXISTS "Public read follows" ON public.follows;
DROP POLICY IF EXISTS "Users can manage own follows" ON public.follows;
DROP POLICY IF EXISTS "Users can follow" ON public.follows;
DROP POLICY IF EXISTS "Users can unfollow" ON public.follows;

CREATE POLICY "follows_select_public"
  ON public.follows FOR SELECT
  TO authenticated, anon
  USING (true);

CREATE POLICY "follows_insert_self"
  ON public.follows FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = follower_id AND follower_id <> following_id);

CREATE POLICY "follows_delete_self"
  ON public.follows FOR DELETE
  TO authenticated
  USING (auth.uid() = follower_id);

-- Fix `profiles` UPDATE policy to include explicit WITH CHECK
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Tighten `clan_members` (remove wide-open ALL USING true FOR public)
DROP POLICY IF EXISTS "Auth manage clan_members" ON public.clan_members;
DROP POLICY IF EXISTS "Public read clan_members" ON public.clan_members;

CREATE POLICY "clan_members_select_public"
  ON public.clan_members FOR SELECT
  TO authenticated, anon
  USING (true);

CREATE POLICY "clan_members_insert_self_or_owner"
  ON public.clan_members FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
  );

CREATE POLICY "clan_members_update_owner"
  ON public.clan_members FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
  );

CREATE POLICY "clan_members_delete_self_or_owner"
  ON public.clan_members FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- 5. Atomic RPCs: toggle_follow & purchase_atelier_frame
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_follow(p_target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_exists boolean;
  v_count int;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_me THEN
    RAISE EXCEPTION 'Cannot follow yourself';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.follows
    WHERE follower_id = v_me AND following_id = p_target_user_id
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.follows
    WHERE follower_id = v_me AND following_id = p_target_user_id;
  ELSE
    INSERT INTO public.follows (follower_id, following_id)
    VALUES (v_me, p_target_user_id)
    ON CONFLICT DO NOTHING;
  END IF;

  SELECT COUNT(*)::int INTO v_count
  FROM public.follows
  WHERE following_id = p_target_user_id;

  UPDATE public.profiles SET follower_count = v_count WHERE id = p_target_user_id;
  UPDATE public.profiles
  SET following_count = (SELECT COUNT(*)::int FROM public.follows WHERE follower_id = v_me)
  WHERE id = v_me;

  RETURN jsonb_build_object(
    'following', NOT v_exists,
    'follower_count', v_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_follow(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_follow(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.purchase_atelier_frame(p_frame_id text, p_price integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_coins int;
  v_frames jsonb;
  v_price int := GREATEST(0, COALESCE(p_price, 0));
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF COALESCE(trim(p_frame_id), '') = '' THEN
    RAISE EXCEPTION 'Invalid frame ID';
  END IF;

  SELECT COALESCE(coins, 0), COALESCE(purchased_frames, '["none"]'::jsonb)
  INTO v_coins, v_frames
  FROM public.profiles
  WHERE id = v_me
  FOR UPDATE;

  IF v_frames ? p_frame_id THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_owned', true,
      'coins', v_coins,
      'purchased_frames', v_frames
    );
  END IF;

  IF v_coins < v_price THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Insufficient coins',
      'coins', v_coins
    );
  END IF;

  v_coins := v_coins - v_price;
  v_frames := v_frames || to_jsonb(p_frame_id);

  UPDATE public.profiles
  SET
    coins = v_coins,
    purchased_frames = v_frames,
    frame_id = p_frame_id
  WHERE id = v_me;

  RETURN jsonb_build_object(
    'ok', true,
    'already_owned', false,
    'coins', v_coins,
    'purchased_frames', v_frames,
    'frame_id', p_frame_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_atelier_frame(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_atelier_frame(text, integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Safe Public Profile View (never exposes settings / completed_tasks)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_public_profiles AS
SELECT
  id,
  username,
  full_name,
  avatar_url,
  banner_url,
  banner_pos,
  bio,
  role,
  is_banned,
  created_at,
  gender,
  website,
  location,
  twitter_url,
  discord_id,
  instagram_url,
  github_url,
  telegram_handle,
  follower_count,
  following_count,
  post_count,
  rank,
  level,
  xp,
  title,
  equipped_title,
  admin_title,
  custom_title,
  show_title,
  show_level,
  frame_id,
  accent_color,
  privacy_mode,
  affinity,
  guild_status,
  daily_streak,
  last_seen_at,
  username_changed_at,
  display_name_updated_at
FROM public.profiles;

GRANT SELECT ON public.v_public_profiles TO authenticated, anon;

-- ---------------------------------------------------------------------------
-- 7. Record Migration
-- ---------------------------------------------------------------------------
INSERT INTO public._schema_migrations (version, executed_at)
VALUES ('20261230_profile_backend_upgrade', now())
ON CONFLICT (version) DO NOTHING;

COMMIT;
