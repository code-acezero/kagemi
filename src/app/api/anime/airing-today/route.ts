import { NextRequest, NextResponse } from 'next/server';
import { AniListService } from '@/lib/anilist';
import { getHindiReleasingToday } from '@/lib/blakite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let lastMatchRun = 0;
const FAST_MATCH_THROTTLE = 3 * 60 * 1000; // Run at most once every 3 minutes on feed activity

function normalizeScore(raw: any): number | undefined {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n > 10 ? Number((n / 10).toFixed(1)) : Number(n.toFixed(1));
}

function dedupeByShow(list: any[]): any[] {
  const seen = new Map<string, any>();
  for (const it of list) {
    if (!it) continue;
    const baseName = String(it.name || it.title || it.id || '')
      .toLowerCase()
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const audioBucket = it.isHindi ? 'hi' : it.isDub || it.isEnglish ? 'dub' : 'sub';
    const key = `${baseName || it.id}:${audioBucket}`;
    const prev = seen.get(key);
    if (!prev || Number(it.episode || 0) > Number(prev.episode || 0)) {
      seen.set(key, {
        ...it,
        score: normalizeScore(it.score ?? it.averageScore),
        isEnglish: Boolean(it.isEnglish || it.isDub),
      });
    }
  }
  return Array.from(seen.values());
}

const ANILIST_URL = 'https://graphql.anilist.co';

async function fetchAniListDaySchedule(dayOffset: number, perPage: number, audio: string): Promise<any[]> {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset + 1, 0, 0, 0);
  const startSec = Math.floor(start.getTime() / 1000);
  const endSec = Math.floor(end.getTime() / 1000);

    const query = `
    query ($start: Int, $end: Int, $perPage: Int) {
      Page(page: 1, perPage: $perPage) {
        airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: [TIME]) {
          episode
          airingAt
          media {
            id
            type
            isAdult
            format
            countryOfOrigin
            averageScore
            title { english romaji }
            coverImage { large extraLarge }
            status
          }
        }
      }
    }
  `;

  try {
    const res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query,
        variables: { start: startSec, end: endSec, perPage: Math.min(50, Math.max(24, perPage * 2)) },
      }),
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = await res.json();
    const rows: any[] = json?.data?.Page?.airingSchedules || [];
    const mapped = rows
      .filter((r) => r?.media && r.media.type === 'ANIME' && !r.media.isAdult)
      .map((r) => {
        const m = r.media;
        const name = m.title?.english || m.title?.romaji || 'Untitled';
        const isDonghua = m.countryOfOrigin === 'CN';
        return {
          id: String(m.id),
          title: name,
          name,
          poster: m.coverImage?.extraLarge || m.coverImage?.large || '',
          image: m.coverImage?.extraLarge || m.coverImage?.large || '',
          episode: r.episode,
          score: normalizeScore(m.averageScore),
          type: isDonghua ? 'Donghua' : (m.format || 'TV'),
          airingAt: r.airingAt,
          isSub: true,
          isDonghua,
          isEnglish: audio === 'dub',
          isDub: audio === 'dub',
          watchUrl: isDonghua ? `/donghua-watch/${m.id}?ep=${r.episode}` : `/watch/${m.id}?ep=${r.episode}`,
        };
      });
    return dedupeByShow(mapped).slice(0, perPage);
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get('page') || '1', 10);
    const perPage = parseInt(searchParams.get('perPage') || '24', 10);
    const releasedOnly = searchParams.get('releasedOnly') !== 'false';
    const audio = (searchParams.get('audio') || 'all').toLowerCase(); // 'all' | 'sub' | 'dub' | 'hi'
    const dayOffsetRaw = parseInt(searchParams.get('dayOffset') || '0', 10);
    const dayOffset = Number.isFinite(dayOffsetRaw) ? Math.max(-14, Math.min(14, dayOffsetRaw)) : 0;

    // Dedicated day-shift schedule query (Yesterday / Tomorrow / ±3 days)
    if (dayOffset !== 0) {
      const dayItems = await fetchAniListDaySchedule(dayOffset, perPage, audio);
      return NextResponse.json({
        ok: true,
        page: 1,
        dayOffset,
        pageInfo: { currentPage: 1, hasNextPage: false, totalPages: 1 },
        results: dayItems,
      });
    }

    // Anikoto Event Trigger: Opportunistically check for new episode alerts on feed load
    const now = Date.now();
    if (page === 1 && now - lastMatchRun > FAST_MATCH_THROTTLE) {
      lastMatchRun = now;
      import('@/lib/oracle-runner').then(m => m.checkRecentEpisodeAlerts()).catch(() => {});
    }

    if (audio === 'hi') {
      const hindiResults = dedupeByShow(await getHindiReleasingToday(perPage * 2)).slice(0, perPage);
      return NextResponse.json({
        ok: true,
        page: 1,
        pageInfo: { currentPage: 1, hasNextPage: false, totalPages: 1 },
        results: hindiResults
      });
    }

    if (audio === 'dub') {
      const dubResults = await AniListService.getEnglishDubbed(page, perPage);
      const cleanDubs = dedupeByShow(
        dubResults.map((it: any) => ({ ...it, isDub: true, isEnglish: true }))
      ).slice(0, perPage);
      return NextResponse.json({
        ok: true,
        page,
        pageInfo: { currentPage: page, hasNextPage: dubResults.length === perPage, totalPages: 1 },
        results: cleanDubs
      });
    }

    const data: any = await AniListService.getAiringToday(page, perPage, releasedOnly);
    let rawSub = Array.isArray(data) ? data : (data?.items || []);

    // Fallback: if strict releasedOnly window returned empty (e.g. timezone/gap), include today's full schedule
    if (rawSub.length === 0 && releasedOnly) {
      const fullDay: any = await AniListService.getAiringToday(page, perPage, false);
      rawSub = Array.isArray(fullDay) ? fullDay : (fullDay?.items || []);
    }

    let items = dedupeByShow(
      rawSub.map((it: any) => ({ ...it, isSub: true }))
    );

    if (audio === 'all' && page === 1) {
      try {
        const [hindiRaw, donghuaRaw] = await Promise.all([
          getHindiReleasingToday(36).catch(() => []),
          fetchAniListDaySchedule(0, 12, 'sub').then((rows) => rows.filter((x) => x.isDonghua)).catch(() => []),
        ]);
        const hindiToday = dedupeByShow(hindiRaw).slice(0, 6);
        const donghuaToday = dedupeByShow(donghuaRaw).slice(0, 6);

        // Interleave Anime + Donghua + Hindi cleanly into one unified feed
        const combined = [];
        const maxLen = Math.max(items.length, donghuaToday.length, hindiToday.length);
        for (let i = 0; i < maxLen; i++) {
          if (i < items.length) combined.push(items[i]);
          if (i < donghuaToday.length) combined.push(donghuaToday[i]);
          if (i < hindiToday.length) combined.push(hindiToday[i]);
        }
        items = dedupeByShow(combined).slice(0, perPage);
      } catch (hErr) {
        console.warn('[AiringToday] Unified merge fallback:', hErr);
      }
    }

    return NextResponse.json({
      ok: true,
      page,
      pageInfo: data?.pageInfo || { currentPage: page, hasNextPage: items.length === perPage, totalPages: 1 },
      results: items
    });
  } catch (err: any) {
    console.error('Error in /api/anime/airing-today:', err);
    return NextResponse.json({ ok: false, results: [], error: err.message }, { status: 500 });
  }
}

