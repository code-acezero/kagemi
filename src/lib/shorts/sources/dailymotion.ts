/**
 * Dailymotion Public API Short-Drama Adapter (https://api.dailymotion.com)
 * Zero auth, zero subscription lock, zero paywall.
 * Fetches full vertical short-drama seasons/compilations in English Sub & Dub.
 */

import { ShortDramaItem, ShortDramaDetail } from '../types';

const API_BASE = 'https://api.dailymotion.com/videos';
const FIELDS = 'id,title,thumbnail_720_url,thumbnail_url,duration,views_total,description,url,embed_url,created_time';

const feedCache = new Map<string, { timestamp: number; data: { items: ShortDramaItem[]; total: number; hasMore: boolean } }>();
const FEED_TTL = 20 * 60 * 1000;

function formatViews(n?: number): string {
  if (!n || n <= 0) return '';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

function formatDuration(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function mapVideoToItem(v: any): ShortDramaItem {
  const title = (v?.title || 'Full Short Drama').trim();
  const cover = v?.thumbnail_720_url || v?.thumbnail_url || '/images/no-poster.png';
  const embedUrl = `https://www.dailymotion.com/embed/video/${v.id}`;
  const isHindi = /hindi/i.test(title);
  const year = v?.created_time
    ? new Date(v.created_time * 1000).getFullYear().toString()
    : '2026';

  return {
    id: `dm_${v.id}`,
    source: 'dailymotion',
    sourceName: 'Dailymotion',
    title,
    cover,
    poster: cover,
    banner: cover,
    description:
      (v?.description || '').replace(/<[^>]*>/g, '').trim() ||
      `Full unlocked short drama season (${formatDuration(v?.duration) || 'HD'}) streaming free via Dailymotion.`,
    totalEpisodes: 1,
    language: isHindi ? 'Hindi Dub' : 'English Sub',
    tags: [
      'Dailymotion',
      'Full Season',
      isHindi ? 'Hindi Dub' : 'English Sub',
      'Unlocked',
    ],
    views: formatViews(v?.views_total),
    releaseYear: year,
    status: 'Completed',
    isUnlocked: true,
    firstEpisodeStream: embedUrl,
  };
}

export async function getDailymotionShortsFeed(
  query: string = 'short drama full episodes english sub',
  page: number = 1,
  limit: number = 20
): Promise<{ items: ShortDramaItem[]; total: number; hasMore: boolean }> {
  const safePage = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const cacheKey = `dm_${query}_${safePage}_${safeLimit}`;

  const cached = feedCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < FEED_TTL) {
    return cached.data;
  }

  try {
    const url = `${API_BASE}?search=${encodeURIComponent(query)}&fields=${FIELDS}&limit=${safeLimit}&page=${safePage}&sort=trending`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 900 },
    });

    if (!res.ok) return { items: [], total: 0, hasMore: false };
    const json = await res.json();
    const list: any[] = Array.isArray(json?.list) ? json.list : [];

    // Filter out tiny clips (< 2 min) so only real short drama episodes/full seasons appear
    const items = list
      .filter((v) => Number(v?.duration || 0) >= 120)
      .map(mapVideoToItem);

    const data = {
      items,
      total: Number(json?.total) || items.length,
      hasMore: Boolean(json?.has_more),
    };

    feedCache.set(cacheKey, { timestamp: Date.now(), data });
    return data;
  } catch (err: any) {
    console.warn('[Dailymotion Feed Error]:', err.message);
    return { items: [], total: 0, hasMore: false };
  }
}

export async function searchDailymotionShorts(
  query: string,
  page: number = 1
): Promise<ShortDramaItem[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await getDailymotionShortsFeed(`${q} short drama`, page, 20);
  return res.items;
}

export async function getDailymotionShortDetail(id: string): Promise<ShortDramaDetail | null> {
  const videoId = id.replace(/^dm_/, '');
  try {
    const res = await fetch(`https://api.dailymotion.com/video/${encodeURIComponent(videoId)}?fields=${FIELDS}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) return null;
    const v = await res.json();
    const base = mapVideoToItem(v);
    const embedUrl = `https://www.dailymotion.com/embed/video/${videoId}`;

    return {
      ...base,
      episodes: [
        {
          episodeNumber: 1,
          title: `Full Season${v?.duration ? ` · ${formatDuration(v.duration)}` : ''}`,
          streamUrl: embedUrl,
          type: 'embed',
          duration: formatDuration(v?.duration),
          thumbnail: base.cover,
          source: 'dailymotion',
        },
      ],
      recommendations: [],
    };
  } catch (err: any) {
    console.warn('[Dailymotion Detail Error]:', err.message);
    return null;
  }
}
