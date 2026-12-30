import { NextRequest, NextResponse } from 'next/server';
import {
  ExploreItem,
  ExploreRealm,
  ExploreResponse,
  ExploreSort,
  ExploreTasteProfile,
  EMPTY_TASTE,
  normalizeRealm,
  normalizeSort,
  rankExploreItems,
} from '@/lib/exploreEngine';
import {
  getCachedAniList,
  setCachedAniList,
  isAniListRateLimited,
  setAniListRateLimit,
} from '@/lib/anilistDiskCache';
import { resilientDispatcher } from '@/app/api/proxy/fetchWithCustomReferer';
import { getBlakitePopular, searchBlakite, filterBlakite, fetchBlakiteDatabase, normalizeBlakiteTitle } from '@/lib/blakite';
import { getShortDramaFeed, searchAllShorts } from '@/lib/shorts';
import { getChitroboxTrending } from '@/lib/kagemiApi';
import { slugifyTitle } from '@/lib/utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 25;

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_KEY = process.env.TMDB_API_KEY || '1cf50e6248dc270629e802686245c2c8';
const TMDB_POSTER = 'https://image.tmdb.org/t/p/w500';
const TMDB_BACKDROP = 'https://image.tmdb.org/t/p/w1280';
const MANGADEX_BASE = 'https://api.mangadex.org';

// Fast in-memory response cache for /api/explore
const exploreCache = new Map<string, { data: ExploreResponse; expiry: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE = 200;

// 24-hour cache for official metadata (TMDB age cert + TV episode counts, Jikan/MAL ratings)
const certCache = new Map<string, { value: string | null; episodes?: number | null; expiry: number }>();
const CERT_TTL_MS = 24 * 60 * 60 * 1000;

function getCertCached(key: string): { value: string | null; episodes?: number | null } | undefined {
  const entry = certCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiry) {
    certCache.delete(key);
    return undefined;
  }
  return { value: entry.value, episodes: entry.episodes };
}

function setCertCached(key: string, value: string | null, episodes?: number | null) {
  if (certCache.size >= 2500) {
    const oldest = certCache.keys().next().value;
    if (oldest) certCache.delete(oldest);
  }
  certCache.set(key, { value, episodes, expiry: Date.now() + CERT_TTL_MS });
}

function normalizeMalRating(raw?: string | null): string | null {
  if (!raw) return null;
  const s = raw.toUpperCase().trim();
  if (s.startsWith('RX')) return '18+';
  if (s.startsWith('R+')) return '18+';
  if (s.startsWith('R -') || s.startsWith('R-17') || s === 'R') return '17+';
  if (s.startsWith('PG-13')) return 'PG-13';
  if (s.startsWith('PG')) return 'PG';
  if (s.startsWith('G')) return 'G';
  return null;
}

function normalizeTmdbCert(raw?: string | null): string | null {
  if (!raw) return null;
  const s = raw.toUpperCase().trim();
  if (!s || s === 'NR' || s === 'UNRATED' || s === 'N/A') return null;
  if (['G', 'PG', 'PG-13', 'R', 'NC-17', 'TV-G', 'TV-Y', 'TV-Y7', 'TV-PG', 'TV-14', 'TV-MA'].includes(s)) {
    return s;
  }
  if (s === '18' || s === '18+') return '18+';
  if (s === '16' || s === '16+') return '16+';
  if (s === '15' || s === '15+') return '15+';
  if (s === '13' || s === '13+' || s === '12' || s === '12+') return 'PG-13';
  return s.length <= 6 ? s : null;
}

