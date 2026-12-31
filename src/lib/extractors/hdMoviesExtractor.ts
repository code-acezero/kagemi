// src/lib/extractors/hdMoviesExtractor.ts
// Unified HDMovies Mirror Family Extractor (hdmovies23.cyou, hdmovies28.top, ddrmovies.trade)
// Strict title + sequel + NSFW filtering, plain CSRF linksbaba.com unlock,
// smart direct MP4/HLS extraction on Streamtape embeds, and high-speed download links.

import { extractPlayableFromEmbed } from './hlsEngine';

export const HDMOVIES_MIRRORS = [
  'https://hdmovies23.cyou',
  'https://hdmovies28.top',
  'https://ddrmovies.trade',
] as const;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const NSFW_SLUG_PATTERN =
  /\b(?:xxx|inkasex|brazzers|pornhub|xvideos|xnxx|onlyfans|naughtyamerica|erotic|18-?plus|uncut-?hot|ullu|sex-?film|hentai|adult-?short|softcore)\b/i;

export interface HdMoviesStreamServer {
  name: string;
  url: string;
  type: 'hls' | 'mp4' | 'iframe';
  quality?: string;
  isHindi?: boolean;
}

export interface HdMoviesDownloadLink {
  label: string;
  url: string;
  source: string;
  quality?: string;
  isHindi?: boolean;
}

export interface HdMoviesExtractionResult {
  servers: HdMoviesStreamServer[];
  downloadLinks: HdMoviesDownloadLink[];
}

const cache = new Map<string, { data: HdMoviesExtractionResult; expiry: number }>();

function getCached(key: string): HdMoviesExtractionResult | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key: string, data: HdMoviesExtractionResult, ttlSeconds = 1800) {
  if (cache.size > 250) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  cache.set(key, { data, expiry: Date.now() + ttlSeconds * 1000 });
}

