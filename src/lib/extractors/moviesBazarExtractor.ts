// src/lib/extractors/moviesBazarExtractor.ts
// MoviesBazar (moviesbazar.sx) ToroFlix Extractor
// Strict title + sequel matching (prevents false matches like Fight Club -> tmdb=1213076),
// unwraps ?trembed=... proxy iframes, extracts direct HLS/MP4 via hlsEngine,
// and drops dead/404/restricted/CF-blocked embeds automatically.

import { extractPlayableFromEmbed } from './hlsEngine';

const MOVIESBAZAR_BASE = 'https://moviesbazar.sx';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export interface MoviesBazarServer {
  name: string;
  url: string;
  type: 'hls' | 'mp4' | 'iframe';
  quality?: string;
}

const cache = new Map<string, { data: MoviesBazarServer[]; expiry: number }>();

function getCached(key: string): MoviesBazarServer[] | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key: string, data: MoviesBazarServer[], ttlSeconds = 1800) {
  if (cache.size > 200) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  cache.set(key, { data, expiry: Date.now() + ttlSeconds * 1000 });
}

function formatHostName(url: string, idx: number): string {
  const lower = url.toLowerCase();
  if (lower.includes('rpmplay') || lower.includes('rpmvid') || lower.includes('rpmshare')) return 'RPMPlay';
  if (lower.includes('turboembed')) return 'TurboEmbed';
  if (lower.includes('abyssplayer')) return 'Abyss';
  if (lower.includes('vidmoly') || lower.includes('morencius')) return 'VidMoly';
  if (lower.includes('streamtape')) return 'Streamtape';
  if (lower.includes('mixdrop') || lower.includes('mxdrop') || lower.includes('mixdroop')) return 'MixDrop';
  if (lower.includes('ok.ru')) return 'OK.ru';
  if (lower.includes('filemoon')) return 'FileMoon';
  if (lower.includes('streamwish') || lower.includes('wishembed') || lower.includes('sfastwish')) return 'StreamWish';
  if (lower.includes('dood') || lower.includes('do7go') || lower.includes('d000d')) return 'Dood';
  if (lower.includes('vidhide') || lower.includes('vidx') || lower.includes('smoothpre')) return 'VidHide';
  if (lower.includes('lulustream') || lower.includes('luluvdo')) return 'LuluStream';
  if (lower.includes('vidsrc')) return 'VidSrc';
  if (lower.includes('vidlink')) return 'VidLink';
  if (lower.includes('vidly')) return 'Vidly';
  return `Server ${idx + 1}`;
}

