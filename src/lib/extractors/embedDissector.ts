// src/lib/extractors/embedDissector.ts
// Backward-compatible facade over Kagemi's smart HLS & Direct Media Extraction Engine (hlsEngine.ts).
// Keeps all existing exports intact while gaining multi-pass unpacking, Streamtape/MixDrop/OK.ru
// adapters, protocol-relative URL extraction, strict #EXTM3U / Range validation, and proxy wrapping.

import {
  extractPlayableFromEmbed,
  extractMegaPlayDirect,
  unpackDeanEdwards as unpackMultiPass,
  extractMediaUrlsFromContent as extractCandidates,
  decodeEscapedString,
  verifyEmbedPlayable,
  verifyHlsManifest,
  verifyDirectVideo,
  canonicalEmbedKey,
  detectProvider,
  isDeadOrBlockedEmbedUrl,
  wrapProxyMediaUrl,
} from './hlsEngine';

export interface DissectedTrack {
  url: string;
  lang: string;
  label: string;
  default?: boolean;
}

export interface DissectedMedia {
  url: string;
  rawUrl?: string;
  type: 'm3u8' | 'mp4';
  quality?: string;
  audioLangs?: string[];
  referer?: string | null;
  proxied?: boolean;
}

export interface DissectedEmbedResult {
  direct: DissectedMedia[];
  subtitles: DissectedTrack[];
  intro?: { start: number; end: number } | null;
  outro?: { start: number; end: number } | null;
  provider: string;
  embedPlayable?: boolean;
  embedReason?: string;
  finalUrl?: string;
}

export function unpackDeanEdwards(html: string): string[] {
  return unpackMultiPass(html, 3);
}

export function extractMediaUrlsFromContent(
  content: string,
  referer?: string | null
): DissectedMedia[] {
  return extractCandidates(content, referer || undefined).map((m) => ({
    url: m.url,
    rawUrl: m.url,
    type: m.type,
    quality: m.quality,
    referer: referer || null,
  }));
}

export async function dissectMegaPlay(
  embedUrl: string,
  existingHtml?: string
): Promise<DissectedEmbedResult & { valid: boolean }> {
  const res = await extractMegaPlayDirect(embedUrl, existingHtml);
  return {
    valid: res.embedPlayable,
    direct: res.direct.map((d) => ({
      url: d.url,
      rawUrl: d.rawUrl,
      type: d.type,
      quality: d.quality,
      audioLangs: d.audioLangs,
      referer: d.referer,
      proxied: d.proxied,
    })),
    subtitles: res.subtitles,
    intro: res.intro,
    outro: res.outro,
    provider: res.provider,
    embedPlayable: res.embedPlayable,
    embedReason: res.embedReason,
    finalUrl: res.finalUrl,
  };
}

export async function dissectEmbedForDirectMedia(
  embedUrl: string,
  referer = 'https://animesalt.me/'
): Promise<DissectedEmbedResult> {
  const res = await extractPlayableFromEmbed(embedUrl, referer);
  return {
    direct: res.direct.map((d) => ({
      url: d.url,
      rawUrl: d.rawUrl,
      type: d.type,
      quality: d.quality,
      audioLangs: d.audioLangs,
      referer: d.referer,
      proxied: d.proxied,
    })),
    subtitles: res.subtitles,
    intro: res.intro,
    outro: res.outro,
    provider: res.provider,
    embedPlayable: res.embedPlayable,
    embedReason: res.embedReason,
    finalUrl: res.finalUrl,
  };
}

export {
  decodeEscapedString,
  verifyEmbedPlayable,
  verifyHlsManifest,
  verifyDirectVideo,
  canonicalEmbedKey,
  detectProvider,
  isDeadOrBlockedEmbedUrl,
  wrapProxyMediaUrl,
};
