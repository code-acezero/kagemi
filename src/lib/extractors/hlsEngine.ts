// src/lib/extractors/hlsEngine.ts
// Kagemi — Smart HLS & Direct Media Extraction + Playability Verification Engine
//
// Capabilities (strictly non-DRM, non-CAPTCHA, no eval()):
//   1. Multi-pass Dean Edwards JS unpacker (up to 3 nested passes)
//   2. Escape / HTML-entity / Base64 atob() / decodeURIComponent decoders
//   3. Protocol-relative URL normalization (//cdn... -> https://cdn...)
//   4. Provider-specific safe parsers:
//        - Streamtape (robotlink/ideoooolink string concat + .substring chain -> MP4)
//        - MixDrop / mxdrop / mixdroop (MDCore.wurl -> MP4)
//        - OK.ru (data-options flashvars.metadata -> HLS master + MP4 qualities)
//        - MegaPlay (getSources -> VTT tracks, skip markers, unencrypted HLS/MP4)
//        - JWPlayer / Clappr / Video.js / HTML5 <video><source> / JSON-LD / generic
//   5. Live Playability Validation:
//        - HLS (.m3u8): checks HTTP 200/206, #EXTM3U header, rejects DRM (SAMPLE-AES / skd://),
//          extracts max resolution & multi-audio tracks (e.g. English + Hindi), probes first variant/segment
//        - MP4: Range GET bytes=0-1023, verifies video/* or octet-stream Content-Type, rejects <2MB notice stubs
//        - Embed iframe: verifies HTTP status, follows redirects (for deduping mirrors like vidsrc.me -> vidsrc.sh),
//          rejects 404/403/5xx, parked domains, CF challenges, domain-restricted & soft-404 pages, XFO DENY/SAMEORIGIN
//   6. Proxy-aware wrapping for Referer-locked & server-IP/ASN-bound streams (/api/proxy)
//   7. Bounded SWR cache + in-flight request coalescing

export interface ExtractedTrack {
  url: string;
  lang: string;
  label: string;
  default?: boolean;
}

export interface ExtractedMedia {
  url: string;        // Browser-playable URL (proxied via /api/proxy when referer/IP-bound)
  rawUrl: string;     // Upstream origin URL
  type: 'm3u8' | 'mp4';
  quality?: string;
  audioLangs?: string[];
  referer?: string | null;
  proxied: boolean;
  sizeBytes?: number;
}

export interface HlsExtractionResult {
  direct: ExtractedMedia[];
  subtitles: ExtractedTrack[];
  intro?: { start: number; end: number } | null;
  outro?: { start: number; end: number } | null;
  provider: string;
  embedPlayable: boolean;
  embedReason?: string;
  finalUrl?: string;
}

export interface EmbedCheckResult {
  playable: boolean;
  finalUrl: string;
  status: number;
  reason?: string;
  title?: string;
  provider: string;
  cfGated?: boolean;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Known dead, parked, or permanently unplayable hosts
export const DEAD_OR_BLOCKED_EMBED_PATTERNS = [
  /slast430did\.com/i,
  /gemma416okl\.com/i,
  /2embed\.cc/i,
  /vidbinge\.dev/i,
  /vidsrc\.icu/i,
  /embed\.su/i,
  /aniwatchtv\.to/i,
  /player\.videasy\.net/i,
  /player\.autoembed\.cc/i,
  /embed\.vidrift\.net/i,
  /pkvideo\.link/i,
  /router\.parklogic\.com/i,
  /sedoparking\.com/i,
  /bodis\.com/i,
  /afternic\.com/i,
  /dan\.com/i,
  /linkspop\.info/i,
];

// Known ad/stub/notice direct media URLs
const BLOCKED_MEDIA_PATTERNS = [
  /macdn\.aoneroom\.com\/other\//i,
  /b164fbfb4347792950bdfbfb563d39d9/i,
  /doubleclick|googlesyndication|adsystem|jwpsrv\.com\/.*ping/i,
  /blank\.mp4|empty\.mp4|preview\.mp4|sample\.mp4|trailer\.mp4/i,
  /vmpx\.online/i,
];

// Soft-error / unavailable / domain-restricted HTML patterns
// Note: Only match generic phrases ("media not found", "no stream found") inside <title> or short pages
// so large SPA player bundles (vidsrc.sh, autoembed.me) containing JS error templates aren't false-flagged.
const SOFT_DEAD_PATTERNS = [
  /<title[^>]*>\s*(?:404|error|not found|media not found|file not found|deleted|suspended)/i,
  /video\s+embed\s+restricted\s+for\s+this\s+domain/i,
  /error\s*-\s*megaplay/i,
  /this\s+domain\s+is\s+(?:for\s+sale|parked)/i,
  /router\.parklogic\.com/i,
  /account\s+has\s+been\s+suspended/i,
];

const SHORT_PAGE_DEAD_PATTERNS = [
  /video\s+(?:not\s+found|is\s+not\s+available|has\s+been\s+(?:removed|deleted)|no\s+longer\s+available)/i,
  /file\s+(?:not\s+found|was\s+deleted|has\s+been\s+(?:removed|deleted)|is\s+no\s+longer\s+available)/i,
  /embed\s+(?:is\s+)?(?:disabled|restricted|not\s+allowed)/i,
  /could\s+not\s+find\s+(?:the\s+)?(?:video|media|file|anything)/i,
  /couldn't\s+find\s+anything\s+to\s+play/i,
  /episode\s+may\s+have\s+been\s+removed/i,
  /no\s+stream\s+found/i,
  /media\s+not\s+found/i,
  /404\s+not\s+found/i,
];

function isSoftDeadHtml(html: string): boolean {
  const trimmed = (html || '').trim();
  if (trimmed.length < 100) return true;
  if (SOFT_DEAD_PATTERNS.some((re) => re.test(trimmed))) return true;
  if (trimmed.length < 6000 && SHORT_PAGE_DEAD_PATTERNS.some((re) => re.test(trimmed))) {
    return true;
  }
  return false;
}

const CF_CHALLENGE_PATTERNS = [
  /<title[^>]*>\s*just\s+a\s+moment/i,
  /cf-challenge-running|__cf_chl_opt|cf-turnstile-wrapper/i,
];

// Hosts that enforce Referer or IP/ASN matching and should be wrapped in /api/proxy
const NEEDS_PROXY_PATTERN =
  /dramiyos-cdn|mxcontent\.net|tapecontent\.net|streamtape\.com|okcdn\.ru|morencius\.com|dramahot|drama1|zokoanime|donghuaplanet|[?&](?:srcIp|ip|asn)=/i;

// ── Bounded Caches + In-Flight Deduplication ─────────────────────────────────
const MAX_CACHE = 400;
const extractCache = new Map<string, { data: HlsExtractionResult; expiry: number }>();
const extractInFlight = new Map<string, Promise<HlsExtractionResult>>();
const embedCheckCache = new Map<string, { data: EmbedCheckResult; expiry: number }>();
const embedCheckInFlight = new Map<string, Promise<EmbedCheckResult>>();

function setBounded<T>(map: Map<string, T>, key: string, val: T) {
  if (map.size >= MAX_CACHE) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, val);
}

