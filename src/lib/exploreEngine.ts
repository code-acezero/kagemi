import type { KagemiIconName } from '@/components/UIx/KagemiIcons';

export type ExploreRealm =
  | 'all'
  | 'anime'
  | 'cinema'
  | 'drama'
  | 'donghua'
  | 'manga'
  | 'hindi'
  | 'shorts';

export type ExploreSort =
  | 'smart'
  | 'trending'
  | 'score'
  | 'newest'
  | 'year'
  | 'title';

export interface ExploreItem {
  id: string;
  key: string; // globally unique `${realm}:${id}`
  realm: Exclude<ExploreRealm, 'all'>;
  title: string;
  altTitles?: string[];
  poster: string;
  backdrop?: string;
  overview?: string;
  href: string;
  format?: string;
  status?: string;
  year?: number;
  score?: number; // 0..10
  voteCount?: number;
  popularity?: number;
  genres: string[];
  badge?: string; // single short subtle label e.g. "EP 12", "Ch. 142", "Hindi"
  ageRating?: string; // e.g. "PG", "13+", "16+", "18+"
  episodeCount?: number;
  totalEpisodes?: number;
  subCount?: number;
  dubCount?: number;
  language?: string;
  country?: string;
  isHindi?: boolean;
  isAdult?: boolean;
  isRising?: boolean;
  momentumBoost?: number;
  updatedAt?: number; // unix ms
  relevanceScore?: number;
  rankScore?: number;
}

export interface ExploreResponse {
  ok: boolean;
  realm: ExploreRealm;
  sort: ExploreSort;
  page: number;
  hasNextPage: boolean;
  totalEstimated: number;
  items: ExploreItem[];
  spotlight?: ExploreItem[];
  forYou?: ExploreItem[];
  rising?: ExploreItem[];
  hotSignals: string[];
  sourcesActive: string[];
  sourcesDegraded: string[];
  latencyMs: number;
  cached?: boolean;
  updatedAt: string;
}

export interface ExploreTasteProfile {
  realms: Record<string, number>;
  genres: Record<string, number>;
  hindiAffinity: number;
  recentKeys: string[];
  savedKeys: string[];
  updatedAt: number;
}

export const EMPTY_TASTE: ExploreTasteProfile = {
  realms: {},
  genres: {},
  hindiAffinity: 0,
  recentKeys: [],
  savedKeys: [],
  updatedAt: 0,
};

// ── Realm & Filter Metadata (Unique KagemiIcon per option, zero Sparkles) ───

export interface RealmOption {
  id: ExploreRealm;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: KagemiIconName;
}

export const EXPLORE_REALMS: RealmOption[] = [
  {
    id: 'all',
    label: 'All Realms',
    shortLabel: 'All',
    subtitle: 'Unified cross-realm discovery across anime, cinema, dramas, manga, and shorts',
    icon: 'globe',
  },
  {
    id: 'anime',
    label: 'Anime',
    shortLabel: 'Anime',
    subtitle: 'Japanese series, films, OVAs, and current seasonal broadcasts',
    icon: 'tv',
  },
  {
    id: 'cinema',
    label: 'Cinema',
    shortLabel: 'Cinema',
    subtitle: 'Global movies, Hollywood hits, Bollywood releases, and acclaimed series',
    icon: 'cinema',
  },
  {
    id: 'drama',
    label: 'Dramas',
    shortLabel: 'Dramas',
    subtitle: 'K-Dramas, C-Dramas, J-Dramas, Thai, and Turkish serialized stories',
    icon: 'layers',
  },
  {
    id: 'donghua',
    label: 'Donghua',
    shortLabel: 'Donghua',
    subtitle: 'Chinese 3D cultivation and 2D animation powered by live AniList data',
    icon: 'flame',
  },
  {
    id: 'manga',
    label: 'Manga',
    shortLabel: 'Manga',
    subtitle: 'Manga, manhwa, manhua, comics, and vertical webtoons via MangaDex',
    icon: 'manga',
  },
  {
    id: 'hindi',
    label: 'Hindi Dub',
    shortLabel: 'Hindi',
    subtitle: 'Hindi dubbed anime series and feature films',
    icon: 'mic',
  },
  {
    id: 'shorts',
    label: 'Shorts',
    shortLabel: 'Shorts',
    subtitle: 'Bite-sized vertical mini-series and fast-paced micro-dramas',
    icon: 'smartphone',
  },
];

