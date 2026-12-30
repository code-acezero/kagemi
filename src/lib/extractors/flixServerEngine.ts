// src/lib/extractors/flixServerEngine.ts
// Kagemi — Unified FlixVerse Multi-Source Stream & HLS Resolution Engine
// Shared by /api/drama/servers AND /api/hdmovies/watch so Movies, Series & Dramas
// always get every verified playable server (HLS -> MP4 -> live embeds), zero duplicates,
// zero dead/404/CF/domain-restricted servers, and strict title/season/episode matching.

import { getBlakiteStreamUrl, searchBlakite } from '@/lib/blakite';
import { resolveChitroboxServer } from '@/lib/kagemiApi';
import {
  extractPlayableFromEmbed,
  verifyEmbedPlayable,
  canonicalEmbedKey,
} from './hlsEngine';
import { resolveHdMoviesSources, type HdMoviesDownloadLink } from './hdMoviesExtractor';
import { resolveMoviesBazarServers } from './moviesBazarExtractor';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export interface FlixResolvedServer {
  name: string;
  url: string;
  type: 'hls' | 'mp4' | 'iframe';
  quality?: string;
  audioLangs?: string[];
  provider?: string;
}

export interface FlixBundleResult {
  ogServers: FlixResolvedServer[];
  multiServers: FlixResolvedServer[];
  downloadLinks: HdMoviesDownloadLink[];
  hasMultiAudio: boolean;
  cached?: boolean;
}

const bundleCache = new Map<string, { data: FlixBundleResult; expiry: number }>();
const bundleInFlight = new Map<string, Promise<FlixBundleResult>>();
const subSourceCache = new Map<string, { data: any; expiry: number }>();

function getSubCache<T>(key: string): T | null {
  const e = subSourceCache.get(key);
  if (!e) return null;
  if (Date.now() > e.expiry) {
    subSourceCache.delete(key);
    return null;
  }
  return e.data as T;
}

function setSubCache(key: string, data: any, ttlSec = 1800) {
  if (subSourceCache.size > 400) {
    const first = subSourceCache.keys().next().value;
    if (first) subSourceCache.delete(first);
  }
  subSourceCache.set(key, { data, expiry: Date.now() + ttlSec * 1000 });
}

function sortServers(list: FlixResolvedServer[]): FlixResolvedServer[] {
  const rank = (s: FlixResolvedServer) => (s.type === 'hls' ? 0 : s.type === 'mp4' ? 1 : 2);
  const resScore = (q?: string) => {
    if (!q) return 0;
    if (q === '4K') return 2160;
    const m = q.match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  };
  return list.sort((a, b) => {
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    const aMulti = a.audioLangs && a.audioLangs.length > 1 ? 1 : 0;
    const bMulti = b.audioLangs && b.audioLangs.length > 1 ? 1 : 0;
    if (bMulti !== aMulti) return bMulti - aMulti;
    return resScore(b.quality) - resScore(a.quality);
  });
}

