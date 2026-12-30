import type { ExploreItem, ExploreRealm, ExploreTasteProfile } from './exploreEngine';
import type { KagemiIconName } from '@/components/UIx/KagemiIcons';

// ── Curated Moods (8 unique KagemiIcons, zero Sparkles, zero duplicates) ─────

export type HomeMoodId =
  | 'all'
  | 'adrenaline'
  | 'mind'
  | 'cozy'
  | 'dark'
  | 'romance'
  | 'epic'
  | 'quick';

export interface HomeMoodOption {
  id: HomeMoodId;
  label: string;
  tagline: string;
  icon: KagemiIconName;
  genres: string[];
  preferredRealms: Exclude<ExploreRealm, 'all'>[];
  formatBoost?: string[];
  minScore?: number;
}

export const HOME_MOODS: HomeMoodOption[] = [
  {
    id: 'all',
    label: 'Everything',
    tagline: 'Balanced cross-realm mix tuned to right now',
    icon: 'globe',
    genres: [],
    preferredRealms: ['anime', 'cinema', 'drama', 'donghua', 'manga', 'hindi', 'shorts'],
  },
  {
    id: 'adrenaline',
    label: 'Adrenaline',
    tagline: 'High-stakes battles, chases, and kinetic momentum',
    icon: 'bolt',
    genres: ['action', 'martial arts', 'shounen', 'sports', 'adventure', 'crime', 'war'],
    preferredRealms: ['anime', 'donghua', 'cinema', 'hindi'],
    formatBoost: ['TV', 'MOVIE', 'ONA'],
  },
  {
    id: 'mind',
    label: 'Mind-Bending',
    tagline: 'Twists, mysteries, and layered psychological hooks',
    icon: 'scan',
    genres: ['mystery', 'psychological', 'thriller', 'sci-fi', 'seinen', 'crime'],
    preferredRealms: ['cinema', 'anime', 'drama', 'manga'],
    minScore: 6.8,
  },
  {
    id: 'cozy',
    label: 'Cozy & Warm',
    tagline: 'Gentle humor, comfort worlds, and easy pacing',
    icon: 'sun',
    genres: ['slice of life', 'comedy', 'music', 'family', 'adventure'],
    preferredRealms: ['anime', 'manga', 'drama', 'hindi'],
  },
  {
    id: 'dark',
    label: 'Dark Fantasy',
    tagline: 'Shadows, curses, forbidden magic, and grit',
    icon: 'moon',
    genres: ['dark fantasy', 'horror', 'supernatural', 'fantasy', 'thriller', 'seinen'],
    preferredRealms: ['anime', 'donghua', 'manga', 'drama'],
  },
  {
    id: 'romance',
    label: 'Heartfelt',
    tagline: 'Tender drama, slow-burn bonds, and emotional payoff',
    icon: 'star',
    genres: ['romance', 'drama', 'slice of life', 'music'],
    preferredRealms: ['drama', 'anime', 'manga', 'cinema', 'shorts'],
  },
  {
    id: 'epic',
    label: 'Epic Worlds',
    tagline: 'Sweeping sagas, cultivation realms, and grand lore',
    icon: 'flame',
    genres: ['fantasy', 'adventure', 'historical', 'isekai', 'martial arts', 'sci-fi', 'mecha'],
    preferredRealms: ['donghua', 'anime', 'cinema', 'manga'],
    minScore: 6.5,
  },
  {
    id: 'quick',
    label: 'Quick Watch',
    tagline: 'Bite-sized shorts, sharp films, and fast reads',
    icon: 'smartphone',
    genres: ['comedy', 'revenge', 'billionaire', 'romance', 'thriller'],
    preferredRealms: ['shorts', 'cinema', 'manga'],
    formatBoost: ['SHORT', 'MOVIE', 'OVA', 'TV SHORT', 'WEBTOON'],
  },
];

// ── Time-of-Day Contextual Prior (runs locally, zero server tracking) ────────

export interface TimeContext {
  period: 'morning' | 'afternoon' | 'evening' | 'late-night';
  greeting: string;
  subtitle: string;
  realmWeights: Partial<Record<Exclude<ExploreRealm, 'all'>, number>>;
  genreBoosts: Record<string, number>;
}

