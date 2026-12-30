-- ============================================================================
-- Kagemi Unified Ratings Engine & Bayesian Rollup Migration
-- Replaces fragmented legacy `anime_ratings` (1-5 star, anime-only) with a
-- unified multi-realm 1-10 rating system with O(1) trigger-maintained stats.
-- Safe to run multiple times (idempotent).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Core Unified Ratings Table (all realms: anime, manga, novel, movie, drama, donghua, series, shorts)
CREATE TABLE IF NOT EXISTS public.media_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'anime'
    CHECK (media_type IN ('anime', 'manga', 'novel', 'movie', 'drama', 'donghua', 'series', 'shorts')),
  score SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 10),
  media_title TEXT,
  media_poster TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, media_type, media_id)
);

CREATE INDEX IF NOT EXISTS idx_media_ratings_lookup
  ON public.media_ratings (media_type, media_id);

CREATE INDEX IF NOT EXISTS idx_media_ratings_user
  ON public.media_ratings (user_id, updated_at DESC);

-- 2. Pre-Aggregated O(1) Rating Stats Rollup Table
CREATE TABLE IF NOT EXISTS public.media_rating_stats (
  media_type TEXT NOT NULL,
  media_id TEXT NOT NULL,
  vote_count INTEGER NOT NULL DEFAULT 0,
  sum_scores INTEGER NOT NULL DEFAULT 0,
  avg_score NUMERIC(4,2) NOT NULL DEFAULT 0,
  bayesian_score NUMERIC(4,2) NOT NULL DEFAULT 0,
  dist JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (media_type, media_id)
);

-- 3. Bayesian Weighted Rollup Trigger Function
-- Formula: WR = (v / (v + m)) * R + (m / (v + m)) * C
-- m = 5 (minimum prior votes), C = 7.2 (global prior mean on 1-10 scale)
CREATE OR REPLACE FUNCTION public.refresh_media_rating_stats(p_media_type TEXT, p_media_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
  v_sum INTEGER := 0;
  v_avg NUMERIC(4,2) := 0;
  v_bayes NUMERIC(4,2) := 0;
  v_dist JSONB := '{}'::jsonb;
  c_prior_mean CONSTANT NUMERIC := 7.20;
  c_prior_weight CONSTANT NUMERIC := 5.00;
BEGIN
  SELECT
    COUNT(*)::INTEGER,
    COALESCE(SUM(score), 0)::INTEGER
  INTO v_count, v_sum
  FROM public.media_ratings
  WHERE media_type = p_media_type AND media_id = p_media_id;

  IF v_count = 0 THEN
    DELETE FROM public.media_rating_stats
    WHERE media_type = p_media_type AND media_id = p_media_id;
    RETURN;
  END IF;

  SELECT COALESCE(jsonb_object_agg(score::TEXT, cnt), '{}'::jsonb)
  INTO v_dist
  FROM (
    SELECT score, COUNT(*)::INTEGER AS cnt
    FROM public.media_ratings
    WHERE media_type = p_media_type AND media_id = p_media_id
    GROUP BY score
  ) t;

  v_avg := ROUND((v_sum::NUMERIC / v_count::NUMERIC), 2);
  v_bayes := ROUND(
    ((v_count::NUMERIC / (v_count::NUMERIC + c_prior_weight)) * v_avg) +
    ((c_prior_weight / (v_count::NUMERIC + c_prior_weight)) * c_prior_mean),
    2
  );

  INSERT INTO public.media_rating_stats (
    media_type, media_id, vote_count, sum_scores, avg_score, bayesian_score, dist, updated_at
  )
  VALUES (
    p_media_type, p_media_id, v_count, v_sum, v_avg, v_bayes, v_dist, NOW()
  )
  ON CONFLICT (media_type, media_id) DO UPDATE SET
    vote_count = EXCLUDED.vote_count,
    sum_scores = EXCLUDED.sum_scores,
    avg_score = EXCLUDED.avg_score,
    bayesian_score = EXCLUDED.bayesian_score,
    dist = EXCLUDED.dist,
    updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_media_ratings_after_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'DELETE') THEN
    PERFORM public.refresh_media_rating_stats(OLD.media_type, OLD.media_id);
    RETURN OLD;
  ELSIF (TG_OP = 'UPDATE') THEN
    IF (OLD.media_type IS DISTINCT FROM NEW.media_type OR OLD.media_id IS DISTINCT FROM NEW.media_id) THEN
      PERFORM public.refresh_media_rating_stats(OLD.media_type, OLD.media_id);
    END IF;
    PERFORM public.refresh_media_rating_stats(NEW.media_type, NEW.media_id);
    RETURN NEW;
  ELSE
    PERFORM public.refresh_media_rating_stats(NEW.media_type, NEW.media_id);
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_media_ratings_sync_stats ON public.media_ratings;
CREATE TRIGGER trg_media_ratings_sync_stats
AFTER INSERT OR UPDATE OR DELETE ON public.media_ratings
FOR EACH ROW EXECUTE FUNCTION public.trg_media_ratings_after_change();