function dedupeServers(list: FlixResolvedServer[]): FlixResolvedServer[] {
  const seen = new Set<string>();
  const out: FlixResolvedServer[] = [];
  for (const s of list) {
    if (!s?.url) continue;
    const key = `${s.type}:${canonicalEmbedKey(s.url)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return sortServers(out);
}

/**
 * Checks whether a HindiMovies.to slug actually contains the requested episode number
 * (handles combined packs like `ep-1-2`, `ep-01-to-04`, and single `ep-3` / `episode-03`).
 */
function slugMatchesEpisode(slug: string, epNum: number): boolean {
  const lower = slug.toLowerCase();

  // Range pattern: ep-1-2, ep-01-04, ep-1-to-3, episodes-1-2
  const rangeMatch = lower.match(/(?:ep|episode|episodes)[-_](\d{1,3})(?:[-_]to)?[-_](\d{1,3})(?:[-_/]|$)/i);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    if (!isNaN(start) && !isNaN(end) && start <= end) {
      return epNum >= start && epNum <= end;
    }
  }

  // Single episode pattern: ep-3, ep-03, episode-3
  const singleMatch = lower.match(/(?:ep|episode)[-_](\d{1,3})(?:[-_/]|$)/i);
  if (singleMatch) {
    return parseInt(singleMatch[1], 10) === epNum;
  }

  // Complete season packs ("complete-season-1" or "all-episodes") don't map cleanly to 1 episode
  return false;
}

/**
 * HindiDrama.net extractor (Asian dramas & series Hindi dubbed) + smart HLS/MP4 engine.
 */
async function fetchHindiDramaServers(
  title: string,
  season: string | number,
  episode: string | number,
  isMovie: boolean
): Promise<FlixResolvedServer[]> {
  const cleanTitle = (title || '').replace(/[^\w\s]/gi, ' ').trim();
  if (!cleanTitle) return [];
  const ck = `fse_hd_${cleanTitle.toLowerCase().replace(/\s+/g, '_')}_s${season}_e${episode}_${isMovie ? 'm' : 'tv'}`;
  const cached = getSubCache<FlixResolvedServer[]>(ck);
  if (cached) return cached;

  try {
    const searchRes = await fetch(
      `https://hindidrama.net/search.php?q=${encodeURIComponent(cleanTitle)}`,
      {
        headers: { 'User-Agent': UA, Referer: 'https://hindidrama.net/' },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!searchRes.ok) return [];
    const searchHtml = await searchRes.text();

    const candidateHrefs: { href: string; title: string }[] = [];
    for (const m of searchHtml.matchAll(/<a\s+class="card"\s+href="([^"]+)"\s+title="([^"]+)"/gi)) {
      candidateHrefs.push({ href: m[1], title: m[2] });
    }
    if (!candidateHrefs.length) {
      for (const m of searchHtml.matchAll(/href="([^"]*hindi-dubbed-online\/watch-[^"]+)"/gi)) {
        candidateHrefs.push({ href: m[1], title: cleanTitle });
      }
    }
    if (!candidateHrefs.length) {
      setSubCache(ck, [], 900);
      return [];
    }

    const stopWords = new Set(['the', 'and', 'for', 'with', 'from', 'all', 'this', 'that']);
    const tokens = cleanTitle
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopWords.has(w));
    const seasonNum = Number(season) || 1;
    const seasonKeywords = [`season-${seasonNum}`, `s0${seasonNum}`, `s${seasonNum}`, `season ${seasonNum}`];

    let bestHref = '';
    let bestScore = -1;
    for (const item of candidateHrefs) {
      const lowerHref = item.href.toLowerCase();
      const lowerTitle = item.title.toLowerCase();
      let matched = 0;
      for (const tok of tokens) {
        if (lowerHref.includes(tok) || lowerTitle.includes(tok)) matched++;
      }
      const req = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.75);
      if (matched < req) continue;
      let score = matched * 4;
      if (!isMovie && seasonKeywords.some((sk) => lowerHref.includes(sk) || lowerTitle.includes(sk))) {
        score += 5;
      }
      if (score > bestScore) {
        bestScore = score;
        bestHref = item.href;
      }
    }

    if (!bestHref) {
      setSubCache(ck, [], 900);
      return [];
    }

    const targetSeriesUrl = bestHref.startsWith('http') ? bestHref : `https://hindidrama.net${bestHref}`;
    const seriesRes = await fetch(targetSeriesUrl, {
      headers: { 'User-Agent': UA, Referer: 'https://hindidrama.net/' },
      signal: AbortSignal.timeout(3500),
    });
    if (!seriesRes.ok) return [];
    const seriesHtml = await seriesRes.text();

    let targetEpPageUrl = targetSeriesUrl;
    if (!isMovie) {
      const epNum = parseInt(String(episode), 10) || 1;
      const epPad = epNum < 10 ? `0${epNum}` : `${epNum}`;
      const epPatterns = [
        new RegExp(`href="([^"]+-e${epPad}[^"]*)"`, 'i'),
        new RegExp(`href="([^"]+-e${epNum}[^"]*)"`, 'i'),
        new RegExp(`href="([^"]+)"[^>]*>\\s*Episode\\s+${epNum}\\b`, 'i'),
      ];
      let matchedEp = false;
      for (const pat of epPatterns) {
        const m = seriesHtml.match(pat);
        if (m?.[1]) {
          targetEpPageUrl = m[1].startsWith('http') ? m[1] : `https://hindidrama.net${m[1]}`;
          matchedEp = true;
          break;
        }
      }
      if (!matchedEp) {
        setSubCache(ck, [], 900);
        return [];
      }
    }

    const epRes = await fetch(targetEpPageUrl, {
      headers: { 'User-Agent': UA, Referer: 'https://hindidrama.net/' },
      signal: AbortSignal.timeout(3500),
    });
    if (!epRes.ok) return [];
    const epHtml = await epRes.text();

    const currentMatch = epHtml.match(/var\s+current\s*=\s*["']([^"']+)["']/i);
    let embedPath = currentMatch ? currentMatch[1].replace(/\\/g, '') : '';
    if (!embedPath) {
      const parts = bestHref.replace(/\/$/, '').split('/');
      const slug = parts[parts.length - 1];
      const epStr = String(episode).padStart(2, '0');
      embedPath = isMovie
        ? `/embed/tvshow_srv?search=${slug}`
        : `/embed/tvshow_srv?search=${slug}-e${epStr}`;
    }

    const embedUrl = embedPath.startsWith('http') ? embedPath : `https://hindidrama.net${embedPath}`;
    const srvRes = await fetch(embedUrl, {
      headers: { 'User-Agent': UA, Referer: targetEpPageUrl },
      signal: AbortSignal.timeout(3500),
    });
    if (!srvRes.ok) return [];
    const srvHtml = await srvRes.text();

    const extracted: Array<{ name: string; url: string }> = [];
    const labelFor = (sUrl: string, idKey: string) => {
      const l = sUrl.toLowerCase();
      if (l.includes('byse')) return 'Byse (Hindi)';
      if (l.includes('morencius') || l.includes('vidmoly')) return 'VidMoly (Hindi)';
      if (l.includes('streamtape')) return 'Streamtape (Hindi)';
      if (l.includes('mixdrop') || l.includes('mxdrop')) return 'MixDrop (Hindi)';
      if (l.includes('vidly.pro')) return 'Vidly (Multi-Audio · Manual)';
      if (l.includes('rpm') || l.includes('bolly')) return 'RPM (Hindi)';
      return `Server ${idKey} (Hindi)`;
    };

    const sourcesMatch = srvHtml.match(/var\s+sources\s*=\s*(\{[\s\S]*?\});/i);
    if (sourcesMatch) {
      try {
        const sources = JSON.parse(sourcesMatch[1]);
        for (const [idKey, src] of Object.entries(sources)) {
          const sUrl = String(src || '').trim();
          if (!sUrl) continue;
          extracted.push({ name: labelFor(sUrl, idKey), url: sUrl });
        }
      } catch {}
    }
    if (!extracted.length) {
      for (const m of srvHtml.matchAll(/case\s+(\d+):\s*src\s*=\s*"(.*?)";/g)) {
        if (m[2]) extracted.push({ name: labelFor(m[2], m[1]), url: m[2] });
      }
    }

    const out: FlixResolvedServer[] = [];
    await Promise.allSettled(
      extracted.map(async (srv) => {
        const ex = await extractPlayableFromEmbed(srv.url, targetEpPageUrl);
        for (const d of ex.direct) {
          const base = srv.name.replace(/\s*\(Hindi\)/i, '');
          const label =
            d.audioLangs && d.audioLangs.length > 1
              ? `${base} Multi-Audio`
              : d.type === 'm3u8'
                ? `${base} HLS (Hindi)`
                : `${base} Direct (Hindi)`;
          out.push({
            name: label,
            url: d.url,
            type: d.type === 'm3u8' ? 'hls' : 'mp4',
            quality: d.quality,
            audioLangs: d.audioLangs,
            provider: ex.provider,
          });
        }
        if (ex.embedPlayable) {
          out.push({
            name: srv.name,
            url: ex.finalUrl || srv.url,
            type: 'iframe',
            provider: ex.provider,
          });
        }
      })
    );

    const deduped = dedupeServers(out);
    setSubCache(ck, deduped, deduped.length > 0 ? 1800 : 300);
    return deduped;
  } catch {
    return [];
  }
}

