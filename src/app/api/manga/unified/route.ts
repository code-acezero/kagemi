import { NextRequest, NextResponse } from 'next/server';
import {
  fetchAnimePlanetSource,
  fetchMangaFireSource,
  fetchWebtoonsSource,
  mergeMangaSources,
} from '@/lib/mangaSources';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface UnifiedCacheEntry {
  payload: any;
  freshUntil: number;
  staleUntil: number;
}

const unifiedCache = new Map<string, UnifiedCacheEntry>();
const unifiedInFlight = new Map<string, Promise<any>>();
const FRESH_MS = 5 * 60 * 1000;
const STALE_MS = 30 * 60 * 1000;

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const { searchParams } = new URL(req.url);
  const limit = Math.max(8, Math.min(48, parseInt(searchParams.get('limit') || '24', 10) || 24));
  const sourceFilter = (searchParams.get('source') || 'all').toLowerCase();
  const cacheKey = `${sourceFilter}:${limit}`;

  const now = Date.now();
  const hit = unifiedCache.get(cacheKey);
  if (hit && now <= hit.freshUntil) {
    return NextResponse.json(
      { ...hit.payload, latencyMs: Date.now() - startedAt },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800',
          'X-Kagemi-Cache': 'HIT',
        },
      }
    );
  }

  const refresh = async () => {
    const tasks = [];
    if (sourceFilter === 'all' || sourceFilter === 'webtoons') {
      tasks.push(fetchWebtoonsSource(limit));
    }
    if (sourceFilter === 'all' || sourceFilter === 'mangafire') {
      tasks.push(fetchMangaFireSource(limit));
    }
    if (sourceFilter === 'all' || sourceFilter === 'anime-planet') {
      tasks.push(fetchAnimePlanetSource());
    }

    const results = await Promise.all(tasks);
    const { items, sourcesActive, sourcesDegraded } = mergeMangaSources(results);
    const payload = {
      ok: true,
      count: items.length,
      items: items.slice(0, limit),
      sourcesActive,
      sourcesDegraded,
      updatedAt: new Date().toISOString(),
    };
    const ts = Date.now();
    unifiedCache.set(cacheKey, {
      payload,
      freshUntil: ts + FRESH_MS,
      staleUntil: ts + STALE_MS,
    });
    return payload;
  };

  if (hit && now <= hit.staleUntil) {
    if (!unifiedInFlight.has(cacheKey)) {
      const p = refresh().finally(() => unifiedInFlight.delete(cacheKey));
      unifiedInFlight.set(cacheKey, p);
    }
    return NextResponse.json(
      { ...hit.payload, latencyMs: Date.now() - startedAt },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800',
          'X-Kagemi-Cache': 'STALE',
        },
      }
    );
  }

  let pending = unifiedInFlight.get(cacheKey);
  if (!pending) {
    pending = refresh().finally(() => unifiedInFlight.delete(cacheKey));
    unifiedInFlight.set(cacheKey, pending);
  }
  const payload = await pending;

  return NextResponse.json(
    { ...payload, latencyMs: Date.now() - startedAt },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800',
        'X-Kagemi-Cache': 'MISS',
      },
    }
  );
}