export function detectProvider(url: string): string {
  const l = (url || '').toLowerCase();
  if (l.includes('streamtape')) return 'streamtape';
  if (l.includes('mixdrop') || l.includes('mxdrop') || l.includes('mixdroop')) return 'mixdrop';
  if (l.includes('ok.ru') || l.includes('okcdn')) return 'okru';
  if (l.includes('morencius')) return 'morencius';
  if (l.includes('vidmoly')) return 'vidmoly';
  if (l.includes('streamwish') || l.includes('wishembed')) return 'streamwish';
  if (l.includes('filemoon')) return 'filemoon';
  if (l.includes('abyssplayer')) return 'abyssplayer';
  if (l.includes('theneozen') || l.includes('filesforever')) return 'theneozen';
  if (l.includes('p2pplay') || l.includes('desidubanime')) return 'p2pplay';
  if (l.includes('megaplay')) return 'megaplay';
  if (l.includes('byse')) return 'byse';
  if (l.includes('turboembed')) return 'turboembed';
  if (l.includes('dood') || l.includes('do7go') || l.includes('playmogo')) return 'doodstream';
  if (l.includes('vidly.pro')) return 'vidly';
  if (l.includes('vidlink.pro')) return 'vidlink';
  if (l.includes('vidsrc.sh') || l.includes('vidsrc.me') || l.includes('vidsrcme.')) return 'vidsrc';
  if (l.includes('multiembed') || l.includes('streamingnow')) return 'multiembed';
  if (l.includes('smashystream') || l.includes('anyembed')) return 'smashystream';
  if (l.includes('autoembed.me')) return 'autoembed';
  if (l.includes('cinemaos.tech')) return 'cinemaos';
  if (l.includes('vidnest')) return 'vidnest';
  if (l.includes('donghuaplanet')) return 'donghuaplanet';
  return 'generic';
}

export function isDeadOrBlockedEmbedUrl(url: string): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return true;
  return DEAD_OR_BLOCKED_EMBED_PATTERNS.some((re) => re.test(url));
}