export function getTimeContext(now = new Date()): TimeContext {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) {
    return {
      period: 'morning',
      greeting: 'Good morning',
      subtitle: 'Fresh drops, light reads, and crisp starts across every realm',
      realmWeights: { anime: 0.14, manga: 0.18, shorts: 0.14, hindi: 0.08 },
      genreBoosts: { 'slice of life': 0.22, comedy: 0.18, adventure: 0.12, music: 0.1 },
    };
  }
  if (hour >= 12 && hour < 18) {
    return {
      period: 'afternoon',
      greeting: 'Afternoon pick',
      subtitle: 'Momentum-packed simulcasts, donghua sagas, and sharp series',
      realmWeights: { anime: 0.16, donghua: 0.14, hindi: 0.12, cinema: 0.12, drama: 0.1 },
      genreBoosts: { action: 0.18, shounen: 0.14, sports: 0.12, fantasy: 0.12 },
    };
  }
  if (hour >= 18 && hour < 23) {
    return {
      period: 'evening',
      greeting: 'Tonight on Kagemi',
      subtitle: 'Prime-time features, top dramas, and live seasonal broadcasts',
      realmWeights: { cinema: 0.18, drama: 0.16, anime: 0.18, hindi: 0.14, donghua: 0.12 },
      genreBoosts: { drama: 0.14, fantasy: 0.12, action: 0.12, sci: 0.08, 'sci-fi': 0.12 },
    };
  }
  return {
    period: 'late-night',
    greeting: 'Late-night cinema',
    subtitle: 'Atmosphere-heavy thrillers, quiet romances, and bingeable gems',
    realmWeights: { cinema: 0.16, drama: 0.16, manga: 0.14, shorts: 0.14, anime: 0.14 },
    genreBoosts: { thriller: 0.22, mystery: 0.2, psychological: 0.2, horror: 0.14, romance: 0.12 },
  };
}

// ── Seeded PRNG for reproducible session / shuffle bandit exploration ────────

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Normalized Similarity for MMR Diversity Re-Ranking ───────────────────────

function normalizeTitleKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\s*\((?:hindi\s*dub(?:bed)?|eng(?:lish)?\s*dub(?:bed)?|dual\s*audio)\)\s*/gi, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function jaccardGenres(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a.map((g) => g.toLowerCase()));
  const setB = new Set(b.map((g) => g.toLowerCase()));
  let inter = 0;
  setA.forEach((g) => {
    if (setB.has(g)) inter++;
  });
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

function itemSimilarity(a: ExploreItem, b: ExploreItem): number {
  const realmMatch = a.realm === b.realm ? 0.42 : 0;
  const genreSim = jaccardGenres(a.genres, b.genres) * 0.48;
  const fmtMatch = a.format && b.format && a.format === b.format ? 0.1 : 0;
  return realmMatch + genreSim + fmtMatch;
}

// ── Multi-Objective Scoring Functions ────────────────────────────────────────

function bayesianQuality(item: ExploreItem): number {
  const r = item.score && item.score > 0 ? Math.min(10, Math.max(0, item.score)) : 7.0;
  const v = item.voteCount && item.voteCount > 0 ? item.voteCount : 240;
  const m = 650;
  const C = 7.15;
  const q = (v * r + m * C) / (v + m);
  return Math.max(0, Math.min(1, q / 10));
}

function popularityNorm(item: ExploreItem): number {
  const p = Math.max(0, item.popularity || 0);
  if (p <= 0) return 0.42;
  return Math.min(1, Math.log10(p + 10) / 5.4);
}

function freshnessScore(item: ExploreItem, nowMs: number): number {
  if (item.updatedAt && item.updatedAt > 0) {
    const ageDays = Math.max(0, (nowMs - item.updatedAt) / 86_400_000);
    return Math.exp((-Math.LN2 * ageDays) / 42);
  }
  const currentYear = new Date(nowMs).getFullYear();
  if (item.year && item.year >= currentYear - 1) return 0.84;
  if (item.year && item.year >= currentYear - 3) return 0.62;
  if (item.year && item.year >= currentYear - 8) return 0.42;
  return 0.34;
}