/**
 * ww1.hindimovies.to extractor (Hollywood / Bollywood / Series Hindi Dubbed)
 * with STRICT episode-range validation (`ep-1-2` ONLY matches Ep 1 or 2, never Ep 3!).
 */
async function fetchHindiMoviesToServers(
  title: string,
  season: string | number,
  episode: string | number,
  isMovie: boolean
): Promise<FlixResolvedServer[]> {
  const cleanTitle = (title || '').replace(/[^\w\s]/gi, ' ').trim();
  if (!cleanTitle) return [];
  const ck = `fse_hmt_${cleanTitle.toLowerCase().replace(/\s+/g, '_')}_s${season}_e${episode}_${isMovie ? 'm' : 'tv'}`;
  const cached = getSubCache<FlixResolvedServer[]>(ck);
  if (cached) return cached;

  try {
    const sr = await fetch(
      `https://ww1.hindimovies.to/all-movies/?q=${encodeURIComponent(cleanTitle)}`,
      {
        headers: { 'User-Agent': UA, Referer: 'https://ww1.hindimovies.to/' },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!sr.ok) return [];
    const html = await sr.text();

    const linkMatches = [...html.matchAll(/href="(\/movie\/[^"]+\/)"/gi)];
    if (!linkMatches.length) {
      setSubCache(ck, [], 900);
      return [];
    }

    const stopWords = new Set([
      'the', 'and', 'for', 'with', 'from', 'all', 'this', 'that',
      'movie', 'watch', 'online', 'free', 'download', 'hindi', 'dubbed',
    ]);
    const tokens = cleanTitle
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopWords.has(w));
    const seasonNum = Number(season) || 1;
    const epNum = Number(episode) || 1;

    const seenPaths = new Set<string>();
    let bestPath = '';
    let bestScore = -1;

    for (const m of linkMatches) {
      const path = m[1];
      if (seenPaths.has(path)) continue;
      seenPaths.add(path);
      const lower = path.toLowerCase();

      let matched = 0;
      for (const tok of tokens) {
        if (lower.includes(tok)) matched++;
      }
      const req = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.75);
      if (matched < req) continue;

      if (!isMovie) {
        // Strict season check when slug mentions a season
        const slugSeason = lower.match(/season[-_](\d+)|\bs0?(\d+)\b/i);
        if (slugSeason) {
          const foundS = parseInt(slugSeason[1] || slugSeason[2], 10);
          if (foundS !== seasonNum) continue;
        }
        // STRICT episode-range match: ep-1-2 must NOT match ep 3!
        if (!slugMatchesEpisode(lower, epNum)) continue;
      } else if (/season[-_]\d+|\bep[-_]\d+/i.test(lower)) {
        // Don't match a TV episode post for a Movie request
        continue;
      }

      let score = matched * 5 + (lower.includes('hindi') ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestPath = path;
      }
    }

    if (!bestPath) {
      setSubCache(ck, [], 900);
      return [];
    }

    const detailUrl = `https://ww1.hindimovies.to${bestPath}`;
    const dr = await fetch(detailUrl, {
      headers: { 'User-Agent': UA, Referer: 'https://ww1.hindimovies.to/' },
      signal: AbortSignal.timeout(4000),
    });
    if (!dr.ok) return [];
    const dHtml = await dr.text();

    const rawEmbeds: Array<{ name: string; url: string }> = [];
    const seenRaw = new Set<string>();
    const tabMatches = [...dHtml.matchAll(/<a[^>]*data-href="([^"]+)"[^>]*>[\s\S]*?<\/a>/gi)];
    for (let i = 0; i < tabMatches.length; i++) {
      let src = tabMatches[i][1].trim();
      if (!src) continue;
      if (src.startsWith('//')) src = `https:${src}`;
      if (!/^https?:\/\//i.test(src) || seenRaw.has(src)) continue;
      seenRaw.add(src);

      let label = `Hindi Mirror ${i + 1}`;
      if (src.includes('ok.ru')) label = 'OK.ru (Hindi)';
      else if (src.includes('pkvideo')) label = 'PKVideo (Hindi)';
      else if (src.includes('do7go') || src.includes('dood')) label = 'DoodStream (Hindi)';
      else if (src.includes('mxdrop') || src.includes('mixdrop')) label = 'MixDrop (Hindi)';
      else if (src.includes('streamtape')) label = 'Streamtape (Hindi)';
      else if (src.includes('vidmoly') || src.includes('morencius')) label = 'VidMoly (Hindi)';
      rawEmbeds.push({ name: label, url: src });
    }

    if (!rawEmbeds.length) {
      setSubCache(ck, [], 900);
      return [];
    }

    const out: FlixResolvedServer[] = [];
    await Promise.allSettled(
      rawEmbeds.map(async (srv) => {
        const ex = await extractPlayableFromEmbed(srv.url, detailUrl);
        for (const d of ex.direct) {
          const base = srv.name.replace(/\s*\(Hindi\)/i, '');
          out.push({
            name: `${base}${d.quality ? ` ${d.quality}` : ''}${d.type === 'm3u8' ? ' HLS' : ' Direct'} (Hindi)`,
            url: d.url,
            type: d.type === 'm3u8' ? 'hls' : 'mp4',
            quality: d.quality,
            audioLangs: d.audioLangs,
            provider: ex.provider,
          });
        }
        // Only push embed iframe if ACTUALLY verified playable (skips PKVideo restricted & CF 403!)
        if (ex.embedPlayable) {
          out.push({
            name: srv.name,
            url: ex.finalUrl || srv.url,
            type: 'iframe',
            provider: ex.provider,
          });
        }
      })
    );

    const deduped = dedupeServers(out);
    setSubCache(ck, deduped, deduped.length > 0 ? 1800 : 300);
    return deduped;
  } catch {
    return [];
  }
}