export const EXPLORE_SORT_OPTIONS: {
  id: ExploreSort;
  label: string;
  icon: KagemiIconName;
}[] = [
  { id: 'smart', label: 'For You', icon: 'badge-check' },
  { id: 'trending', label: 'Trending', icon: 'flame' },
  { id: 'score', label: 'Top Rated', icon: 'star' },
  { id: 'newest', label: 'Latest', icon: 'clock' },
  { id: 'year', label: 'Release Year', icon: 'calendar' },
  { id: 'title', label: 'Name A–Z', icon: 'sort-az' },
];

export const GENRES_BY_REALM: Record<ExploreRealm, string[]> = {
  all: [
    'Action', 'Adventure', 'Comedy', 'Crime', 'Drama', 'Fantasy',
    'Horror', 'Isekai', 'Mystery', 'Psychological', 'Romance',
    'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller',
  ],
  anime: [
    'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Horror',
    'Isekai', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance',
    'Sci-Fi', 'Seinen', 'Shounen', 'Slice of Life', 'Sports',
    'Supernatural', 'Thriller',
  ],
  cinema: [
    'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary',
    'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Mystery',
    'Romance', 'Sci-Fi', 'Thriller', 'War',
  ],
  drama: [
    'Korean', 'Chinese', 'Japanese', 'Thai', 'Turkish',
    'Romance', 'Action', 'Comedy', 'Crime', 'Drama', 'Fantasy', 'Mystery', 'Thriller',
  ],
  donghua: [
    'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Historical',
    'Martial Arts', 'Mecha', 'Mystery', 'Romance', 'Sci-Fi', 'Supernatural',
  ],
  manga: [
    'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Horror',
    'Isekai', 'Martial Arts', 'Mystery', 'Psychological', 'Romance',
    'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller',
  ],
  hindi: [
    'Action', 'Adventure', 'Comedy', 'Crime', 'Drama', 'Fantasy',
    'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller',
  ],
  shorts: [
    'Romance', 'Revenge', 'Billionaire', 'Drama', 'Fantasy', 'Thriller', 'Hindi',
  ],
};

export const FORMATS_BY_REALM: Record<ExploreRealm, { id: string; label: string }[]> = {
  all: [
    { id: '', label: 'All Formats' },
    { id: 'TV', label: 'Series / TV' },
    { id: 'MOVIE', label: 'Movies' },
    { id: 'OVA', label: 'OVA' },
    { id: 'ONA', label: 'ONA' },
    { id: 'MANGA', label: 'Manga' },
    { id: 'MANHWA', label: 'Manhwa' },
    { id: 'WEBTOON', label: 'Webtoon' },
  ],
  anime: [
    { id: '', label: 'All Formats' },
    { id: 'TV', label: 'TV Series' },
    { id: 'MOVIE', label: 'Movie' },
    { id: 'OVA', label: 'OVA' },
    { id: 'ONA', label: 'ONA' },
    { id: 'SPECIAL', label: 'Special' },
  ],
  cinema: [
    { id: '', label: 'All Cinema' },
    { id: 'MOVIE', label: 'Movies' },
    { id: 'SERIES', label: 'TV Series' },
  ],
  drama: [
    { id: '', label: 'All Regions' },
    { id: 'KR', label: 'K-Drama' },
    { id: 'CN', label: 'C-Drama' },
    { id: 'JP', label: 'J-Drama' },
    { id: 'TH', label: 'Thai Drama' },
    { id: 'TR', label: 'Turkish Drama' },
  ],
  donghua: [
    { id: '', label: 'All Formats' },
    { id: 'ONA', label: 'ONA Series' },
    { id: 'TV', label: 'TV Series' },
    { id: 'MOVIE', label: 'Movie' },
  ],
  manga: [
    { id: '', label: 'All Types' },
    { id: 'manga', label: 'Manga' },
    { id: 'manhwa', label: 'Manhwa' },
    { id: 'manhua', label: 'Manhua' },
    { id: 'webtoon', label: 'Webtoon' },
    { id: 'comic', label: 'Comic' },
  ],
  hindi: [
    { id: '', label: 'All Formats' },
    { id: 'Series', label: 'Series' },
    { id: 'Movie', label: 'Movie' },
  ],
  shorts: [
    { id: '', label: 'All Shorts' },
    { id: 'trending', label: 'Trending' },
    { id: 'hindi', label: 'Hindi' },
    { id: 'english', label: 'English' },
  ],
};

