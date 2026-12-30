import { NextRequest, NextResponse } from 'next/server';
import type { ExploreItem, ExploreResponse } from '@/lib/exploreEngine';
import { getHindiReleasingToday } from '@/lib/blakite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ANILIST_URL = 'https://graphql.anilist.co';
const CACHE_TTL_MS = 2 * 60 * 1000;
const LOOKBACK_DAYS = 14;

const cache = new Map<string, { data: ExploreResponse; expiry: number }>();

function normalizeScore(raw: any): number | undefined {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n > 10 ? Number((n / 10).toFixed(1)) : Number(n.toFixed(1));
}

function normalizeTitleKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\s*\((?:hindi\s*dub(?:bed)?|eng(?:lish)?\s*dub(?:bed)?|dual\s*audio|s\d+)\)\s*/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function toMs(raw: any): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 1e12 ? n : n * 1000;
}

function appendEpisode(href: string, ep?: number): string {
  if (!href) return href;
  if (!ep || ep <= 0 || /[?&]ep=/.test(href)) return href;
  return `${href}${href.includes('?') ? '&' : '?'}ep=${ep}`;
}

async function fetchAniListRecentlyAired(page: number, perPage: number): Promise<ExploreItem[]> {
  const nowSec = Math.floor(Date.now() / 1000);
  const minSec = nowSec - LOOKBACK_DAYS * 86_400;

  const query = `
    query ($page: Int, $perPage: Int, $minSec: Int, $maxSec: Int) {
      Page(page: $page, perPage: $perPage) {
        airingSchedules(
          airingAt_greater: $minSec
          airingAt_lesser: $maxSec
          sort: [TIME_DESC]
        ) {
          episode
          airingAt
          media {
            id
            type
            isAdult
            format
            countryOfOrigin
            status
            episodes
            averageScore
            popularity
            seasonYear
            genres
            title { english romaji }
            coverImage { large extraLarge }
            bannerImage
            description(asHtml: false)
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
        variables: {
          page,
          perPage: Math.min(50, Math.max(30, perPage * 2)),
          minSec,
          maxSec: nowSec + 60, // Strictly released episodes only (no unreleased future drops)
        },
      }),
      cache: 'no-store',
    });

    if (!res.ok) return [];
    const json = await res.json();
    const rows: any[] = json?.data?.Page?.airingSchedules || [];

    const items: ExploreItem[] = [];
    for (const r of rows) {
      const m = r?.media;
      if (!m || m.type !== 'ANIME' || m.isAdult) continue;
      if (!r.episode || Number(r.episode) <= 0) continue;

      const airingMs = toMs(r.airingAt);
      if (airingMs <= 0 || airingMs > Date.now() + 60_000) continue;

      const isDonghua = m.countryOfOrigin === 'CN';
      const realm: ExploreItem['realm'] = isDonghua ? 'donghua' : 'anime';
      const title = m.title?.english || m.title?.romaji || 'Untitled';
      const poster = m.coverImage?.extraLarge || m.coverImage?.large || '';
      if (!poster) continue;

      const ep = Number(r.episode);
      const baseHref = isDonghua ? `/donghua-watch/${m.id}` : `/watch/${m.id}`;

      items.push({
        id: String(m.id),
        key: `${realm}:${m.id}`,
        realm,
        title,
        poster,
        backdrop: m.bannerImage || undefined,
        overview: typeof m.description === 'string'
          ? m.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
          : undefined,
        href: appendEpisode(baseHref, ep),
        format: isDonghua ? 'Donghua' : (m.format || 'TV'),
        status: m.status || 'RELEASING',
        year: m.seasonYear || undefined,
        score: normalizeScore(m.averageScore),
        popularity: Number(m.popularity || 0),
        genres: Array.isArray(m.genres) ? m.genres.slice(0, 4) : [],
        episodeCount: ep,
        subCount: ep,
        totalEpisodes: Number(m.episodes || 0) || undefined,
        country: m.countryOfOrigin || undefined,
        updatedAt: airingMs,
      });
    }

    return items;
  } catch {
    return [];
  }
}

async function fetchHindiRecentlyUpdated(limit: number): Promise<ExploreItem[]> {
  try {
    const raw = await getHindiReleasingToday(Math.max(24, limit * 2));
    const cutoffMs = Date.now() - LOOKBACK_DAYS * 86_400_000;

    return (raw || [])
      .filter((it: any) => Boolean(it && (it.poster || it.image) && Number(it.episode || 0) > 0))
      .map((it: any): ExploreItem => {
        const ep = Number(it.episode || 1);
        const updatedMs = toMs(it.airingAt || it.updatedAt);
        const title = String(it.name || it.title || 'Untitled').trim();
        const href = appendEpisode(
          String(it.watchUrl || `/watch/${it.id}?audio=hi&type=dub`),
          ep
        );
        return {
          id: String(it.id),
          key: `hindi:${it.id}`,
          realm: 'hindi',
          title,
          poster: String(it.poster || it.image),
          href,
          format: it.type || 'Series',
          status: 'RELEASING',
          score: normalizeScore(it.score),
          genres: [],
          episodeCount: ep,
          dubCount: ep,
          isHindi: true,
          updatedAt: updatedMs >= cutoffMs ? updatedMs : Date.now() - 3600_000,
        };
      });
  } catch {
    return [];
  }
}

function dedupeAndSortNewest(items: ExploreItem[]): ExploreItem[] {
  const bestByShow = new Map<string, ExploreItem>();

  for (const it of items) {
    const tk = `${it.realm}:${normalizeTitleKey(it.title) || it.id}`;
    const prev = bestByShow.get(tk);
    if (!prev) {
      bestByShow.set(tk, it);
      continue;
    }
    const prevTs = prev.updatedAt || 0;
    const nextTs = it.updatedAt || 0;
    const prevEp = prev.episodeCount || 0;
    const nextEp = it.episodeCount || 0;

    // Always retain the most recently aired / highest episode for each show
    if (nextTs > prevTs || (nextTs === prevTs && nextEp > prevEp)) {
      bestByShow.set(tk, it);
    }
  }

  return Array.from(bestByShow.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const { searchParams } = new URL(req.url);
  const realm = (searchParams.get('realm') || 'all').toLowerCase(); // 'all' | 'anime' | 'donghua' | 'hindi'
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const perPage = Math.max(6, Math.min(36, parseInt(searchParams.get('perPage') || '18', 10) || 18));

  const cacheKey = `${realm}:${page}:${perPage}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() < hit.expiry) {
    return NextResponse.json(
      { ...hit.data, cached: true },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=180' } }
    );
  }

  const [anilistItems, hindiItems] = await Promise.all([
    realm === 'hindi' ? Promise.resolve([]) : fetchAniListRecentlyAired(page, perPage),
    realm === 'all' || realm === 'hindi' ? fetchHindiRecentlyUpdated(perPage) : Promise.resolve([]),
  ]);

  let filtered: ExploreItem[];
  if (realm === 'anime') {
    filtered = anilistItems.filter((it) => it.realm === 'anime');
  } else if (realm === 'donghua') {
    filtered = anilistItems.filter((it) => it.realm === 'donghua');
  } else if (realm === 'hindi') {
    filtered = hindiItems;
  } else {
    // Unified Anime + Donghua + Hindi sorted strictly by newest real episode drop
    filtered = [...anilistItems, ...(page === 1 ? hindiItems : [])];
  }

  const sorted = dedupeAndSortNewest(filtered);
  const slice = sorted.slice(0, perPage);

  const payload: ExploreResponse = {
    ok: true,
    realm: (realm === 'donghua' || realm === 'hindi' || realm === 'anime' ? realm : 'all') as ExploreResponse['realm'],
    sort: 'newest',
    page,
    hasNextPage: realm === 'hindi' ? false : anilistItems.length >= 24,
    totalEstimated: sorted.length,
    items: slice,
    hotSignals: [],
    sourcesActive: [
      ...(realm !== 'hindi' && anilistItems.length > 0 ? ['anilist-airing-schedules'] : []),
      ...(hindiItems.length > 0 ? ['blakite-hindi'] : []),
    ],
    sourcesDegraded: [],
    latencyMs: Date.now() - startedAt,
    updatedAt: new Date().toISOString(),
  };

  cache.set(cacheKey, { data: payload, expiry: Date.now() + CACHE_TTL_MS });

  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=180' },
  });
}