-- Auto-update `updated_at`
CREATE OR REPLACE FUNCTION public.trg_media_ratings_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_media_ratings_updated_at ON public.media_ratings;
CREATE TRIGGER trg_media_ratings_updated_at
BEFORE UPDATE ON public.media_ratings
FOR EACH ROW EXECUTE FUNCTION public.trg_media_ratings_touch_updated_at();

-- 4. Row Level Security (RLS)
ALTER TABLE public.media_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_rating_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "media_rating_stats_public_read" ON public.media_rating_stats;
CREATE POLICY "media_rating_stats_public_read"
  ON public.media_rating_stats FOR SELECT USING (true);

DROP POLICY IF EXISTS "media_ratings_own_read" ON public.media_ratings;
CREATE POLICY "media_ratings_own_read"
  ON public.media_ratings FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "media_ratings_own_insert" ON public.media_ratings;
CREATE POLICY "media_ratings_own_insert"
  ON public.media_ratings FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "media_ratings_own_update" ON public.media_ratings;
CREATE POLICY "media_ratings_own_update"
  ON public.media_ratings FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "media_ratings_own_delete" ON public.media_ratings;
CREATE POLICY "media_ratings_own_delete"
  ON public.media_ratings FOR DELETE
  USING (auth.uid() = user_id);

-- 5. Safe One-Time Migration from Legacy `anime_ratings` (scales 1-5 -> 2-10)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'anime_ratings'
  ) THEN
    INSERT INTO public.media_ratings (user_id, media_id, media_type, score)
    SELECT
      ar.user_id,
      ar.anime_id::TEXT,
      'anime',
      LEAST(10, GREATEST(1, CASE WHEN ar.rating <= 5 THEN ROUND(ar.rating * 2) ELSE ROUND(ar.rating) END))::SMALLINT
    FROM public.anime_ratings ar
    WHERE ar.user_id IS NOT NULL AND ar.anime_id IS NOT NULL AND ar.rating IS NOT NULL
    ON CONFLICT (user_id, media_type, media_id) DO NOTHING;

    -- Backfill rollup stats for migrated anime IDs
    PERFORM public.refresh_media_rating_stats(sub.media_type, sub.media_id)
    FROM (SELECT DISTINCT media_type, media_id FROM public.media_ratings) sub;
  END IF;
END $$;

-- 6. Fast Single Round-Trip Read RPC
CREATE OR REPLACE FUNCTION public.get_media_rating_summary(
  p_media_type TEXT,
  p_media_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stats RECORD;
  v_user_score INTEGER := NULL;
BEGIN
  SELECT vote_count, avg_score, bayesian_score, dist
  INTO v_stats
  FROM public.media_rating_stats
  WHERE media_type = p_media_type AND media_id = p_media_id;

  IF auth.uid() IS NOT NULL THEN
    SELECT score::INTEGER
    INTO v_user_score
    FROM public.media_ratings
    WHERE user_id = auth.uid()
      AND media_type = p_media_type
      AND media_id = p_media_id;
  END IF;

  RETURN jsonb_build_object(
    'mediaType', p_media_type,
    'mediaId', p_media_id,
    'voteCount', COALESCE(v_stats.vote_count, 0),
    'avgScore', COALESCE(v_stats.avg_score, 0),
    'bayesianScore', COALESCE(v_stats.bayesian_score, 0),
    'dist', COALESCE(v_stats.dist, '{}'::jsonb),
    'userScore', v_user_score
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_media_rating_summary(TEXT, TEXT) TO anon, authenticated;
