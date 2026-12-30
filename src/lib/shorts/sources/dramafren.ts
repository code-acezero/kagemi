/**
 * DramaFren Free Web Aggregator Adapter (https://v2.dramafren.org)
 * Uses DramaFren's public WordPress REST API to fetch English vertical short dramas
 * and extracts publicly embedded iframe player URLs for full unlocked playback.
 */

import { ShortDramaItem, ShortDramaDetail, ShortDramaEpisode } from '../types';

const WP_API_BASE = 'https://v2.dramafren.org/wp-json/wp/v2';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const feedCache = new Map<string, { timestamp: number; data: { items: ShortDramaItem[]; total: number; hasMore: boolean } }>();
const detailCache = new Map<string, { timestamp: number; data: ShortDramaDetail }>();
const FEED_TTL = 20 * 60 * 1000;
const DETAIL_TTL = 45 * 60 * 1000;

function decodeHtmlEntities(str: string): string {
  return (str || '')
    .replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&#8216;|&lsquo;/g, "'")
    .replace(/&#8220;|&ldquo;|&#8221;|&rdquo;/g, '"')
    .replace(/&#038;|&amp;/g, '&')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/<[^>]*>/g, '')
    .trim();
}

function mapPostToItem(post: any): ShortDramaItem {
  const title = decodeHtmlEntities(post?.title?.rendered || 'Short Drama');
  const excerpt = decodeHtmlEntities(post?.excerpt?.rendered || '');
  const contentHtml = String(post?.content?.rendered || '');
  const inlineImgMatch = contentHtml.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  let featured =
    post?._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
    post?._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium_large?.source_url ||
    post?.yoast_head_json?.og_image?.[0]?.url ||
    post?.jetpack_featured_media_url ||
    inlineImgMatch?.[1] ||
    '';

  // Route DramaFren / i3.wp.com hotlink-sensitive posters through /api/proxy
  if (featured && /^https?:\/\//i.test(featured)) {
    const cleaned = featured.replace(/^https?:\/\/i\d\.wp\.com\//i, 'https://');
    featured = `/api/proxy?url=${encodeURIComponent(cleaned)}&referer=${encodeURIComponent('https://v2.dramafren.org/')}`;
  }

  const year = typeof post?.date === 'string' ? post.date.slice(0, 4) : '2026';

  return {
    id: `df_${post.id}`,
    source: 'dramafren',
    sourceName: 'DramaFren',
    title,
    cover: featured || '/images/no-poster.png',
    poster: featured || '/images/no-poster.png',
    banner: featured || '/images/no-poster.png',
    description: excerpt || `Watch ${title} free with all episodes unlocked via DramaFren.`,
    totalEpisodes: 1,
    language: 'English Sub',
    tags: ['DramaFren', 'Unlocked', 'Full Series', 'Vertical'],
    releaseYear: year,
    status: 'Completed',
    isUnlocked: true,
    firstEpisodeStream: post?.link || '',
  };
}

export async function getDramaFrenFeed(
  page: number = 1,
  perPage: number = 20
): Promise<{ items: ShortDramaItem[]; total: number; hasMore: boolean }> {
  const safePage = Math.max(1, page);
  const safePerPage = Math.min(40, Math.max(1, perPage));
  const cacheKey = `df_feed_${safePage}_${safePerPage}`;

  const cached = feedCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < FEED_TTL) {
    return cached.data;
  }

  try {
    const res = await fetch(
      `${WP_API_BASE}/posts?per_page=${safePerPage}&page=${safePage}&_embed=1`,
      {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
        next: { revalidate: 900 },
      }
    );

    if (!res.ok) {
      return { items: [], total: 0, hasMore: false };
    }

    const total = parseInt(res.headers.get('X-WP-Total') || '0', 10) || 0;
    const totalPages = parseInt(res.headers.get('X-WP-TotalPages') || '1', 10) || 1;
    const posts = await res.json();
    const items = Array.isArray(posts) ? posts.map(mapPostToItem) : [];

    const data = {
      items,
      total: total || items.length,
      hasMore: safePage < totalPages,
    };

    feedCache.set(cacheKey, { timestamp: Date.now(), data });
    return data;
  } catch (err: any) {
    console.warn('[DramaFren Feed Error]:', err.message);
    return { items: [], total: 0, hasMore: false };
  }
}

export async function searchDramaFren(
  query: string,
  page: number = 1
): Promise<ShortDramaItem[]> {
  const q = query.trim();
  if (!q) return [];

  try {
    const res = await fetch(
      `${WP_API_BASE}/posts?search=${encodeURIComponent(q)}&per_page=20&page=${Math.max(1, page)}&_embed=1`,
      {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) return [];
    const posts = await res.json();
    return Array.isArray(posts) ? posts.map(mapPostToItem) : [];
  } catch (err: any) {
    console.warn('[DramaFren Search Error]:', err.message);
    return [];
  }
}

export async function getDramaFrenDetail(idOrPostId: string): Promise<ShortDramaDetail | null> {
  const postId = idOrPostId.replace(/^df_/, '');
  const cacheKey = `df_detail_${postId}`;

  const cached = detailCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < DETAIL_TTL) {
    return cached.data;
  }

  try {
    const res = await fetch(`${WP_API_BASE}/posts/${encodeURIComponent(postId)}?_embed=1`, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return null;
    const post = await res.json();
    const base = mapPostToItem(post);

    const contentHtml: string = post?.content?.rendered || '';
    const episodes: ShortDramaEpisode[] = [];
    const seen = new Set<string>();

    // Extract direct .m3u8 / .mp4 links first if embedded inside post HTML
    const directMatches = contentHtml.matchAll(/https?:\/\/[^"'\s<>]+\.(?:m3u8|mp4)[^"'\s<>]*/gi);
    for (const m of directMatches) {
      const url = m[0];
      if (seen.has(url)) continue;
      seen.add(url);
      episodes.push({
        episodeNumber: episodes.length + 1,
        title: `Episode ${episodes.length + 1}`,
        streamUrl: url,
        type: url.toLowerCase().includes('.mp4') ? 'mp4' : 'hls',
        thumbnail: base.cover,
        source: 'dramafren',
      });
    }

    // Extract iframe embed URLs from post content or linked page
    const iframeMatches = contentHtml.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi);
    for (const m of iframeMatches) {
      const embedUrl = m[1];
      if (seen.has(embedUrl)) continue;
      seen.add(embedUrl);
      episodes.push({
        episodeNumber: episodes.length + 1,
        title: `Part ${episodes.length + 1}`,
        streamUrl: embedUrl,
        type: 'embed',
        thumbnail: base.cover,
        source: 'dramafren',
      });
    }

    // Fallback: fetch the rendered post page if WP content didn't include the iframe
    if (episodes.length === 0 && post?.link) {
      try {
        const pageRes = await fetch(post.link, {
          headers: { 'User-Agent': UA },
          signal: AbortSignal.timeout(7000),
        });
        if (pageRes.ok) {
          const html = await pageRes.text();
          for (const m of html.matchAll(/<iframe[^>]+src=["'](https?:\/\/[^"']+)["']/gi)) {
            const embedUrl = m[1];
            if (seen.has(embedUrl) || /google|doubleclick|facebook|ads/i.test(embedUrl)) continue;
            seen.add(embedUrl);
            episodes.push({
              episodeNumber: episodes.length + 1,
              title: `Full Movie / Part ${episodes.length + 1}`,
              streamUrl: embedUrl,
              type: 'embed',
              thumbnail: base.cover,
              source: 'dramafren',
            });
          }
        }
      } catch {}
    }

    const detail: ShortDramaDetail = {
      ...base,
      totalEpisodes: episodes.length || 1,
      firstEpisodeStream: episodes[0]?.streamUrl || '',
      episodes,
      recommendations: [],
    };

    detailCache.set(cacheKey, { timestamp: Date.now(), data: detail });
    return detail;
  } catch (err: any) {
    console.warn('[DramaFren Detail Error]:', err.message);
    return null;
  }
}