export function normalizeMediaUrl(raw: string, baseUrl?: string): string {
  let clean = (raw || '').trim().replace(/['",;\s]+$/g, '');
  if (!clean) return '';
  if (clean.startsWith('//')) clean = `https:${clean}`;
  else if (!/^https?:\/\//i.test(clean) && baseUrl) {
    try {
      clean = new URL(clean, baseUrl).href;
    } catch {
      return '';
    }
  }
  return /^https?:\/\//i.test(clean) ? clean : '';
}

function isCandidateMediaUrl(url: string): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (BLOCKED_MEDIA_PATTERNS.some((re) => re.test(url))) return false;
  return (
    /\.(?:m3u8|mp4)(?:\?|$|#)/i.test(url) ||
    /\/get_video\?/i.test(url) ||
    /video\.m3u8/i.test(url)
  );
}

export function wrapProxyMediaUrl(rawUrl: string, referer?: string | null): {
  url: string;
  proxied: boolean;
} {
  if (!rawUrl || rawUrl.startsWith('/api/proxy')) {
    return { url: rawUrl, proxied: true };
  }
  const shouldProxy = NEEDS_PROXY_PATTERN.test(rawUrl) || Boolean(referer);
  if (!shouldProxy) {
    return { url: rawUrl, proxied: false };
  }
  const refPart = referer ? `&referer=${encodeURIComponent(referer)}` : '';
  return {
    url: `/api/proxy?url=${encodeURIComponent(rawUrl)}${refPart}`,
    proxied: true,
  };
}

/**
 * Decodes \xNN, \uNNNN, escaped slashes, and HTML entities safely.
 */
export function decodeEscapedString(str: string): string {
  return (str || '')
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')
    .replace(/&#038;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Multi-pass Dean Edwards `eval(function(p,a,c,k,e,d){...})` JS unpacker.
 * Handles up to 3 nested packing passes without calling eval().
 */
export function unpackDeanEdwards(input: string, maxPasses = 3): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const packerRegex =
    /eval\(function\(p,a,c,k,e,(?:d|r)\)\{[\s\S]*?\}\('([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/g;

  const unpackPass = (source: string): string[] => {
    const out: string[] = [];
    packerRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    let guard = 0;
    while ((match = packerRegex.exec(source)) !== null && guard < 10) {
      guard++;
      try {
        const payload = match[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
        const radix = parseInt(match[2], 10);
        const count = parseInt(match[3], 10);
        const dict = match[4].split('|');
        if (!radix || radix < 2 || radix > 62 || !count || dict.length === 0) continue;

        const encodeBase = (num: number): string => {
          if (num < 0) return '';
          const prefix = num < radix ? '' : encodeBase(Math.floor(num / radix));
          const rem = num % radix;
          const ch = rem > 35 ? String.fromCharCode(rem + 29) : rem.toString(36);
          return prefix + ch;
        };

        const lookup = new Map<string, string>();
        for (let i = Math.min(count, dict.length) - 1; i >= 0; i--) {
          if (dict[i]) lookup.set(encodeBase(i), dict[i]);
        }

        const decoded = decodeEscapedString(
          payload.replace(/\b[0-9a-zA-Z]+\b/g, (word) => lookup.get(word) || word)
        );
        if (decoded && !seen.has(decoded)) {
          seen.add(decoded);
          out.push(decoded);
        }
      } catch {
        // Ignore malformed packer blocks
      }
    }
    return out;
  };

  let frontier = [input];
  for (let pass = 0; pass < maxPasses && frontier.length > 0; pass++) {
    const nextFrontier: string[] = [];
    for (const chunk of frontier) {
      const unpacked = unpackPass(chunk);
      for (const u of unpacked) {
        results.push(u);
        if (/eval\(function\(p,a,c,k,e,/i.test(u)) {
          nextFrontier.push(u);
        }
      }
    }
    frontier = nextFrontier;
  }

  return results;
}

/**
 * Decodes inline atob("...") base64 payloads and URI-encoded manifest strings.
 */
function decodeInlinePayloads(html: string): string[] {
  const out: string[] = [];
  const b64Regex = /atob\(\s*["']([A-Za-z0-9+/=]{20,})["']\s*\)/g;
  let m: RegExpExecArray | null;
  let guard = 0;
  while ((m = b64Regex.exec(html)) !== null && guard < 12) {
    guard++;
    try {
      const text = Buffer.from(m[1], 'base64').toString('utf8');
      if (text && /https?:\/\/|\/\/[a-z0-9]|\.m3u8|\.mp4/i.test(text)) {
        out.push(decodeEscapedString(text));
      }
    } catch {}
  }

  const uriRegex = /decodeURIComponent\(\s*["']([^"']{20,})["']\s*\)/g;
  guard = 0;
  while ((m = uriRegex.exec(html)) !== null && guard < 8) {
    guard++;
    try {
      const text = decodeURIComponent(m[1]);
      if (text && /\.m3u8|\.mp4/i.test(text)) out.push(decodeEscapedString(text));
    } catch {}
  }
  return out;
}

/**
 * Provider Adapter 1: Streamtape safe string-concat + .substring() parser (NO eval()).
 */
export function extractStreamtapeDirect(html: string, pageUrl: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string) => {
    const clean = normalizeMediaUrl(raw, pageUrl);
    if (!clean) return;
    const withStream = clean.includes('stream=1')
      ? clean
      : `${clean}${clean.includes('?') ? '&' : '?'}stream=1`;
    if (!seen.has(withStream)) {
      seen.add(withStream);
      results.push(withStream);
    }
  };

  // Primary pattern: getElementById('robotlink'|'ideoooolink'|'norobotlink').innerHTML = 'A' + ('B').substring(x)...
  const regex =
    /getElementById\(['"](?:robotlink|ideoooolink|norobotlink)['"]\)\.innerHTML\s*=\s*['"]([^'"]+)['"]\s*\+\s*\(['"]([^'"]+)['"]\)((?:\.substring\(\d+\))*)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    let tail = m[2];
    for (const sm of m[3].matchAll(/\.substring\((\d+)\)/g)) {
      tail = tail.substring(parseInt(sm[1], 10));
    }
    add(`${m[1]}${tail}`);
  }

  // Fallback pattern with optional single-concat without substring
  if (!results.length) {
    const simple = html.match(
      /getElementById\(['"](?:robotlink|ideoooolink)['"]\)\.innerHTML\s*=\s*['"]([^'"]+)['"]\s*\+\s*['"]([^'"]+)['"]/i
    );
    if (simple) add(`${simple[1]}${simple[2]}`);
  }

  return results;
}

/**
 * Provider Adapter 2: MixDrop / mxdrop / mixdroop MDCore.wurl extractor.
 */
export function extractMixDropDirect(corpus: string, pageUrl: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const regex = /MDCore\.(?:wurl|furl)\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(corpus)) !== null) {
    const normalized = normalizeMediaUrl(m[1], pageUrl);
    if (normalized && isCandidateMediaUrl(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

/**
 * Provider Adapter 3: OK.ru `data-options` JSON extractor (HLS master + MP4 qualities).
 */
export function extractOkRuDirect(html: string): {
  hls: string[];
  mp4: Array<{ url: string; quality: string }>;
  title?: string;
} {
  const hls: string[] = [];
  const mp4: Array<{ url: string; quality: string }> = [];
  let title: string | undefined;

  const optMatch = html.match(/data-options="([^"]+)"/i);
  if (!optMatch) return { hls, mp4 };

  try {
    const unescaped = optMatch[1]
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&#39;/g, "'");
    const opts = JSON.parse(unescaped);
    const meta =
      typeof opts?.flashvars?.metadata === 'string'
        ? JSON.parse(opts.flashvars.metadata)
        : opts?.flashvars?.metadata;
    if (!meta) return { hls, mp4 };

    if (meta.movie?.title) title = String(meta.movie.title);
    if (meta.hlsManifestUrl && /^https?:\/\//i.test(meta.hlsManifestUrl)) {
      hls.push(String(meta.hlsManifestUrl));
    }
    if (Array.isArray(meta.videos)) {
      const rank: Record<string, number> = {
        full: 1080,
        hd: 720,
        sd: 480,
        low: 360,
        lowest: 240,
        mobile: 144,
      };
      const sorted = [...meta.videos]
        .filter((v) => v?.url && /^https?:\/\//i.test(v.url))
        .sort((a, b) => (rank[String(b.name).toLowerCase()] || 0) - (rank[String(a.name).toLowerCase()] || 0));
      for (const v of sorted) {
        const name = String(v.name || '').toLowerCase();
        const q = rank[name] ? `${rank[name]}p` : undefined;
        mp4.push({ url: String(v.url), quality: q || 'HD' });
      }
    }
  } catch {}

  return { hls, mp4, title };
}

/**
 * Extracts all candidate direct HLS/MP4 URLs from HTML + unpacked JS (including // protocol-relative URLs).
 */
export function extractMediaUrlsFromContent(
  content: string,
  baseUrl?: string
): Array<{ url: string; type: 'm3u8' | 'mp4'; quality?: string }> {
  const normalized = decodeEscapedString(content || '');
  const seen = new Set<string>();
  const results: Array<{ url: string; type: 'm3u8' | 'mp4'; quality?: string }> = [];

  const push = (rawUrl: string, quality?: string) => {
    const clean = normalizeMediaUrl(rawUrl, baseUrl);
    if (!clean || seen.has(clean) || !isCandidateMediaUrl(clean)) return;
    seen.add(clean);
    results.push({
      url: clean,
      type: /\.m3u8(?:\?|$|#)|video\.m3u8/i.test(clean) ? 'm3u8' : 'mp4',
      quality,
    });
  };

  // 1. HTML5 <video>/<source> & data-hls/data-src attributes
  for (const m of normalized.matchAll(
    /<(?:video|source)[^>]+src=["']((?:https?:)?\/\/[^"']+\.(?:m3u8|mp4)[^"']*)["']/gi
  )) {
    push(m[1]);
  }

  // 2. JSON-LD VideoObject / og:video
  for (const m of normalized.matchAll(
    /"contentUrl"\s*:\s*"((?:https?:)?\/\/[^"]+\.(?:m3u8|mp4)[^"]*)"/gi
  )) {
    push(m[1]);
  }

  // 3. Structured player keys (`file`, `src`, `hls2`, `hls3`, `hls4`, `wurl`, `hlsManifestUrl`)
  for (const m of normalized.matchAll(
    /(?:["']?(?:file|src|hls2|hls3|hls4|hlsManifestUrl|wurl)["']?\s*[:=]\s*["'])((?:https?:)?\/\/[^"']+\.(?:m3u8|mp4)[^"']*)/gi
  )) {
    push(m[1]);
  }

  // 4. Generic direct URL scan (including protocol-relative //cdn...m3u8 or .mp4)
  for (const m of normalized.matchAll(
    /((?:https?:)?\/\/[^\s"'<>\\]+?\.(?:m3u8|mp4)(?:\?[^\s"'<>\\]*)?)/gi
  )) {
    push(m[1]);
  }

  // Sort: master HLS -> other HLS -> MP4
  results.sort((a, b) => {
    const score = (x: { url: string; type: 'm3u8' | 'mp4' }) => {
      if (x.type === 'm3u8' && /master/i.test(x.url)) return 0;
      if (x.type === 'm3u8') return 1;
      return 2;
    };
    return score(a) - score(b);
  });

  return results;
}

/**
 * Extracts VTT/SRT subtitle track entries from embed JS configs.
 */
function extractSubtitleTracksFromContent(content: string, baseUrl?: string): ExtractedTrack[] {
  const normalized = decodeEscapedString(content || '');
  const seen = new Set<string>();
  const tracks: ExtractedTrack[] = [];

  const regex =
    /\{[^{}]*?"?(?:file|src)"?\s*:\s*"((?:https?:)?\/\/[^"]+\.(?:vtt|srt)[^"]*)"[^{}]*?(?:"?label"?\s*:\s*"([^"]+)")?[^{}]*?\}/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(normalized)) !== null) {
    const url = normalizeMediaUrl(m[1], baseUrl);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const label = m[2] || 'English';
    tracks.push({
      url,
      label,
      lang: label.toLowerCase().slice(0, 2),
      default: /eng/i.test(label),
    });
  }
  return tracks;
}

/**
 * Strict HLS manifest validator:
 *  - Verifies HTTP 200/206 and #EXTM3U header
 *  - Rejects DRM-protected streams (SAMPLE-AES, Widevine, FairPlay skd://, PlayReady)
 *  - Parses max resolution & embedded audio track languages (e.g. English, Hindi)
 *  - Probes the first variant playlist/segment to ensure zero dead 403/404 playlists
 */
export async function verifyHlsManifest(
  rawUrl: string,
  referer?: string | null,
  timeoutMs = 3800
): Promise<{
  ok: boolean;
  quality?: string;
  audioLangs?: string[];
  reason?: string;
}> {
  if (!rawUrl || BLOCKED_MEDIA_PATTERNS.some((re) => re.test(rawUrl))) {
    return { ok: false, reason: 'blocked_pattern' };
  }
  try {
    const headers: Record<string, string> = {
      'User-Agent': UA,
      Accept: 'application/vnd.apple.mpegurl,*/*',
    };
    if (referer) {
      headers.Referer = referer;
      try {
        headers.Origin = new URL(referer).origin;
      } catch {}
    }

    const res = await fetch(rawUrl, {
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok && res.status !== 206) {
      return { ok: false, reason: `http_${res.status}` };
    }
    const text = await res.text();
    if (!text.trim().startsWith('#EXTM3U')) {
      return { ok: false, reason: 'not_extm3u' };
    }

    // Never touch or serve DRM-protected manifests
    if (
      /SAMPLE-AES|METHOD=AES-256-CTR|skd:\/\/|widevine|playready|edef8ba9-79d6-4ace-a3c8-27dcd51d21ed/i.test(
        text
      )
    ) {
      return { ok: false, reason: 'drm_protected' };
    }

    // Extract highest resolution from master playlist
    let maxHeight = 0;
    for (const m of text.matchAll(/RESOLUTION=\d+x(\d+)/gi)) {
      const h = parseInt(m[1], 10);
      if (h > maxHeight) maxHeight = h;
    }
    const quality = maxHeight >= 2160 ? '4K' : maxHeight > 0 ? `${maxHeight}p` : undefined;

    // Extract multi-audio track names (#EXT-X-MEDIA:TYPE=AUDIO,...,NAME="...")
    const audioLangs: string[] = [];
    for (const m of text.matchAll(/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO[^\n]*NAME="([^"]+)"/gi)) {
      const name = m[1].trim();
      if (name && !audioLangs.includes(name)) audioLangs.push(name);
    }

    // Probe the first child URI (variant playlist or media segment) if present
    const firstUri = text
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));

    if (firstUri) {
      try {
        const childUrl = new URL(firstUri, res.url || rawUrl).href;
        const childRes = await fetch(childUrl, {
          headers: { ...headers, Range: 'bytes=0-1023' },
          redirect: 'follow',
          signal: AbortSignal.timeout(2600),
        });
        if (!childRes.ok && childRes.status !== 206) {
          return { ok: false, reason: `child_http_${childRes.status}` };
        }
      } catch {
        // Don't fail a valid #EXTM3U purely on a slow child segment timeout
      }
    }

    return {
      ok: true,
      quality,
      audioLangs: audioLangs.length ? audioLangs : undefined,
    };
  } catch (err: any) {
    return { ok: false, reason: err?.name === 'TimeoutError' ? 'timeout' : 'fetch_error' };
  }
}

/**
 * Strict direct MP4 Range validator: rejects HTML error pages and <2MB promo stubs.
 */
export async function verifyDirectVideo(
  rawUrl: string,
  referer?: string | null,
  timeoutMs = 3500
): Promise<{ ok: boolean; sizeBytes?: number; reason?: string }> {
  if (!rawUrl || BLOCKED_MEDIA_PATTERNS.some((re) => re.test(rawUrl))) {
    return { ok: false, reason: 'blocked_pattern' };
  }
  try {
    const headers: Record<string, string> = {
      'User-Agent': UA,
      Range: 'bytes=0-1023',
    };
    if (referer) headers.Referer = referer;

    const res = await fetch(rawUrl, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok && res.status !== 206) {
      return { ok: false, reason: `http_${res.status}` };
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
      return { ok: false, reason: `bad_ct_${ct.split(';')[0]}` };
    }
    const cr = res.headers.get('content-range') || '';
    const totalMatch = cr.match(/\/(\d+)$/);
    const cl = totalMatch
      ? parseInt(totalMatch[1], 10)
      : parseInt(res.headers.get('content-length') || '0', 10);

    // Reject tiny notice/stub clips (< 2 MB when total length is known)
    if (cl > 0 && cl < 2_000_000) {
      return { ok: false, reason: 'stub_too_small', sizeBytes: cl };
    }
    return { ok: true, sizeBytes: cl || undefined };
  } catch (err: any) {
    return { ok: false, reason: err?.name === 'TimeoutError' ? 'timeout' : 'fetch_error' };
  }
}

/**
 * Verifies whether an embed iframe URL is genuinely live & embeddable.
 * Returns resolved `finalUrl` so callers can deduplicate redirect duplicates (e.g. vidsrc.me -> vidsrc.sh).
 */
export async function verifyEmbedPlayable(
  embedUrl: string,
  referer?: string,
  timeoutMs = 3800
): Promise<EmbedCheckResult> {
  const provider = detectProvider(embedUrl);
  if (isDeadOrBlockedEmbedUrl(embedUrl)) {
    return {
      playable: false,
      finalUrl: embedUrl,
      status: 0,
      reason: 'dead_or_blocked_host',
      provider,
    };
  }

  const ck = `ec:${embedUrl}`;
  const cached = embedCheckCache.get(ck);
  if (cached && Date.now() < cached.expiry) return cached.data;

  const inflight = embedCheckInFlight.get(ck);
  if (inflight) return inflight;

  const task = (async (): Promise<EmbedCheckResult> => {
    try {
      const res = await fetch(embedUrl, {
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml,*/*',
          ...(referer ? { Referer: referer } : {}),
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });

      const finalUrl = res.url || embedUrl;
      const xfo = (res.headers.get('x-frame-options') || '').toUpperCase().trim();
      const csp = (res.headers.get('content-security-policy') || '').toLowerCase();

      if (isDeadOrBlockedEmbedUrl(finalUrl)) {
        const out: EmbedCheckResult = {
          playable: false,
          finalUrl,
          status: res.status,
          reason: 'redirected_to_blocked_host',
          provider,
        };
        setBounded(embedCheckCache, ck, { data: out, expiry: Date.now() + 10 * 60 * 1000 });
        return out;
      }

      if (xfo === 'DENY' || xfo === 'SAMEORIGIN') {
        const out: EmbedCheckResult = {
          playable: false,
          finalUrl,
          status: res.status,
          reason: `xfo_${xfo}`,
          provider,
        };
        setBounded(embedCheckCache, ck, { data: out, expiry: Date.now() + 15 * 60 * 1000 });
        return out;
      }

      if (/frame-ancestors\s+(?:'none'|'self')(?:\s|;|$)/.test(csp)) {
        const out: EmbedCheckResult = {
          playable: false,
          finalUrl,
          status: res.status,
          reason: 'csp_frame_ancestors',
          provider,
        };
        setBounded(embedCheckCache, ck, { data: out, expiry: Date.now() + 15 * 60 * 1000 });
        return out;
      }

      const body = await res.text();
      const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100);

      const isCf = CF_CHALLENGE_PATTERNS.some((re) => re.test(body));
      if (!res.ok) {
        const out: EmbedCheckResult = {
          playable: false,
          finalUrl,
          status: res.status,
          reason: isCf ? 'cf_challenge' : `http_${res.status}`,
          title,
          provider,
          cfGated: isCf || undefined,
        };
        setBounded(embedCheckCache, ck, { data: out, expiry: Date.now() + 5 * 60 * 1000 });
        return out;
      }

      if (isSoftDeadHtml(body)) {
        const out: EmbedCheckResult = {
          playable: false,
          finalUrl,
          status: res.status,
          reason: body.trim().length < 100 ? 'empty_or_restricted' : 'soft_dead',
          title,
          provider,
        };
        setBounded(embedCheckCache, ck, { data: out, expiry: Date.now() + 10 * 60 * 1000 });
        return out;
      }

      const out: EmbedCheckResult = {
        playable: true,
        finalUrl,
        status: res.status,
        title,
        provider,
      };
      setBounded(embedCheckCache, ck, { data: out, expiry: Date.now() + 20 * 60 * 1000 });
      return out;
    } catch (err: any) {
      return {
        playable: false,
        finalUrl: embedUrl,
        status: 0,
        reason: err?.name === 'TimeoutError' ? 'timeout' : 'fetch_error',
        provider,
      };
    }
  })().finally(() => embedCheckInFlight.delete(ck));

  embedCheckInFlight.set(ck, task);
  return task;
}

/**
 * Specialized MegaPlay extractor (`megaplay.buzz/stream/mal/...`).
 */
export async function extractMegaPlayDirect(
  embedUrl: string,
  existingHtml?: string
): Promise<HlsExtractionResult> {
  const empty: HlsExtractionResult = {
    direct: [],
    subtitles: [],
    intro: null,
    outro: null,
    provider: 'megaplay',
    embedPlayable: false,
  };

  try {
    let html = existingHtml || '';
    if (!html) {
      const res = await fetch(embedUrl, {
        headers: { 'User-Agent': UA, Referer: 'https://anikoto.net/' },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return { ...empty, embedReason: `http_${res.status}` };
      html = await res.text();
    }

    if (/title>\s*Error\s*-\s*MegaPlay/i.test(html)) {
      return { ...empty, embedReason: 'megaplay_error' };
    }
    const idMatch = html.match(/data-id="(\d+)"/i);
    if (!idMatch) return { ...empty, embedReason: 'no_data_id' };

    const result: HlsExtractionResult = {
      ...empty,
      embedPlayable: true,
      finalUrl: embedUrl,
    };

    try {
      const gsRes = await fetch(`https://megaplay.buzz/stream/getSources?id=${idMatch[1]}`, {
        headers: {
          'User-Agent': UA,
          Referer: 'https://megaplay.buzz/',
          'X-Requested-With': 'XMLHttpRequest',
        },
        signal: AbortSignal.timeout(3200),
      });
      if (gsRes.ok) {
        const gs = await gsRes.json();
        if (Array.isArray(gs?.tracks)) {
          result.subtitles = gs.tracks
            .filter((t: any) => t && t.file)
            .map((t: any) => ({
              url: t.file,
              lang: String(t.label || 'en').toLowerCase().slice(0, 2),
              label: t.label || 'English',
              default: /english/i.test(String(t.label || '')),
            }));
        }
        if (gs?.intro?.end > 0) result.intro = gs.intro;
        if (gs?.outro?.end > 0) result.outro = gs.outro;

        const rawSources = Array.isArray(gs?.sources)
          ? gs.sources
          : gs?.sources?.file
            ? [gs.sources]
            : [];
        for (const s of rawSources) {
          const clean = normalizeMediaUrl(String(s?.file || ''), embedUrl);
          if (!clean || !isCandidateMediaUrl(clean)) continue;
          const isHls = clean.includes('.m3u8');
          if (isHls) {
            const check = await verifyHlsManifest(clean, 'https://megaplay.buzz/');
            if (!check.ok) continue;
            const wrapped = wrapProxyMediaUrl(clean, 'https://megaplay.buzz/');
            result.direct.push({
              url: wrapped.url,
              rawUrl: clean,
              type: 'm3u8',
              quality: check.quality || s.label || 'HD',
              audioLangs: check.audioLangs,
              referer: 'https://megaplay.buzz/',
              proxied: wrapped.proxied,
            });
          } else {
            const check = await verifyDirectVideo(clean, 'https://megaplay.buzz/');
            if (!check.ok) continue;
            const wrapped = wrapProxyMediaUrl(clean, 'https://megaplay.buzz/');
            result.direct.push({
              url: wrapped.url,
              rawUrl: clean,
              type: 'mp4',
              quality: s.label || 'HD',
              referer: 'https://megaplay.buzz/',
              proxied: wrapped.proxied,
              sizeBytes: check.sizeBytes,
            });
          }
        }
      }
    } catch {}

    return result;
  } catch {
    return { ...empty, embedReason: 'fetch_error' };
  }
}

/**
 * Main smart extraction entry point:
 * Fetches embed HTML → verifies it's genuinely live (skipping 404/deleted/restricted/CF/parked) →
 * runs provider-specific + multi-pass unpacker + Base64/escape/protocol-relative extractors →
 * validates every direct HLS (#EXTM3U + non-DRM + variant check) / MP4 (Range + >2MB) →
 * wraps Referer/IP-bound streams cleanly through /api/proxy.
 */
export async function extractPlayableFromEmbed(
  embedUrl: string,
  referer = 'https://kagemi.app/'
): Promise<HlsExtractionResult> {
  const provider = detectProvider(embedUrl);
  const empty: HlsExtractionResult = {
    direct: [],
    subtitles: [],
    intro: null,
    outro: null,
    provider,
    embedPlayable: false,
  };

  if (isDeadOrBlockedEmbedUrl(embedUrl)) {
    return { ...empty, embedReason: 'dead_or_blocked_host' };
  }

  const ck = `ex:${embedUrl}`;
  const cached = extractCache.get(ck);
  if (cached && Date.now() < cached.expiry) return cached.data;

  const inflight = extractInFlight.get(ck);
  if (inflight) return inflight;

  const task = (async (): Promise<HlsExtractionResult> => {
    if (provider === 'megaplay') {
      const mp = await extractMegaPlayDirect(embedUrl);
      setBounded(extractCache, ck, {
        data: mp,
        expiry: Date.now() + (mp.embedPlayable ? 20 : 5) * 60 * 1000,
      });
      return mp;
    }

    try {
      const res = await fetch(embedUrl, {
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml,*/*',
          Referer: referer,
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(4500),
      });
      const finalUrl = res.url || embedUrl;
      const origin = new URL(finalUrl).origin + '/';
      const finalProvider = detectProvider(finalUrl);

      if (isDeadOrBlockedEmbedUrl(finalUrl)) {
        const out = { ...empty, provider: finalProvider, finalUrl, embedReason: 'blocked_redirect' };
        setBounded(extractCache, ck, { data: out, expiry: Date.now() + 10 * 60 * 1000 });
        return out;
      }

      const xfo = (res.headers.get('x-frame-options') || '').toUpperCase().trim();
      const csp = (res.headers.get('content-security-policy') || '').toLowerCase();
      const frameBlocked =
        xfo === 'DENY' ||
        xfo === 'SAMEORIGIN' ||
        /frame-ancestors\s+(?:'none'|'self')(?:\s|;|$)/.test(csp);

      const html = await res.text();
      const isCf = CF_CHALLENGE_PATTERNS.some((re) => re.test(html));
      const isSoftDead = isSoftDeadHtml(html);

      if (!res.ok || isCf || isSoftDead) {
        const out: HlsExtractionResult = {
          ...empty,
          provider: finalProvider,
          finalUrl,
          embedPlayable: false,
          embedReason: !res.ok
            ? `http_${res.status}`
            : isCf
              ? 'cf_challenge'
              : html.trim().length < 100
                ? 'empty_or_restricted'
                : 'soft_dead',
        };
        setBounded(extractCache, ck, { data: out, expiry: Date.now() + 5 * 60 * 1000 });
        return out;
      }

      // Multi-stage JS decoding & unpacking
      const unpacked = unpackDeanEdwards(html, 3);
      const inlineDecoded = decodeInlinePayloads(html);
      const corpus = [html, ...unpacked, ...inlineDecoded].join('\n');

      const candidates: Array<{ url: string; type: 'm3u8' | 'mp4'; quality?: string }> = [];
      const seenRaw = new Set<string>();
      const pushCand = (url: string, type: 'm3u8' | 'mp4', quality?: string) => {
        if (!url || seenRaw.has(url)) return;
        seenRaw.add(url);
        candidates.push({ url, type, quality });
      };

      // Provider-specific adapters first (highest accuracy!)
      if (finalProvider === 'streamtape') {
        for (const u of extractStreamtapeDirect(html, finalUrl)) {
          pushCand(u, 'mp4', 'HD');
        }
      }
      if (finalProvider === 'mixdrop') {
        for (const u of extractMixDropDirect(corpus, finalUrl)) {
          pushCand(u, 'mp4', 'HD');
        }
      }
      if (finalProvider === 'okru') {
        const ok = extractOkRuDirect(html);
        for (const h of ok.hls) pushCand(h, 'm3u8', 'HD');
        for (const v of ok.mp4) pushCand(v.url, 'mp4', v.quality);
      }

      // Generic multi-player & HTML5 extraction across raw + unpacked corpus
      for (const c of extractMediaUrlsFromContent(corpus, finalUrl)) {
        pushCand(c.url, c.type, c.quality);
      }

      const subtitles = extractSubtitleTracksFromContent(corpus, finalUrl);

      // Verify top 3 candidates in parallel (prioritizing HLS over MP4)
      candidates.sort((a, b) => (a.type === 'm3u8' ? 0 : 1) - (b.type === 'm3u8' ? 0 : 1));
      const direct: ExtractedMedia[] = [];

      await Promise.allSettled(
        candidates.slice(0, 3).map(async (cand) => {
          if (cand.type === 'm3u8') {
            const v = await verifyHlsManifest(cand.url, origin);
            if (!v.ok) return;
            const wrapped = wrapProxyMediaUrl(cand.url, origin);
            direct.push({
              url: wrapped.url,
              rawUrl: cand.url,
              type: 'm3u8',
              quality: v.quality || cand.quality || 'HD',
              audioLangs: v.audioLangs,
              referer: origin,
              proxied: wrapped.proxied,
            });
          } else {
            const v = await verifyDirectVideo(cand.url, origin);
            if (!v.ok) return;
            const wrapped = wrapProxyMediaUrl(cand.url, origin);
            direct.push({
              url: wrapped.url,
              rawUrl: cand.url,
              type: 'mp4',
              quality: cand.quality || 'HD',
              referer: origin,
              proxied: wrapped.proxied,
              sizeBytes: v.sizeBytes,
            });
          }
        })
      );

      // Sort verified direct streams: HLS first, then highest resolution
      const resRank = (q?: string) => {
        if (!q) return 0;
        if (q === '4K') return 2160;
        const m = q.match(/(\d+)/);
        return m ? parseInt(m[1], 10) : 0;
      };
      direct.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'm3u8' ? -1 : 1;
        return resRank(b.quality) - resRank(a.quality);
      });

      const out: HlsExtractionResult = {
        direct,
        subtitles,
        intro: null,
        outro: null,
        provider: finalProvider,
        embedPlayable: !frameBlocked,
        embedReason: frameBlocked ? `frame_blocked_${xfo || 'csp'}` : undefined,
        finalUrl,
      };
      setBounded(extractCache, ck, { data: out, expiry: Date.now() + 20 * 60 * 1000 });
      return out;
    } catch (err: any) {
      return {
        ...empty,
        embedPlayable: false,
        embedReason: err?.name === 'TimeoutError' ? 'timeout' : 'fetch_error',
      };
    }
  })().finally(() => extractInFlight.delete(ck));

  extractInFlight.set(ck, task);
  return task;
}

/**
 * Canonical deduplication key for embed URLs (handles redirects like vidsrc.me -> vidsrc.sh).
 */
export function canonicalEmbedKey(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return (url || '').trim().toLowerCase();
  }
}
