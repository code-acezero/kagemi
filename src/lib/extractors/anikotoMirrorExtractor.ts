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
  watchPrefix?: string;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Ordered live, non-CF-challenged mirrors (anikoto.cz skipped due to CF challenge)
const MIRRORS: MirrorDef[] = [
  { name: 'anikototv', base: 'https://anikototv.bz', searchPath: '/filter?keyword=' },
  { name: '9animez', base: 'https://9animez.org', searchPath: '/filter?keyword=' },
  { name: 'anichi', base: 'https://anichi.cz', searchPath: '/search?keyword=', watchPrefix: '/anime/' },
  { name: 'anichi-bz', base: 'https://anichi.bz', searchPath: '/search?keyword=', watchPrefix: '/anime/' },
  { name: 'anichi-moe', base: 'https://anichi.moe', searchPath: '/search?keyword=', watchPrefix: '/anime/' },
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

  // Normalize ordinal season numbers so "Season 2" matches "2nd Season" / "s2" cleanly
  const seasonNumOf = (str: string) => {
    const m = str.match(/\b(?:season\s*(\d+)|(\d+)(?:st|nd|rd|th)\s*season|s(\d+))\b/i);
    return m ? m[1] || m[2] || m[3] : '';
  };
  const qSeason = seasonNumOf(queryTitle);
  const sSeason = seasonNumOf(slug.replace(/-/g, ' '));
  if (qSeason !== sSeason) return ratio * 0.45;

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

  // Find candidate /watch/... or /anime/... links
  const candidates = new Set<string>();
  const linkRegex = mirror.watchPrefix
    ? /href="(https?:\/\/[^"]+\/anime\/[^"]+|\/anime\/[^"]+)"/gi
    : /href="(https?:\/\/[^"]+\/watch\/[^"]+|\/watch\/[^"]+)"/gi;
  for (const m of searchHtml.matchAll(linkRegex)) {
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
  const watchPageUrl = mirror.watchPrefix ? cleanWatchBase : `${cleanWatchBase}/ep-${epNum}`;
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

  // Extract Anichi KuMapper attributes (data-mal, data-slug, data-timestamp) when present
  const epTagMatch = epHtml.match(new RegExp(`<(?:a|li)[^>]*data-num="${epNum}"[^>]*>`, 'i'));
  const epTag = epTagMatch ? epTagMatch[0] : '';
  const mapMal = epTag.match(/data-mal="([^"]+)"/i)?.[1] || '';
  const mapSlug = epTag.match(/data-slug="([^"]+)"/i)?.[1] || '';
  const mapTs = epTag.match(/data-timestamp="([^"]+)"/i)?.[1] || '';

  // Fetch server list JSON for this episode (+ KuMapper external sources in parallel)
  const [srvListRaw, mapperRaw] = await Promise.all([
    fetchText(
      `${mirror.base}/ajax/server/list?servers=${encodeURIComponent(epIds)}`,
      {
        'User-Agent': UA,
        Referer: watchPageUrl,
        'X-Requested-With': 'XMLHttpRequest',
      },
      4200
    ),
    mapMal && mapSlug && mapTs
      ? fetchText(
          `https://mapper.nekostream.site/api/mal/${encodeURIComponent(mapMal)}/${encodeURIComponent(mapSlug)}/${encodeURIComponent(mapTs)}`,
          {
            'User-Agent': UA,
            Referer: `${mirror.base}/`,
            Origin: mirror.base,
          },
          4200
        )
      : Promise.resolve(null),
  ]);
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

  // Resolve ALL server embed URLs concurrently to extract maximum direct HLS/MP4 streams
  await Promise.allSettled(
    pendingLinks.map(async (item, idx) => {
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

  if (servers.length === 0 && !mapperRaw) return null;

  // Merge KuMapper external stream URLs (Vidstream / Vibe-Stream / Kiwi-Stream) when present
  if (mapperRaw) {
    try {
      const mPayload = JSON.parse(mapperRaw);
      for (const [sourceKey, entry] of Object.entries<any>(mPayload || {})) {
        if (sourceKey === 'status' || !entry || typeof entry !== 'object') continue;
        for (const bucket of ['sub', 'dub'] as const) {
          const streamUrl = String(entry?.[bucket]?.url || '').trim();
          if (!streamUrl || !streamUrl.startsWith('http') || seenUrls.has(streamUrl)) continue;
          seenUrls.add(streamUrl);
          const shortName = shortServerLabel(sourceKey, streamUrl, bucket);
          const isM3u8 = /\.m3u8(\?|$)/i.test(streamUrl);
          const isMp4 = /\.mp4(\?|$)/i.test(streamUrl);
          servers.push({
            serverId: `mapper-${sourceKey}-${bucket}`,
            serverName: shortName,
            url: streamUrl,
            type: isM3u8 ? 'm3u8' : isMp4 ? 'mp4' : 'embed',
            referer: 'https://mapper.nekostream.site/',
            audio: bucket,
            source: 'anichi-mapper',
          });
        }
      }
    } catch {}
  }

  if (servers.length === 0) return null;
  return { mirrorUsed: mirror.name, servers, subtitles, intro, outro };
}

/**
 * Fetches playable HLS/MP4/embed servers across multiple live mirrors in parallel,
 * merging all unique server copies so watch pages have maximum working backups.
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

  // Query top 6 distinct live mirror groups in parallel to load maximum extracted HLS & backup copies
  const primaryBatch = MIRRORS.slice(0, 6);
  const settled = await Promise.allSettled(
    primaryBatch.map((mirror) => resolveFromMirror(mirror, cleanTitle, epNum))
  );

  const mergedServers: AnikotoMirrorServer[] = [];
  const seenUrls = new Set<string>();
  const usedMirrors: string[] = [];
  let subtitles: Array<{ url: string; lang: string; default?: boolean }> = [];
  let intro: { start: number; end: number } | undefined;
  let outro: { start: number; end: number } | undefined;

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled' || !outcome.value) continue;
    const res = outcome.value;
    if (!usedMirrors.includes(res.mirrorUsed)) usedMirrors.push(res.mirrorUsed);
    if (!subtitles.length && res.subtitles.length) subtitles = res.subtitles;
    if (!intro && res.intro) intro = res.intro;
    if (!outro && res.outro) outro = res.outro;
    for (const s of res.servers) {
      if (!s?.url || seenUrls.has(s.url)) continue;
      seenUrls.add(s.url);
      mergedServers.push(s);
    }
  }

  // Also query remaining backup mirrors in parallel when fewer than 2 direct HLS streams were found
  const hlsCount = mergedServers.filter((s) => s.type === 'm3u8').length;
  if (hlsCount < 2 && MIRRORS.length > 6) {
    const fallbackSettled = await Promise.allSettled(
      MIRRORS.slice(6).map((mirror) => resolveFromMirror(mirror, cleanTitle, epNum))
    );
    for (const outcome of fallbackSettled) {
      if (outcome.status !== 'fulfilled' || !outcome.value) continue;
      const res = outcome.value;
      if (!usedMirrors.includes(res.mirrorUsed)) usedMirrors.push(res.mirrorUsed);
      if (!subtitles.length && res.subtitles.length) subtitles = res.subtitles;
      if (!intro && res.intro) intro = res.intro;
      if (!outro && res.outro) outro = res.outro;
      for (const s of res.servers) {
        if (!s?.url || seenUrls.has(s.url)) continue;
        seenUrls.add(s.url);
        mergedServers.push(s);
      }
    }
  }

  // Always order extracted direct HLS first, then MP4, then Embeds
  const tier = (t: AnikotoMirrorServer['type']) => (t === 'm3u8' ? 0 : t === 'mp4' ? 1 : 2);
  mergedServers.sort((a, b) => tier(a.type) - tier(b.type));

  if (mergedServers.length === 0) return null;

  const combined: AnikotoMirrorResult = {
    mirrorUsed: usedMirrors.join(',') || 'anikoto-mirrors',
    servers: mergedServers,
    subtitles,
    intro,
    outro,
  };
  if (resultCache.size > 300) {
    const oldest = resultCache.keys().next().value;
    if (oldest) resultCache.delete(oldest);
  }
  resultCache.set(cacheKey, { data: combined, expiry: Date.now() + CACHE_TTL_MS });
  return combined;
}
