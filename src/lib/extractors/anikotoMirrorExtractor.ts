/**
 * Multi-Mirror Anikoto / HiAnime / AnimeSogo / AniSuge / Anix / AnimixPlay Extractor
 *
 * Queries live non-challenged mirrors in parallel/failover order, resolves SUB & DUB
 * server lists via the standard `/ajax/episode/list` → `/ajax/server/list` → `/ajax/server`
 * endpoints, and runs each discovered embed through the Nholm HLS/MP4 dissector to collect
 * any unencrypted direct streams, WebVTT subtitles, and intro/outro skip markers.
 */

import { dissectMegaPlay, dissectEmbedForDirectMedia } from './embedDissector';

export interface AnikotoMirrorServer {
  serverId: string;
  serverName: string;
  url: string;
  type: 'm3u8' | 'mp4' | 'embed';
  quality?: string;
  referer: string;
  audio: 'sub' | 'dub';
  source: string;
}

export interface AnikotoMirrorResult {
  mirrorUsed: string;
  servers: AnikotoMirrorServer[];
  subtitles: Array<{ url: string; lang: string; default?: boolean }>;
  intro?: { start: number; end: number };
  outro?: { start: number; end: number };
}

interface MirrorDef {
  name: string;
  base: string;
  searchPath: string;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Ordered live, non-CF-challenged mirrors (anikoto.cz excluded when CF-gated)
const MIRRORS: MirrorDef[] = [
  { name: 'anikototv', base: 'https://anikototv.bz', searchPath: '/filter?keyword=' },
  { name: 'hianimez', base: 'https://hianimez.org', searchPath: '/search?keyword=' },
  { name: 'animesogo', base: 'https://animesogo.to', searchPath: '/filter?keyword=' },
  { name: 'anisuge', base: 'https://anisuge.tv', searchPath: '/filter?keyword=' },
  { name: 'anixtv', base: 'https://anixtv.me', searchPath: '/filter?keyword=' },
  { name: 'animixplay', base: 'https://animixplay.cz', searchPath: '/filter?keyword=' },
];

const CACHE_TTL_MS = 10 * 60 * 1000;
const resultCache = new Map<string, { data: AnikotoMirrorResult; expiry: number }>();

function tokenize(str: string): string[] {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !['the', 'and', 'for', 'with', 'from', 'part'].includes(t));
}

function scoreSlugMatch(queryTitle: string, candidateHref: string): number {
  const qTokens = tokenize(queryTitle);
  if (qTokens.length === 0) return 0;
  const slug = candidateHref
    .replace(/^https?:\/\/[^/]+/, '')
    .replace(/^\/(?:watch|anime)\//, '')
    .replace(/\/ep-\d+.*$/, '')
    .replace(/-[a-z0-9]{4,6}$/, '')
    .toLowerCase();
  const sTokens = new Set(tokenize(slug.replace(/-/g, ' ')));
  let hits = 0;
  for (const t of qTokens) {
    if (sTokens.has(t)) hits++;
  }
  const ratio = hits / qTokens.length;
  if (ratio < 0.6) return 0;

  // Penalize unwanted season mismatches if query doesn't specify a season
  const qHasS2 = /\b(?:season\s*2|2nd\s*season|s2)\b/i.test(queryTitle);
  const sHasS2 = /\b(?:season-2|2nd-season|s2)\b/i.test(slug);
  if (qHasS2 !== sHasS2) return ratio * 0.5;

  // Penalize mini-anime / OVA spin-offs unless requested
  const qHasSpecial = /\b(?:mini|ova|special|recap|chibi)\b/i.test(queryTitle);
  const sHasSpecial = /\b(?:mini-anime|ova|special|recap|chibi)\b/i.test(slug);
  if (!qHasSpecial && sHasSpecial) return ratio * 0.35;

  return ratio + (hits / Math.max(sTokens.size, 1)) * 0.25;
}

function shortServerLabel(rawName: string, url: string, audio: 'sub' | 'dub'): string {
  const l = url.toLowerCase();
  let base = rawName.trim();
  if (l.includes('vidtube.site')) base = 'VidTube';
  else if (l.includes('s=bcdn')) base = 'HD-2';
  else if (l.includes('videojs')) base = 'Vidstream';
  else if (l.includes('megaplay.buzz')) base = 'MegaPlay';
  else if (base.length > 14) base = base.slice(0, 14).trim();
  return audio === 'dub' ? `${base} (EN)` : base;
}

async function fetchText(url: string, headers: Record<string, string>, timeoutMs = 4500): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.includes('cf-challenge') || text.includes('Just a moment...')) return null;
    return text;
  } catch {
    return null;
  }
}