export const STATUS_OPTIONS: { id: string; label: string }[] = [
  { id: '', label: 'Any Status' },
  { id: 'ongoing', label: 'Airing / Ongoing' },
  { id: 'completed', label: 'Completed' },
  { id: 'upcoming', label: 'Upcoming' },
];

export const SEASONS = [
  { id: '', label: 'Any Season' },
  { id: 'WINTER', label: 'Winter' },
  { id: 'SPRING', label: 'Spring' },
  { id: 'SUMMER', label: 'Summer' },
  { id: 'FALL', label: 'Fall' },
];

export const YEARS = Array.from({ length: 2027 - 1995 }, (_, i) => String(2026 - i));

export const REALM_LABELS: Record<Exclude<ExploreRealm, 'all'>, string> = {
  anime: 'Anime',
  cinema: 'Cinema',
  drama: 'Drama',
  donghua: 'Donghua',
  manga: 'Manga',
  hindi: 'Hindi Dub',
  shorts: 'Short',
};

// Normalize legacy URL params (`main` -> `anime`, `movies` -> `cinema`, etc.)
export function normalizeRealm(raw?: string | null): ExploreRealm {
  const v = (raw || '').trim().toLowerCase();
  if (!v || v === 'all' || v === 'global') return 'all';
  if (v === 'main' || v === 'anime') return 'anime';
  if (v === 'movies' || v === 'movie' || v === 'cinema' || v === 'film') return 'cinema';
  if (v === 'drama' || v === 'dramas' || v === 'kdrama' || v === 'cdrama' || v === 'series') return 'drama';
  if (v === 'donghua' || v === 'chinese') return 'donghua';
  if (v === 'manga' || v === 'manhwa' || v === 'manhua' || v === 'webtoon' || v === 'novels') return 'manga';
  if (v === 'hindi' || v === 'dub') return 'hindi';
  if (v === 'shorts' || v === 'short' || v === 'reels') return 'shorts';
  return 'all';
}

export function normalizeSort(raw?: string | null): ExploreSort {
  const v = (raw || '').trim().toLowerCase();
  if (!v || v === 'default' || v === 'smart' || v === 'for-you') return 'smart';
  if (v === 'popular' || v === 'most-viewed' || v === 'trending') return 'trending';
  if (v === 'score' || v === 'rating' || v === 'top-score' || v === 'top_rated') return 'score';
  if (v === 'newest' || v === 'latest' || v === 'latest-updated' || v === 'recent' || v === 'update' || v === 'latest-added') return 'newest';
  if (v === 'year' || v === 'release-date') return 'year';
  if (v === 'title' || v === 'name-az' || v === 'az') return 'title';
  return 'smart';
}

// ── String Normalization & Fuzzy Matching Engine ─────────────────────────────

export function normalizeTitleKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(season|part|cour|s\d+|hindi|dub|sub|eng|dual audio)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getBigrams(str: string): Set<string> {
  const s = str.replace(/\s+/g, '');
  const set = new Set<string>();
  if (s.length < 2) {
    if (s) set.add(s);
    return set;
  }
  for (let i = 0; i < s.length - 1; i++) {
    set.add(s.slice(i, i + 2));
  }
  return set;
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const setA = getBigrams(a);
  const setB = getBigrams(b);
  let overlap = 0;
  for (const bg of setA) {
    if (setB.has(bg)) overlap++;
  }
  return (2 * overlap) / Math.max(1, setA.size + setB.size);
}

