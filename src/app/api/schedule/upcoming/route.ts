import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ANILIST_URL = 'https://graphql.anilist.co';
const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_KEY = process.env.TMDB_API_KEY || '1cf50e6248dc270629e802686245c2c8';
const TMDB_POSTER = 'https://image.tmdb.org/t/p/w500';
const CACHE_TTL_MS = 5 * 60 * 1000;

interface UpcomingItem {
  id: string;
  key: string;
  realm: 'anime' | 'donghua' | 'cinema';
  title: string;
  poster: string;
  href: string;
  type: string;
  releaseDate?: string;
  sortDate?: number;
  popularity?: number;
}

const cache = new Map<string, { data: any; expiry: number }>();

function formatFuzzyDate(d?: { year?: number; month?: number; day?: number }): { label?: string; ts: number } {
  if (!d?.year) return { label: undefined, ts: Number.MAX_SAFE_INTEGER };
  const month = d.month ? String(d.month).padStart(2, '0') : '01';
  const day = d.day ? String(d.day).padStart(2, '0') : '01';
  const dateObj = new Date(`${d.year}-${month}-${day}T00:00:00Z`);
  if (!Number.isFinite(dateObj.getTime())) return { label: String(d.year), ts: Number.MAX_SAFE_INTEGER };
  if (d.month && d.day) {
    return {
      label: dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
      ts: dateObj.getTime(),
    };
  }
  if (d.month) {
    return {
      label: dateObj.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
      ts: dateObj.getTime(),
    };
  }
  return { label: String(d.year), ts: dateObj.getTime() };
}

function normalizeKey(raw: string): string {
  return (raw || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

async function fetchAniListUpcoming(page: number, country?: string): Promise<UpcomingItem[]> {
  const countryFilter = country ? `, countryOfOrigin: ${country}` : '';
  const query = `
    query ($page: Int) {
      Page(page: $page, perPage: 18) {
        media(type: ANIME, status: NOT_YET_RELEASED, isAdult: false${countryFilter}, sort: [POPULARITY_DESC]) {
          id
          format
          countryOfOrigin
          popularity
          title { english romaji }
          coverImage { extraLarge large }
          startDate { year month day }
        }
      }
    }
  `;
  try {
    const res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables: { page } }),
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = await res.json();
    const list: any[] = json?.data?.Page?.media || [];
    return list
      .filter((m) => Boolean(m?.coverImage?.extraLarge || m?.coverImage?.large))
      .map((m): UpcomingItem => {
        const isDonghua = m.countryOfOrigin === 'CN';
        const { label, ts } = formatFuzzyDate(m.startDate);
        return {
          id: String(m.id),
          key: `${isDonghua ? 'donghua' : 'anime'}:${m.id}`,
          realm: isDonghua ? 'donghua' : 'anime',
          title: m.title?.english || m.title?.romaji || 'Untitled',
          poster: m.coverImage?.extraLarge || m.coverImage?.large,
          href: isDonghua ? `/donghua-watch/${m.id}` : `/watch/${m.id}`,
          type: isDonghua ? 'Donghua' : (m.format || 'TV'),
          releaseDate: label,
          sortDate: ts,
          popularity: Number(m.popularity || 0),
        };
      });
  } catch {
    return [];
  }
}

async function fetchTmdbUpcomingMovies(page: number): Promise<UpcomingItem[]> {
  const todayStr = new Date().toISOString().slice(0, 10);
  try {
    const url = `${TMDB_BASE}/discover/movie?api_key=${TMDB_KEY}&language=en-US&sort_by=popularity.desc&primary_release_date.gte=${todayStr}&include_adult=false&page=${page}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return [];
    const json = await res.json();
    const rows: any[] = json?.results || [];
    return rows
      .filter((m) => Boolean(m?.poster_path))
      .map((m): UpcomingItem => {
        const ts = m.release_date ? new Date(`${m.release_date}T00:00:00Z`).getTime() : Number.MAX_SAFE_INTEGER;
        const label = m.release_date
          ? new Date(`${m.release_date}T00:00:00Z`).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              timeZone: 'UTC',
            })
          : undefined;
        return {
          id: String(m.id),
          key: `cinema:${m.id}`,
          realm: 'cinema',
          title: m.title || m.original_title || 'Untitled',
          poster: `${TMDB_POSTER}${m.poster_path}`,
          href: `/movies-watch/${m.id}`,
          type: 'Movie',
          releaseDate: label,
          sortDate: ts,
          popularity: Number(m.popularity || 0) * 100,
        };
      });
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Math.min(10, parseInt(searchParams.get('page') || '1', 10) || 1));
  const perPage = Math.max(6, Math.min(36, parseInt(searchParams.get('perPage') || '18', 10) || 18));

  const cacheKey = `${page}:${perPage}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() < hit.expiry) {
    return NextResponse.json(hit.data, {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
    });
  }

  const [animeRaw, donghuaRaw, movies] = await Promise.all([
    fetchAniListUpcoming(page),
    fetchAniListUpcoming(page, 'CN'),
    fetchTmdbUpcomingMovies(page),
  ]);

  const animeBucket = animeRaw.filter((x) => x.realm === 'anime');
  const donghuaBucket = donghuaRaw.filter((x) => x.realm === 'donghua');

  // Interleave Anime + Movies + Donghua cleanly & deduplicate
  const seen = new Set<string>();
  const combined: UpcomingItem[] = [];
  const maxLen = Math.max(animeBucket.length, donghuaBucket.length, movies.length);

  for (let i = 0; i < maxLen; i++) {
    for (const bucket of [animeBucket, movies, donghuaBucket]) {
      const it = bucket[i];
      if (!it) continue;
      const tk = `${it.realm}:${normalizeKey(it.title)}`;
      if (seen.has(tk)) continue;
      seen.add(tk);
      combined.push(it);
    }
  }

  const payload = {
    ok: true,
    page,
    perPage,
    totalPages: 10,
    items: combined.slice(0, perPage),
    sourcesActive: [
      ...(animeBucket.length > 0 ? ['anilist-anime'] : []),
      ...(donghuaBucket.length > 0 ? ['anilist-donghua'] : []),
      ...(movies.length > 0 ? ['tmdb-movies'] : []),
    ],
    updatedAt: new Date().toISOString(),
  };

  cache.set(cacheKey, { data: payload, expiry: Date.now() + CACHE_TTL_MS });
  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
  });
}