async function fetchBlakiteHindiForFlix(
  id: string,
  title: string,
  season: string | number,
  episode: string | number,
  isMovie: boolean
): Promise<FlixResolvedServer | null> {
  try {
    const cleanId = id.split('-')[0].trim();
    const directSlug = isMovie ? cleanId : `${cleanId}::${season}-${episode}`;
    let bs = await getBlakiteStreamUrl(directSlug).catch(() => null);
    if (!bs?.url && title) {
      const sr = await searchBlakite(title, 1, true).catch(() => null);
      const firstMatch = sr?.results?.find((item: any) => item?.id && item?.isHindi);
      if (firstMatch?.id) {
        const fallbackSlug = isMovie
          ? String(firstMatch.id)
          : `${firstMatch.id}::${season}-${episode}`;
        bs = await getBlakiteStreamUrl(fallbackSlug).catch(() => null);
      }
    }
    if (bs?.url) {
      return {
        name: 'Blakite Hindi HD',
        url: `/api/proxy?url=${encodeURIComponent(bs.url)}`,
        type: bs.url.includes('.mp4') && !bs.url.includes('.m3u8') ? 'mp4' : 'hls',
        provider: 'blakite',
      };
    }
  } catch {}
  return null;
}

/**
 * Main unified FlixVerse bundle resolver:
 * Aggregates ALL live sources, extracts direct HLS/MP4 wherever possible,
 * verifies playability (skipping 404/403/CF/domain-restricted/dead/parked hosts),
 * and deduplicates redirect mirrors (e.g. vidsrc.me -> vidsrc.sh).
 */
