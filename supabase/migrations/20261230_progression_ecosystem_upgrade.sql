-- ============================================================================
-- Kagemi Unified Progression Ecosystem Upgrade
-- (Levels, XP, Daily Check-In Streak, Tasks, Coin Ledger, Frame Store, Titles)
-- 2026-12-30
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Profile column for claimed level-up milestones
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS claimed_level_rewards jsonb NOT NULL DEFAULT '[]'::jsonb;

-- ---------------------------------------------------------------------------
-- 2. Server-Persisted Task Claims (anti-double-claim across devices)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_task_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  task_id text NOT NULL,
  period_key text NOT NULL, -- e.g. '2026-12-30' for daily, '2026-W53' for weekly
  coins_awarded integer NOT NULL DEFAULT 0,
  xp_awarded integer NOT NULL DEFAULT 0,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, task_id, period_key)
);

CREATE INDEX IF NOT EXISTS idx_user_task_claims_user_period
  ON public.user_task_claims (user_id, period_key);

ALTER TABLE public.user_task_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_task_claims_select_self" ON public.user_task_claims;
CREATE POLICY "user_task_claims_select_self"
  ON public.user_task_claims FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 3. Immutable Coin Transaction Ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coin_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount integer NOT NULL, -- positive = earn, negative = spend
  reason text NOT NULL,    -- 'daily_checkin' | 'task_reward' | 'frame_purchase' | 'level_reward'
  ref_id text,
  balance_after integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coin_transactions_user_created
  ON public.coin_transactions (user_id, created_at DESC);

ALTER TABLE public.coin_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coin_transactions_select_self" ON public.coin_transactions;
CREATE POLICY "coin_transactions_select_self"
  ON public.coin_transactions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 4. Pure SQL Helper: Compute Level from Total XP
--    Matches src/lib/profileAlgorithm.ts: xp(level) = round(120 * (level - 1)^1.55)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_level_from_xp(p_xp integer)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_xp integer := GREATEST(0, COALESCE(p_xp, 0));
  v_lv integer := 1;