function extractSlugWords(url: string): string[] {
  const slug = url.replace(/^https?:\/\/[^/]+\/(?:movies?|series)\//i, '').replace(/\/+$/, '');
  return slug
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function scoreCandidate(
  href: string,
  tokens: string[],
  sequelToken: string | null,
  year?: string
): number {
  const words = extractSlugWords(href);
  const wordSet = new Set(words);
  const stop = new Set(['the', 'and', 'for', 'with', 'from', 'of', 'in', 'a', 'an', 'hindi', 'dubbed', 'movie', 'watch']);
  const significantSlug = words.filter((w) => !stop.has(w) && !/^(19|20)\d{2}$/.test(w));

  let matched = 0;
  for (const tok of tokens) {
    if (wordSet.has(tok)) matched++;
  }

  // Strict match: ALL significant query tokens for 1–2 word titles, >= 80% for longer
  const required = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.8);
  if (matched < required) return -1;

  // Reject wildly different longer titles (e.g. "Fight Club" matching "Fight Club Reloaded Returns")
  if (significantSlug.length > tokens.length + 2) return -1;

  if (sequelToken && !wordSet.has(sequelToken)) return -1;

  // Year guard when slug carries an explicit release year
  const slugYears = words.filter((w) => /^(19|20)\d{2}$/.test(w));
  if (year && slugYears.length > 0 && !slugYears.includes(year)) return -1;

  let score = matched * 10 - Math.abs(significantSlug.length - tokens.length) * 3;
  if (year && slugYears.includes(year)) score += 6;
  return score;
}

export async function resolveMoviesBazarServers(
  title: string,
  season: number | string = 1,
  episode: number | string = 1,
  isMovie = false,
  year?: string
): Promise<MoviesBazarServer[]> {
  const cleanTitle = (title || '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanTitle) return [];

  const se = Number(season) || 1;
  const ep = Number(episode) || 1;
  const ck = `mb_v2_${cleanTitle.toLowerCase().replace(/\s+/g, '_')}_${year || ''}_s${se}_e${ep}_${isMovie ? 'm' : 'tv'}`;
  const cached = getCached(ck);
  if (cached) return cached;

  try {
    const sr = await fetch(`${MOVIESBAZAR_BASE}/?s=${encodeURIComponent(cleanTitle)}`, {
      headers: { 'User-Agent': UA, Referer: `${MOVIESBAZAR_BASE}/` },
      signal: AbortSignal.timeout(4000),
    });
    if (!sr.ok) return [];
    const sHtml = await sr.text();

    const stop = new Set(['the', 'and', 'for', 'with', 'from', 'of', 'in', 'a', 'an']);
    const tokens = cleanTitle
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => (t.length > 1 || /^\d$/.test(t)) && !stop.has(t));
    if (!tokens.length) return [];

    const lastTok = tokens[tokens.length - 1];
    const sequelToken = /^\d{1,2}$/.test(lastTok) ? lastTok : null;

    const linkRegex = isMovie
      ? /href="(https:\/\/moviesbazar\.sx\/movies?\/[^"]+)"/gi
      : /href="(https:\/\/moviesbazar\.sx\/series\/[^"]+)"/gi;

    let bestUrl = '';
    let bestScore = -1;
    const seen = new Set<string>();
    for (const m of sHtml.matchAll(linkRegex)) {
      const href = m[1];
      if (seen.has(href)) continue;
      seen.add(href);
      const score = scoreCandidate(href, tokens, sequelToken, year);
      if (score > bestScore) {
        bestScore = score;
        bestUrl = href;
      }
    }

    if (!bestUrl || bestScore < 0) {
      setCached(ck, [], 900);
      return [];
    }

    let playPageUrl = bestUrl;
    if (!isMovie) {
      const showRes = await fetch(bestUrl, {
        headers: { 'User-Agent': UA, Referer: `${MOVIESBAZAR_BASE}/` },
        signal: AbortSignal.timeout(4000),
      });
      if (!showRes.ok) return [];
      const showHtml = await showRes.text();

      const seasonMatch =
        showHtml.match(new RegExp(`href="(https://moviesbazar\\.sx/season/[^"]*-${se}/)"`, 'i')) ||
        (se === 1 ? showHtml.match(/href="(https:\/\/moviesbazar\.sx\/season\/[^"]+\/)"/i) : null);

      let seasonHtml = showHtml;
      if (seasonMatch?.[1]) {
        const sRes = await fetch(seasonMatch[1], {
          headers: { 'User-Agent': UA, Referer: bestUrl },
          signal: AbortSignal.timeout(4000),
        });
        if (sRes.ok) seasonHtml = await sRes.text();
      }

      const epMatch =
        seasonHtml.match(
          new RegExp(`href="(https://moviesbazar\\.sx/episode/[^"]*episode-${ep}/)"`, 'i')
        ) ||
        seasonHtml.match(
          new RegExp(`href="(https://moviesbazar\\.sx/episode/[^"]*-${ep}/)"`, 'i')
        );
      if (!epMatch?.[1]) {
        setCached(ck, [], 900);
        return [];
      }
      playPageUrl = epMatch[1];
    }

    const pRes = await fetch(playPageUrl, {
      headers: { 'User-Agent': UA, Referer: bestUrl },
      signal: AbortSignal.timeout(4000),
    });
    if (!pRes.ok) return [];
    const pHtml = await pRes.text();

    const trembedUrls: string[] = [];
    const seenTr = new Set<string>();
    for (const m of pHtml.matchAll(/<iframe[^>]+(?:src|data-src)="([^"]+)"/gi)) {
      const raw = m[1].replace(/&#038;|&amp;/g, '&').trim();
      if (!raw || seenTr.has(raw)) continue;
      seenTr.add(raw);
      trembedUrls.push(raw);
    }

    // Also probe additional trembed=0..9 slots when trid is present (loads ALL multi/Hindi mirrors)
    const firstTr = trembedUrls.find((u) => /trid=(\d+)/i.test(u));
    if (firstTr) {
      const tridMatch = firstTr.match(/trid=(\d+)/i);
      const trtypeMatch = firstTr.match(/trtype=(\d+)/i);
      const trid = tridMatch?.[1];
      const trtype = trtypeMatch?.[1] || (isMovie ? '1' : '2');
      if (trid) {
        for (let slot = 0; slot <= 9; slot++) {
          const candidate = `${MOVIESBAZAR_BASE}/?trembed=${slot}&trid=${trid}&trtype=${trtype}`;
          if (!seenTr.has(candidate)) {
            seenTr.add(candidate);
            trembedUrls.push(candidate);
          }
        }
      }
    }

    if (!trembedUrls.length) {
      setCached(ck, [], 900);
      return [];
    }

    const out: MoviesBazarServer[] = [];
    const seenOut = new Set<string>();
    const push = (srv: MoviesBazarServer) => {
      if (!srv.url || seenOut.has(srv.url)) return;
      seenOut.add(srv.url);
      out.push(srv);
    };

    await Promise.allSettled(
      trembedUrls.slice(0, 10).map(async (trUrl, idx) => {
        let innerUrl = trUrl;
        if (/moviesbazar\.sx\/\?trembed=/i.test(trUrl)) {
          try {
            const trRes = await fetch(trUrl, {
              headers: { 'User-Agent': UA, Referer: playPageUrl },
              signal: AbortSignal.timeout(4000),
            });
            if (!trRes.ok) return;
            const trHtml = await trRes.text();
            const innerMatch = trHtml.match(/<iframe[^>]+src="([^"]+)"/i);
            if (!innerMatch?.[1]) return;
            innerUrl = innerMatch[1].startsWith('//')
              ? `https:${innerMatch[1]}`
              : innerMatch[1];
          } catch {
            return;
          }
        }

        if (!/^https?:\/\//i.test(innerUrl)) return;

        // Smart extraction + playability verification (skips dead/404/restricted/CF embeds)
        const ex = await extractPlayableFromEmbed(innerUrl, playPageUrl);
        for (const d of ex.direct) {
          push({
            name: `${formatHostName(innerUrl, idx)} ${d.type === 'm3u8' ? 'HLS' : 'MP4'}`,
            url: d.url,
            type: d.type === 'm3u8' ? 'hls' : 'mp4',
            quality: d.quality,
          });
        }
        if (ex.embedPlayable) {
          push({
            name: formatHostName(ex.finalUrl || innerUrl, idx),
            url: ex.finalUrl || innerUrl,
            type: 'iframe',
          });
        }
      })
    );

    const rank = (s: MoviesBazarServer) => (s.type === 'hls' ? 0 : s.type === 'mp4' ? 1 : 2);
    out.sort((a, b) => rank(a) - rank(b));
    setCached(ck, out, out.length > 0 ? 1800 : 300);
    return out;
  } catch {
    return [];
  }
}
