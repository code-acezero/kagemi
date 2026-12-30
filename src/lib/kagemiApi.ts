import { getNholmAuthHeaders } from '@/lib/security/nholmSign';

if (typeof window !== 'undefined') {
  throw new Error('[kagemiApi] Server-only module cannot be imported in client code.');
}

const KAGEMI_API_BASE = (
  process.env.KAGEMI_API_URL ||
  process.env.CHITROBOX_API_URL ||
  'https://kagemi-api.aerisbot.workers.dev'
).replace(/\/+$/, '');

export interface ChitroboxCard {
  id: string;
  type: 'movie' | 'series' | 'music' | 'other' | string;
  title: string;
  description: string | null;
  releaseDate: string | null;
  durationSeconds: number | null;
  genre: string[];
  country: string | null;
  imdbRating: number | null;
  poster: string | null;
  detailPath: string | null;
  hasResource: boolean;
  subtitleLanguages: string[];
}

export interface ChitroboxStreamInfo {
  id: string;
  detailPath: string | null;
  title: string;
  season: number;
  episode: number;
  hasResource: boolean;
  vipLocked: boolean;
  maxResolution: number;
  hls?: Array<{ url?: string; resolution?: string; resolutionNum?: number }>;
  streams?: Array<{
    url?: string;
    format?: string;
    resolution?: string;
    resolutionNum?: number;
    sizeBytes?: number;
    durationSeconds?: number;
  }>;
  bestStream: {
    id: string;
    format: string;
    resolution: string;
    resolutionNum: number;
    sizeBytes?: number;
    durationSeconds?: number;
    url: string | null;
  } | null;
}

export interface ChitroboxServerResult {
  name: string;
  url: string;
  type: 'hls' | 'iframe';
  resolution?: number;
  subjectId: string;
}

const cache = new Map<string, { data: any; expiry: number }>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached(key: string, data: any, ttlSeconds: number) {
  cache.set(key, { data, expiry: Date.now() + ttlSeconds * 1000 });
}

