// src/lib/extractors/streamExtractor.ts
// Kagemi — Nholm Unified Omni-Source Stream Engine
// Aggregates ALL playable sources across Japanese Sub/Dub, English Dub,
// Chinese Donghua (HD/4K HLS + embeds), and Hindi Dub (Blakite + AnimeSalt + Kagemi API)
// with advanced embed JS dissection, dead-host removal, SWR caching,
// in-flight request coalescing, and zero dropped playable streams.

import {
  dissectEmbedForDirectMedia,
  dissectMegaPlay,
  type DissectedEmbedResult,
} from './embedDissector';
import { fetchAnikotoMirrorServers } from './anikotoMirrorExtractor';

export const NHOLM_DEAD_HOSTS_REMOVED = [
  'vidsrc.icu',
  'embed.su',
  'aniwatchtv.to',
  'vidsrc.cc',
  'player.videasy.net',
  'api.consumet.org',
  'desidubanime.me',
  'animesalt.cc',
  'watchanimeworld.in',
  'watchanimeworld.net',
  'player.autoembed.cc',
  'embed.vidrift.net',
  'pkvideo.link',
] as const;

export interface StreamServer {
  serverId: string;
  serverName: string;
  url: string;
  type: 'm3u8' | 'mp4' | 'embed';
  quality?: string;
  referer?: string | null;
  tracks?: any[];
  intro?: { start: number; end: number } | null;
  outro?: { start: number; end: number } | null;
  source?: string; // origin provider tag ('zokoanime' | 'blakite' | 'donghuaworld' | 'embed')
}

export interface AudioTrackOption {
  id: 'jp' | 'en' | 'hi' | 'cn' | 'kr' | 'raw';
  label: string;
  language: string;
  type: 'sub' | 'dub' | 'raw';
  available: boolean;
}

export interface SubtitleTrack {
  url: string;
  lang: string;
  label: string;
  default?: boolean;
}

export interface UnifiedStreamResult {
  audioTracks: AudioTrackOption[];
  servers: Record<string, StreamServer[]>;
  subtitles: SubtitleTrack[];
  intro?: { start: number; end: number } | null;
  outro?: { start: number; end: number } | null;
  totalPlayableCount?: number;
  sourcesChecked?: string[];
  cacheStatus?: 'HIT' | 'STALE' | 'MISS';
}

// ── Bounded SWR Cache + In-Flight Deduplication ──────────────────────────────
interface CacheEntry {
  freshUntil: number;
  staleUntil: number;
  data: UnifiedStreamResult;
}

const MAX_STREAM_CACHE = 450;
const FRESH_TTL_MS = 30 * 60 * 1000; // 30 minutes fresh
const STALE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours stale-while-revalidate

const streamCache = new Map<string, CacheEntry>();
const streamInFlight = new Map<string, Promise<UnifiedStreamResult>>();

function pruneStreamCache() {
  if (streamCache.size <= MAX_STREAM_CACHE) return;
  const oldest = streamCache.keys().next().value;
  if (oldest) streamCache.delete(oldest);
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Universal XOR decryptor for ZokoAnime obfuscated window.__P
export function xorDecrypt(base64Str: string, key = 'otaku-embed-v1'): string {
  try {
    let binary: Uint8Array;
    if (typeof Buffer !== 'undefined') {
      binary = Buffer.from(base64Str, 'base64');
    } else if (typeof atob !== 'undefined') {
      const raw = atob(base64Str);
      binary = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) binary[i] = raw.charCodeAt(i);
    } else {
      return '';
    }

    const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
    const keyBytes = encoder
      ? encoder.encode(key)
      : new Uint8Array(Array.from(key).map((c) => c.charCodeAt(0)));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary[i] ^ keyBytes[i % keyBytes.length];
    }

    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(out);
    }
    return String.fromCharCode.apply(null, Array.from(out));
  } catch {
    return '';
  }
}

/**
 * 1. ZOKOANIME DIRECT MAL EXTRACTOR (Primary Sub & English Dub + Playable Embed Fallback)
 */