/**
 * Multi-signal query relevance score (0..100):
 * Exact match > prefix match > substring > token coverage > bigram fuzzy similarity.
 */
export function computeQueryRelevance(item: ExploreItem, rawQuery: string): number {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return 0;

  const qNorm = normalizeTitleKey(q);
  const qTokens = qNorm.split(' ').filter((w) => w.length > 0);
  const candidates = [item.title, ...(item.altTitles || [])]
    .filter(Boolean)
    .map((t) => t.toLowerCase());

  let best = 0;

  for (const cand of candidates) {
    const cNorm = normalizeTitleKey(cand);
    let score = 0;

    if (cand === q || cNorm === qNorm) {
      score = 100;
    } else if (cand.startsWith(q) || cNorm.startsWith(qNorm)) {
      score = 86;
    } else if (cand.includes(q) || (qNorm && cNorm.includes(qNorm))) {
      score = 72;
    } else {
      const cTokens = new Set(cNorm.split(' ').filter(Boolean));
      let matched = 0;
      for (const qt of qTokens) {
        if (cTokens.has(qt)) {
          matched += 1;
        } else {
          for (const ct of cTokens) {
            if (ct.startsWith(qt) || (qt.length >= 4 && diceSimilarity(qt, ct) >= 0.72)) {
              matched += 0.78;
              break;
            }
          }
        }
      }
      const coverage = qTokens.length > 0 ? matched / qTokens.length : 0;
      const dice = diceSimilarity(qNorm, cNorm);
      score = Math.round(coverage * 56 + dice * 30);
    }

    if (score > best) best = score;
  }

  // Soft genre boost if user searches a genre word directly (e.g. "isekai", "horror")
  if (best < 50 && item.genres.some((g) => g.toLowerCase() === q)) {
    best = Math.max(best, 44);
  }

  return Math.min(100, best);
}

// ── Multi-Signal Smart Ranking Algorithm ─────────────────────────────────────

function bayesianQuality(score?: number, voteCount = 80): number {
  const C = 7.1;
  const m = 110;
  const raw = score && Number.isFinite(score) && score > 0 ? Math.min(10, score) : 6.9;
  const v = Math.max(0, voteCount);
  return (v / (v + m)) * raw + (m / (v + m)) * C;
}

function freshnessValue(item: ExploreItem, currentYear: number): number {
  let pts = 0;
  const y = item.year;
  if (y && y > 1900) {
    const age = Math.max(0, currentYear - y);
    if (age === 0) pts = 26;
    else if (age === 1) pts = 20;
    else if (age === 2) pts = 14;
    else if (age <= 4) pts = 9;
    else if (age <= 8) pts = 5;
    else pts = (item.score ?? 0) >= 8.4 ? 10 : 3;
  } else {
    pts = 10;
  }

  if (item.updatedAt) {
    const daysAgo = (Date.now() - item.updatedAt) / 86400000;
    if (daysAgo <= 7) pts += 7;
    else if (daysAgo <= 30) pts += 4;
  }
  if (/airing|ongoing|releasing/i.test(item.status || '')) {
    pts += 4;
  }

  return Math.min(34, pts);
}

function momentumValue(item: ExploreItem, hotSignalsLower: string[]): number {
  let pts = 0;
  if (item.popularity && item.popularity > 0) {
    pts += Math.min(20, Math.log10(item.popularity + 1) * 4.5);
  }
  if (item.momentumBoost) pts += Math.min(16, item.momentumBoost);
  if (item.isRising) pts += 12;

  if (hotSignalsLower.length > 0) {
    const titleNorm = normalizeTitleKey(item.title);
    if (titleNorm.length >= 3) {
      const hit = hotSignalsLower.some(
        (sig) => sig.length >= 3 && (titleNorm.includes(sig) || sig.includes(titleNorm))
      );
      if (hit) pts += 16;
    }
  }

  return Math.min(38, pts);
}