function extractCookies(res: Response): string {
  const rawSetCookie =
    typeof (res.headers as any).getSetCookie === 'function'
      ? ((res.headers as any).getSetCookie() as string[])
      : [];
  if (rawSetCookie.length > 0) {
    return rawSetCookie.map((c) => c.split(';')[0]).join('; ');
  }
  const single = res.headers.get('set-cookie');
  if (!single) return '';
  return single
    .split(/,(?=\s*[a-zA-Z0-9_\-]+=)/)
    .map((c) => c.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

function scoreSlugMatch(
  href: string,
  titleTokens: string[],
  sequelToken: string | null,
  year?: string
): number {
  const lower = href.toLowerCase();
  if (
    lower.includes('/category/') ||
    lower.includes('/tag/') ||
    lower.includes('/page/') ||
    lower.includes('/search/') ||
    lower.includes('/feed/') ||
    lower.includes('/rss') ||
    lower.includes('/comments/') ||
    lower.includes('terms-and-conditions') ||
    lower.includes('dmca') ||
    lower.includes('contact') ||
    NSFW_SLUG_PATTERN.test(lower)
  ) {
    return -1;
  }

  // Split slug path segments into clean words for word-boundary checks
  const slugWords = new Set(
    lower
      .replace(/^https?:\/\/[^/]+/, '')
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
  );

  let matched = 0;
  for (const tok of titleTokens) {
    if (slugWords.has(tok)) matched++;
  }

  // Strict token coverage: prevent "Toy Story 5" matching "Toy Story XXX"
  const required =
    titleTokens.length <= 2 ? titleTokens.length : Math.ceil(titleTokens.length * 0.8);
  if (matched < required) return -1;

  // If title has a sequel number (e.g. "5" in "Toy Story 5"), require it in the slug
  if (sequelToken && !slugWords.has(sequelToken)) return -1;

  let score = matched * 6;
  if (year) {
    if (slugWords.has(year)) score += 8;
    else {
      // Penalize clear year mismatch (e.g. 2019 movie for a 2026 release)
      const slugYears = [...slugWords].filter((w) => /^(19|20)\d{2}$/.test(w));
      if (slugYears.length > 0 && !slugYears.includes(year)) return -1;
    }
  }
  if (/hindi|dual-audio/i.test(lower)) score += 3;
  return score;
}

/**
 * Unlocks a plain HTML CSRF-protected `linksbaba.com/view/...` page (zero CAPTCHA).
 */
async function unlockLinksBaba(linksBabaUrl: string, referer: string): Promise<string[]> {
  try {
    const getRes = await fetch(linksBabaUrl, {
      headers: { 'User-Agent': UA, Referer: referer },
      signal: AbortSignal.timeout(4000),
    });
    if (!getRes.ok) return [];
    const getHtml = await getRes.text();
    const tokenMatch = getHtml.match(/name="(_csrf_token_[^"]+)"\s+value="([^"]+)"/i);
    if (!tokenMatch) return [];

    const cookies = extractCookies(getRes);
    const body = new URLSearchParams({ [tokenMatch[1]]: tokenMatch[2] }).toString();

    const postRes = await fetch(linksBabaUrl, {
      method: 'POST',
      headers: {
        'User-Agent': UA,
        Referer: linksBabaUrl,
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(cookies ? { Cookie: cookies } : {}),
      },
      body,
      signal: AbortSignal.timeout(4000),
    });
    if (!postRes.ok) return [];
    const postHtml = await postRes.text();

    const links: string[] = [];
    const seen = new Set<string>();
    for (const m of postHtml.matchAll(/href="(https?:\/\/[^"]+)"/gi)) {
      const u = m[1];
      if (
        seen.has(u) ||
        /linksbaba\.com|linkspop\.info|fonts\.|cdnjs\.|google\.|facebook|twitter|telegram|t\.me|hdmovies\d+\.|ddrmovies\./i.test(
          u
        ) ||
        /\.(css|js|png|jpg|svg|ico|woff)/i.test(u)
      ) {
        continue;
      }
      seen.add(u);
      links.push(u);
    }
    return links;
  } catch {
    return [];
  }
}

/**
 * Inspects a `gdflix.vip/file/...` page to extract direct Cloudflare R2 & PixelDrain URLs.
 */
async function extractFromGdFlix(gdflixUrl: string): Promise<{
  r2Url?: string;
  pixelDrainUrl?: string;
}> {
  try {
    const res = await fetch(gdflixUrl, {
      headers: { 'User-Agent': UA, Referer: 'https://linksbaba.com/' },
      signal: AbortSignal.timeout(3800),
    });
    if (!res.ok) return {};
    const html = await res.text();
    const r2Match = html.match(/href="(https:\/\/pub-[a-z0-9]+\.r2\.dev\/[^"]+)"/i);
    const pdMatch = html.match(/href="(https:\/\/pixeldrain\.[a-z]+\/u\/([a-zA-Z0-9]+))"/i);
    return {
      r2Url: r2Match?.[1],
      pixelDrainUrl: pdMatch?.[2] ? `https://pixeldrain.dev/api/file/${pdMatch[2]}` : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Searches all 3 HDMovies mirrors, unlocks `linksbaba.com`, extracts direct playable
 * MP4/HLS streams from Streamtape/other hosts, and separates download links cleanly.
 */
export async function resolveHdMoviesSources(
  title: string,
  year?: string
): Promise<HdMoviesExtractionResult> {
  const cleanTitle = (title || '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanTitle) return { servers: [], downloadLinks: [] };

  const ck = `hdm_v4_${cleanTitle.toLowerCase().replace(/\s+/g, '_')}_${year || ''}`;
  const cached = getCached(ck);
  if (cached) return cached;

  const stop = new Set(['the', 'and', 'for', 'with', 'from', 'of', 'in', 'a', 'an']);
  const tokens = cleanTitle
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => (t.length > 1 || /^\d$/.test(t)) && !stop.has(t));
  if (!tokens.length) return { servers: [], downloadLinks: [] };

  const lastTok = tokens[tokens.length - 1];
  const sequelToken = /^\d{1,2}$/.test(lastTok) ? lastTok : null;

  const servers: HdMoviesStreamServer[] = [];
  const downloadLinks: HdMoviesDownloadLink[] = [];
  const seenSrv = new Set<string>();
  const seenDl = new Set<string>();

  const pushSrv = (s: HdMoviesStreamServer) => {
    if (!s.url || seenSrv.has(s.url)) return;
    seenSrv.add(s.url);
    servers.push(s);
  };
  const pushDl = (d: HdMoviesDownloadLink) => {
    if (!d.url || seenDl.has(d.url)) return;
    seenDl.add(d.url);
    downloadLinks.push(d);
  };

  // 1. Search all 3 mirrors in parallel with strict slug scoring
  const candidates: Array<{
    url: string;
    host: string;
    score: number;
    quality?: string;
    isHindi: boolean;
  }> = [];

  await Promise.allSettled(
    HDMOVIES_MIRRORS.map(async (base) => {
      try {
        const sr = await fetch(`${base}/?s=${encodeURIComponent(cleanTitle)}`, {
          headers: { 'User-Agent': UA, Referer: `${base}/` },
          signal: AbortSignal.timeout(4000),
        });
        if (!sr.ok) return;
        const html = await sr.text();
        const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const matches = html.matchAll(new RegExp(`href="(${escaped}/[^"?#]+/)"`, 'gi'));
        const seen = new Set<string>();
        const host = new URL(base).hostname;

        for (const m of matches) {
          const href = m[1];
          if (seen.has(href)) continue;
          seen.add(href);

          const score = scoreSlugMatch(href, tokens, sequelToken, year);
          if (score < 0) continue;

          const lower = href.toLowerCase();
          const qMatch = lower.match(/\b(2160p|4k|1080p|720p|480p)\b/i);
          candidates.push({
            url: href,
            host,
            score,
            quality: qMatch ? qMatch[1].toUpperCase() : undefined,
            isHindi: /hindi|dual-audio/i.test(lower),
          });
        }
      } catch {}
    })
  );

  const topPosts = candidates.sort((a, b) => b.score - a.score).slice(0, 2);

  // 2. Unlock linksbaba.com & run smart HLS/MP4 extraction on playable video hosts
  await Promise.allSettled(
    topPosts.map(async (post) => {
      const label = [post.quality, post.isHindi ? 'Hindi / Dual Audio' : 'HD']
        .filter(Boolean)
        .join(' • ');
      pushDl({
        label,
        url: post.url,
        source: post.host,
        quality: post.quality,
        isHindi: post.isHindi,
      });

      try {
        const dr = await fetch(post.url, {
          headers: { 'User-Agent': UA, Referer: `https://${post.host}/` },
          signal: AbortSignal.timeout(4000),
        });
        if (!dr.ok) return;
        const dHtml = await dr.text();

        const lbMatches = [...dHtml.matchAll(/href="(https:\/\/linksbaba\.com\/view\/[^"]+)"/gi)]
          .map((m) => m[1])
          .filter((v, i, arr) => arr.indexOf(v) === i)
          .slice(0, 2);

        const unlockedNested = await Promise.all(
          lbMatches.map((lb) => unlockLinksBaba(lb, post.url))
        );
        const unlocked = unlockedNested.flat();

        const gdflixUrls: string[] = [];
        const playableEmbeds: Array<{ name: string; url: string }> = [];

        for (const u of unlocked) {
          const stMatch = u.match(
            /https?:\/\/(?:www\.)?streamtape\.[a-z]+\/(?:v|e)\/([a-zA-Z0-9_\-]+)/i
          );
          if (stMatch?.[1]) {
            playableEmbeds.push({
              name: post.isHindi
                ? `Streamtape${post.quality ? ` ${post.quality}` : ''} (Hindi)`
                : `Streamtape${post.quality ? ` ${post.quality}` : ''}`,
              url: `https://streamtape.com/e/${stMatch[1]}`,
            });
            continue;
          }

          const mdMatch = u.match(
            /https?:\/\/(?:www\.)?(?:mixdrop|mxdrop|mixdroop)\.[a-z]+\/(?:f|e)\/([a-zA-Z0-9_\-]+)/i
          );
          if (mdMatch?.[1]) {
            playableEmbeds.push({
              name: post.isHindi
                ? `MixDrop${post.quality ? ` ${post.quality}` : ''} (Hindi)`
                : `MixDrop${post.quality ? ` ${post.quality}` : ''}`,
              url: `https://mxdrop.to/e/${mdMatch[1]}`,
            });
            continue;
          }

          if (/gdflix\./i.test(u)) {
            gdflixUrls.push(u);
            pushDl({
              label: `GDFlix ${post.quality || 'HD'}`,
              url: u,
              source: 'gdflix',
              quality: post.quality,
              isHindi: post.isHindi,
            });
            continue;
          }

          if (/gofile\.io|hubdrive\.|filepress\.|multicloudlinks\./i.test(u)) {
            let sourceName = 'Mirror';
            if (/gofile/i.test(u)) sourceName = 'GoFile';
            else if (/hubdrive/i.test(u)) sourceName = 'HubDrive';
            else if (/filepress/i.test(u)) sourceName = 'FilePress';
            else if (/multicloud/i.test(u)) sourceName = 'MultiCloud';
            pushDl({
              label: `${sourceName} ${post.quality || 'HD'}`,
              url: u,
              source: sourceName.toLowerCase(),
              quality: post.quality,
              isHindi: post.isHindi,
            });
          }
        }

        // Extract direct MP4/HLS from every Streamtape/MixDrop link (skip dead/deleted files!)
        await Promise.allSettled([
          ...playableEmbeds.slice(0, 10).map(async (emb) => {
            const ex = await extractPlayableFromEmbed(emb.url, post.url);
            if (ex.direct.length > 0) {
              const best = ex.direct[0];
              pushSrv({
                name: `${emb.name.replace(/\s*\(Hindi\)/i, '')}${best.type === 'm3u8' ? ' HLS' : ' Direct'}${post.isHindi ? ' (Hindi)' : ''}`,
                url: best.url,
                type: best.type === 'm3u8' ? 'hls' : 'mp4',
                quality: best.quality || post.quality,
                isHindi: post.isHindi,
              });
            }
            if (ex.embedPlayable) {
              pushSrv({
                name: emb.name,
                url: ex.finalUrl || emb.url,
                type: 'iframe',
                quality: post.quality,
                isHindi: post.isHindi,
              });
            }
          }),
          gdflixUrls[0]
            ? extractFromGdFlix(gdflixUrls[0]).then((gd) => {
                if (gd.r2Url) {
                  pushDl({
                    label: `Direct R2 ${post.quality || 'HD'}`,
                    url: gd.r2Url,
                    source: 'cloudflare-r2',
                    quality: post.quality,
                    isHindi: post.isHindi,
                  });
                }
                if (gd.pixelDrainUrl) {
                  pushDl({
                    label: `PixelDrain ${post.quality || 'HD'}`,
                    url: gd.pixelDrainUrl,
                    source: 'pixeldrain',
                    quality: post.quality,
                    isHindi: post.isHindi,
                  });
                }
              })
            : Promise.resolve(),
        ]);
      } catch {}
    })
  );

  // Rank: HLS -> MP4 -> iframe
  const rank = (s: HdMoviesStreamServer) => (s.type === 'hls' ? 0 : s.type === 'mp4' ? 1 : 2);
  servers.sort((a, b) => rank(a) - rank(b));

  const result: HdMoviesExtractionResult = { servers, downloadLinks };
  setCached(ck, result, servers.length > 0 || downloadLinks.length > 0 ? 1800 : 300);
  return result;
}
