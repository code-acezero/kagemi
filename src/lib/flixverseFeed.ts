import { DramaCard } from '@/lib/omni';

export type FeedMode = 'smart' | 'trending' | 'top_rated' | 'newest';

export interface TasteProfile {
  countries: Record<string, number>;
  categories: Record<string, number>;
  hindiAffinity: number;
  recentIds: string[];
  updatedAt: number;
}

export interface FlixverseFeedMeta {
  updatedAt: string;
  hotSignals: string[];
  liveSourceActive: boolean;
  totalUniqueTitles: number;
}

const TASTE_STORAGE_KEY = 'kagemi_flix_taste_v1';
const WATCHLIST_STORAGE_KEY = 'kagemi_flix_watchlist_v1';

// ── Title Normalization Helpers ───────────────────────────────────────────────

export function normalizeFeedTitle(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function cleanHotSignalLabel(raw: string): string {
  return (raw || '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ── Time-of-Day Editorial Context ─────────────────────────────────────────────

export function getEditorialGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Morning picks';
  if (hour >= 12 && hour < 17) return 'Afternoon cinema';
  if (hour >= 17 && hour < 22) return 'Curated for tonight';
  return 'Late night stream';
}

export function formatRelativeSync(iso?: string): string {
  if (!iso) return 'Synced live';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Synced live';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Updated just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `Updated ${diffHr}h ago`;
}

// ── Client-Side Taste Profile (Personalization) ───────────────────────────────

const EMPTY_TASTE: TasteProfile = {
  countries: {},
  categories: {},
  hindiAffinity: 0,
  recentIds: [],
  updatedAt: 0,
};

export function getTasteProfile(): TasteProfile {
  if (typeof window === 'undefined') return EMPTY_TASTE;
  try {
    const raw = window.localStorage.getItem(TASTE_STORAGE_KEY);
    if (!raw) return EMPTY_TASTE;
    const parsed = JSON.parse(raw);
    return {
      countries: parsed?.countries || {},
      categories: parsed?.categories || {},
      hindiAffinity: Number(parsed?.hindiAffinity) || 0,
      recentIds: Array.isArray(parsed?.recentIds) ? parsed.recentIds.slice(0, 40) : [],
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return EMPTY_TASTE;
  }
}

export function recordTasteInteraction(item: DramaCard): void {
  if (typeof window === 'undefined' || !item?.id) return;
  try {
    const profile = getTasteProfile();
    const countryKey = (item.country || '').trim().toLowerCase();
    const categoryKey = (item.isMovie ? 'movie' : item.category || 'drama').trim().toLowerCase();

    if (countryKey) {
      profile.countries[countryKey] = Math.min(20, (profile.countries[countryKey] || 0) + 1);
    }
    if (categoryKey) {
      profile.categories[categoryKey] = Math.min(20, (profile.categories[categoryKey] || 0) + 1);
    }
    if (item.isHindi) {
      profile.hindiAffinity = Math.min(20, profile.hindiAffinity + 1);
    }

    profile.recentIds = [item.id, ...profile.recentIds.filter((id) => id !== item.id)].slice(0, 40);
    profile.updatedAt = Date.now();
    window.localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

// ── Client-Side Watchlist Storage ─────────────────────────────────────────────

const WATCHLIST_EVENT = 'kagemi-flix-watchlist-changed';

export function getWatchlistMap(): Record<string, DramaCard> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function isInWatchlist(id: string): boolean {
  if (!id || typeof window === 'undefined') return false;
  const map = getWatchlistMap();
  return Boolean(map[id]);
}

export function toggleWatchlist(item: DramaCard): boolean {
  if (typeof window === 'undefined' || !item?.id) return false;
  try {
    const map = getWatchlistMap();
    const exists = Boolean(map[item.id]);
    if (exists) {
      delete map[item.id];
    } else {
      map[item.id] = {
        id: item.id,
        slug: item.slug || item.id,
        title: item.title,
        image: item.image,
        poster: item.poster,
        backdrop: item.backdrop,
        type: item.type,
        category: item.category,
        isMovie: item.isMovie,
        episode: item.episode,
        year: item.year,
        country: item.country,
        isHindi: item.isHindi,
        score: item.score,
      };
    }
    window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(WATCHLIST_EVENT, { detail: { id: item.id, saved: !exists } }));
    return !exists;
  } catch {
    return false;
  }
}

export function subscribeWatchlist(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(WATCHLIST_EVENT, handler);
  return () => window.removeEventListener(WATCHLIST_EVENT, handler);
}

// ── Smart Multi-Signal Scoring Algorithm ──────────────────────────────────────

function parseNumericScore(score?: string): number {
  const n = Number(score);
  return Number.isFinite(n) && n > 0 ? Math.min(10, n) : 6.8;
}

function parseYear(item: DramaCard): number {
  if (item.releaseDate) {
    const y = Number(String(item.releaseDate).slice(0, 4));
    if (Number.isFinite(y) && y > 1900) return y;
  }
  const y = Number(item.year);
  return Number.isFinite(y) && y > 1900 ? y : 2020;
}

/**
 * Bayesian weighted rating (smooths out low-vote outliers).
 * C = global prior mean (~7.0), m = minimum vote threshold (~80).
 */
function bayesianQuality(rating: number, voteCount = 60): number {
  const C = 7.0;
  const m = 80;
  const v = Math.max(0, voteCount);
  return (v / (v + m)) * rating + (m / (v + m)) * C;
}

function freshnessScore(item: DramaCard, currentYear: number): number {
  const year = parseYear(item);
  const age = Math.max(0, currentYear - year);

  let base = 0;
  if (age === 0) base = 24;
  else if (age === 1) base = 19;
  else if (age === 2) base = 13;
  else if (age <= 4) base = 8;
  else if (age <= 8) base = 5;
  else {
    // Timeless acclaim bonus for classic high-rated titles
    const rating = parseNumericScore(item.score);
    base = rating >= 8.2 ? 9 : 3;
  }

  if (item.isFresh) base += 6;
  if (item.releaseDate) {
    const releasedTs = Date.parse(item.releaseDate);
    if (Number.isFinite(releasedTs)) {
      const daysAgo = (Date.now() - releasedTs) / 86400000;
      if (daysAgo >= -7 && daysAgo <= 30) base += 6;
      else if (daysAgo > 30 && daysAgo <= 120) base += 3;
    }
  }

  return Math.min(30, base);
}

function momentumScore(item: DramaCard): number {
  let pts = 0;
  const pop = Number(item.popularity) || 0;
  if (pop > 0) {
    pts += Math.min(18, Math.log10(pop + 1) * 6.8);
  }
  if (item.isTrending) pts += 12;
  if (item.momentumBoost) pts += Math.min(14, item.momentumBoost);
  return Math.min(32, pts);
}

function tasteScore(item: DramaCard, profile: TasteProfile): number {
  if (!profile || profile.updatedAt === 0) return 0;
  let pts = 0;

  const countryKey = (item.country || '').trim().toLowerCase();
  const categoryKey = (item.isMovie ? 'movie' : item.category || 'drama').trim().toLowerCase();

  if (countryKey && profile.countries[countryKey]) {
    pts += Math.min(10, profile.countries[countryKey] * 2);
  }
  if (categoryKey && profile.categories[categoryKey]) {
    pts += Math.min(6, profile.categories[categoryKey] * 1.5);
  }
  if (item.isHindi && profile.hindiAffinity > 0) {
    pts += Math.min(5, profile.hindiAffinity);
  }
  // Slight anti-repetition penalty for very recently clicked items in Smart Mix
  if (profile.recentIds.slice(0, 5).includes(item.id)) {
    pts -= 4;
  }

  return pts;
}

export function scoreDramaCard(
  item: DramaCard,
  mode: FeedMode = 'smart',
  profile: TasteProfile = EMPTY_TASTE,
  currentYear = new Date().getFullYear()
): number {
  const rawRating = parseNumericScore(item.score);
  const bayes = bayesianQuality(rawRating, item.voteCount);
  const qualityPts = bayes * 3.0; // ~0–30
  const freshPts = freshnessScore(item, currentYear); // 0–30
  const momPts = momentumScore(item); // 0–32
  const personalPts = tasteScore(item, profile); // -4–21
  const audioBonus = item.isHindi ? 2.5 : 0;
  const completenessBonus = item.backdrop && item.overview ? 2 : 0;

  switch (mode) {
    case 'trending':
      return momPts * 1.65 + freshPts * 0.75 + qualityPts * 0.45;
    case 'top_rated':
      return qualityPts * 1.9 + momPts * 0.3 + completenessBonus;
    case 'newest':
      return freshPts * 1.85 + momPts * 0.55 + qualityPts * 0.35;
    case 'smart':
    default:
      return qualityPts * 1.0 + freshPts * 0.9 + momPts * 1.05 + personalPts + audioBonus + completenessBonus;
  }
}

// ── Diversity Interleaving (Prevents Monotone Runs) ───────────────────────────

function getDiversityKey(item: DramaCard): string {
  const cat = item.isMovie ? 'movie' : (item.category || 'drama');
  const ctry = (item.country || item.type || 'global').toLowerCase();
  return `${cat}:${ctry}`;
}

export function interleaveDiverse(items: DramaCard[], maxConsecutiveSame = 2): DramaCard[] {
  if (items.length <= 3) return items;

  const pool = [...items];
  const result: DramaCard[] = [];

  while (pool.length > 0) {
    const lastKey = result.length > 0 ? getDiversityKey(result[result.length - 1]) : null;
    const secondLastKey = result.length > 1 ? getDiversityKey(result[result.length - 2]) : null;
    const avoidKey = maxConsecutiveSame <= 1
      ? lastKey
      : (lastKey && lastKey === secondLastKey ? lastKey : null);

    let pickIdx = 0;
    if (avoidKey) {
      const altIdx = pool.findIndex((it) => getDiversityKey(it) !== avoidKey);
      if (altIdx !== -1) pickIdx = altIdx;
    }

    result.push(pool.splice(pickIdx, 1)[0]);
  }

  return result;
}

export function rankFeed(
  items: DramaCard[],
  mode: FeedMode = 'smart',
  options?: { diversify?: boolean; limit?: number; profile?: TasteProfile }
): DramaCard[] {
  const seen = new Set<string>();
  const unique: DramaCard[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }

  const profile = options?.profile ?? getTasteProfile();
  const currentYear = new Date().getFullYear();

  const scored = unique
    .map((item) => ({
      item,
      score: scoreDramaCard(item, mode, profile, currentYear),
    }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);

  const shouldDiversify = options?.diversify ?? (mode === 'smart' || mode === 'trending');
  const finalItems = shouldDiversify ? interleaveDiverse(scored, mode === 'smart' ? 1 : 2) : scored;

  return options?.limit ? finalItems.slice(0, options.limit) : finalItems;
}

/**
 * Deduplicate titles across rows while never starving a row below `minKeep`.
 */
export function filterAlreadyShown(
  items: DramaCard[],
  shownIds: Set<string>,
  minKeep = 8
): DramaCard[] {
  const fresh = items.filter((it) => it?.id && !shownIds.has(it.id));
  if (fresh.length >= minKeep) return fresh;
  // Backfill if too many were filtered out
  const extras = items.filter((it) => it?.id && shownIds.has(it.id));
  return [...fresh, ...extras.slice(0, Math.max(0, minKeep - fresh.length))];
}
