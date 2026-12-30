import { supabase } from '@/lib/supabase';

export type RatingMediaType =
  | 'anime'
  | 'manga'
  | 'novel'
  | 'movie'
  | 'drama'
  | 'donghua'
  | 'series'
  | 'shorts';

export interface MediaRatingSummary {
  mediaType: RatingMediaType;
  mediaId: string;
  voteCount: number;
  avgScore: number;
  bayesianScore: number;
  displayScore: number;
  dist: Record<string, number>;
  userScore: number | null;
  source: 'community' | 'blended' | 'external' | 'none';
}

export const PRIOR_MEAN = 7.2;
export const PRIOR_WEIGHT = 5;

export const SCORE_LABELS: Record<number, string> = {
  1: 'Appalling',
  2: 'Horrible',
  3: 'Very bad',
  4: 'Bad',
  5: 'Average',
  6: 'Fine',
  7: 'Good',
  8: 'Great',
  9: 'Amazing',
  10: 'Masterpiece',
};

export function normalizeExternalScore(raw?: string | number | null): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const parsed = typeof raw === 'number' ? raw : parseFloat(String(raw).replace('/10', '').trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  if (parsed > 10) return Math.min(10, Number((parsed / 10).toFixed(2)));
  return Math.min(10, Number(parsed.toFixed(2)));
}

/**
 * Bayesian Weighted Rating (IMDb / MAL formula)
 * WR = (v / (v + m)) * R + (m / (v + m)) * C
 */
export function computeBayesianScore(
  avgScore: number,
  voteCount: number,
  priorMean = PRIOR_MEAN,
  priorWeight = PRIOR_WEIGHT
): number {
  if (voteCount <= 0 || avgScore <= 0) return 0;
  const wr =
    (voteCount / (voteCount + priorWeight)) * avgScore +
    (priorWeight / (voteCount + priorWeight)) * priorMean;
  return Number(wr.toFixed(2));
}

/**
 * Smoothly blends community ratings with external source score when sample size is small.
 */
export function resolveDisplayScore(
  communityAvg: number,
  voteCount: number,
  externalScore?: string | number | null
): { score: number; source: MediaRatingSummary['source'] } {
  const ext = normalizeExternalScore(externalScore);
  if (voteCount <= 0) {
    return ext > 0 ? { score: ext, source: 'external' } : { score: 0, source: 'none' };
  }
  if (ext > 0 && voteCount < 10) {
    const blended = computeBayesianScore(communityAvg, voteCount, ext, PRIOR_WEIGHT);
    return { score: blended, source: 'blended' };
  }
  return {
    score: computeBayesianScore(communityAvg, voteCount, ext > 0 ? ext : PRIOR_MEAN, PRIOR_WEIGHT),
    source: 'community',
  };
}

export function buildEmptySummary(
  mediaType: RatingMediaType,
  mediaId: string,
  externalScore?: string | number | null
): MediaRatingSummary {
  const resolved = resolveDisplayScore(0, 0, externalScore);
  return {
    mediaType,
    mediaId,
    voteCount: 0,
    avgScore: 0,
    bayesianScore: 0,
    displayScore: resolved.score,
    dist: {},
    userScore: null,
    source: resolved.source,
  };
}

export async function fetchMediaRatingSummary(
  mediaType: RatingMediaType,
  mediaId: string,
  externalScore?: string | number | null
): Promise<MediaRatingSummary> {
  if (!mediaId) return buildEmptySummary(mediaType, mediaId, externalScore);

  try {
    if (supabase) {
      const { data, error } = await (supabase as any).rpc('get_media_rating_summary', {
        p_media_type: mediaType,
        p_media_id: mediaId,
      });

      if (!error && data) {
        const voteCount = Number(data.voteCount || 0);
        const avgScore = Number(data.avgScore || 0);
        const bayesianScore = Number(data.bayesianScore || 0);
        const resolved = resolveDisplayScore(avgScore, voteCount, externalScore);

        return {
          mediaType,
          mediaId,
          voteCount,
          avgScore,
          bayesianScore,
          displayScore: resolved.score,
          dist: (data.dist && typeof data.dist === 'object' ? data.dist : {}) as Record<
            string,
            number
          >,
          userScore:
            typeof data.userScore === 'number' && data.userScore >= 1
              ? data.userScore
              : null,
          source: resolved.source,
        };
      }

      // Graceful fallback directly to table reads (or legacy anime_ratings if migration pending)
      const { data: statsRow, error: statsErr } = await (supabase as any)
        .from('media_rating_stats')
        .select('vote_count, avg_score, bayesian_score, dist')
        .eq('media_type', mediaType)
        .eq('media_id', mediaId)
        .maybeSingle();

      if (!statsErr) {
        const voteCount = Number(statsRow?.vote_count || 0);
        const avgScore = Number(statsRow?.avg_score || 0);
        const bayesianScore = Number(statsRow?.bayesian_score || 0);
        let userScore: number | null = null;

        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const { data: ownRow } = await (supabase as any)
            .from('media_ratings')
            .select('score')
            .eq('user_id', user.id)
            .eq('media_type', mediaType)
            .eq('media_id', mediaId)
            .maybeSingle();
          if (ownRow?.score) userScore = Number(ownRow.score);
        }

        const resolved = resolveDisplayScore(avgScore, voteCount, externalScore);
        return {
          mediaType,
          mediaId,
          voteCount,
          avgScore,
          bayesianScore,
          displayScore: resolved.score,
          dist: statsRow?.dist || {},
          userScore,
          source: resolved.source,
        };
      }
    }
  } catch {}

  return buildEmptySummary(mediaType, mediaId, externalScore);
}

export async function submitMediaRating(params: {
  userId: string;
  mediaType: RatingMediaType;
  mediaId: string;
  score: number;
  title?: string;
  poster?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanScore = Math.max(1, Math.min(10, Math.round(params.score)));
  if (!supabase) return { ok: false, error: 'Database unavailable' };

  const { error } = await (supabase as any).from('media_ratings').upsert(
    {
      user_id: params.userId,
      media_type: params.mediaType,
      media_id: params.mediaId,
      score: cleanScore,
      media_title: params.title || null,
      media_poster: params.poster || null,
    },
    { onConflict: 'user_id,media_type,media_id' }
  );

  if (error) {
    // Graceful legacy fallback for anime_ratings (scales 1-10 -> 1-5)
    if (params.mediaType === 'anime') {
      const { error: legacyErr } = await (supabase as any).from('anime_ratings').upsert(
        {
          user_id: params.userId,
          anime_id: params.mediaId,
          rating: Math.max(1, Math.min(5, Math.round(cleanScore / 2))),
        },
        { onConflict: 'user_id,anime_id' }
      );
      if (!legacyErr) return { ok: true };
    }
    return { ok: false, error: error.message || 'Could not save rating' };
  }

  return { ok: true };
}

export async function removeMediaRating(params: {
  userId: string;
  mediaType: RatingMediaType;
  mediaId: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Database unavailable' };

  const { error } = await (supabase as any)
    .from('media_ratings')
    .delete()
    .eq('user_id', params.userId)
    .eq('media_type', params.mediaType)
    .eq('media_id', params.mediaId);

  if (error) return { ok: false, error: error.message || 'Could not remove rating' };
  return { ok: true };
}