function tasteAffinityValue(item: ExploreItem, taste: ExploreTasteProfile): number {
  if (!taste || taste.updatedAt === 0) return 0;
  let pts = 0;

  const realmWeight = taste.realms[item.realm] || 0;
  if (realmWeight > 0) pts += Math.min(12, realmWeight * 2.2);

  for (const g of item.genres) {
    const gw = taste.genres[g.toLowerCase()] || 0;
    if (gw > 0) pts += Math.min(4.5, gw * 1.4);
  }
  pts = Math.min(24, pts);

  if (item.isHindi && taste.hindiAffinity > 0) {
    pts += Math.min(5, taste.hindiAffinity);
  }

  // Slight fatigue damping for items clicked moments ago so discovery stays fresh
  if (taste.recentKeys.slice(0, 6).includes(item.key)) {
    pts -= 5;
  }

  return pts;
}

export function scoreExploreItem(
  item: ExploreItem,
  options: {
    sort: ExploreSort;
    query?: string;
    hotSignals?: string[];
    taste?: ExploreTasteProfile;
    currentYear?: number;
  }
): number {
  const {
    sort,
    query = '',
    hotSignals = [],
    taste = EMPTY_TASTE,
    currentYear = new Date().getFullYear(),
  } = options;

  const hotLower = hotSignals.map((s) => normalizeTitleKey(s)).filter(Boolean);
  const quality = bayesianQuality(item.score, item.voteCount) * 3.1; // ~0–31
  const fresh = freshnessValue(item, currentYear); // 0–34
  const mom = momentumValue(item, hotLower); // 0–38
  const affinity = tasteAffinityValue(item, taste); // -5–29
  const mediaPolish = (item.poster && !item.poster.includes('no-poster') ? 4 : -12) +
    (item.backdrop ? 2 : 0) +
    (item.overview && item.overview.length > 40 ? 1.5 : 0);
  const relevance = query.trim() ? computeQueryRelevance(item, query) : 0;

  // When a query is active, relevance leads heavily while quality/momentum break ties
  if (query.trim()) {
    return relevance * 1.65 + quality * 0.45 + mom * 0.4 + affinity * 0.15 + mediaPolish * 0.3;
  }

  // Small fairness nudge for curated discovery feeds that don't expose vote averages (MangaDex / Shorts)
  const realmPrior =
    !query.trim() && (item.realm === 'manga' || item.realm === 'donghua' || item.realm === 'hindi')
      ? 6.5
      : !query.trim() && item.realm === 'shorts'
        ? 4.0
        : 0;

  switch (sort) {
    case 'trending':
      return mom * 1.7 + fresh * 0.8 + quality * 0.45 + mediaPolish + realmPrior * 0.6;
    case 'score':
      return quality * 2.1 + mom * 0.3 + mediaPolish;
    case 'newest':
      return fresh * 1.9 + mom * 0.55 + quality * 0.35 + mediaPolish + realmPrior * 0.4;
    case 'year':
      return ((item.year || 1990) - 1990) * 3.5 + mom * 0.25 + quality * 0.25;
    case 'title':
      return 0; // handled alphabetically below
    case 'smart':
    default:
      return quality * 1.05 + fresh * 0.85 + mom * 1.05 + affinity + mediaPolish + realmPrior;
  }
}

export function deduplicateExploreItems(items: ExploreItem[]): ExploreItem[] {
  const seenKey = new Set<string>();
  const seenRealmTitle = new Map<string, ExploreItem>();
  const result: ExploreItem[] = [];

  for (const item of items) {
    if (!item?.id || !item?.title) continue;
    const key = item.key || `${item.realm}:${item.id}`;
    if (seenKey.has(key)) continue;

    const norm = normalizeTitleKey(item.title);
    const rtKey = norm.length >= 3 ? `${item.realm}:${norm}` : key;
    const existing = seenRealmTitle.get(rtKey);

    if (existing) {
      // Keep the richer record (higher score or has backdrop/overview)
      const existingRich = (existing.backdrop ? 2 : 0) + (existing.overview ? 1 : 0) + (existing.score || 0) * 0.2;
      const newRich = (item.backdrop ? 2 : 0) + (item.overview ? 1 : 0) + (item.score || 0) * 0.2;
      if (newRich > existingRich) {
        const idx = result.indexOf(existing);
        if (idx !== -1) result[idx] = item;
        seenRealmTitle.set(rtKey, item);
      }
      continue;
    }

    seenKey.add(key);
    seenRealmTitle.set(rtKey, item);
    result.push(item);
  }

  return result;
}