async function fetchMalCertification(idMal: number): Promise<string | null> {
  const ck = `mal:${idMal}`;
  const hit = getCertCached(ck);
  if (hit !== undefined) return hit.value;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1600);
  try {
    const res = await fetch(`https://api.jikan.moe/v4/anime/${idMal}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Kagemi/4.0' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    const norm = normalizeMalRating(json?.data?.rating);
    setCertCached(ck, norm);
    return norm;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTmdbMeta(
  id: string,
  isMovie: boolean
): Promise<{ cert: string | null; episodes: number | null }> {
  const ck = `tmdb:${isMovie ? 'm' : 'tv'}:${id}`;
  const hit = getCertCached(ck);
  if (hit !== undefined) return { cert: hit.value, episodes: hit.episodes ?? null };

  try {
    const path = isMovie
      ? `/movie/${id}/release_dates`
      : `/tv/${id}`;
    const data = await fetchTmdbJson(
      path,
      isMovie ? {} : { append_to_response: 'content_ratings' }
    );
    const results: any[] = isMovie
      ? (Array.isArray(data?.results) ? data.results : [])
      : (Array.isArray(data?.content_ratings?.results) ? data.content_ratings.results : []);
    let raw: string | null = null;

    if (isMovie) {
      const us = results.find((r) => r.iso_3166_1 === 'US');
      const usCert = us?.release_dates?.find((d: any) => String(d?.certification || '').trim())?.certification;
      raw = usCert || null;
      if (!raw) {
        for (const r of results) {
          const found = r?.release_dates?.find((d: any) => String(d?.certification || '').trim())?.certification;
          if (found) { raw = found; break; }
        }
      }
    } else {
      const us = results.find((r) => r.iso_3166_1 === 'US' && String(r.rating || '').trim());
      raw = us?.rating || results.find((r) => String(r.rating || '').trim())?.rating || null;
    }

    const episodes =
      !isMovie && typeof data?.number_of_episodes === 'number' && data.number_of_episodes > 0
        ? data.number_of_episodes
        : null;
    const norm = normalizeTmdbCert(raw);
    setCertCached(ck, norm, episodes);
    return { cert: norm, episodes };
  } catch {
    return { cert: null, episodes: null };
  }
}

async function enrichOfficialAgeRatings(
  items: ExploreItem[],
  malIdByKey: Map<string, number>
): Promise<ExploreItem[]> {
  if (!items.length) return items;

  const updated = [...items];
  // Build fast 0ms in-memory Blakite dub lookup map for anime/donghua
  const dubByTitle = new Map<string, { dub: number; sub: number; total: number }>();
  try {
    const db = await fetchBlakiteDatabase();
    if (db) {
      for (const raw of Object.values(db)) {
        if (!raw?.title) continue;
        const norm = normalizeBlakiteTitle(raw.title);
        if (!norm) continue;
        let total = 0;
        if (raw.seasons) {
          for (const s of Object.values(raw.seasons)) total += s.totalEpisodes || 0;
        } else if (raw.type === 'Movie') {
          total = 1;
        }
        if (total <= 0) continue;
        const lang = (raw.language || '').toLowerCase();
        const isDub = lang.includes('dub') || raw.language === 'ORG' || raw.language === 'FanDub';
        const isSub = lang.includes('sub');
        const prev = dubByTitle.get(norm) || { dub: 0, sub: 0, total: 0 };
        dubByTitle.set(norm, {
          dub: Math.max(prev.dub, isDub ? total : 0),
          sub: Math.max(prev.sub, isSub ? total : 0),
          total: Math.max(prev.total, total),
        });
      }
    }
  } catch {
    // Non-fatal
  }

  let jikanBudget = 6;
  const tasks: Promise<void>[] = [];

  for (let i = 0; i < updated.length; i++) {
    const it = updated[i];

    // 0ms dub/sub enrichment from Blakite for anime & donghua
    if ((it.realm === 'anime' || it.realm === 'donghua') && !it.dubCount) {
      const candidates = [it.title, ...(it.altTitles || [])];
      for (const cand of candidates) {
        const hit = dubByTitle.get(normalizeBlakiteTitle(cand));
        if (hit) {
          updated[i] = {
            ...updated[i],
            dubCount: hit.dub > 0 ? hit.dub : updated[i].dubCount,
            subCount: updated[i].subCount || (hit.sub > 0 ? hit.sub : undefined),
            totalEpisodes: updated[i].totalEpisodes || (hit.total > 0 ? hit.total : undefined),
            episodeCount: updated[i].episodeCount || (hit.total > 0 ? hit.total : undefined),
          };
          break;
        }
      }
    }

    if (it.realm === 'cinema' || it.realm === 'drama') {
      const isMovie = it.format === 'MOVIE';
      if (!it.ageRating || (!isMovie && !it.totalEpisodes)) {
        tasks.push(
          fetchTmdbMeta(it.id, isMovie).then(({ cert, episodes }) => {
            updated[i] = {
              ...updated[i],
              ...(cert && !updated[i].ageRating ? { ageRating: cert } : {}),
              ...(!isMovie && episodes
                ? {
                    totalEpisodes: updated[i].totalEpisodes || episodes,
                    episodeCount: updated[i].episodeCount || episodes,
                    subCount: updated[i].subCount || episodes,
                  }
                : {}),
            };
          })
        );
      }
    } else if (!it.ageRating && (it.realm === 'anime' || it.realm === 'donghua')) {
      const idMal = malIdByKey.get(it.key);
      if (!idMal) continue;
      const cached = getCertCached(`mal:${idMal}`);
      if (cached !== undefined) {
        if (cached.value) updated[i] = { ...updated[i], ageRating: cached.value };
      } else if (jikanBudget > 0) {
        jikanBudget--;
        tasks.push(
          fetchMalCertification(idMal).then((cert) => {
            if (cert) updated[i] = { ...updated[i], ageRating: cert };
          })
        );
      }
    }
  }

  if (tasks.length > 0) {
    await withTimeout(Promise.allSettled(tasks), 2600, []);
  }
  return updated;
}

function getRespCache(key: string): ExploreResponse | null {
  const entry = exploreCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    exploreCache.delete(key);
    return null;
  }
  return entry.data;
}

function setRespCache(key: string, data: ExploreResponse) {
  if (exploreCache.size >= MAX_CACHE) {
    const oldest = exploreCache.keys().next().value;
    if (oldest) exploreCache.delete(oldest);
  }
  exploreCache.set(key, { data, expiry: Date.now() + CACHE_TTL_MS });
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

function cleanHotSignal(raw: string): string {
  return (raw || '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
}

// ── Genre & Tag Mappings ─────────────────────────────────────────────────────

const TMDB_MOVIE_GENRES: Record<string, number> = {
  action: 28,
  adventure: 12,
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 14,
  history: 36,
  horror: 27,
  music: 10402,
  mystery: 9648,
  romance: 10749,
  'sci-fi': 878,
  scifi: 878,
  thriller: 53,
  war: 10752,
};

const TMDB_TV_GENRES: Record<string, number> = {
  action: 10759,
  adventure: 10759,
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 10765,
  'sci-fi': 10765,
  scifi: 10765,
  mystery: 9648,
  romance: 10749,
  thriller: 9648,
};

const TMDB_GENRE_ID_NAME: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  53: 'Thriller',
  10752: 'War',
  10759: 'Action',
  10765: 'Fantasy',
};

const MANGADEX_GENRE_TAGS: Record<string, string> = {
  action: '391b0423-d847-456f-aff0-8b0cfc03066b',
  adventure: '87cc87cd-a395-47af-b27a-93258283bbc6',
  comedy: '4d32cc48-9f00-4cca-9b5a-a839f0764984',
  crime: '5ca48985-9a9d-4bd8-be29-80dc0303db72',
  drama: 'b9af3a63-f058-46de-a9a0-e0c13906197a',
  fantasy: 'cdc58593-87dd-415e-bbc0-2ec27bf404cc',
  historical: '33771934-028e-4cb3-8744-691e866a923e',
  horror: 'cdad7e68-1419-41dd-bdce-27753074a640',
  isekai: 'ace04997-f6bd-436e-b261-779182193d3d',
  'martial arts': '799c202e-7daa-44eb-9cf7-8a3c0441531e',
  mecha: '50880a9d-5440-4732-9afb-8f457127e836',
  mystery: 'ee968100-4191-4968-93d3-f82d72be7e46',
  psychological: '3b60b75c-a2d7-4860-ab56-05f391bb889c',
  romance: '423e2eae-a7a2-4a8b-ac03-a8351462d71d',
  'sci-fi': '256c8bd9-4904-4360-bf4f-508a76d67183',
  'slice of life': 'e5301a23-ebd9-49dd-a0cb-2add944c7fe9',
  sports: '69964a64-2f90-4d33-beeb-f3ed2875eb4c',
  supernatural: 'eabc5b4c-6aff-42f3-b657-3e90cbd00b75',
  thriller: '07251805-a27e-4d59-b488-f0bfbec15168',
  webtoon: 'e197df38-d0e7-43b5-9b09-2842d0c326dd',
};

const COUNTRY_NAME_TO_LANG: Record<string, string> = {
  korean: 'ko',
  kr: 'ko',
  korea: 'ko',
  chinese: 'zh',
  cn: 'zh',
  china: 'zh',
  japanese: 'ja',
  jp: 'ja',
  japan: 'ja',
  thai: 'th',
  th: 'th',
  thailand: 'th',
  turkish: 'tr',
  tr: 'tr',
  turkey: 'tr',
};

// ── 1. AniList Fetcher (Anime + Donghua) ─────────────────────────────────────

const ANILIST_FIELDS = `
  id
  idMal
  title { english romaji native userPreferred }
  coverImage { extraLarge large color }
  bannerImage
  description(asHtml: false)
  format
  status
  episodes
  seasonYear
  averageScore
  popularity
  trending
  favourites
  genres
  isAdult
  updatedAt
  nextAiringEpisode { episode airingAt }
`;

interface SourceResult {
  items: ExploreItem[];
  hasNextPage: boolean;
  ok: boolean;
  malIdByKey?: Record<string, number>;
}

async function fetchAniListRealm(opts: {
  realm: 'anime' | 'donghua';
  keyword: string;
  genres: string[];
  format: string;
  status: string;
  season: string;
  year: string;
  sort: ExploreSort;
  page: number;
  perPage: number;
}): Promise<SourceResult> {
  const { realm, keyword, genres, format, status, season, year, sort, page, perPage } = opts;

  const variables: Record<string, any> = {
    page,
    perPage,
    countryOfOrigin: realm === 'donghua' ? 'CN' : 'JP',
  };

  if (keyword) variables.search = keyword;

  // Map anime-specific genre names carefully (skip cinema-only ones)
  const validAnimeGenres = genres.filter((g) => {
    const low = g.toLowerCase();
    return !['korean', 'chinese', 'japanese', 'thai', 'turkish', 'revenge', 'billionaire', 'hindi', 'documentary', 'war', 'history', 'crime'].includes(low);
  });
  if (validAnimeGenres.length > 0) {
    variables.genre_in = validAnimeGenres.map((g) => {
      if (g.toLowerCase() === 'isekai') return 'Fantasy';
      if (g.toLowerCase() === 'martial arts') return 'Action';
      if (g.toLowerCase() === 'seinen' || g.toLowerCase() === 'shounen') return 'Action';
      return g;
    });
  }

  const fmt = format.toUpperCase();
  if (['TV', 'TV_SHORT', 'MOVIE', 'OVA', 'ONA', 'SPECIAL'].includes(fmt)) {
    variables.format = fmt;
  }

  if (status === 'ongoing') variables.status = 'RELEASING';
  else if (status === 'completed') variables.status = 'FINISHED';
  else if (status === 'upcoming') variables.status = 'NOT_YET_RELEASED';

  if (season && ['WINTER', 'SPRING', 'SUMMER', 'FALL'].includes(season.toUpperCase())) {
    variables.season = season.toUpperCase();
  }
  if (year && /^\d{4}$/.test(year)) {
    variables.seasonYear = Number(year);
  }

  let sorts = ['TRENDING_DESC', 'POPULARITY_DESC'];
  if (keyword) sorts = ['SEARCH_MATCH', 'POPULARITY_DESC'];
  else if (sort === 'score') sorts = ['SCORE_DESC', 'POPULARITY_DESC'];
  else if (sort === 'newest') sorts = ['UPDATED_AT_DESC', 'TRENDING_DESC'];
  else if (sort === 'year') sorts = ['START_DATE_DESC', 'POPULARITY_DESC'];
  else if (sort === 'title') sorts = ['TITLE_ROMAJI'];
  else if (sort === 'smart') sorts = ['POPULARITY_DESC', 'SCORE_DESC'];
  variables.sort = sorts;

  const query = `
    # explore-v2-idMal
    query ($page: Int, $perPage: Int, $countryOfOrigin: CountryCode, $search: String, $genre_in: [String], $format: MediaFormat, $status: MediaStatus, $season: MediaSeason, $seasonYear: Int, $sort: [MediaSort]) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { hasNextPage lastPage total }
        media(
          type: ANIME,
          countryOfOrigin: $countryOfOrigin,
          search: $search,
          genre_in: $genre_in,
          format: $format,
          status: $status,
          season: $season,
          seasonYear: $seasonYear,
          sort: $sort,
          isAdult: false
        ) {
          ${ANILIST_FIELDS}
        }
      }
    }
  `;

  const bodyStr = JSON.stringify({ query, variables });
  const cached = getCachedAniList(bodyStr);
  let json = cached && !cached.isStale ? cached.data : null;

  if (!json && !isAniListRateLimited()) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      const res = await (fetch as any)(ANILIST_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'Kagemi/4.0',
        },
        body: bodyStr,
        signal: controller.signal,
        dispatcher: resilientDispatcher,
      });
      clearTimeout(timer);

      if (res.status === 429) {
        setAniListRateLimit(Number(res.headers.get('retry-after') || '45'));
      } else if (res.ok) {
        const parsed = await res.json();
        if (parsed && !parsed.errors) {
          json = parsed;
          setCachedAniList(bodyStr, parsed, 2 * 60 * 60 * 1000);
        }
      }
    } catch {
      // Fallback to stale cache below
    }
  }

  if (!json && cached?.data) json = cached.data;
  const media = json?.data?.Page?.media;
  if (!Array.isArray(media)) {
    return { items: [], hasNextPage: false, ok: false };
  }

  const malIdByKey: Record<string, number> = {};
  const items: ExploreItem[] = media.map((m: any) => {
    if (typeof m.idMal === 'number' && m.idMal > 0) {
      malIdByKey[`${realm}:${m.id}`] = m.idMal;
    }
    const title = m.title?.english || m.title?.romaji || m.title?.userPreferred || 'Untitled';
    const altTitles = [m.title?.romaji, m.title?.native, m.title?.english].filter(Boolean);
    const slug = slugifyTitle(title);
    const airedCount = m.nextAiringEpisode?.episode
      ? Math.max(1, m.nextAiringEpisode.episode - 1)
      : undefined;
    const totalEpisodes = typeof m.episodes === 'number' && m.episodes > 0 ? m.episodes : undefined;
    const epCount = airedCount ?? totalEpisodes;
    const subCount = epCount;
    const cleanOverview = (m.description || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const score = m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : undefined;
    const genresArr: string[] = Array.isArray(m.genres) ? m.genres.slice(0, 5) : [];
    const ageRating = m.isAdult ? '18+' : undefined;

    return {
      id: String(m.id),
      key: `${realm}:${m.id}`,
      realm,
      title,
      altTitles,
      poster: m.coverImage?.extraLarge || m.coverImage?.large || '/images/no-poster.png',
      backdrop: m.bannerImage || m.coverImage?.extraLarge || undefined,
      overview: cleanOverview.slice(0, 260),
      href: realm === 'donghua' ? `/donghua-watch/${m.id}` : `/watch/${m.id}${slug ? `-${slug}` : ''}`,
      format: m.format || 'TV',
      status: m.status === 'RELEASING' ? 'Ongoing' : m.status === 'FINISHED' ? 'Completed' : m.status === 'NOT_YET_RELEASED' ? 'Upcoming' : undefined,
      year: m.seasonYear || undefined,
      score,
      voteCount: Math.max(40, Math.round((m.popularity || 1000) / 150)),
      popularity: m.popularity || 0,
      genres: genresArr,
      badge: epCount ? `EP ${epCount}` : m.format === 'MOVIE' ? 'Movie' : undefined,
      ageRating,
      episodeCount: epCount ? Number(epCount) : undefined,
      totalEpisodes,
      subCount: subCount ? Number(subCount) : undefined,
      dubCount: undefined,
      country: realm === 'donghua' ? 'China' : 'Japan',
      isAdult: Boolean(m.isAdult),
      isRising: (m.trending || 0) >= 120,
      momentumBoost: Math.min(14, Math.log10((m.trending || 0) + 1) * 7),
      updatedAt: m.updatedAt ? m.updatedAt * 1000 : undefined,
    };
  });

  return {
    items,
    hasNextPage: Boolean(json?.data?.Page?.pageInfo?.hasNextPage),
    ok: true,
    malIdByKey,
  };
}

// ── 2. TMDB Fetcher (Cinema & Dramas) ────────────────────────────────────────

async function fetchTmdbJson(path: string, params: Record<string, string | number> = {}): Promise<any> {
  const qs = new URLSearchParams({ api_key: TMDB_KEY });
  for (const [k, v] of Object.entries(params)) {
    if (v !== '' && v !== undefined && v !== null) qs.set(k, String(v));
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${TMDB_BASE}${path}?${qs.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Kagemi/4.0' },
      next: { revalidate: 600 },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function mapTmdbItem(raw: any, realm: 'cinema' | 'drama', forceMovie?: boolean): ExploreItem | null {
  if (!raw?.id) return null;
  const posterPath = raw.poster_path || raw.backdrop_path;
  if (!posterPath) return null;

  const isMovie = forceMovie ?? (raw.media_type === 'movie' || (raw.title !== undefined && raw.name === undefined));
  const title = raw.title || raw.name || raw.original_title || raw.original_name || 'Untitled';
  const dateStr = raw.release_date || raw.first_air_date || '';
  const year = dateStr ? Number(dateStr.slice(0, 4)) : undefined;
  const lang = (raw.original_language || '').toLowerCase();

  let country = 'Global';
  if (lang === 'ko') country = 'Korea';
  else if (lang === 'zh') country = 'China';
  else if (lang === 'ja') country = 'Japan';
  else if (lang === 'th') country = 'Thailand';
  else if (lang === 'tr') country = 'Turkey';
  else if (lang === 'hi') country = 'Bollywood';
  else if (lang === 'en') country = isMovie ? 'Hollywood' : 'Series';

  const genres = Array.isArray(raw.genre_ids)
    ? raw.genre_ids.map((id: number) => TMDB_GENRE_ID_NAME[id]).filter(Boolean).slice(0, 4)
    : [];

  const score = raw.vote_average && raw.vote_average > 0 ? Number(Number(raw.vote_average).toFixed(1)) : undefined;
  const updatedAt = dateStr && !Number.isNaN(Date.parse(dateStr)) ? Date.parse(dateStr) : undefined;

  const badge =
    realm === 'drama'
      ? lang === 'ko'
        ? 'K-Drama'
        : lang === 'zh'
          ? 'C-Drama'
          : lang === 'ja'
            ? 'J-Drama'
            : lang === 'th'
              ? 'Thai'
              : lang === 'tr'
                ? 'Turkish'
                : 'Drama'
      : isMovie
        ? 'Movie'
        : 'Series';

  return {
    id: String(raw.id),
    key: `${realm}:${raw.id}`,
    realm,
    title,
    altTitles: [raw.original_title || raw.original_name].filter((x) => x && x !== title),
    poster: `${TMDB_POSTER}${posterPath}`,
    backdrop: raw.backdrop_path ? `${TMDB_BACKDROP}${raw.backdrop_path}` : undefined,
    overview: (raw.overview || '').trim().slice(0, 260),
    href: `/stream/${raw.id}${isMovie ? '?type=movie' : ''}`,
    format: isMovie ? 'MOVIE' : 'SERIES',
    year: year && year > 1900 ? year : undefined,
    score,
    voteCount: raw.vote_count || 50,
    popularity: raw.popularity || 0,
    genres,
    badge,
    ageRating: raw.adult ? '18+' : undefined,
    episodeCount:
      typeof raw.number_of_episodes === 'number' && raw.number_of_episodes > 0
        ? raw.number_of_episodes
        : undefined,
    country,
    language: lang,
    isHindi: lang === 'hi',
    isRising: (raw.popularity || 0) >= 380,
    momentumBoost: Math.min(12, Math.log10((raw.popularity || 0) + 1) * 5),
    updatedAt,
  };
}

async function fetchCinemaRealm(opts: {
  keyword: string;
  genres: string[];
  format: string;
  year: string;
  sort: ExploreSort;
  page: number;
}): Promise<SourceResult> {
  const { keyword, genres, format, year, sort, page } = opts;

  if (keyword) {
    const endpoint = format === 'MOVIE' ? '/search/movie' : format === 'SERIES' ? '/search/tv' : '/search/multi';
    const data = await fetchTmdbJson(endpoint, { query: keyword, page, include_adult: 'false' });
    if (!data?.results) return { items: [], hasNextPage: false, ok: false };
    const items = data.results
      .filter((r: any) => r.media_type !== 'person')
      .map((r: any) => mapTmdbItem(r, 'cinema', format === 'MOVIE' ? true : format === 'SERIES' ? false : undefined))
      .filter(Boolean) as ExploreItem[];
    return { items, hasNextPage: (data.page || page) < (data.total_pages || 1), ok: true };
  }

  const isSeries = format === 'SERIES';
  const genreMap = isSeries ? TMDB_TV_GENRES : TMDB_MOVIE_GENRES;
  const genreIds = genres.map((g) => genreMap[g.toLowerCase()]).filter(Boolean);

  if (genreIds.length === 0 && !year && sort === 'trending' && !isSeries) {
    const data = await fetchTmdbJson('/trending/movie/week', { page });
    if (!data?.results) return { items: [], hasNextPage: false, ok: false };
    const items = data.results.map((r: any) => mapTmdbItem(r, 'cinema', true)).filter(Boolean) as ExploreItem[];
    return { items, hasNextPage: (data.page || page) < (data.total_pages || 1), ok: true };
  }

  const sortParam =
    sort === 'score'
      ? 'vote_average.desc'
      : sort === 'newest' || sort === 'year'
        ? isSeries
          ? 'first_air_date.desc'
          : 'primary_release_date.desc'
        : sort === 'title'
          ? isSeries
            ? 'name.asc'
            : 'title.asc'
          : 'popularity.desc';

  const params: Record<string, string | number> = {
    page,
    sort_by: sortParam,
    include_adult: 'false',
    ...(sort === 'score' ? { 'vote_count.gte': 350 } : { 'vote_count.gte': 25 }),
  };
  if (genreIds.length > 0) params.with_genres = genreIds.join(',');
  if (year && /^\d{4}$/.test(year)) {
    params[isSeries ? 'first_air_date_year' : 'primary_release_year'] = year;
  }

  const data = await fetchTmdbJson(isSeries ? '/discover/tv' : '/discover/movie', params);
  if (!data?.results) return { items: [], hasNextPage: false, ok: false };
  const items = data.results.map((r: any) => mapTmdbItem(r, 'cinema', !isSeries)).filter(Boolean) as ExploreItem[];
  return { items, hasNextPage: (data.page || page) < (data.total_pages || 1), ok: true };
}

async function fetchDramaRealm(opts: {
  keyword: string;
  genres: string[];
  format: string;
  year: string;
  sort: ExploreSort;
  page: number;
}): Promise<SourceResult> {
  const { keyword, genres, format, year, sort, page } = opts;

  if (keyword) {
    const data = await fetchTmdbJson('/search/tv', { query: keyword, page, include_adult: 'false' });
    if (!data?.results) return { items: [], hasNextPage: false, ok: false };
    const items = data.results.map((r: any) => mapTmdbItem(r, 'drama', false)).filter(Boolean) as ExploreItem[];
    return { items, hasNextPage: (data.page || page) < (data.total_pages || 1), ok: true };
  }

  // Country/region via format OR genre chip
  const fmtLang = COUNTRY_NAME_TO_LANG[format.toLowerCase()];
  const genreLangs = genres.map((g) => COUNTRY_NAME_TO_LANG[g.toLowerCase()]).filter(Boolean);
  const origLang = fmtLang || genreLangs[0] || 'ko|zh|ja|th|tr';

  const genreIds = genres
    .filter((g) => !COUNTRY_NAME_TO_LANG[g.toLowerCase()])
    .map((g) => TMDB_TV_GENRES[g.toLowerCase()])
    .filter(Boolean);

  const sortParam =
    sort === 'score'
      ? 'vote_average.desc'
      : sort === 'newest' || sort === 'year'
        ? 'first_air_date.desc'
        : sort === 'title'
          ? 'name.asc'
          : 'popularity.desc';

  const params: Record<string, string | number> = {
    page,
    with_original_language: origLang,
    without_genres: '16', // keep Asian dramas live-action (anime lives in Anime/Donghua)
    sort_by: sortParam,
    ...(sort === 'score' ? { 'vote_count.gte': 60 } : { 'vote_count.gte': 10 }),
  };
  if (genreIds.length > 0) params.with_genres = genreIds.join(',');
  if (year && /^\d{4}$/.test(year)) params.first_air_date_year = year;

  const data = await fetchTmdbJson('/discover/tv', params);
  if (!data?.results) return { items: [], hasNextPage: false, ok: false };
  const items = data.results.map((r: any) => mapTmdbItem(r, 'drama', false)).filter(Boolean) as ExploreItem[];
  return { items, hasNextPage: (data.page || page) < (data.total_pages || 1), ok: true };
}

// ── 3. MangaDex Fetcher ──────────────────────────────────────────────────────

async function fetchMangaRealm(opts: {
  keyword: string;
  genres: string[];
  format: string;
  status: string;
  sort: ExploreSort;
  page: number;
  limit: number;
}): Promise<SourceResult> {
  const { keyword, genres, format, status, sort, page, limit } = opts;
  const offset = (page - 1) * limit;
  const qs = new URLSearchParams();
  qs.set('limit', String(limit));
  qs.set('offset', String(offset));
  qs.append('includes[]', 'cover_art');
  qs.append('contentRating[]', 'safe');
  qs.append('contentRating[]', 'suggestive');

  if (keyword) {
    qs.set('title', keyword);
    qs.set('order[relevance]', 'desc');
  } else if (sort === 'newest') {
    qs.set('order[latestUploadedChapter]', 'desc');
  } else if (sort === 'score') {
    qs.set('order[rating]', 'desc');
  } else if (sort === 'year') {
    qs.set('order[year]', 'desc');
  } else if (sort === 'title') {
    qs.set('order[title]', 'asc');
  } else {
    qs.set('order[followedCount]', 'desc');
  }

  const fmtLow = format.toLowerCase();
  if (fmtLow === 'manga') qs.append('originalLanguage[]', 'ja');
  else if (fmtLow === 'manhwa') qs.append('originalLanguage[]', 'ko');
  else if (fmtLow === 'manhua') {
    qs.append('originalLanguage[]', 'zh');
    qs.append('originalLanguage[]', 'zh-hk');
  } else if (fmtLow === 'comic') qs.append('originalLanguage[]', 'en');
  else if (fmtLow === 'webtoon') qs.append('includedTags[]', MANGADEX_GENRE_TAGS.webtoon);

  if (status === 'ongoing') qs.append('status[]', 'ongoing');
  else if (status === 'completed') qs.append('status[]', 'completed');

  for (const g of genres) {
    const tagId = MANGADEX_GENRE_TAGS[g.toLowerCase()];
    if (tagId) qs.append('includedTags[]', tagId);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const res = await fetch(`${MANGADEX_BASE}/manga?${qs.toString()}`, {
      headers: { 'User-Agent': 'Kagemi/4.0' },
      signal: controller.signal,
      next: { revalidate: 300 },
    });
    if (!res.ok) return { items: [], hasNextPage: false, ok: false };
    const data = await res.json();
    const rawList = Array.isArray(data?.data) ? data.data : [];

    const items: ExploreItem[] = rawList.map((raw: any) => {
      const attrs = raw.attributes || {};
      const titleObj = attrs.title || {};
      const title = String(titleObj.en || titleObj['ja-ro'] || titleObj.ja || Object.values(titleObj)[0] || 'Untitled');
      const altTitles = (attrs.altTitles || []).slice(0, 4).map((t: any) => String(Object.values(t)[0] || '')).filter(Boolean);
      const coverRel = (raw.relationships || []).find((r: any) => r.type === 'cover_art');
      const fileName = coverRel?.attributes?.fileName;
      const rawCover = fileName
        ? `https://uploads.mangadex.org/covers/${raw.id}/${fileName}.512.jpg`
        : '/images/no-poster.png';
      const poster = rawCover.includes('mangadex.org')
        ? `/api/proxy?url=${encodeURIComponent(rawCover)}&referer=${encodeURIComponent('https://mangadex.org/')}`
        : rawCover;

      const origLang = attrs.originalLanguage || 'ja';
      const tagNames = (attrs.tags || []).map((t: any) => t.attributes?.name?.en).filter(Boolean).slice(0, 4);
      const fmtLabel = origLang === 'ko' ? 'Manhwa' : origLang === 'zh' || origLang === 'zh-hk' ? 'Manhua' : origLang === 'en' ? 'Comic' : 'Manga';
      const descObj = attrs.description || {};
      const desc = String(descObj.en || Object.values(descObj)[0] || '').replace(/\[\/?(b|i|u|url|spoiler)\]/gi, '').slice(0, 260);
      const lastCh = attrs.lastChapter ? `Ch. ${attrs.lastChapter}` : fmtLabel;

      return {
        id: raw.id,
        key: `manga:${raw.id}`,
        realm: 'manga' as const,
        title,
        altTitles,
        poster,
        overview: desc,
        href: `/manga/${raw.id}`,
        format: fmtLabel.toUpperCase(),
        status: attrs.status ? attrs.status.charAt(0).toUpperCase() + attrs.status.slice(1) : undefined,
        year: attrs.year || undefined,
        score: undefined,
        popularity: 22000, // MangaDex followedCount ordered
        genres: tagNames,
        badge: lastCh,
        ageRating:
          attrs.contentRating === 'erotica' || attrs.contentRating === 'pornographic'
            ? '18+'
            : attrs.contentRating === 'suggestive'
              ? '16+'
              : undefined,
        updatedAt: attrs.updatedAt ? Date.parse(attrs.updatedAt) : undefined,
      };
    });

    const total = Number(data?.total) || items.length;
    return { items, hasNextPage: offset + items.length < total, ok: true };
  } catch {
    return { items: [], hasNextPage: false, ok: false };
  } finally {
    clearTimeout(timer);
  }
}