async function fetchChitroboxJson<T>(path: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${KAGEMI_API_BASE}${path}`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Kagemi/4.0',
        ...getNholmAuthHeaders(path, 'GET'),
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || json.ok !== true) return null;
    return json.data as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchChitrobox(
  query: string,
  isMovie?: boolean,
  perPage = 10
): Promise<ChitroboxCard[]> {
  const clean = query.trim();
  if (!clean) return [];

  const typeParam = isMovie === undefined ? 0 : isMovie ? 1 : 2;
  const ck = `cb_search:${clean.toLowerCase()}:${typeParam}:${perPage}`;
  const cached = getCached<ChitroboxCard[]>(ck);
  if (cached) return cached;

  const data = await fetchChitroboxJson<{ items?: ChitroboxCard[] }>(
    `/api/search?q=${encodeURIComponent(clean)}&type=${typeParam}&page=1&per_page=${perPage}`
  );
  const items = Array.isArray(data?.items) ? data!.items : [];
  setCached(ck, items, items.length > 0 ? 1800 : 300);
  return items;
}

export async function getChitroboxStreams(
  id: string,
  season = 0,
  episode = 0
): Promise<ChitroboxStreamInfo | null> {
  if (!id) return null;
  const ck = `cb_streams:${id}:${season}:${episode}`;
  const cached = getCached<ChitroboxStreamInfo | null>(ck);
  if (cached !== null) return cached;

  const data = await fetchChitroboxJson<ChitroboxStreamInfo>(
    `/api/streams/${encodeURIComponent(id)}?season=${season}&episode=${episode}`
  );
  setCached(ck, data, data?.bestStream ? 1800 : 300);
  return data;
}

export function getChitroboxPlayerUrl(
  id: string,
  season = 0,
  episode = 0,
  resolution = 'best'
): string {
  const q = new URLSearchParams({
    season: String(season),
    episode: String(episode),
    resolution,
  });
  return `${KAGEMI_API_BASE}/api/player/${encodeURIComponent(id)}?${q.toString()}`;
}

function normalizeTitle(t: string): string {
  return t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function pickBestMatch(
  items: ChitroboxCard[],
  targetTitle: string,
  isMovie: boolean,
  targetYear?: string
): ChitroboxCard | null {
  if (!items.length) return null;
  const normTarget = normalizeTitle(targetTitle);
  const targetTokens = new Set(normTarget.split(' ').filter((w) => w.length > 1));
  const wantedType = isMovie ? 'movie' : 'series';

  let best: ChitroboxCard | null = null;
  let bestScore = -1;

  for (const item of items) {
    if (!item.id) continue;
    const normItem = normalizeTitle(item.title || '');
    let score = 0;

    if (normItem === normTarget) score += 20;
    else if (normItem.includes(normTarget) || normTarget.includes(normItem)) score += 10;

    const itemTokens = normItem.split(' ').filter((w) => w.length > 1);
    let overlap = 0;
    for (const tok of itemTokens) {
      if (targetTokens.has(tok)) overlap++;
    }
    score += overlap * 3;

    if (item.type === wantedType) score += 6;
    if (item.hasResource) score += 4;

    if (targetYear && item.releaseDate) {
      const itemYear = item.releaseDate.slice(0, 4);
      if (itemYear === targetYear) score += 5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  // Require at least minimal title relevance
  return bestScore >= 6 ? best : null;
}

export async function resolveChitroboxServer(params: {
  title: string;
  year?: string;
  isMovie: boolean;
  season?: number | string;
  episode?: number | string;
}): Promise<ChitroboxServerResult | null> {
  const { title, year, isMovie } = params;
  if (!title.trim()) return null;

  const se = isMovie ? 0 : Math.max(1, Number(params.season) || 1);
  const ep = isMovie ? 0 : Math.max(1, Number(params.episode) || 1);
  const ck = `cb_resolve:${normalizeTitle(title)}:${year || ''}:${isMovie ? 'm' : 'tv'}:${se}:${ep}`;
  const cached = getCached<ChitroboxServerResult | false>(ck);
  if (cached !== null) return cached === false ? null : cached;

  const items = await searchChitrobox(title, isMovie, 8);
  const match = pickBestMatch(items, title, isMovie, year);
  if (!match) {
    setCached(ck, false, 900);
    return null;
  }

  const streamInfo = await getChitroboxStreams(match.id, se, ep);
  if (!streamInfo || streamInfo.vipLocked) {
    setCached(ck, false, 600);
    return null;
  }

  // Known MovieBox / AOneRoom deprecation notice video paths & hashes
  const isKnownNoticeUrl = (u?: string | null) =>
    Boolean(u && (/macdn\.aoneroom\.com\/other\//i.test(u) || /b164fbfb4347792950bdfbfb563d39d9/i.test(u)));

  // Prefer genuine direct HLS streams if upstream returns them
  const hlsEntry = Array.isArray(streamInfo.hls)
    ? streamInfo.hls.find(
        (h) => h && typeof h.url === 'string' && h.url.includes('.m3u8') && !isKnownNoticeUrl(h.url)
      )
    : undefined;

  if (hlsEntry?.url) {
    const hlsRes = Number(hlsEntry.resolutionNum || streamInfo.maxResolution || 0);
    const result: ChitroboxServerResult = {
      name: hlsRes > 0 ? `ChitroBox ${hlsRes}p` : 'ChitroBox HD',
      url: hlsEntry.url,
      type: 'hls',
      resolution: hlsRes || undefined,
      subjectId: match.id,
    };
    setCached(ck, result, 1800);
    return result;
  }

  // Strict anti-stub filter: reject MovieBox's 23s / ~824KB "download app" notice clip & known notice URLs
  const best = streamInfo.bestStream;
  if (!best || isKnownNoticeUrl(best.url)) {
    setCached(ck, false, 600);
    return null;
  }
  const durSec = Number(best.durationSeconds || 0);
  const sizeBytes = Number(best.sizeBytes || 0);
  const isPromoStub =
    (durSec > 0 && durSec <= 90) ||
    (sizeBytes > 0 && sizeBytes < 5_000_000);
  if (isPromoStub) {
    setCached(ck, false, 900);
    return null;
  }

  const maxRes = streamInfo.maxResolution || best.resolutionNum || 0;
  const label = maxRes > 0 ? `ChitroBox ${maxRes}p` : 'ChitroBox HD';
  const result: ChitroboxServerResult = {
    name: label,
    url: getChitroboxPlayerUrl(match.id, se, ep, 'best'),
    type: 'iframe',
    resolution: maxRes || undefined,
    subjectId: match.id,
  };

  setCached(ck, result, 1800);
  return result;
}

export interface ChitroboxTrendingData {
  hotSearches: string[];
  trendingTitles: string[];
}

export async function getChitroboxTrending(): Promise<ChitroboxTrendingData | null> {
  const ck = 'cb_trending';
  const cached = getCached<ChitroboxTrendingData>(ck);
  if (cached) return cached;

  const data = await fetchChitroboxJson<{
    hotSearches?: string[];
    categories?: { name?: string; items?: { title?: string }[] }[];
  }>('/api/trending', 3000);

  if (!data) return null;

  const hotSearches = Array.isArray(data.hotSearches)
    ? data.hotSearches.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];

  const trendingTitles: string[] = [];
  if (Array.isArray(data.categories)) {
    for (const cat of data.categories) {
      if (Array.isArray(cat.items)) {
        for (const it of cat.items) {
          if (it?.title) trendingTitles.push(it.title);
        }
      }
    }
  }

  const result: ChitroboxTrendingData = { hotSearches, trendingTitles };
  setCached(ck, result, 300);
  return result;
}
