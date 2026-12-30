/**
 * Detects AI-generated short dramas across English & Chinese metadata
 * (title, originalTitle, description/overview, tags/genres).
 */

const EN_AI_DRAMA_RE =
  /(\(\s*ai\s*\)|\[\s*ai\s*\]|（\s*ai\s*）|【\s*ai\s*】|\b(ai[-\s]?(?:drama|short|shorts|series|generated|animated|animation|movie|film|comic|donghua|anime|dub|voice|video|manga|story|tale|ver|version|ed|edition)s?|dynamic\s+comic|motion\s+comic|made\s+with\s+ai|created\s+with\s+ai|100%\s*ai|full\s*ai|sora|kling\s*ai|runway\s*gen|veo\s*[23]|midjourney)\b)/i;

const ZH_AI_DRAMA_RE =
  /(AI\s*(?:短剧|漫剧|仿真|动画|剧|制作|生成|动漫|版|制|换脸|配音)|漫剧|动态漫画|动漫\s*Mini-Drama|人工智能短剧|全\s*AI)/i;

const AI_TAG_RE = /^(ai|ai drama|ai short|ai generated|ai animated|ai漫剧|ai短剧|ai版|漫剧|国产动漫|动态漫画|动漫mini-drama)$/i;

export interface AiFilterCandidate {
  title?: string;
  originalTitle?: string;
  description?: string;
  overview?: string;
  tags?: string[];
  genres?: string[];
}

export function isAiDrama(item: AiFilterCandidate | null | undefined): boolean {
  if (!item) return false;

  const title = String(item.title || '');
  const originalTitle = String(item.originalTitle || '');
  const body = String(item.description || item.overview || '');
  const tags = Array.isArray(item.tags)
    ? item.tags
    : Array.isArray(item.genres)
      ? item.genres
      : [];

  if (EN_AI_DRAMA_RE.test(title) || ZH_AI_DRAMA_RE.test(title)) return true;
  if (EN_AI_DRAMA_RE.test(originalTitle) || ZH_AI_DRAMA_RE.test(originalTitle)) return true;
  if (EN_AI_DRAMA_RE.test(body) || ZH_AI_DRAMA_RE.test(body)) return true;

  for (const t of tags) {
    const clean = String(t || '').trim();
    if (!clean) continue;
    if (AI_TAG_RE.test(clean) || EN_AI_DRAMA_RE.test(clean) || ZH_AI_DRAMA_RE.test(clean)) {
      return true;
    }
  }

  return false;
}

export const SHORTS_FILTER_AI_KEY = 'kagemi_shorts_filter_ai';