// ── 4. Hindi Dub Fetcher (Direct server-side Blakite) ────────────────────────

async function fetchHindiRealm(opts: {
  keyword: string;
  genres: string[];
  format: string;
  status: string;
  sort: ExploreSort;
  page: number;
  limit: number;
}): Promise<SourceResult> {
  const { keyword, genres, format, status, sort, page, limit } = opts;
  try {
    let rawRes: any;
    if (keyword) {
      rawRes = await searchBlakite(keyword, page, false);
    } else if (genres.length > 0 || format || status) {
      rawRes = await filterBlakite({
        genre: genres[0] || undefined,
        type: format || undefined,
        status: status ? (status === 'ongoing' ? 'Ongoing' : 'Completed') : undefined,
        sort: sort === 'score' ? 'score' : 'newest',
      });
    } else {
      rawRes = await getBlakitePopular(page, limit);
    }

    const list: any[] = Array.isArray(rawRes?.items)
      ? rawRes.items
      : Array.isArray(rawRes?.results)
        ? rawRes.results
        : Array.isArray(rawRes)
          ? rawRes
          : [];

    const items: ExploreItem[] = list.slice(0, limit).map((it: any) => {
      const id = String(it.id || it.slug || '');
      const title = String(it.title || it.name || 'Untitled');
      const scoreNum = it.score && !Number.isNaN(Number(it.score)) ? Number(it.score) : undefined;
      return {
        id,
        key: `hindi:${id}`,
        realm: 'hindi' as const,
        title,
        poster: it.image || it.poster || '/images/no-poster.png',
        backdrop: it.banner || it.backdrop || undefined,
        overview: (it.description || it.synopsis || '').slice(0, 240),
        href: `/watch/${id}?audio=hi`,
        format: (it.type || 'Series').toUpperCase(),
        status: it.status || undefined,
        year: it.year ? Number(String(it.year).slice(0, 4)) : undefined,
        score: scoreNum && scoreNum > 0 ? Number(scoreNum.toFixed(1)) : undefined,
        popularity: 18000,
        genres: Array.isArray(it.genres) ? it.genres.slice(0, 4) : [],
        badge: 'Hindi Dub',
        ageRating: it.isAdult
          ? '18+'
          : typeof it.ageRating === 'string' && it.ageRating.trim()
            ? it.ageRating.trim()
            : typeof it.rating === 'string' && /[a-z+]/i.test(it.rating) && !/^\d+(\.\d+)?(\/10)?$/.test(it.rating.trim())
              ? it.rating.trim()
              : undefined,
        episodeCount: (() => {
          const total = Number(it.totalEpisodes || it.episodes?.total || 0);
          if (Number.isFinite(total) && total > 0) return total;
          const rawEp = Number(String(it.episodeCount || it.episode || '').replace(/[^0-9]/g, ''));
          return Number.isFinite(rawEp) && rawEp > 0 ? rawEp : undefined;
        })(),
        totalEpisodes: (() => {
          const total = Number(it.totalEpisodes || it.episodes?.total || 0);
          return Number.isFinite(total) && total > 0 ? total : undefined;
        })(),
        subCount: (() => {
          const sub = Number(it.episodes?.sub || 0);
          return Number.isFinite(sub) && sub > 0 ? sub : undefined;
        })(),
        dubCount: (() => {
          const dub = Number(it.episodes?.dub || it.totalEpisodes || 0);
          return Number.isFinite(dub) && dub > 0 ? dub : undefined;
        })(),
        isHindi: true,
        language: 'hi',
      };
    }).filter((x) => Boolean(x.id && x.poster));

    const hasNext = Boolean(rawRes?.pagination?.hasNextPage ?? list.length >= limit);
    return { items, hasNextPage: hasNext, ok: true };
  } catch {
    return { items: [], hasNextPage: false, ok: false };
  }
}