export async function fetchZokoMalStream(
  malId: number | string,
  episode: number | string,
  mode: 'sub' | 'dub' = 'sub'
): Promise<{
  url: string | null;
  embedUrl: string;
  embedPlayable: boolean;
  subtitles: SubtitleTrack[];
  intro?: { start: number; end: number } | null;
  outro?: { start: number; end: number } | null;
}> {
  const embedUrl = `https://zokoanime.video/stream/mal/${malId}/${episode}/${mode}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);

    const res = await fetch(embedUrl, {
      headers: {
        'User-Agent': UA,
        Referer: 'https://hianime.at/',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { url: null, embedUrl, embedPlayable: false, subtitles: [] };
    }
    const html = await res.text();
    const isErrorPage =
      /NOT\s*FOUND\.|\/\/\s*ERROR|couldn't find anything to play|episode may have been removed/i.test(
        html
      );
    if (isErrorPage) {
      return { url: null, embedUrl, embedPlayable: false, subtitles: [] };
    }

    const pMatch = html.match(/window\.__P\s*=\s*["']([^"']+)["']/i);
    if (!pMatch) {
      return { url: null, embedUrl, embedPlayable: true, subtitles: [] };
    }

    const decrypted = xorDecrypt(pMatch[1]);
    if (!decrypted) return { url: null, embedUrl, embedPlayable: true, subtitles: [] };

    const parsed = JSON.parse(decrypted);
    const subtitles: SubtitleTrack[] = Array.isArray(parsed?.subtitles)
      ? parsed.subtitles
          .filter((s: any) => s && s.src)
          .map((s: any) => ({
            url: s.src,
            lang: s.lang || 'en',
            label: s.label || s.lang || 'English',
            default: Boolean(s.default || s.lang === 'en'),
          }))
      : [];

    return {
      url: parsed?.src || null,
      embedUrl,
      embedPlayable: true,
      subtitles,
      intro: parsed?.intro || parsed?.skip?.intro || null,
      outro: parsed?.outro || parsed?.skip?.outro || null,
    };
  } catch {
    return { url: null, embedUrl, embedPlayable: false, subtitles: [] };
  }
}

/**
 * 2. HINDI DUB EXTRACTOR (Blakite / Rumble Cloud CDN)
 */
export async function fetchBlakiteHindiStream(
  title: string,
  episode: number | string
): Promise<StreamServer[] | null> {
  try {
    const {
      checkHindiDub,
      getBlakiteDetail,
      getBlakiteStreamUrl,
      extractSeasonInfo,
      findEpisodeInBlakite,
    } = await import('../blakite');

    const epNum = Number(episode);
    if (isNaN(epNum) || epNum <= 0) return null;

    const checkResult = await checkHindiDub(title, epNum);
    if (!checkResult?.available || !checkResult.id || !checkResult.episodeAvailable) {
      return null;
    }

    let targetSlug: string | null = checkResult.matchedEpisode?.id || null;
    if (!targetSlug) {
      const detailData = await getBlakiteDetail(checkResult.id);
      if (!detailData || !detailData.episodes?.length) return null;
      const qInfo = extractSeasonInfo(title);
      const epObj = findEpisodeInBlakite(
        detailData.episodes as any,
        qInfo.season,
        epNum,
        qInfo.isSeasonExplicit
      );
      if (!epObj) return null;
      targetSlug = epObj.id;
    }
    if (!targetSlug) return null;

    const watchData = await getBlakiteStreamUrl(targetSlug);
    if (!watchData || !watchData.url) return null;

    const isM3U8 = watchData.isM3U8 === true || watchData.url.includes('.m3u8');
    return [
      {
        serverId: 'rumble-cdn-hi',
        serverName: 'Rumble Cloud (HI)',
        url: watchData.url,
        type: isM3U8 ? 'm3u8' : 'mp4',
        referer: 'https://blakiteapi.xyz/',
        source: 'blakite',
      },
    ];
  } catch (err) {
    console.warn('[Blakite Hindi Extractor Error]', err);
    return null;
  }
}

/**
 * 2B. ENGLISH DUB EXTRACTOR (Blakite / Rumble Cloud CDN)
 */
export async function fetchBlakiteEnglishStream(
  title: string,
  episode: number | string
): Promise<StreamServer[] | null> {
  try {
    const {
      checkEnglishDub,
      getBlakiteDetail,
      getBlakiteStreamUrl,
      extractSeasonInfo,
      findEpisodeInBlakite,
    } = await import('../blakite');

    const epNum = Number(episode);
    if (isNaN(epNum) || epNum <= 0) return null;

    const checkResult = await checkEnglishDub(title, epNum);
    if (!checkResult?.available || !checkResult.id || !checkResult.episodeAvailable) {
      return null;
    }

    let targetSlug: string | null = checkResult.matchedEpisode?.id || null;
    if (!targetSlug) {
      const detailData = await getBlakiteDetail(checkResult.id);
      if (!detailData || !detailData.episodes?.length) return null;
      const qInfo = extractSeasonInfo(title);
      const epObj = findEpisodeInBlakite(
        detailData.episodes as any,
        qInfo.season,
        epNum,
        qInfo.isSeasonExplicit
      );
      if (!epObj) return null;
      targetSlug = epObj.id;
    }
    if (!targetSlug) return null;

    const watchData = await getBlakiteStreamUrl(targetSlug);
    if (!watchData || !watchData.url) return null;

    const isM3U8 = watchData.isM3U8 === true || watchData.url.includes('.m3u8');
    return [
      {
        serverId: 'blakite-cloud-dub',
        serverName: 'Blakite Cloud (EN)',
        url: watchData.url,
        type: isM3U8 ? 'm3u8' : 'mp4',
        referer: 'https://blakiteapi.xyz/',
        source: 'blakite',
      },
    ];
  } catch (err) {
    console.warn('[Blakite English Extractor Error]', err);
    return null;
  }
}

/**
 * 2C. ANIMESALT / HPI MULTI-SERVER HINDI EXTRACTOR
 * Uses https://anime-api-ashen-chi.vercel.app (animesalt.me v2 JSON API).
 * Returns ALL playable servers (AbyssPlayer, TheNeoZen, DesiDub P2P, VidMoly, etc.).
 * Note: Skips ASN/IP-locked direct vmpx.online URLs (403 on client IP) and uses their playable embed URL instead.
 */
function normalizeMatchKey(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractTargetSeason(title: string): { baseTitle: string; season: number; explicit: boolean } {
  const raw = (title || '').trim();
  let season = 1;
  let explicit = false;

  const sMatch =
    raw.match(/\bseason\s*(\d+)\b/i) ||
    raw.match(/\bs(\d+)\b/i) ||
    raw.match(/\b(\d+)(?:st|nd|rd|th)\s*season\b/i);
  if (sMatch) {
    season = Math.max(1, parseInt(sMatch[1], 10));
    explicit = true;
  } else if (/\bpart\s*(\d+)\b/i.test(raw)) {
    const pMatch = raw.match(/\bpart\s*(\d+)\b/i);
    if (pMatch) {
      season = Math.max(1, parseInt(pMatch[1], 10));
      explicit = true;
    }
  } else if (/\bfinal\s*season\b/i.test(raw)) {
    season = 4;
    explicit = true;
  } else {
    const rMatch = raw.match(/(?:^|\s|\()(VI|IV|V|III|II)(?:\s*[:\-\(\]]|\s*$)/i);
    if (rMatch) {
      const map: Record<string, number> = { II: 2, III: 3, IV: 4, V: 5, VI: 6 };
      season = map[rMatch[1].toUpperCase()] || 1;
      explicit = true;
    }
  }

  const baseTitle = raw
    .replace(/\(tv\)|\(movie\)|\(dub\)|\(sub\)|\[.*?\]/gi, ' ')
    .replace(/\b(?:1st|first|2nd|second|3rd|third|4th|fourth|5th|fifth)\s*season\b/gi, ' ')
    .replace(/\bseason\s*\d+\b/gi, ' ')
    .replace(/\bs\d+\b/gi, ' ')
    .replace(/\bpart\s*\d+\b/gi, ' ')
    .replace(/\bfinal\s*season\b/gi, ' ')
    .replace(/(?:^|\s|\()(VI|IV|V|III|II)(?:\s*[:\-\(\]]|\s*$)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { baseTitle: baseTitle || raw, season, explicit };
}

function formatAnimeSaltProviderName(provider?: string, embedUrl?: string, fallbackName?: string): string {
  const p = `${provider || ''} ${embedUrl || ''}`.toLowerCase();
  if (p.includes('abyssplayer')) return 'AbyssPlayer';
  if (p.includes('theneozen') || p.includes('filesforever')) return 'TheNeoZen';
  if (p.includes('p2pplay') || p.includes('desidubanime')) return 'DesiDub P2P';
  if (p.includes('vidmoly')) return 'VidMoly';
  if (p.includes('streamwish') || p.includes('wishembed')) return 'StreamWish';
  if (p.includes('filemoon')) return 'FileMoon';
  if (p.includes('dood')) return 'DoodStream';
  return fallbackName || 'AnimeSalt';
}

export async function fetchAnimeSaltHindiStream(
  title: string,
  episode: number | string
): Promise<{ hi: StreamServer[]; en: StreamServer[]; sub: StreamServer[] }> {
  const out = { hi: [] as StreamServer[], en: [] as StreamServer[], sub: [] as StreamServer[] };
  const epNum = Number(episode);
  if (!title || isNaN(epNum) || epNum <= 0) return out;

  const HPI_BASE = 'https://anime-api-ashen-chi.vercel.app';
  const { baseTitle, season, explicit } = extractTargetSeason(title);
  const normTargetBase = normalizeMatchKey(baseTitle);
  const targetTokens = new Set(normTargetBase.split(' ').filter((w) => w.length > 1));
  if (!targetTokens.size) return out;

  try {
    // Search exact base title (AnimeSalt returns all seasons clearly labeled)
    const searchRes = await fetch(
      `${HPI_BASE}/api/search?s=${encodeURIComponent(baseTitle)}`,
      {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (!searchRes.ok) return out;
    const searchJson = await searchRes.json();
    const candidates: any[] = searchJson?.results?.results || [];
    if (!Array.isArray(candidates) || !candidates.length) return out;

    let best: any = null;
    let bestScore = -1;
    let matchedSlugHasSeason = false;

    for (const c of candidates) {
      const slug = String(c?.slug || '').toLowerCase();
      const cTitle = String(c?.title || '');
      if (!slug || !cTitle) continue;

      const cInfo = extractTargetSeason(cTitle);
      const normCBase = normalizeMatchKey(cInfo.baseTitle);
      const cTokens = normCBase.split(' ').filter((w) => w.length > 1);
      if (!cTokens.length) continue;

      let overlap = 0;
      for (const t of cTokens) {
        if (targetTokens.has(t)) overlap++;
      }
      if (overlap === 0) continue;

      let score = overlap * 4;
      if (normCBase === normTargetBase) score += 20;
      else if (normCBase.includes(normTargetBase) || normTargetBase.includes(normCBase)) score += 10;

      // Strict season preference so Season 2 never accidentally matches Season 1
      const slugSeasonMatch = slug.match(/season-0?(\d+)\b/);
      const itemSeason = slugSeasonMatch ? parseInt(slugSeasonMatch[1], 10) : cInfo.season;
      if (itemSeason === season) score += 15;
      else if (explicit || slugSeasonMatch) score -= 20;

      const langs = Array.isArray(c?.languages)
        ? c.languages.map((l: any) => String(l).toLowerCase())
        : [];
      if (langs.some((l: string) => l.includes('hindi'))) score += 3;

      if (score > bestScore) {
        bestScore = score;
        best = c;
        matchedSlugHasSeason = Boolean(slugSeasonMatch);
      }
    }

    if (!best || bestScore < 10) return out;

    const apiSeason = matchedSlugHasSeason ? 1 : season;
    const streamRes = await fetch(
      `${HPI_BASE}/api/stream?id=${encodeURIComponent(best.slug)}&season=${apiSeason}&ep=${epNum}`,
      {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!streamRes.ok) return out;
    const streamJson = await streamRes.json();
    const rawServers: any[] = streamJson?.results?.servers || [];
    if (!Array.isArray(rawServers) || !rawServers.length) return out;

    await Promise.allSettled(
      rawServers.slice(0, 10).map(async (srv, idx) => {
        const langStr = String(srv?.lang || 'hindi').toLowerCase();
        const targetBucket =
          langStr.includes('hindi') || langStr.includes('hi')
            ? 'hi'
            : langStr.includes('english') || langStr.includes('en')
              ? 'en'
              : 'sub';
        const langTag = targetBucket === 'hi' ? ' (HI)' : targetBucket === 'en' ? ' (EN)' : '';
        const baseName = formatAnimeSaltProviderName(srv?.provider, srv?.finalUrl || srv?.embed, srv?.server);

        // Push direct HLS/MP4 ONLY if it is NOT an IP/ASN-locked token (e.g. vmpx.online asn=...)
        const directUrl = typeof srv?.direct === 'string' ? srv.direct.trim() : '';
        const isIpLocked = /vmpx\.online/i.test(directUrl);
        if (directUrl && !isIpLocked && /^https?:\/\//i.test(directUrl)) {
          const isHls = directUrl.includes('.m3u8');
          pushUniqueServer(out[targetBucket], {
            serverId: `as-direct-${targetBucket}-${idx}`,
            serverName: `${baseName}${langTag}`,
            url: directUrl,
            type: isHls ? 'm3u8' : 'mp4',
            referer: srv?.embed || 'https://animesalt.me/',
            source: 'animesalt',
          });
        }

        // Run smart HLS/MP4 extraction + playability check on every embed
        const embedUrl = String(srv?.embed || srv?.finalUrl || '').trim();
        if (embedUrl && /^https?:\/\//i.test(embedUrl)) {
          let embedPlayable = true;
          let resolvedEmbed = embedUrl;
          try {
            const dissected = await dissectEmbedForDirectMedia(embedUrl, 'https://animesalt.me/');
            dissected.direct.forEach((d, dIdx) => {
              pushUniqueServer(out[targetBucket], {
                serverId: `as-dissect-${targetBucket}-${idx}-${dIdx}`,
                serverName: `${baseName}${d.quality ? ` ${d.quality}` : ''}${langTag}`,
                url: d.url,
                type: d.type,
                quality: d.quality,
                referer: d.referer || embedUrl,
                source: `animesalt-dissect-${dissected.provider}`,
              });
            });
            if (dissected.embedPlayable === false) {
              embedPlayable = false;
            }
            if (dissected.finalUrl) resolvedEmbed = dissected.finalUrl;
          } catch {}

          if (embedPlayable) {
            pushUniqueServer(out[targetBucket], {
              serverId: `as-embed-${targetBucket}-${idx}`,
              serverName: `${baseName}${langTag}`,
              url: resolvedEmbed,
              type: 'embed',
              referer: 'https://animesalt.me/',
              source: 'animesalt-embed',
            });
          }
        }
      })
    );
  } catch (err) {
    console.warn('[AnimeSalt Hindi Extractor Error]', err);
  }

  return out;
}

/**
 * 2D. KAGEMI / MOVIEBOX [HINDI] ANIME EXTRACTOR
 * Queries the Kagemi API for `[Hindi]` anime entries with STRICT anti-stub filtering:
 * Rejects VIP-locked streams and 23s / <5MB promo stub clips.
 */
export async function fetchKagemiHindiStream(
  title: string,
  episode: number | string
): Promise<StreamServer[] | null> {
  const epNum = Number(episode);
  if (!title || isNaN(epNum) || epNum <= 0) return null;

  try {
    const { searchChitrobox, getChitroboxStreams, getChitroboxPlayerUrl } = await import('../kagemiApi');
    const { baseTitle, season } = extractTargetSeason(title);
    const normTarget = normalizeMatchKey(baseTitle);
    const targetTokens = new Set(normTarget.split(' ').filter((w) => w.length > 1));
    if (!targetTokens.size) return null;

    const items = await searchChitrobox(`${baseTitle} Hindi`, false, 8);
    const hindiMatches = items.filter((item) => /hindi/i.test(item.title || ''));
    if (!hindiMatches.length) return null;

    let best = null as (typeof hindiMatches)[0] | null;
    let bestScore = -1;
    for (const item of hindiMatches) {
      const normItem = normalizeMatchKey(item.title || '');
      const itemTokens = normItem.split(' ').filter((w) => w.length > 1);
      let overlap = 0;
      for (const tok of itemTokens) {
        if (targetTokens.has(tok)) overlap++;
      }
      if (overlap === 0) continue;
      const score = overlap * 4 + (item.hasResource ? 5 : 0) + (normItem.includes(normTarget) ? 10 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    if (!best || bestScore < 6) return null;

    const streamInfo: any = await getChitroboxStreams(best.id, season, epNum);
    if (!streamInfo || streamInfo.vipLocked) return null;

    const bestStream: any = streamInfo.bestStream;
    const hlsList: any[] = Array.isArray(streamInfo.hls) ? streamInfo.hls : [];
    const out: StreamServer[] = [];

    // Prefer genuine HLS tracks if returned
    for (let i = 0; i < hlsList.length; i++) {
      const h = hlsList[i];
      if (!h?.url) continue;
      out.push({
        serverId: `kagemi-hi-hls-${i}`,
        serverName: `Kagemi Cloud${h.resolution ? ` ${h.resolution}` : ''} (HI)`,
        url: h.url,
        type: 'm3u8',
        quality: h.resolution || 'HD',
        source: 'kagemi-api',
      });
    }

    // Only accept MP4 if it is NOT a short/tiny promo stub
    if (bestStream?.url && out.length === 0) {
      const dur = Number(bestStream.durationSeconds ?? streamInfo.durationSeconds ?? 0);
      const size = Number(bestStream.sizeBytes ?? 0);
      const isStub = (dur > 0 && dur <= 60) || (size > 0 && size < 5_000_000);
      if (!isStub) {
        const isHls = bestStream.format === 'hls' || String(bestStream.url).includes('.m3u8');
        out.push({
          serverId: 'kagemi-hi-best',
          serverName: `Kagemi Cloud${bestStream.resolutionNum ? ` ${bestStream.resolutionNum}p` : ''} (HI)`,
          url: isHls ? bestStream.url : getChitroboxPlayerUrl(best.id, season, epNum, 'best'),
          type: isHls ? 'm3u8' : 'embed',
          quality: bestStream.resolution || 'HD',
          source: 'kagemi-api',
        });
      }
    }

    return out.length ? out : null;
  } catch {
    return null;
  }
}

/**
 * 3. CHINESE DONGHUA EXTRACTOR (DonghuaWorld / DonghuaPlanet HD/4K HLS + ALL embed servers)
 */
export async function fetchDonghuaWorldStream(
  title: string,
  episode: number | string
): Promise<{ servers: StreamServer[]; subtitles: SubtitleTrack[] }> {
  const servers: StreamServer[] = [];
  const subtitles: SubtitleTrack[] = [];
  const epNum = Number(episode) || 1;
  const bases = ['https://donghuaworld.com', 'https://donghuaworld.in'];

  const slugTitle = (title || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slugTitle) return { servers, subtitles };

  const candidatePaths = [
    `/${slugTitle}-episode-${epNum}/`,
    `/${slugTitle}-episode-${String(epNum).padStart(2, '0')}/`,
  ];

  let epHtml = '';
  let matchedBase = bases[0];

  for (const base of bases) {
    for (const path of candidatePaths) {
      try {
        const res = await fetch(`${base}${path}`, {
          headers: { 'User-Agent': UA, Referer: `${base}/` },
          signal: AbortSignal.timeout(4500),
          cache: 'no-store',
        });
        if (res.ok) {
          const text = await res.text();
          if (text.includes('data-hash=') || text.includes('<iframe')) {
            epHtml = text;
            matchedBase = base;
            break;
          }
        }
      } catch {}
    }
    if (epHtml) break;
  }

  if (!epHtml) return { servers, subtitles };

  const rawServers: Array<{ name: string; url: string }> = [];
  const serverMatches = [
    ...epHtml.matchAll(/<a[^>]*data-hash="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi),
  ];
  for (const m of serverMatches) {
    const name = m[2].replace(/<[^>]+>/g, '').trim() || 'Donghua';
    try {
      const decoded = Buffer.from(m[1], 'base64').toString('utf8');
      const srcMatch = decoded.match(/src=["']([^"']+)["']/i);
      if (srcMatch?.[1]) rawServers.push({ name, url: srcMatch[1] });
    } catch {}
  }

  if (rawServers.length === 0) {
    const iframes = [...epHtml.matchAll(/<iframe[^>]+src="([^"]+)"/gi)]
      .map((i) => i[1])
      .filter(
        (src) =>
          !src.includes('google') &&
          !src.includes('facebook') &&
          !src.includes('disqus') &&
          !src.includes('recaptcha')
      );
    iframes.forEach((src, idx) => {
      rawServers.push({ name: `Donghua Server ${idx + 1}`, url: src });
    });
  }

  // Extract direct HD/4K HLS from DonghuaPlanet AND keep EVERY raw playable embed server
  await Promise.allSettled(
    rawServers.map(async (s, idx) => {
      if (s.url && s.url.includes('donghuaplanet.com')) {
        try {
          const dpRes = await fetch(s.url, {
            headers: { 'User-Agent': UA, Referer: `${matchedBase}/` },
            signal: AbortSignal.timeout(4500),
          });
          if (dpRes.ok) {
            const dpHtml = await dpRes.text();
            const sourcesMatch = dpHtml.match(
              /(?:const\s+sources\s*=\s*|sources:\s*)(\[[\s\S]*?\]);?/i
            );
            if (sourcesMatch) {
              const parsed = JSON.parse(sourcesMatch[1]);
              for (const srcItem of parsed) {
                if (srcItem?.file) {
                  const isHls = srcItem.file.includes('.m3u8');
                  servers.push({
                    serverId: `dp-hls-${idx}-${srcItem.label || 'auto'}`,
                    serverName: `${s.name} (${srcItem.label || 'HD'})`,
                    url: `/api/proxy?url=${encodeURIComponent(srcItem.file)}&referer=${encodeURIComponent(matchedBase + '/')}`,
                    type: isHls ? 'm3u8' : 'mp4',
                    quality: srcItem.label || 'HD',
                    referer: `${matchedBase}/`,
                    source: 'donghuaworld',
                  });
                }
              }
            }
            const tracksMatch = dpHtml.match(/const\s+tracks\s*=\s*(\[[\s\S]*?\]);/i);
            if (tracksMatch) {
              const tracks = JSON.parse(tracksMatch[1]);
              for (const t of tracks) {
                if (t?.file && t?.label) {
                  subtitles.push({
                    url: `/api/proxy?url=${encodeURIComponent(t.file)}&referer=${encodeURIComponent(matchedBase + '/')}`,
                    lang: String(t.label).toLowerCase().slice(0, 2),
                    label: String(t.label),
                    default: String(t.label).toLowerCase().includes('eng'),
                  });
                }
              }
            }
          }
        } catch {}
      }

      servers.push({
        serverId: `dw-embed-${idx}`,
        serverName: s.name,
        url: s.url,
        type: 'embed',
        referer: `${matchedBase}/`,
        source: 'donghuaworld',
      });
    })
  );

  return { servers, subtitles };
}

// ── MAL ID Resolver with In-Flight Coalescing ────────────────────────────────
const malIdCache = new Map<string, number>();
const malIdInFlight = new Map<string, Promise<number | null>>();

export async function resolveMalIdByTitleOrSlug(titleOrSlug: string): Promise<number | null> {
  const key = (titleOrSlug || '').toLowerCase().trim();
  if (!key) return null;
  if (malIdCache.has(key)) return malIdCache.get(key)!;

  const existing = malIdInFlight.get(key);
  if (existing) return existing;

  const task = (async () => {
    try {
      const raw = titleOrSlug.trim();
      const cleanId = raw.match(/^(\d+)/)?.[1];
      const exactTitle = raw
        .replace(/^\d+[-:]*/, '')
        .replace(/::\d+$/, '')
        .replace(/\(TV\)|\(Movie\)|\(Dub\)|\(Sub\)/gi, '')
        .replace(/-/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const baseTitle = exactTitle
        .replace(/Season\s*\d+|Part\s*\d+/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

      const tryAnilist = async (variables: Record<string, any>, query: string) => {
        const alRes = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, variables }),
          signal: AbortSignal.timeout(3000),
        });
        if (!alRes.ok) return null;
        const alJson = await alRes.json();
        const idMal = alJson.data?.Media?.idMal;
        return idMal && !isNaN(Number(idMal)) && Number(idMal) > 0 ? Number(idMal) : null;
      };

      const idMal = cleanId
        ? await tryAnilist(
            { id: parseInt(cleanId, 10) },
            `query ($id: Int) { Media(id: $id, type: ANIME) { idMal } }`
          )
        : (await tryAnilist(
            { search: exactTitle || raw },
            `query ($search: String) { Media(search: $search, type: ANIME) { idMal } }`
          )) ||
          (baseTitle && baseTitle !== exactTitle
            ? await tryAnilist(
                { search: baseTitle },
                `query ($search: String) { Media(search: $search, type: ANIME) { idMal } }`
              )
            : null);

      if (idMal) {
        malIdCache.set(key, idMal);
        return idMal;
      }
    } catch {}

    try {
      const exactClean = titleOrSlug
        .replace(/^\d+[-:]*/, '')
        .replace(/::\d+$/, '')
        .replace(/\(TV\)|\(Movie\)|\(Dub\)|\(Sub\)/gi, '')
        .replace(/-/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (exactClean) {
        const jRes = await fetch(
          `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(exactClean)}&limit=1`,
          { signal: AbortSignal.timeout(3000) }
        ).catch(() => null);
        if (jRes?.ok) {
          const jJson = await jRes.json();
          const malId = jJson.data?.[0]?.mal_id;
          if (malId && !isNaN(Number(malId)) && Number(malId) > 0) {
            const parsed = Number(malId);
            malIdCache.set(key, parsed);
            return parsed;
          }
        }
      }
    } catch {}
    return null;
  })().finally(() => malIdInFlight.delete(key));

  malIdInFlight.set(key, task);
  return task;
}

function pushUniqueServer(list: StreamServer[], server: StreamServer) {
  if (!server?.url) return;
  if (!list.some((existing) => existing.url === server.url)) {
    list.push(server);
  }
}

function sortPlayableServers(list: StreamServer[]): StreamServer[] {
  const rank = (s: StreamServer) => {
    if (s.type === 'm3u8') return 0;
    if (s.type === 'mp4') return 1;
    return 2;
  };
  return list.sort((a, b) => rank(a) - rank(b));
}

/**
 * 4. OMNI-SOURCE UNIFIED RESOLVER
 * Fetches ALL playable streams across Sub, English Dub, Hindi Dub, and Chinese Donghua
 * in parallel with SWR caching, in-flight deduplication, and zero dropped playable URLs.
 */
export async function resolveUnifiedStreams({
  malId,
  title,
  episode = 1,
  countryOfOrigin = 'JP',
  knownHasDub = false,
}: {
  malId?: number | string | null;
  title: string;
  episode: number | string;
  countryOfOrigin?: string;
  knownHasDub?: boolean;
  requestedAudio?: string;
}): Promise<UnifiedStreamResult> {
  const epNum = Number(episode) || 1;
  let origin = (countryOfOrigin || 'JP').toUpperCase();

  // Smart origin detection for Donghua & Korean titles
  const lowerTitle = (title || '').toLowerCase();
  const isLikelyDonghua =
    origin === 'CN' ||
    /(?:douluo|dalu|donghua|soul land|battle through the heavens|perfect world|swallowed star|link click|shiguang|immortal king|xian wang|tian guan|mo dao|a will eternal|tales of demons|renegade immortal|shrouding the heavens|jade dynasty|throne of seal|martial universe)\b/.test(
      lowerTitle
    );
  if (isLikelyDonghua) origin = 'CN';
  else if (origin === 'JP' && /(?:lookism|solo leveling:?\s*kr)\b/.test(lowerTitle)) origin = 'KR';

  const isChinese = origin === 'CN';
  const isKorean = origin === 'KR';
  const primarySubId = isChinese ? 'cn' : isKorean ? 'kr' : 'jp';
  const primarySubLabel = isChinese ? 'CN • Sub' : isKorean ? 'KR • Sub' : 'JP • Sub';
  const primaryLanguage = isChinese ? 'Chinese' : isKorean ? 'Korean' : 'Japanese';

  const cacheKey = `${malId || lowerTitle}_${epNum}_${primarySubId}`;
  const now = Date.now();
  const cached = streamCache.get(cacheKey);

  // Instant fresh hit (<1ms)
  if (cached && now <= cached.freshUntil) {
    return { ...cached.data, cacheStatus: 'HIT' };
  }

  const runResolve = async (): Promise<UnifiedStreamResult> => {
    const serversByAudio: Record<string, StreamServer[]> = {
      [primarySubId]: [],
      en: [],
      hi: [],
    };
    const sourcesChecked: string[] = [];
    let globalSubtitles: SubtitleTrack[] = [];
    let introData: { start: number; end: number } | null = null;
    let outroData: { start: number; end: number } | null = null;

    let effectiveMalId = malId ? Number(malId) : undefined;
    if (!effectiveMalId) {
      const resolved = await resolveMalIdByTitleOrSlug(title);
      if (resolved) effectiveMalId = resolved;
    }

    const tasks: Promise<void>[] = [];

    // A. ZokoAnime Sub (direct .m3u8 + playable embed fallback)
    if (effectiveMalId) {
      sourcesChecked.push('zokoanime-sub');
      tasks.push(
        fetchZokoMalStream(effectiveMalId, epNum, 'sub').then((subRes) => {
          if (subRes.url) {
            pushUniqueServer(serversByAudio[primarySubId], {
              serverId: 'megacloud-sub',
              serverName: 'MegaCloud',
              url: subRes.url,
              type: subRes.url.includes('.m3u8') ? 'm3u8' : 'mp4',
              referer: 'https://zokoanime.video/',
              tracks: subRes.subtitles.map((s) => ({
                file: s.url,
                label: s.label,
                default: s.default,
              })),
              intro: subRes.intro,
              outro: subRes.outro,
              source: 'zokoanime',
            });
          }
          // Always keep verified playable embed backup alongside direct HLS (zero dropped playable servers)
          if (subRes.embedPlayable && subRes.embedUrl) {
            pushUniqueServer(serversByAudio[primarySubId], {
              serverId: 'zoko-embed-sub',
              serverName: 'Zoko Player',
              url: subRes.embedUrl,
              type: 'embed',
              referer: 'https://zokoanime.video/',
              source: 'zokoanime-embed',
            });
          }
          if (subRes.subtitles.length) globalSubtitles = subRes.subtitles;
          if (subRes.intro) introData = subRes.intro;
          if (subRes.outro) outroData = subRes.outro;
        })
      );

      // B. ZokoAnime English Dub (direct .m3u8 + verified playable embed backup)
      sourcesChecked.push('zokoanime-dub');
      tasks.push(
        fetchZokoMalStream(effectiveMalId, epNum, 'dub').then((dubRes) => {
          if (dubRes.url) {
            pushUniqueServer(serversByAudio.en, {
              serverId: 'megacloud-dub',
              serverName: 'MegaCloud (EN)',
              url: dubRes.url,
              type: dubRes.url.includes('.m3u8') ? 'm3u8' : 'mp4',
              referer: 'https://zokoanime.video/',
              tracks: dubRes.subtitles.map((s) => ({
                file: s.url,
                label: s.label,
                default: s.default,
              })),
              intro: dubRes.intro,
              outro: dubRes.outro,
              source: 'zokoanime',
            });
          }
          if (dubRes.embedPlayable && dubRes.embedUrl) {
            pushUniqueServer(serversByAudio.en, {
              serverId: 'zoko-embed-dub',
              serverName: 'Zoko Player (EN)',
              url: dubRes.embedUrl,
              type: 'embed',
              referer: 'https://zokoanime.video/',
              source: 'zokoanime-embed',
            });
          }
          if (dubRes.subtitles.length && !globalSubtitles.length) {
            globalSubtitles = dubRes.subtitles;
          }
          if (dubRes.intro && !introData) introData = dubRes.intro;
          if (dubRes.outro && !outroData) outroData = dubRes.outro;
        })
      );

      // B2. MegaPlay (Anikoto live embed host — dissected via Nholm dissector for tracks, skip markers, & any direct HLS)
      const megaPlayEmbeds: Array<{
        id: string;
        name: string;
        url: string;
        targetAudio: string;
      }> = [
        {
          id: 'megaplay-sub',
          name: 'MegaPlay',
          url: `https://megaplay.buzz/stream/mal/${effectiveMalId}/${epNum}/sub`,
          targetAudio: primarySubId,
        },
        {
          id: 'megaplay-dub',
          name: 'MegaPlay (EN)',
          url: `https://megaplay.buzz/stream/mal/${effectiveMalId}/${epNum}/dub`,
          targetAudio: 'en',
        },
      ];

      sourcesChecked.push('megaplay');
      for (const mp of megaPlayEmbeds) {
        tasks.push(
          dissectMegaPlay(mp.url)
            .then((dissected) => {
              if (!dissected.valid) return;
              // Add any unencrypted direct HLS/MP4 discovered
              dissected.direct.forEach((d, dIdx) => {
                pushUniqueServer(serversByAudio[mp.targetAudio], {
                  serverId: `${mp.id}-direct-${dIdx}`,
                  serverName: mp.name,
                  url: d.url,
                  type: d.type,
                  quality: d.quality,
                  referer: d.referer || 'https://megaplay.buzz/',
                  source: 'megaplay-dissect',
                });
              });
              // Always keep playable embed option
              pushUniqueServer(serversByAudio[mp.targetAudio], {
                serverId: mp.id,
                serverName: mp.name,
                url: mp.url,
                type: 'embed',
                referer: 'https://megaplay.buzz/',
                source: 'anikoto-megaplay',
              });
              if (dissected.subtitles.length && globalSubtitles.length === 0) {
                globalSubtitles = dissected.subtitles;
              }
              if (dissected.intro && !introData) introData = dissected.intro;
              if (dissected.outro && !outroData) outroData = dissected.outro;
            })
            .catch(() => {})
        );
      }

      // B2.5 VidNest Multi-Audio Mirrors (canonical vidnest.org host; dead vidsrc.icu removed)
      sourcesChecked.push('vidnest');
      const vidNestMirrors: Array<{ id: string; name: string; url: string; targetAudio: string }> = [
        {
          id: 'vidnest-sub',
          name: 'VidNest',
          url: `https://vidnest.org/anime/${effectiveMalId}/${epNum}/sub`,
          targetAudio: primarySubId,
        },
        {
          id: 'vidnest-dub',
          name: 'VidNest (EN)',
          url: `https://vidnest.org/anime/${effectiveMalId}/${epNum}/dub`,
          targetAudio: 'en',
        },
        {
          id: 'vidnest-hi',
          name: 'VidNest (HI)',
          url: `https://vidnest.org/anime/${effectiveMalId}/${epNum}/hindi`,
          targetAudio: 'hi',
        },
      ];
      for (const vn of vidNestMirrors) {
        tasks.push(
          fetch(vn.url, {
            method: 'GET',
            headers: { 'User-Agent': UA, Referer: 'https://vidnest.org/' },
            signal: AbortSignal.timeout(3200),
          })
            .then((res) => {
              if (!res.ok) return;
              pushUniqueServer(serversByAudio[vn.targetAudio], {
                serverId: vn.id,
                serverName: vn.name,
                url: vn.url,
                type: 'embed',
                referer: 'https://vidnest.org/',
                source: 'vidnest',
              });
            })
            .catch(() => {})
        );
      }
    }

    // C. Blakite English Dub CDN
    sourcesChecked.push('blakite-en');
    tasks.push(
      fetchBlakiteEnglishStream(title, epNum)
        .then((engServers) => {
          if (engServers?.length) {
            for (const s of engServers) pushUniqueServer(serversByAudio.en, s);
          }
        })
        .catch(() => {})
    );

    // D. Blakite Hindi Dub CDN (Rumble Cloud)
    sourcesChecked.push('blakite-hi');
    tasks.push(
      fetchBlakiteHindiStream(title, epNum)
        .then((hindiServers) => {
          if (hindiServers?.length) {
            for (const s of hindiServers) pushUniqueServer(serversByAudio.hi, s);
          }
        })
        .catch(() => {})
    );

    // D2. AnimeSalt / HPI Multi-Server Hindi (+ occasional EN/Sub)
    sourcesChecked.push('animesalt-hi');
    tasks.push(
      fetchAnimeSaltHindiStream(title, epNum)
        .then((asRes) => {
          for (const s of asRes.hi) pushUniqueServer(serversByAudio.hi, s);
          for (const s of asRes.en) pushUniqueServer(serversByAudio.en, s);
          for (const s of asRes.sub) pushUniqueServer(serversByAudio[primarySubId], s);
        })
        .catch(() => {})
    );

    // D3. Kagemi / MovieBox [Hindi] Anime (strict anti-stub check)
    sourcesChecked.push('kagemi-hi');
    tasks.push(
      fetchKagemiHindiStream(title, epNum)
        .then((kgServers) => {
          if (kgServers?.length) {
            for (const s of kgServers) pushUniqueServer(serversByAudio.hi, s);
          }
        })
        .catch(() => {})
    );

    // D4. Anikoto / HiAnimez / AnimeSogo / AniSuge / AnixTV / AnimixPlay live mirror aggregator
    sourcesChecked.push('anikoto-mirrors');
    tasks.push(
      fetchAnikotoMirrorServers(title, epNum)
        .then((mirrorRes) => {
          if (!mirrorRes) return;
          for (const s of mirrorRes.servers) {
            const targetBucket = s.audio === 'dub' ? serversByAudio.en : serversByAudio[primarySubId];
            pushUniqueServer(targetBucket, {
              serverId: s.serverId,
              serverName: s.serverName,
              url: s.url,
              type: s.type,
              quality: s.quality,
              referer: s.referer,
              source: s.source,
            });
          }
          if (mirrorRes.subtitles.length && globalSubtitles.length === 0) {
            globalSubtitles = mirrorRes.subtitles.map((t) => ({
              url: t.url,
              lang: t.lang,
              label: t.lang,
              kind: 'captions',
              ...(t.default ? { default: true } : {}),
            }));
          }
          if (mirrorRes.intro && !introData) introData = mirrorRes.intro;
          if (mirrorRes.outro && !outroData) outroData = mirrorRes.outro;
        })
        .catch(() => {})
    );

    // E. DonghuaWorld / DonghuaPlanet HD/4K HLS + ALL embeds (for CN / Donghua titles)
    if (isChinese) {
      sourcesChecked.push('donghuaworld');
      tasks.push(
        fetchDonghuaWorldStream(title, epNum)
          .then((dw) => {
            for (const s of dw.servers) pushUniqueServer(serversByAudio[primarySubId], s);
            if (dw.subtitles.length && !globalSubtitles.length) {
              globalSubtitles = dw.subtitles;
            }
          })
          .catch(() => {})
      );
    }

    // Race tasks with a hard 10s ceiling so cold anime stream resolution never times out
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise<void>((resolve) => setTimeout(resolve, 10000)),
    ]);

    // Sort EVERY track so fastest direct HLS plays first, followed by MP4, then playable embeds
    sortPlayableServers(serversByAudio[primarySubId]);
    sortPlayableServers(serversByAudio.en);
    sortPlayableServers(serversByAudio.hi);

    // Synchronize captions and intro/outro skip markers across ALL audio tracks
    for (const audioKey of Object.keys(serversByAudio)) {
      for (const server of serversByAudio[audioKey]) {
        if ((!server.tracks || server.tracks.length === 0) && globalSubtitles.length > 0) {
          server.tracks = globalSubtitles.map((s) => ({
            file: s.url,
            label: s.label,
            default: s.default,
          }));
        }
        if (!server.intro && introData) server.intro = introData;
        if (!server.outro && outroData) server.outro = outroData;
      }
    }

    // Universal aliases
    serversByAudio.sub = serversByAudio[primarySubId] || [];
    serversByAudio.dub = serversByAudio.en || [];
    if (!serversByAudio.jp || serversByAudio.jp.length === 0) {
      serversByAudio.jp = serversByAudio[primarySubId] || [];
    }

    const totalPlayableCount =
      serversByAudio[primarySubId].length +
      serversByAudio.en.length +
      serversByAudio.hi.length;

    const audioTracks: AudioTrackOption[] = [
      {
        id: primarySubId as AudioTrackOption['id'],
        label: primarySubLabel,
        language: primaryLanguage,
        type: 'sub',
        available: serversByAudio[primarySubId].length > 0,
      },
      {
        id: 'en',
        label: 'EN • Dub',
        language: 'English',
        type: 'dub',
        available: serversByAudio.en.length > 0 || knownHasDub,
      },
      {
        id: 'hi',
        label: 'HI • Dub',
        language: 'Hindi',
        type: 'dub',
        available: serversByAudio.hi.length > 0,
      },
    ];

    const result: UnifiedStreamResult = {
      audioTracks,
      servers: serversByAudio,
      subtitles: globalSubtitles,
      intro: introData,
      outro: outroData,
      totalPlayableCount,
      sourcesChecked,
      cacheStatus: 'MISS',
    };

    // Cache if ANY playable stream exists across ANY track (Sub, EN Dub, Hindi Dub, OR Donghua!)
    if (totalPlayableCount > 0) {
      pruneStreamCache();
      const ts = Date.now();
      streamCache.set(cacheKey, {
        freshUntil: ts + FRESH_TTL_MS,
        staleUntil: ts + STALE_TTL_MS,
        data: result,
      });
    }

    return result;
  };

  // Serve stale immediately while refreshing in background (<1ms!)
  if (cached && now <= cached.staleUntil) {
    if (!streamInFlight.has(cacheKey)) {
      const bg = runResolve().finally(() => streamInFlight.delete(cacheKey));
      streamInFlight.set(cacheKey, bg);
    }
    return { ...cached.data, cacheStatus: 'STALE' };
  }

  // Coalesce concurrent requests for the exact same episode into 1 upstream fetch
  let pending = streamInFlight.get(cacheKey);
  if (!pending) {
    pending = runResolve().finally(() => streamInFlight.delete(cacheKey));
    streamInFlight.set(cacheKey, pending);
  }
  return pending;
}

/**
 * Unified Nholm API Engine entry point.
 * Combines omni-source resolution, MAL ID mapping, embed JS dissection,
 * and dead-host governance under a single unified interface.
 */
export const nholmApiEngine = {
  version: '2.0.0',
  resolve: resolveUnifiedStreams,
  resolveMalId: resolveMalIdByTitleOrSlug,
  dissectEmbed: dissectEmbedForDirectMedia,
  dissectMegaPlay,
  deadHostsRemoved: NHOLM_DEAD_HOSTS_REMOVED,
} as const;

export type { DissectedEmbedResult };