function tasteAffinity(item: ExploreItem, taste: ExploreTasteProfile): { score: number; reason: string | null } {
  if (!taste || taste.updatedAt === 0) return { score: 0, reason: null };
  let total = 0;
  let topGenre: string | null = null;
  let topGenreWeight = 0;

  const realmW = taste.realms?.[item.realm] || 0;
  if (realmW > 0) {
    total += Math.min(0.45, realmW / 18);
  }

  for (const g of item.genres) {
    const w = taste.genres?.[g.toLowerCase()] || 0;
    if (w > 0) {
      total += Math.min(0.2, w / 28);
      if (w > topGenreWeight) {
        topGenreWeight = w;
        topGenre = g;
      }
    }
  }

  if (item.isHindi && taste.hindiAffinity > 0) {
    total += Math.min(0.28, taste.hindiAffinity / 16);
  }

  const capped = Math.min(1, total);
  if (capped < 0.14) return { score: capped, reason: null };
  if (topGenre) return { score: capped, reason: `Because you like ${topGenre}` };
  if (item.isHindi && taste.hindiAffinity > 1) return { score: capped, reason: 'Hindi pick for you' };
  return { score: capped, reason: 'Matched to your taste' };
}

function moodMatch(item: ExploreItem, mood: HomeMoodOption): number {
  if (mood.id === 'all') return 0.5;
  let score = 0;
  const lowerGenres = item.genres.map((g) => g.toLowerCase());
  const genreHits = mood.genres.filter((mg) =>
    lowerGenres.some((lg) => lg.includes(mg) || mg.includes(lg))
  ).length;

  if (genreHits > 0) score += Math.min(0.68, 0.34 + (genreHits - 1) * 0.17);
  if (mood.preferredRealms.includes(item.realm)) score += 0.18;
  if (mood.formatBoost && item.format && mood.formatBoost.includes(item.format.toUpperCase())) {
    score += 0.22;
  }
  if (mood.minScore && (item.score || 0) >= mood.minScore) score += 0.08;
  if (mood.id === 'quick' && item.realm === 'shorts') score += 0.26;
  return Math.min(1, score);
}

// ── Deduplicate cross-realm candidate pool cleanly ───────────────────────────

export function dedupeHomePool(items: ExploreItem[]): ExploreItem[] {
  const seenKey = new Set<string>();
  const seenTitleRealm = new Set<string>();
  const out: ExploreItem[] = [];

  for (const it of items) {
    if (!it || !it.key || !it.title || !it.poster) continue;
    if (seenKey.has(it.key)) continue;
    const tk = `${it.realm}:${normalizeTitleKey(it.title)}`;
    if (seenTitleRealm.has(tk)) continue;
    seenKey.add(it.key);
    seenTitleRealm.add(tk);
    out.push(it);
  }
  return out;
}

// ── Maximal Marginal Relevance (MMR) Diversity Re-Ranker ─────────────────────

export interface ScoredCandidate {
  item: ExploreItem;
  rel: number;
  reason: string;
}

export function mmrSelect(
  scored: ScoredCandidate[],
  limit: number,
  lambda = 0.7,
  maxPerRealm?: number
): ScoredCandidate[] {
  const pool = [...scored].sort((a, b) => b.rel - a.rel);
  const selected: ScoredCandidate[] = [];
  const realmCounts = new Map<string, number>();

  while (selected.length < limit && pool.length > 0) {
    let bestIdx = -1;
    let bestMmr = -Infinity;

    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      if (maxPerRealm) {
        const count = realmCounts.get(cand.item.realm) || 0;
        if (count >= maxPerRealm) continue;
      }

      let maxSim = 0;
      for (let j = 0; j < selected.length; j++) {
        const sim = itemSimilarity(cand.item, selected[j].item);
        if (sim > maxSim) maxSim = sim;
      }

      const mmr = lambda * cand.rel - (1 - lambda) * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    const [picked] = pool.splice(bestIdx, 1);
    selected.push(picked);
    realmCounts.set(picked.item.realm, (realmCounts.get(picked.item.realm) || 0) + 1);
  }

  return selected;
}

// ── Full Home Slate Builder ──────────────────────────────────────────────────

export interface HomeSlateResult {
  isColdStart: boolean;
  timeContext: TimeContext;
  activeMood: HomeMoodOption;
  spotlight: ScoredCandidate[];
  bento: ScoredCandidate[];
  doubleFeature: ScoredCandidate[];
  topTen: ScoredCandidate[];
  forYou: ScoredCandidate[];
  hiddenGems: ScoredCandidate[];
  shelves: {
    anime: ExploreItem[];
    hindi: ExploreItem[];
    donghua: ExploreItem[];
    cinema: ExploreItem[];
    drama: ExploreItem[];
    manga: ExploreItem[];
    shorts: ExploreItem[];
  };
}