// ── 5. Shorts Fetcher (Direct server-side aggregator) ────────────────────────

async function fetchShortsRealm(opts: {
  keyword: string;
  format: string;
  genres: string[];
  page: number;
  limit: number;
}): Promise<SourceResult> {
  const { keyword, format, genres, page, limit } = opts;
  try {
    let rawItems: any[] = [];
    let hasMore = false;
    if (keyword) {
      rawItems = await searchAllShorts(keyword, page);
      hasMore = rawItems.length >= 10;
    } else {
      const cat =
        format === 'hindi' || genres.some((g) => g.toLowerCase() === 'hindi')
          ? 'hindi'
          : format === 'english'
            ? 'english'
            : 'trending';
      const feed = await getShortDramaFeed(cat as any, page);
      rawItems = feed?.items || [];
      hasMore = Boolean(feed?.hasMore);
    }

    const items: ExploreItem[] = rawItems.slice(0, limit).map((d: any) => ({
      id: String(d.id),
      key: `shorts:${d.id}`,
      realm: 'shorts' as const,
      title: String(d.title || 'Untitled Short'),
      altTitles: d.originalTitle ? [d.originalTitle] : [],
      poster: d.cover || '/images/no-poster.png',
      backdrop: d.banner || d.cover || undefined,
      overview: (d.description || '').slice(0, 220),
      href: `/shorts/watch?id=${encodeURIComponent(String(d.id))}&ep=1`,
      format: 'SHORT',
      status: d.status || 'Completed',
      year: d.releaseYear ? Number(d.releaseYear) : undefined,
      score: d.rating && !Number.isNaN(Number(d.rating)) ? Number(Number(d.rating).toFixed(1)) : undefined,
      popularity: 16000,
      genres: Array.isArray(d.tags) ? d.tags.slice(0, 4) : [],
      badge: d.totalEpisodes ? `${d.totalEpisodes} EPS` : 'Short',
      ageRating: typeof d.ageRating === 'string' && d.ageRating.trim() ? d.ageRating.trim() : undefined,
      episodeCount: d.totalEpisodes ? Number(d.totalEpisodes) || undefined : undefined,
      totalEpisodes: d.totalEpisodes ? Number(d.totalEpisodes) || undefined : undefined,
      subCount: d.totalEpisodes && !/hindi|english/i.test(String(d.language || '')) ? Number(d.totalEpisodes) || undefined : undefined,
      dubCount: d.totalEpisodes && /hindi|english/i.test(String(d.language || '')) ? Number(d.totalEpisodes) || undefined : undefined,
      language: d.language || undefined,
      isHindi: /hindi/i.test(String(d.language || '')),
    }));

    return { items, hasNextPage: hasMore, ok: true };
  } catch {
    return { items: [], hasNextPage: false, ok: false };
  }
}