BEGIN
  WHILE v_lv < 100 AND round(120 * power(v_lv::double precision, 1.55)) <= v_xp LOOP
    v_lv := v_lv + 1;
  END LOOP;
  RETURN v_lv;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Atomic RPC: Daily Check-In (Server-side UTC streak + Coin + XP + Ledger)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_daily_checkin()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_today text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD');
  v_yesterday text := to_char((now() AT TIME ZONE 'UTC') - interval '1 day', 'YYYY-MM-DD');
  v_rewards integer[] := ARRAY[5, 10, 15, 20, 25, 35, 75];
  v_xp_rewards integer[] := ARRAY[25, 35, 45, 60, 75, 100, 160];
  v_streak integer;
  v_last_date text;
  v_coins integer;
  v_xp integer;
  v_level integer;
  v_new_level integer;
  v_reward_coins integer;
  v_reward_xp integer;
  v_idx integer;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COALESCE(daily_streak, 0), last_checkin_date, COALESCE(coins, 0), COALESCE(xp, 0), COALESCE(level, 1)
  INTO v_streak, v_last_date, v_coins, v_xp, v_level
  FROM public.profiles
  WHERE id = v_me
  FOR UPDATE;

  IF v_last_date = v_today THEN
    RETURN jsonb_build_object(
      'ok', false,
      'already_claimed', true,
      'streak', v_streak,
      'coins', v_coins,
      'xp', v_xp,
      'level', v_level
    );
  END IF;

  IF v_last_date = v_yesterday THEN
    v_streak := LEAST(v_streak + 1, 7);
    IF v_streak = 0 THEN v_streak := 1; END IF;
  ELSE
    v_streak := 1;
  END IF;

  v_idx := GREATEST(1, LEAST(7, v_streak));
  v_reward_coins := v_rewards[v_idx];
  v_reward_xp := v_xp_rewards[v_idx];

  v_coins := v_coins + v_reward_coins;
  v_xp := v_xp + v_reward_xp;
  v_new_level := GREATEST(v_level, public.compute_level_from_xp(v_xp));

  UPDATE public.profiles
  SET
    daily_streak = v_streak,
    last_checkin_date = v_today,
    coins = v_coins,
    xp = v_xp,
    level = v_new_level
  WHERE id = v_me;

  INSERT INTO public.user_task_claims (user_id, task_id, period_key, coins_awarded, xp_awarded)
  VALUES (v_me, 'daily_checkin', v_today, v_reward_coins, v_reward_xp)
  ON CONFLICT (user_id, task_id, period_key) DO NOTHING;

  INSERT INTO public.coin_transactions (user_id, amount, reason, ref_id, balance_after)
  VALUES (v_me, v_reward_coins, 'daily_checkin', 'day-' || v_streak::text, v_coins);

  RETURN jsonb_build_object(
    'ok', true,
    'already_claimed', false,
    'streak', v_streak,
    'reward_coins', v_reward_coins,
    'reward_xp', v_reward_xp,
    'coins', v_coins,
    'xp', v_xp,
    'level', v_new_level,
    'leveled_up', v_new_level > v_level
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_daily_checkin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_daily_checkin() TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Atomic RPC: Claim Daily / Weekly Task Reward (anti-double-claim)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_task_reward_atomic(
  p_task_id text,
  p_period_key text,
  p_coins integer,
  p_xp integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_safe_coins integer := LEAST(100, GREATEST(0, COALESCE(p_coins, 0)));
  v_safe_xp integer := LEAST(300, GREATEST(0, COALESCE(p_xp, 0)));
  v_coins integer;
  v_xp integer;
  v_level integer;
  v_new_level integer;
  v_inserted uuid;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF COALESCE(trim(p_task_id), '') = '' OR COALESCE(trim(p_period_key), '') = '' THEN
    RAISE EXCEPTION 'Invalid task parameters';
  END IF;

  INSERT INTO public.user_task_claims (user_id, task_id, period_key, coins_awarded, xp_awarded)
  VALUES (v_me, p_task_id, p_period_key, v_safe_coins, v_safe_xp)
  ON CONFLICT (user_id, task_id, period_key) DO NOTHING
  RETURNING id INTO v_inserted;

  IF v_inserted IS NULL THEN
    SELECT COALESCE(coins, 0), COALESCE(xp, 0), COALESCE(level, 1)
    INTO v_coins, v_xp, v_level
    FROM public.profiles WHERE id = v_me;

    RETURN jsonb_build_object(
      'ok', false,
      'already_claimed', true,
      'coins', v_coins,
      'xp', v_xp,
      'level', v_level
    );
  END IF;

  SELECT COALESCE(coins, 0), COALESCE(xp, 0), COALESCE(level, 1)
  INTO v_coins, v_xp, v_level
  FROM public.profiles
  WHERE id = v_me
  FOR UPDATE;

  v_coins := v_coins + v_safe_coins;
  v_xp := v_xp + v_safe_xp;
  v_new_level := GREATEST(v_level, public.compute_level_from_xp(v_xp));

  UPDATE public.profiles
  SET coins = v_coins, xp = v_xp, level = v_new_level
  WHERE id = v_me;

  INSERT INTO public.coin_transactions (user_id, amount, reason, ref_id, balance_after)
  VALUES (v_me, v_safe_coins, 'task_reward', p_task_id, v_coins);

  RETURN jsonb_build_object(
    'ok', true,
    'already_claimed', false,
    'reward_coins', v_safe_coins,
    'reward_xp', v_safe_xp,
    'coins', v_coins,
    'xp', v_xp,
    'level', v_new_level,
    'leveled_up', v_new_level > v_level
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_task_reward_atomic(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_task_reward_atomic(text, text, integer, integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Upgrade `purchase_atelier_frame` to write immutable ledger entry
-- ---------------------------------------------------------------------------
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

  INSERT INTO public.coin_transactions (user_id, amount, reason, ref_id, balance_after)
  VALUES (v_me, -v_price, 'frame_purchase', p_frame_id, v_coins);

  RETURN jsonb_build_object(
    'ok', true,
    'already_owned', false,
    'coins', v_coins,
    'purchased_frames', v_frames,
    'frame_id', p_frame_id
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Record Migration
-- ---------------------------------------------------------------------------
INSERT INTO public._schema_migrations (version, executed_at)
VALUES ('20261230_progression_ecosystem_upgrade', now())
ON CONFLICT (version) DO NOTHING;

COMMIT;