export interface BuildHomeSlateInput {
  pools: {
    all: ExploreItem[];
    anime: ExploreItem[];
    hindi: ExploreItem[];
    donghua: ExploreItem[];
    cinema: ExploreItem[];
    drama: ExploreItem[];
    manga: ExploreItem[];
    shorts: ExploreItem[];
  };
  taste: ExploreTasteProfile;
  moodId: HomeMoodId;
  seed: string;
  excludeKeys?: Set<string>;
}

export function buildHomeSlate(input: BuildHomeSlateInput): HomeSlateResult {
  const { pools, taste, moodId, seed, excludeKeys } = input;
  const nowMs = Date.now();
  const timeContext = getTimeContext(new Date(nowMs));
  const activeMood = HOME_MOODS.find((m) => m.id === moodId) || HOME_MOODS[0];
  const isColdStart = !taste || taste.updatedAt === 0 || (Object.keys(taste.realms || {}).length === 0 && Object.keys(taste.genres || {}).length === 0);
  const rand = seededRand(hashString(`${seed}:${moodId}:${timeContext.period}`));

  // Combine all realm pools into a single clean master pool
  const master = dedupeHomePool([
    ...pools.all,
    ...pools.anime,
    ...pools.cinema,
    ...pools.drama,
    ...pools.donghua,
    ...pools.hindi,
    ...pools.manga,
    ...pools.shorts,
  ]);

  const recentSet = new Set(taste?.recentKeys || []);
  const savedSet = new Set(taste?.savedKeys || []);

  // Compute multi-objective relevance score for every candidate
  const scoredAll: ScoredCandidate[] = master.map((item) => {
    const q = bayesianQuality(item);
    const pop = popularityNorm(item);
    const fresh = freshnessScore(item, nowMs);
    const tasteRes = tasteAffinity(item, taste);
    const mood = moodMatch(item, activeMood);
    const momentum = item.isRising ? 0.14 : Math.min(0.12, item.momentumBoost || 0);
    const timeRealm = timeContext.realmWeights[item.realm] || 0;
    const timeGenre = item.genres.reduce(
      (acc, g) => Math.max(acc, timeContext.genreBoosts[g.toLowerCase()] || 0),
      0
    );

    // Slight penalty for already-in-progress or recently opened items so discovery stays fresh
    const seenPenalty =
      (excludeKeys?.has(item.key) ? 0.22 : 0) +
      (recentSet.has(item.key) ? 0.1 : 0) +
      (savedSet.has(item.key) ? 0.04 : 0);

    // Adaptive weights: shift smoothly between Cold-Start hook and Personalized precision
    const baseRel = isColdStart
      ? 0.34 * q + 0.22 * pop + 0.18 * fresh + 0.16 * mood + 0.05 * timeRealm + 0.05 * timeGenre + momentum
      : 0.26 * q + 0.14 * pop + 0.14 * fresh + 0.22 * tasteRes.score + 0.16 * mood + 0.04 * timeRealm + 0.04 * timeGenre + momentum;

    // Gentle ε-greedy exploration jitter (±0.045) for lively revisit rotation
    const banditJitter = (rand() - 0.5) * 0.09;
    const rel = Math.max(0, Math.min(1.4, baseRel + banditJitter - seenPenalty));

    let reason = 'Popular right now';
    if (moodId !== 'all' && mood >= 0.55) reason = `${activeMood.label} pick`;
    else if (tasteRes.reason) reason = tasteRes.reason;
    else if (item.isRising) reason = 'Rising fast';
    else if (q >= 0.8) reason = 'Critically acclaimed';
    else if (fresh >= 0.82) reason = 'Fresh release';
    else if (timeGenre >= 0.16) reason = `${timeContext.greeting} pick`;

    return { item, rel, reason };
  });

  // 1. Spotlight (6 cinematic widescreen heroes, strict cross-realm diversity max 2 per realm)
  const heroEligible = scoredAll.filter(
    (s) => Boolean(s.item.backdrop && s.item.poster && s.item.overview && s.item.realm !== 'shorts')
  );
  const heroPool = heroEligible.length >= 6
    ? heroEligible
    : scoredAll.filter((s) => Boolean((s.item.backdrop || s.item.poster) && s.item.realm !== 'shorts'));

  const spotlight = mmrSelect(heroPool, 6, 0.66, 2);
  const usedTopKeys = new Set<string>(spotlight.map((s) => s.item.key));

  // 2. Editorial Bento (5 asymmetric highlights, zero repeats from Spotlight!)
  const bentoCandidates = scoredAll.filter(
    (s) => !usedTopKeys.has(s.item.key) && s.item.realm !== 'shorts'
  );
  const bentoLeadPool = bentoCandidates.filter((s) => Boolean(s.item.backdrop && s.item.overview));
  const bentoLead = mmrSelect(bentoLeadPool.length > 0 ? bentoLeadPool : bentoCandidates, 1, 0.72);
  const bentoRestPool = bentoCandidates.filter((s) => !bentoLead.some((l) => l.item.key === s.item.key));
  const bento = [...bentoLead, ...mmrSelect(bentoRestPool, 4, 0.62, 1)];
  bento.forEach((b) => usedTopKeys.add(b.item.key));

  // 3. Double Feature (2 maximally distinct widescreen masterpieces, zero repeats from Spotlight/Bento)
  const doublePool = scoredAll.filter(
    (s) => !usedTopKeys.has(s.item.key) && Boolean(s.item.backdrop) && s.item.realm !== 'shorts'
  );
  const doubleFeature = mmrSelect(doublePool, 2, 0.52, 1);
  doubleFeature.forEach((d) => usedTopKeys.add(d.item.key));

  // 4. Top 10 Cross-Realm Ranked Rail (zero repeats from Spotlight/Bento/Double Feature)
  const topTenPool = scoredAll
    .filter((s) => !usedTopKeys.has(s.item.key) && s.item.realm !== 'shorts')
    .map((s) => ({
      ...s,
      rel: s.rel * 0.65 + bayesianQuality(s.item) * 0.22 + popularityNorm(s.item) * 0.13,
    }));
  const topTen = mmrSelect(topTenPool, 10, 0.68, 3);
  topTen.forEach((t) => usedTopKeys.add(t.item.key));

  // 5. Personalized "For You" / Exploration Bandit Rail (18 picks, ~20% wild exploration gems)
  const forYouPool = scoredAll.filter((s) => !usedTopKeys.has(s.item.key));
  const exploited = mmrSelect(forYouPool, 14, 0.68, 4);
  const exploitedKeys = new Set(exploited.map((e) => e.item.key));

  const wildPool = forYouPool
    .filter((s) => !exploitedKeys.has(s.item.key) && bayesianQuality(s.item) >= 0.72)
    .sort(() => rand() - 0.5)
    .slice(0, 4)
    .map((s) => ({ ...s, reason: 'Hidden gem' }));

  const forYou = [...exploited];
  wildPool.forEach((gem, i) => {
    const insertAt = Math.min(forYou.length, 3 + i * 4);
    forYou.splice(insertAt, 0, gem);
  });

  // 6. Hidden Gems (high Bayesian quality, lower mainstream popularity — true underrated picks)
  const gemPool = scoredAll
    .filter(
      (s) =>
        !usedTopKeys.has(s.item.key) &&
        !exploitedKeys.has(s.item.key) &&
        (s.item.score || 0) >= 7.2 &&
        popularityNorm(s.item) <= 0.76
    )
    .map((s) => ({
      ...s,
      rel: bayesianQuality(s.item) * 0.62 + (1 - popularityNorm(s.item)) * 0.38,
    }));
  const hiddenGems = mmrSelect(gemPool, 12, 0.58, 3);

  // 7. Re-rank each realm shelf gently by active mood + quality while keeping rich depth
  const rankShelf = (items: ExploreItem[], max: number) => {
    const deduped = dedupeHomePool(items);
    if (moodId === 'all') return deduped.slice(0, max);
    return [...deduped]
      .sort((a, b) => {
        const sa = moodMatch(a, activeMood) * 0.55 + bayesianQuality(a) * 0.3 + popularityNorm(a) * 0.15;
        const sb = moodMatch(b, activeMood) * 0.55 + bayesianQuality(b) * 0.3 + popularityNorm(b) * 0.15;
        return sb - sa;
      })
      .slice(0, max);
  };

  return {
    isColdStart,
    timeContext,
    activeMood,
    spotlight,
    bento,
    doubleFeature,
    topTen,
    forYou: forYou.slice(0, 18),
    hiddenGems,
    shelves: {
      anime: rankShelf(pools.anime, 18),
      hindi: rankShelf(pools.hindi, 18),
      donghua: rankShelf(pools.donghua, 18),
      cinema: rankShelf(pools.cinema, 18),
      drama: rankShelf(pools.drama, 18),
      manga: rankShelf(pools.manga, 18),
      shorts: rankShelf(pools.shorts, 18),
    },
  };
}
