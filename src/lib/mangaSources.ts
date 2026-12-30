import type { ExploreItem } from '@/lib/exploreEngine';

export type MangaSourceId = 'mangadex' | 'webtoons' | 'mangafire' | 'anime-planet';

export interface MangaSourceResult {
  source: MangaSourceId;
  ok: boolean;
  items: ExploreItem[];
  error?: string;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface CacheEntry {
  res: MangaSourceResult;
  freshUntil: number;
  staleUntil: number;
}

const sourceCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<MangaSourceResult>>();
const FRESH_TTL_MS = 10 * 60 * 1000;
const STALE_TTL_MS = 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 60 * 60 * 1000; // Skip known 403/SPA shells for 1h

function getCachedEntry(key: string): { entry: CacheEntry; isStale: boolean } | null {
  const hit = sourceCache.get(key);
  if (!hit) return null;
  const now = Date.now();
  if (now > hit.staleUntil) {
    sourceCache.delete(key);
    return null;
  }
  return { entry: hit, isStale: now > hit.freshUntil };
}

function setCached(key: string, res: MangaSourceResult) {
  const now = Date.now();
  const ttl = res.ok ? FRESH_TTL_MS : NEGATIVE_TTL_MS;
  const stale = res.ok ? STALE_TTL_MS : NEGATIVE_TTL_MS;
  sourceCache.set(key, { res, freshUntil: now + ttl, staleUntil: now + stale });
}

async function runWithSwr(
  key: string,
  fetcher: () => Promise<MangaSourceResult>
): Promise<MangaSourceResult> {
  const hit = getCachedEntry(key);
  if (hit && !hit.isStale) return hit.entry.res;

  const existing = inFlight.get(key);
  if (existing) return hit ? hit.entry.res : existing;

  const task = fetcher()
    .then((res) => {
      setCached(key, res);
      return res;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, task);

  // Instant stale-while-revalidate response (<1ms!)
  if (hit) {
    task.catch(() => {});
    return hit.entry.res;
  }
  return task;
}

function decodeEntities(raw: string): string {
  return (raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTitleKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function titleCase(slug: string): string {
  return (slug || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function proxyImg(url: string, referer: string): string {
  if (!url) return '/images/no-poster.png';
  return `/api/proxy?url=${encodeURIComponent(url)}&referer=${encodeURIComponent(referer)}`;
}

// ── 1. WEBTOONS.COM Live Scraper ────────────────────────────────────────────

export async function fetchWebtoonsSource(limit = 28): Promise<MangaSourceResult> {
  const cacheKey = `webtoons:${limit}`;
  return runWithSwr(cacheKey, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);

    try {
      const resp = await fetch('https://www.webtoons.com/en/', {
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: controller.signal,
        cache: 'no-store',
      });

      if (!resp.ok) {
        return { source: 'webtoons', ok: false, items: [], error: `HTTP ${resp.status}` };
      }

      const html = await resp.text();
      const seen = new Set<string>();
      const items: ExploreItem[] = [];

      const anchorRe =
        /<a[^>]+href="(https:\/\/www\.webtoons\.com\/en\/([a-z0-9-]+)\/([a-z0-9-]+)\/list\?title_no=(\d+))"[^>]*>([\s\S]*?)<\/a>/gi;

      let match: RegExpExecArray | null;
      while ((match = anchorRe.exec(html)) !== null && items.length < limit) {
        const [, url, genreSlug, titleSlug, titleNo, inner] = match;
        if (!titleNo || seen.has(titleNo)) continue;

        const imgMatch = inner.match(/src="(https:\/\/webtoon-phinf\.pstatic\.net\/[^"]+)"/i);
        if (!imgMatch) continue;

        const altMatch = inner.match(/alt="([^"]+)"/i);
        const title = decodeEntities(altMatch?.[1] || titleCase(titleSlug));
        if (!title) continue;

        const isMature = /data-title-content-rating-mature="true"/i.test(inner);
        const genre = titleCase(genreSlug);
        seen.add(titleNo);

        items.push({
          id: `wt_${titleNo}`,
          key: `manga:wt_${titleNo}`,
          realm: 'manga',
          title,
          poster: proxyImg(imgMatch[1], 'https://www.webtoons.com/'),
          href: url,
          format: 'WEBTOON',
          status: 'ONGOING',
          genres: genre ? [genre] : ['Webtoon'],
          ageRating: isMature ? '18+' : undefined,
          isAdult: isMature,
          popularity: Math.max(100, 10000 - items.length * 180),
          updatedAt: Date.now() - items.length * 60_000,
        });
      }

      return {
        source: 'webtoons',
        ok: items.length > 0,
        items,
        ...(items.length === 0 ? { error: 'No items parsed' } : {}),
      };
    } catch (err: any) {
      return {
        source: 'webtoons',
        ok: false,
        items: [],
        error: err?.message || 'Fetch failed',
      };
    } finally {
      clearTimeout(timer);
    }
  });
}

// ── 2. MANGAFIRE.TO Adapter (fast timeout + 1h negative cache) ──────────────

export async function fetchMangaFireSource(limit = 20): Promise<MangaSourceResult> {
  const cacheKey = `mangafire:${limit}`;
  return runWithSwr(cacheKey, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);

    try {
      const resp = await fetch('https://mangafire.to/home', {
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: controller.signal,
        cache: 'no-store',
      });

      if (!resp.ok) {
        return { source: 'mangafire', ok: false, items: [], error: `HTTP ${resp.status}` };
      }

      const html = await resp.text();
      const seen = new Set<string>();
      const items: ExploreItem[] = [];

      const cardRe =
        /<a[^>]+href="(\/manga\/([^"/?#]+))"[^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      while ((m = cardRe.exec(html)) !== null && items.length < limit) {
        const [, relHref, slug, inner] = m;
        if (!slug || seen.has(slug)) continue;
        const imgMatch = inner.match(/src="(https?:\/\/[^"]+)"/i);
        const altMatch = inner.match(/alt="([^"]+)"/i);
        if (!imgMatch) continue;
        seen.add(slug);
        items.push({
          id: `mf_${slug}`,
          key: `manga:mf_${slug}`,
          realm: 'manga',
          title: decodeEntities(altMatch?.[1] || titleCase(slug)),
          poster: proxyImg(imgMatch[1], 'https://mangafire.to/'),
          href: `https://mangafire.to${relHref}`,
          format: 'MANGA',
          genres: [],
          popularity: Math.max(50, 5000 - items.length * 120),
        });
      }