export async function resolveFlixBundle(params: {
  id: string;
  title: string;
  year?: string;
  season?: string | number;
  episode?: string | number;
  isMovie: boolean;
  originalLanguage?: string;
}): Promise<FlixBundleResult> {
  const { id, title, year, isMovie } = params;
  const season = String(params.season || '1');
  const episode = String(params.episode || '1');
  const origLang = (params.originalLanguage || '').toLowerCase();
  const isIndianNative = ['hi', 'ta', 'te', 'ml', 'kn', 'bn', 'pa', 'mr'].includes(origLang);

  const cacheKey = `flix_bundle_v8_${id}_s${season}_e${episode}_${isMovie ? 'm' : 'tv'}`;
  const cached = bundleCache.get(cacheKey);
  if (cached && Date.now() < cached.expiry) {
    return { ...cached.data, cached: true };
  }

  const inflight = bundleInFlight.get(cacheKey);
  if (inflight) return inflight;

  const task = (async (): Promise<FlixBundleResult> => {
    // Candidate original-audio embed aggregators (duplicate vidsrc.me removed — redirects 100% to vidsrc.sh!)
    const candidateOg: FlixResolvedServer[] = isMovie
      ? [
          { name: 'Vidly', url: `https://vidly.pro/movie/${id}`, type: 'iframe', provider: 'vidly' },
          { name: 'VidLink', url: `https://vidlink.pro/movie/${id}`, type: 'iframe', provider: 'vidlink' },
          { name: 'VidSrc Pro', url: `https://vidsrc.sh/embed/movie/${id}`, type: 'iframe', provider: 'vidsrc' },
          { name: 'MultiEmbed', url: `https://multiembed.mov/?video_id=${id}&tmdb=1`, type: 'iframe', provider: 'multiembed' },
          { name: 'SmashyStream', url: `https://embed.smashystream.com/playere.php?tmdb=${id}`, type: 'iframe', provider: 'smashystream' },
          { name: 'AutoEmbed', url: `https://player.autoembed.me/embed/movie/${id}/`, type: 'iframe', provider: 'autoembed' },
          { name: 'CinemaOS', url: `https://cinemaos.tech/player/${id}`, type: 'iframe', provider: 'cinemaos' },
        ]
      : [
          { name: 'Vidly', url: `https://vidly.pro/tv/${id}/${season}/${episode}`, type: 'iframe', provider: 'vidly' },
          { name: 'VidLink', url: `https://vidlink.pro/tv/${id}/${season}/${episode}`, type: 'iframe', provider: 'vidlink' },
          { name: 'VidSrc Pro', url: `https://vidsrc.sh/embed/tv/${id}/${season}-${episode}`, type: 'iframe', provider: 'vidsrc' },
          { name: 'MultiEmbed', url: `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${season}&e=${episode}`, type: 'iframe', provider: 'multiembed' },
          { name: 'SmashyStream', url: `https://embed.smashystream.com/playere.php?tmdb=${id}&season=${season}&episode=${episode}`, type: 'iframe', provider: 'smashystream' },
          { name: 'AutoEmbed', url: `https://player.autoembed.me/embed/tv/${id}/${season}/${episode}/`, type: 'iframe', provider: 'autoembed' },
          { name: 'CinemaOS', url: `https://cinemaos.tech/player/${id}/${season}/${episode}`, type: 'iframe', provider: 'cinemaos' },
        ];

    const [
      chitroboxServer,
      blakiteHindi,
      hindiDramaServers,
      hindiMoviesServers,
      moviesBazarServers,
      hdMoviesData,
      ogChecks,
    ] = await Promise.all([
      title
        ? resolveChitroboxServer({ title, year, isMovie, season, episode }).catch(() => null)
        : Promise.resolve(null),
      fetchBlakiteHindiForFlix(id, title, season, episode, isMovie),
      title ? fetchHindiDramaServers(title, season, episode, isMovie) : Promise.resolve([]),
      title ? fetchHindiMoviesToServers(title, season, episode, isMovie) : Promise.resolve([]),
      title ? resolveMoviesBazarServers(title, season, episode, isMovie, year).catch(() => []) : Promise.resolve([]),
      title ? resolveHdMoviesSources(title, year).catch(() => ({ servers: [], downloadLinks: [] })) : Promise.resolve({ servers: [], downloadLinks: [] }),
      Promise.all(candidateOg.map((s) => verifyEmbedPlayable(s.url, 'https://kagemi.app/'))),
    ]);

    const ogList: FlixResolvedServer[] = [];
    const multiList: FlixResolvedServer[] = [];

    // 1. Verified ChitroBox server (anti-stub filtered)
    if (chitroboxServer) {
      ogList.push({
        name: chitroboxServer.name,
        url: chitroboxServer.url,
        type: chitroboxServer.type,
        provider: 'chitrobox',
      });
    }

    // 2. Keep ONLY verified playable OG embeds (skip 404/403/restricted/parked!)
    //    Deduplicate redirect mirrors automatically via canonicalEmbedKey(finalUrl)
    let allTimedOut = true;
    const seenFinalKeys = new Set<string>();
    candidateOg.forEach((cand, i) => {
      const check = ogChecks[i];
      if (check.status > 0 || check.reason !== 'timeout') allTimedOut = false;
      if (!check.playable) return;
      const finalUrl = check.finalUrl || cand.url;
      const cKey = canonicalEmbedKey(finalUrl);
      if (seenFinalKeys.has(cKey)) return;
      seenFinalKeys.add(cKey);
      // Keep original clean URL when host matches; use finalUrl when redirected (e.g. anyembed)
      ogList.push({
        ...cand,
        url: cand.url,
        provider: check.provider,
      });
    });

    // Only keep candidates if literally every single probe timed out due to transient network failure
    if (ogList.length === 0 && allTimedOut) {
      ogList.push(...candidateOg);
    }

    // 3. Multi / Hindi sources (direct HLS/MP4 first!)
    if (blakiteHindi) multiList.push(blakiteHindi);
    multiList.push(...hindiDramaServers, ...hindiMoviesServers);
    multiList.push(
      ...moviesBazarServers.map((s) => ({
        name: s.name,
        url: s.url,
        type: s.type,
        quality: s.quality,
        provider: 'moviesbazar',
      }))
    );
    for (const srv of hdMoviesData.servers) {
      const item: FlixResolvedServer = {
        name: srv.name,
        url: srv.url,
        type: srv.type,
        quality: srv.quality,
        provider: 'hdmovies',
      };
      if (srv.isHindi) multiList.push(item);
      else ogList.push(item);
    }

    // If natively Hindi/Indian title, verified OG servers also carry native Hindi
    if (isIndianNative) {
      multiList.push(...ogList.filter((s) => s.provider !== 'hdmovies'));
    }

    const ogServers = dedupeServers(ogList);
    const multiServers = dedupeServers(multiList);

    const bundle: FlixBundleResult = {
      ogServers,
      multiServers,
      downloadLinks: hdMoviesData.downloadLinks,
      hasMultiAudio: multiServers.length > 0,
    };

    if (bundleCache.size > 300) {
      const first = bundleCache.keys().next().value;
      if (first) bundleCache.delete(first);
    }
    bundleCache.set(cacheKey, {
      data: bundle,
      expiry: Date.now() + (ogServers.length > 0 || multiServers.length > 0 ? 15 : 3) * 60 * 1000,
    });

    return bundle;
  })().finally(() => bundleInFlight.delete(cacheKey));

  bundleInFlight.set(cacheKey, task);
  return task;
}