/**
 * Interleaves items across realms so "All Realms" never turns into a monotone block
 * while respecting smart relevance ordering.
 */
export function interleaveByRealm(items: ExploreItem[], maxConsecutive = 1): ExploreItem[] {
  if (items.length <= 3) return items;

  const pool = [...items];
  const out: ExploreItem[] = [];
  const lookback = maxConsecutive <= 1 ? 3 : 2;

  while (pool.length > 0) {
    const recentRealms = new Set(out.slice(-lookback).map((x) => x.realm));
    const immediateLast = out.length > 0 ? out[out.length - 1].realm : null;

    let pickIdx = 0;
    const windowEnd = Math.min(pool.length, 24);
    let found = -1;

    // 1. Prefer highest-ranked item in the lookahead window whose realm wasn't in the last few slots
    for (let i = 0; i < windowEnd; i++) {
      if (!recentRealms.has(pool[i].realm)) {
        found = i;
        break;
      }
    }
    // 2. Fallback: at least avoid repeating the immediately preceding realm
    if (found === -1 && immediateLast) {
      found = pool.findIndex((x) => x.realm !== immediateLast);
    }
    if (found !== -1) pickIdx = found;

    out.push(pool.splice(pickIdx, 1)[0]);
  }

  return out;
}

export function rankExploreItems(
  items: ExploreItem[],
  options: {
    sort: ExploreSort;
    realm: ExploreRealm;
    query?: string;
    hotSignals?: string[];
    taste?: ExploreTasteProfile;
    diversify?: boolean;
  }
): ExploreItem[] {
  const unique = deduplicateExploreItems(items);
  const { sort, realm, query = '', hotSignals = [], taste = EMPTY_TASTE } = options;

  if (sort === 'title' && !query.trim()) {
    return [...unique].sort((a, b) => a.title.localeCompare(b.title));
  }

  const hotLower = hotSignals.map((s) => normalizeTitleKey(s)).filter(Boolean);
  const currentYear = new Date().getFullYear();

  const scored = unique
    .map((item) => {
      const titleNorm = normalizeTitleKey(item.title);
      const isSignalHit =
        hotLower.length > 0 &&
        titleNorm.length >= 3 &&
        hotLower.some((sig) => sig.length >= 3 && (titleNorm.includes(sig) || sig.includes(titleNorm)));

      const enriched: ExploreItem = isSignalHit ? { ...item, isRising: true } : item;
      const rankScore = scoreExploreItem(enriched, { sort, query, hotSignals, taste, currentYear });
      const relevanceScore = query.trim() ? computeQueryRelevance(enriched, query) : undefined;
      return { ...enriched, rankScore, relevanceScore };
    })
    .sort((a, b) => (b.rankScore || 0) - (a.rankScore || 0));

  const shouldDiversify =
    options.diversify ?? (realm === 'all' && !query.trim() && (sort === 'smart' || sort === 'trending'));

  return shouldDiversify ? interleaveByRealm(scored, sort === 'smart' ? 1 : 2) : scored;
}

export function formatTasteSummary(taste: ExploreTasteProfile): string | null {
  if (!taste || taste.updatedAt === 0) return null;
  const topRealms = Object.entries(taste.realms)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([r]) => REALM_LABELS[r as Exclude<ExploreRealm, 'all'>] || r);
  const topGenres = Object.entries(taste.genres)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([g]) => g.replace(/\b\w/g, (c) => c.toUpperCase()));

  const parts = [...topRealms, ...topGenres].slice(0, 3);
  return parts.length > 0 ? `Tuned to ${parts.join(' · ')}` : null;
}