      return {
        source: 'mangafire',
        ok: items.length > 0,
        items,
        ...(items.length === 0 ? { error: 'Client-rendered SPA shell (no SSR cards)' } : {}),
      };
    } catch (err: any) {
      return { source: 'mangafire', ok: false, items: [], error: err?.message || 'Fetch failed' };
    } finally {
      clearTimeout(timer);
    }
  });
}

// ── 3. ANIME-PLANET Adapter (fast timeout + 1h negative cache) ──────────────

export async function fetchAnimePlanetSource(): Promise<MangaSourceResult> {
  const cacheKey = 'anime-planet';
  return runWithSwr(cacheKey, async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);

    try {
      const resp = await fetch('https://www.anime-planet.com/manga/read-online/', {
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: controller.signal,
        cache: 'no-store',
      });

      if (!resp.ok) {
        return {
          source: 'anime-planet',
          ok: false,
          items: [],
          error: `Origin returned HTTP ${resp.status} (skipped cleanly)`,
        };
      }

      const html = await resp.text();
      if (/cf-browser-verification|Just a moment|turnstile|captcha/i.test(html)) {
        return {
          source: 'anime-planet',
          ok: false,
          items: [],
          error: 'Protected by anti-bot challenge (skipped cleanly)',
        };
      }

      return { source: 'anime-planet', ok: false, items: [], error: 'No SSR entries matched' };
    } catch (err: any) {
      return { source: 'anime-planet', ok: false, items: [], error: err?.message || 'Fetch failed' };
    } finally {
      clearTimeout(timer);
    }
  });
}

// ── Unified Multi-Source Deduplicator ───────────────────────────────────────

export function mergeMangaSources(results: MangaSourceResult[]): {
  items: ExploreItem[];
  sourcesActive: string[];
  sourcesDegraded: { source: string; reason: string }[];
} {
  const seen = new Set<string>();
  const items: ExploreItem[] = [];
  const sourcesActive: string[] = [];
  const sourcesDegraded: { source: string; reason: string }[] = [];

  for (const r of results) {
    if (r.ok && r.items.length > 0) {
      sourcesActive.push(r.source);
      for (const it of r.items) {
        const tk = normalizeTitleKey(it.title);
        if (!tk || seen.has(tk)) continue;
        seen.add(tk);
        items.push(it);
      }
    } else {
      sourcesDegraded.push({ source: r.source, reason: r.error || 'Unavailable' });
    }
  }

  return { items, sourcesActive, sourcesDegraded };
}