// ── Main GET Handler ─────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const sp = req.nextUrl.searchParams;

  const realm: ExploreRealm = normalizeRealm(sp.get('realm') || sp.get('library') || sp.get('target'));
  const keyword = (sp.get('q') || sp.get('keyword') || '').trim();
  const genresParam = (sp.get('genres') || sp.get('genre') || '').trim();
  const genres = genresParam ? genresParam.split(',').map((g) => g.trim()).filter(Boolean) : [];
  const format = (sp.get('format') || sp.get('type') || '').trim();
  const status = (sp.get('status') || '').trim().toLowerCase();
  const season = (sp.get('season') || '').trim().toUpperCase();
  const year = (sp.get('year') || '').trim();
  const sort: ExploreSort = normalizeSort(sp.get('sort'));
  const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
  const seed = (sp.get('seed') || '').trim();

  const prefRealms = (sp.get('prefRealms') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const prefGenres = (sp.get('prefGenres') || '').split(',').map((s) => s.trim()).filter(Boolean);

  const taste: ExploreTasteProfile =
    prefRealms.length > 0 || prefGenres.length > 0
      ? {
          ...EMPTY_TASTE,
          realms: Object.fromEntries(prefRealms.map((r, i) => [r, Math.max(2, 6 - i * 2)])),
          genres: Object.fromEntries(prefGenres.map((g, i) => [g.toLowerCase(), Math.max(2, 5 - i)])),
          updatedAt: Date.now(),
        }
      : EMPTY_TASTE;

// Seeded deterministic shuffle within quality bands so every revisit feels fresh without burying great titles
function applyVisitShuffle(items: ExploreItem[], seedStr: string): ExploreItem[] {
  if (!seedStr || items.length <= 4) return items;
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const copy = [...items];
  // Shuffle in bands of 10 so high-quality titles stay near the top while rotating order on every visit
  for (let start = 0; start < copy.length; start += 10) {
    const end = Math.min(copy.length, start + 10);
    for (let i = end - 1; i > start; i--) {
      const j = start + Math.floor(rand() * (i - start + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
  }
  return copy;
}

  const cacheKey = `${realm}|${keyword.toLowerCase()}|${genres.join(',')}|${format}|${status}|${season}|${year}|${sort}|${page}|${prefRealms.join(',')}|${prefGenres.join(',')}`;
  const cached = getRespCache(cacheKey);
  if (cached) {
    const items = seed && !keyword && (sort === 'smart' || sort === 'trending')
      ? applyVisitShuffle(cached.items, `${seed}:${page}`)
      : cached.items;
    return NextResponse.json(
      { ...cached, items, cached: true, latencyMs: Date.now() - startedAt },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600',
          'CDN-Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600',
        },
      }
    );
  }

  // Non-blocking hot signals from kagemi-api worker
  const hotSignalsPromise = withTimeout(
    getChitroboxTrending().then((t) => {
      const raw = [...(t?.hotSearches || []), ...(t?.trendingTitles || [])];
      return Array.from(new Set(raw.map(cleanHotSignal).filter((s) => s.length >= 2 && s.length <= 36))).slice(0, 10);
    }),
    3000,
    [] as string[]
  );

  const sourcesActive: string[] = [];
  const sourcesDegraded: string[] = [];
  let collected: ExploreItem[] = [];
  const malIdMap = new Map<string, number>();
  let hasNextPage = false;

  const record = (name: string, res: SourceResult) => {
    if (res.ok && res.items.length > 0) sourcesActive.push(name);
    else if (!res.ok) sourcesDegraded.push(name);
    collected.push(...res.items);
    if (res.malIdByKey) {
      for (const [k, v] of Object.entries(res.malIdByKey)) malIdMap.set(k, v);
    }
    if (res.hasNextPage) hasNextPage = true;
  };

  if (realm === 'all') {
    const perRealm = keyword ? 10 : 8;
    const [animeRes, cinemaRes, dramaRes, donghuaRes, mangaRes, hindiRes, shortsRes, hotSignals] =
      await Promise.all([
        withTimeout(
          fetchAniListRealm({ realm: 'anime', keyword, genres, format, status, season, year, sort, page, perPage: perRealm }),
          7000,
          { items: [], hasNextPage: false, ok: false }
        ),
        withTimeout(
          fetchCinemaRealm({ keyword, genres, format, year, sort, page }),
          7000,
          { items: [], hasNextPage: false, ok: false }
        ),
        withTimeout(
          fetchDramaRealm({ keyword, genres, format, year, sort, page }),
          7000,
          { items: [], hasNextPage: false, ok: false }
        ),
        withTimeout(
          fetchAniListRealm({ realm: 'donghua', keyword, genres, format, status, season, year, sort, page, perPage: 6 }),
          7000,
          { items: [], hasNextPage: false, ok: false }
        ),
        withTimeout(
          fetchMangaRealm({ keyword, genres, format, status, sort, page, limit: perRealm }),
          7000,
          { items: [], hasNextPage: false, ok: false }
        ),
        withTimeout(
          fetchHindiRealm({ keyword, genres, format, status, sort, page, limit: 6 }),
          7000,
          { items: [], hasNextPage: false, ok: false }
        ),
        withTimeout(
          fetchShortsRealm({ keyword, format, genres, page, limit: 6 }),
          7000,
          { items: [], hasNextPage: false, ok: false }
        ),
        hotSignalsPromise,
      ]);

    record('anime', animeRes);
    record('cinema', cinemaRes);
    record('drama', dramaRes);
    record('donghua', donghuaRes);
    record('manga', mangaRes);
    record('hindi', hindiRes);
    record('shorts', shortsRes);

    // Smart query relaxation for misspelled/fuzzy queries (e.g. "solo levelng" -> retry "solo")
    if (keyword && page === 1 && collected.length < 10) {
      const tokens = keyword.split(/\s+/).filter((t) => t.length >= 3);
      const fallbackToken = tokens[0] || (keyword.length >= 5 ? keyword.slice(0, keyword.length - 2) : '');
      if (fallbackToken && fallbackToken.toLowerCase() !== keyword.toLowerCase()) {
        const [fAnime, fCinema, fManga] = await Promise.all([
          withTimeout(
            fetchAniListRealm({ realm: 'anime', keyword: fallbackToken, genres, format, status, season, year, sort, page: 1, perPage: 10 }),
            4500,
            { items: [], hasNextPage: false, ok: false }
          ),
          withTimeout(
            fetchCinemaRealm({ keyword: fallbackToken, genres, format, year, sort, page: 1 }),
            4500,
            { items: [], hasNextPage: false, ok: false }
          ),
          withTimeout(
            fetchMangaRealm({ keyword: fallbackToken, genres, format, status, sort, page: 1, limit: 10 }),
            4500,
            { items: [], hasNextPage: false, ok: false }
          ),
        ]);
        const relaxedPool = [...fAnime.items, ...fCinema.items, ...fManga.items];
        if (relaxedPool.length > 0) {
          const filteredRelaxed = rankExploreItems(relaxedPool, {
            sort,
            realm: 'all',
            query: keyword,
            hotSignals,
            taste,
            diversify: false,
          }).filter((it) => (it.relevanceScore || 0) >= 38);
          if (filteredRelaxed.length > 0) {
            collected.push(...filteredRelaxed);
            if (fAnime.ok && !sourcesActive.includes('anime')) sourcesActive.push('anime');
            if (fCinema.ok && !sourcesActive.includes('cinema')) sourcesActive.push('cinema');
            if (fManga.ok && !sourcesActive.includes('manga')) sourcesActive.push('manga');
          }
        }
      }
    }

    const ranked = rankExploreItems(collected, {
      sort,
      realm: 'all',
      query: keyword,
      hotSignals,
      taste,
      diversify: !keyword && (sort === 'smart' || sort === 'trending'),
    });

    const isDiscoveryHome = !keyword && genres.length === 0 && !format && !status && !season && !year && page === 1;
    const spotlight = isDiscoveryHome
      ? ranked.filter((it) => it.backdrop && it.overview && it.poster).slice(0, 5)
      : undefined;
    const rising = isDiscoveryHome
      ? rankExploreItems(collected, { sort: 'trending', realm: 'all', hotSignals, taste, diversify: true }).slice(0, 12)
      : undefined;
    const forYou = isDiscoveryHome && taste.updatedAt > 0
      ? rankExploreItems(collected, { sort: 'smart', realm: 'all', hotSignals, taste, diversify: true }).slice(0, 12)
      : undefined;

    const enrichedItems = await enrichOfficialAgeRatings(ranked.slice(0, 42), malIdMap);

    const payload: ExploreResponse = {
      ok: true,
      realm,
      sort,
      page,
      hasNextPage: hasNextPage || ranked.length >= 24,
      totalEstimated: ranked.length,
      items: enrichedItems,
      spotlight,
      forYou,
      rising,
      hotSignals: hotSignals.slice(0, 6),
      sourcesActive,
      sourcesDegraded,
      latencyMs: Date.now() - startedAt,
      updatedAt: new Date().toISOString(),
    };

    setRespCache(cacheKey, payload);
    const outItems = seed && !keyword && (sort === 'smart' || sort === 'trending')
      ? applyVisitShuffle(payload.items, `${seed}:${page}`)
      : payload.items;
    return NextResponse.json(
      { ...payload, items: outItems },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600',
          'CDN-Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600',
        },
      }
    );
  }

  // Single-realm targeted query (fast, deep 28-item page)
  let singleRes: SourceResult = { items: [], hasNextPage: false, ok: false };
  const [res, hotSignals] = await Promise.all([
    (async () => {
      switch (realm) {
        case 'anime':
          return fetchAniListRealm({ realm: 'anime', keyword, genres, format, status, season, year, sort, page, perPage: 28 });
        case 'donghua':
          return fetchAniListRealm({ realm: 'donghua', keyword, genres, format, status, season, year, sort, page, perPage: 28 });
        case 'cinema':
          return fetchCinemaRealm({ keyword, genres, format, year, sort, page });
        case 'drama':
          return fetchDramaRealm({ keyword, genres, format, year, sort, page });
        case 'manga':
          return fetchMangaRealm({ keyword, genres, format, status, sort, page, limit: 28 });
        case 'hindi':
          return fetchHindiRealm({ keyword, genres, format, status, sort, page, limit: 28 });
        case 'shorts':
          return fetchShortsRealm({ keyword, format, genres, page, limit: 28 });
      }
    })(),
    hotSignalsPromise,
  ]);
  singleRes = res;
  record(realm, singleRes);

  const ranked = rankExploreItems(collected, {
    sort,
    realm,
    query: keyword,
    hotSignals,
    taste,
    diversify: false,
  });

  const isDiscoveryHome = !keyword && genres.length === 0 && !format && !status && !season && !year && page === 1;
  const spotlight = isDiscoveryHome
    ? ranked.filter((it) => it.backdrop && it.poster).slice(0, 4)
    : undefined;

  const enrichedSingle = await enrichOfficialAgeRatings(ranked.slice(0, 28), malIdMap);

  const payload: ExploreResponse = {
    ok: true,
    realm,
    sort,
    page,
    hasNextPage: singleRes.hasNextPage,
    totalEstimated: ranked.length,
    items: enrichedSingle,
    spotlight,
    hotSignals: hotSignals.slice(0, 6),
    sourcesActive,
    sourcesDegraded,
    latencyMs: Date.now() - startedAt,
    updatedAt: new Date().toISOString(),
  };

  setRespCache(cacheKey, payload);
  const outSingle = seed && !keyword && (sort === 'smart' || sort === 'trending')
    ? applyVisitShuffle(payload.items, `${seed}:${page}`)
    : payload.items;
  return NextResponse.json(
    { ...payload, items: outSingle },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600',
        'CDN-Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600',
      },
    }
  );
}
