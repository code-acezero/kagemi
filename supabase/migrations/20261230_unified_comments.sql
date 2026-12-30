-- ==============================================================================
-- Kagemi Unified Comments View & Policy Fix
-- Version: 20261230_unified_comments
-- Safe & Idempotent: keeps both backing tables intact while unifying reads.
-- ==============================================================================

BEGIN;

-- 1. Fix missing UPDATE RLS policy on social_comments
DROP POLICY IF EXISTS "Users can update own comments" ON public.social_comments;
CREATE POLICY "Users can update own comments"
  ON public.social_comments FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. Unified Comments View across Media (`comments`) & Social (`social_comments`)
CREATE OR REPLACE VIEW public.v_unified_comments AS
SELECT
  c.id,
  'media'::TEXT AS source_type,
  c.episode_id AS target_id,
  c.media_type,
  c.user_id,
  c.parent_id,
  c.content,
  COALESCE((
    SELECT COUNT(*)::INT FROM public.comment_reactions cr WHERE cr.comment_id = c.id
  ), 0) AS likes_count,
  COALESCE(c.is_spoiler, FALSE) AS is_spoiler,
  COALESCE(c.is_edited, FALSE) AS is_edited,
  c.created_at,
  c.updated_at
FROM public.comments c
UNION ALL
SELECT
  sc.id,
  'social'::TEXT AS source_type,
  sc.post_id::TEXT AS target_id,
  'social'::TEXT AS media_type,
  sc.user_id,
  sc.parent_id,
  sc.content,
  COALESCE(sc.likes_count, 0) AS likes_count,
  FALSE AS is_spoiler,
  FALSE AS is_edited,
  sc.created_at,
  sc.updated_at
FROM public.social_comments sc;

COMMENT ON VIEW public.v_unified_comments IS
  '[Unified Comments] Single read interface combining media/news comments and OtakuVerse social_comments.';

INSERT INTO public._schema_migrations (version, executed_at)
VALUES ('20261230_unified_comments', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