async function resolveFromMirror(
  mirror: MirrorDef,
  title: string,
  epNum: number
): Promise<AnikotoMirrorResult | null> {
  const searchUrl = `${mirror.base}${mirror.searchPath}${encodeURIComponent(title)}`;
  const searchHtml = await fetchText(searchUrl, { 'User-Agent': UA, Referer: `${mirror.base}/` }, 4200);
  if (!searchHtml) return null;

  // Find candidate /watch/... links
  const candidates = new Set<string>();
  for (const m of searchHtml.matchAll(/href="(https?:\/\/[^"]+\/watch\/[^"]+|\/watch\/[^"]+)"/gi)) {
    const href = m[1];
    if (href.includes('watch2gether')) continue;
    candidates.add(href.startsWith('http') ? href : `${mirror.base}${href}`);
  }

  let bestUrl = '';
  let bestScore = 0;
  for (const href of candidates) {
    const sc = scoreSlugMatch(title, href);
    if (sc > bestScore) {
      bestScore = sc;
      bestUrl = href;
    }
  }
  if (!bestUrl || bestScore < 0.6) return null;

  // Normalize to requested episode watch page
  const cleanWatchBase = bestUrl.replace(/\/ep-\d+.*$/, '');
  const watchPageUrl = `${cleanWatchBase}/ep-${epNum}`;
  const watchHtml = await fetchText(watchPageUrl, { 'User-Agent': UA, Referer: searchUrl }, 4200);
  if (!watchHtml) return null;

  const idMatch = watchHtml.match(/data-id="(\d+)"/);
  if (!idMatch) return null;
  const animeDataId = idMatch[1];

  // Fetch episode list JSON
  const epListRaw = await fetchText(
    `${mirror.base}/ajax/episode/list/${animeDataId}`,
    {
      'User-Agent': UA,
      Referer: watchPageUrl,
      'X-Requested-With': 'XMLHttpRequest',
    },
    4200
  );
  if (!epListRaw) return null;

  let epHtml = '';
  try {
    const parsed = JSON.parse(epListRaw);
    epHtml = String(parsed?.result || '');
  } catch {
    return null;
  }
  if (!epHtml) return null;

  const epNumPattern = new RegExp(
    `data-num="${epNum}"[^>]*data-ids="([^"]+)"|data-ids="([^"]+)"[^>]*data-num="${epNum}"`,
    'i'
  );
  const epMatch = epHtml.match(epNumPattern);
  const epIds = epMatch ? epMatch[1] || epMatch[2] : '';
  if (!epIds) return null;

  // Fetch server list JSON for this episode
  const srvListRaw = await fetchText(
    `${mirror.base}/ajax/server/list?servers=${encodeURIComponent(epIds)}`,
    {
      'User-Agent': UA,
      Referer: watchPageUrl,
      'X-Requested-With': 'XMLHttpRequest',
    },
    4200
  );
  if (!srvListRaw) return null;

  let srvHtml = '';
  try {
    const parsed = JSON.parse(srvListRaw);
    srvHtml = String(parsed?.result || '');
  } catch {
    return null;
  }
  if (!srvHtml) return null;

  const pendingLinks: Array<{ rawName: string; linkId: string; audio: 'sub' | 'dub' }> = [];
  for (const typeBlock of srvHtml.matchAll(/<div class="type"[^>]*data-type="(sub|dub)"[\s\S]*?<ul>([\s\S]*?)<\/ul>/gi)) {
    const audio = typeBlock[1].toLowerCase() === 'dub' ? 'dub' : 'sub';
    const ul = typeBlock[2];
    for (const li of ul.matchAll(/data-link-id="([^"]+)"[^>]*>([^<]+)<\/li>/gi)) {
      pendingLinks.push({ linkId: li[1], rawName: li[2].trim(), audio });
    }
  }
  if (pendingLinks.length === 0) return null;

  const servers: AnikotoMirrorServer[] = [];
  const seenUrls = new Set<string>();
  let subtitles: Array<{ url: string; lang: string; default?: boolean }> = [];
  let intro: { start: number; end: number } | undefined;
  let outro: { start: number; end: number } | undefined;

  // Resolve all server embed URLs concurrently
  await Promise.allSettled(
    pendingLinks.slice(0, 8).map(async (item, idx) => {
      const raw = await fetchText(
        `${mirror.base}/ajax/server?get=${encodeURIComponent(item.linkId)}`,
        {
          'User-Agent': UA,
          Referer: watchPageUrl,
          'X-Requested-With': 'XMLHttpRequest',
        },
        4000
      );
      if (!raw) return;
      let parsed: any = null;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return;
      }
      const embedUrl = String(parsed?.result?.url || '').trim();
      if (!embedUrl || !embedUrl.startsWith('http') || seenUrls.has(embedUrl)) return;
      seenUrls.add(embedUrl);

      // Pull skip timestamps directly from the mirror JSON
      const skip = parsed?.result?.skip_data;
      if (skip) {
        if (!intro && Array.isArray(skip.intro) && skip.intro.length === 2 && skip.intro[1] > skip.intro[0]) {
          intro = { start: Number(skip.intro[0]), end: Number(skip.intro[1]) };
        }
        if (!outro && Array.isArray(skip.outro) && skip.outro.length === 2 && skip.outro[1] > skip.outro[0]) {
          outro = { start: Number(skip.outro[0]), end: Number(skip.outro[1]) };
        }
      }

      const displayName = shortServerLabel(item.rawName, embedUrl, item.audio);
      let refOrigin = `${mirror.base}/`;
      try {
        refOrigin = `${new URL(embedUrl).origin}/`;
      } catch {}

      // Attempt direct HLS/MP4 dissection (safe, zero-eval, skips DRM)
      try {
        const lower = embedUrl.toLowerCase();
        const dissected =
          lower.includes('megaplay.buzz') || lower.includes('vidtube.site')
            ? await dissectMegaPlay(embedUrl)
            : await dissectEmbedForDirectMedia(embedUrl, `${mirror.base}/`);

        if (dissected.subtitles?.length && subtitles.length === 0) {
          subtitles = dissected.subtitles.map((t: any) => ({
            url: t.url || t.file || '',
            lang: t.lang || t.label || 'English',
            ...(t.default ? { default: true } : {}),
          })).filter((t: any) => Boolean(t.url));
        }
        if (!intro && dissected.intro) intro = dissected.intro;
        if (!outro && dissected.outro) outro = dissected.outro;

        for (let dIdx = 0; dIdx < (dissected.direct?.length || 0); dIdx++) {
          const d = dissected.direct[dIdx];
          if (!d?.url || seenUrls.has(d.url)) continue;
          seenUrls.add(d.url);
          servers.push({
            serverId: `${mirror.name}-${item.audio}-hls-${idx}-${dIdx}`,
            serverName: d.type === 'm3u8' ? `${displayName} HLS` : `${displayName} MP4`,
            url: d.url,
            type: d.type === 'm3u8' ? 'm3u8' : 'mp4',
            quality: d.quality,
            referer: d.referer || refOrigin,
            audio: item.audio,
            source: `${mirror.name}-dissect`,
          });
        }
      } catch {}

      // Always keep the verified playable embed server
      servers.push({
        serverId: `${mirror.name}-${item.audio}-${idx}`,
        serverName: displayName,
        url: embedUrl,
        type: 'embed',
        referer: refOrigin,
        audio: item.audio,
        source: mirror.name,
      });
    })
  );

  if (servers.length === 0) return null;
  return { mirrorUsed: mirror.name, servers, subtitles, intro, outro };
}

/**
 * Fetches playable HLS/MP4/embed servers from the first responding live mirror.
 */
export async function fetchAnikotoMirrorServers(
  title: string,
  epNum: number
): Promise<AnikotoMirrorResult | null> {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle || epNum < 1) return null;

  const cacheKey = `${cleanTitle.toLowerCase()}::${epNum}`;
  const cached = resultCache.get(cacheKey);
  if (cached && Date.now() < cached.expiry) {
    return cached.data;
  }

  for (const mirror of MIRRORS) {
    const res = await resolveFromMirror(mirror, cleanTitle, epNum);
    if (res && res.servers.length > 0) {
      if (resultCache.size > 300) {
        const oldest = resultCache.keys().next().value;
        if (oldest) resultCache.delete(oldest);
      }
      resultCache.set(cacheKey, { data: res, expiry: Date.now() + CACHE_TTL_MS });
      return res;
    }
  }

  return null;
}
