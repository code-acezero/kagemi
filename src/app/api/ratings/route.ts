import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  RatingMediaType,
  resolveDisplayScore,
  buildEmptySummary,
} from '@/lib/ratingsEngine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_TYPES = new Set<RatingMediaType>([
  'anime',
  'manga',
  'novel',
  'movie',
  'drama',
  'donghua',
  'series',
  'shorts',
]);

function getServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawType = (searchParams.get('mediaType') || 'anime').toLowerCase() as RatingMediaType;
  const mediaType: RatingMediaType = VALID_TYPES.has(rawType) ? rawType : 'anime';
  const mediaId = (searchParams.get('mediaId') || '').trim();
  const external = searchParams.get('externalScore');

  if (!mediaId) {
    return NextResponse.json({ ok: false, error: 'mediaId is required' }, { status: 400 });
  }

  const supabase = getServerSupabase();
  if (!supabase) {
    return NextResponse.json({
      ok: true,
      summary: buildEmptySummary(mediaType, mediaId, external),
    });
  }

  try {
    const { data: statsRow, error } = await supabase
      .from('media_rating_stats')
      .select('vote_count, avg_score, bayesian_score, dist')
      .eq('media_type', mediaType)
      .eq('media_id', mediaId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({
        ok: true,
        summary: buildEmptySummary(mediaType, mediaId, external),
        migrationPending: true,
      });
    }

    const voteCount = Number(statsRow?.vote_count || 0);
    const avgScore = Number(statsRow?.avg_score || 0);
    const bayesianScore = Number(statsRow?.bayesian_score || 0);
    const resolved = resolveDisplayScore(avgScore, voteCount, external);

    return NextResponse.json({
      ok: true,
      summary: {
        mediaType,
        mediaId,
        voteCount,
        avgScore,
        bayesianScore,
        displayScore: resolved.score,
        dist: statsRow?.dist || {},
        userScore: null,
        source: resolved.source,
      },
    });
  } catch {
    return NextResponse.json({
      ok: true,
      summary: buildEmptySummary(mediaType, mediaId, external),
    });
  }
}
