/**
 * Kagemi Social Ranking, Personalization & Trending Algorithm
 *
 * Models real-world feed ranking (Meta EdgeRank / Reddit / X / Threads):
 * 1. Engagement Score (E): weighted likes, comments, media richness, polls, recency velocity.
 * 2. Logarithmic Dampening: prevents mega-viral outliers from starving fresh posts.
 * 3. Time-Decay Gravity: fresh conversations rise naturally while high-quality classics linger.
 * 4. Relationship Affinity: followed authors, joined clans, and prior engagement multipliers.
 * 5. Negative Signal Loop: honors hidden posts, "not interested", and muted authors (persisted).
 * 6. Diversity Interleaving: avoids consecutive posts from the same creator in the top stream.
 */

export interface SocialPostLike {
  id: string;
  user_id?: string | null;
  clan_id?: string | null;
  content?: string | null;
  images?: string[] | null;
  image_url?: string | null;
  media_url?: string | null;
  created_at?: string | null;
  likes_count?: number | null;
  comments_count?: number | null;
  is_liked_by_user?: boolean | null;
  is_bookmarked?: boolean | null;
  user?: {
    id?: string | null;
    username?: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
    role?: string | null;
    level?: number | null;
    admin_title?: string | null;
    title?: string | null;
    frame_id?: string | null;
    [key: string]: any;
  } | null;
  [key: string]: any;
}

export interface SocialRankingContext {
  currentUserId?: string | null;
  followedUserIds?: string[];
  joinedClanIds?: string[];
  interactedAuthorIds?: string[];
  mode?: 'for_you' | 'following' | 'trending' | 'latest';
  /** Apply client-side negative signals (hidden / muted). */
  applyFeedback?: boolean;
}

export interface SocialFeedbackState {
  hiddenPostIds: string[];
  mutedAuthors: Record<string, number>; // userId/username -> mute expiry ms
  notInterestedAuthors: string[];
  interactedAuthors: Record<string, number>; // userId -> interaction count
}

const FEEDBACK_STORAGE_KEY = 'kagemi_social_feedback_v1';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function emptyFeedback(): SocialFeedbackState {
  return {
    hiddenPostIds: [],
    mutedAuthors: {},
    notInterestedAuthors: [],
    interactedAuthors: {},
  };
}

export function loadSocialFeedback(): SocialFeedbackState {
  if (typeof window === 'undefined') return emptyFeedback();
  try {
    const raw = localStorage.getItem(FEEDBACK_STORAGE_KEY);
    if (!raw) return emptyFeedback();
    const parsed = JSON.parse(raw);
    const now = Date.now();
    const activeMutes: Record<string, number> = {};
    if (parsed.mutedAuthors && typeof parsed.mutedAuthors === 'object') {
      for (const [k, exp] of Object.entries(parsed.mutedAuthors)) {
        if (typeof exp === 'number' && exp > now) {
          activeMutes[k] = exp;
        }
      }
    }
    return {
      hiddenPostIds: Array.isArray(parsed.hiddenPostIds) ? parsed.hiddenPostIds : [],
      mutedAuthors: activeMutes,
      notInterestedAuthors: Array.isArray(parsed.notInterestedAuthors) ? parsed.notInterestedAuthors : [],
      interactedAuthors:
        parsed.interactedAuthors && typeof parsed.interactedAuthors === 'object'
          ? parsed.interactedAuthors
          : {},
    };
  } catch {
    return emptyFeedback();
  }
}

function saveSocialFeedback(state: SocialFeedbackState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent('kagemi-social-feedback-changed'));
  } catch {}
}

export function hidePostForUser(postId: string): void {
  if (!postId) return;
  const state = loadSocialFeedback();
  if (!state.hiddenPostIds.includes(postId)) {
    state.hiddenPostIds = [postId, ...state.hiddenPostIds].slice(0, 200);
    saveSocialFeedback(state);
  }
}

export function unhidePostForUser(postId: string): void {
  if (!postId) return;
  const state = loadSocialFeedback();
  state.hiddenPostIds = state.hiddenPostIds.filter((id) => id !== postId);
  saveSocialFeedback(state);
}

export function muteAuthorForDays(authorKey: string, days = 30): void {
  if (!authorKey) return;
  const state = loadSocialFeedback();
  state.mutedAuthors[authorKey] = Date.now() + days * 24 * 60 * 60 * 1000;
  saveSocialFeedback(state);
}

export function isAuthorMuted(authorKey?: string | null, state?: SocialFeedbackState): boolean {
  if (!authorKey) return false;
  const fb = state || loadSocialFeedback();
  const exp = fb.mutedAuthors[authorKey];
  return typeof exp === 'number' && exp > Date.now();
}

export function recordAuthorInteraction(authorId?: string | null, weight = 1): void {
  if (!authorId) return;
  const state = loadSocialFeedback();
  state.interactedAuthors[authorId] = Math.min(
    50,
    (state.interactedAuthors[authorId] || 0) + weight
  );
  saveSocialFeedback(state);
}

/** Strips hidden metadata markers from raw post content for clean display & previews. */
export function stripPostMetadata(raw?: string | null): string {
  return String(raw || '')
    .replace(/<!--POLL_DATA:.*?-->/g, '')
    .replace(/<!--MEDIA_ATTACH:.*?-->/g, '')
    .replace(/<!--SPOILER:.*?-->/g, '')
    .replace(/<!--POST_META:.*?-->/g, '')
    .trim();
}

/** Computes a balanced engagement + quality score before time decay. */
export function computeEngagementScore(post: SocialPostLike): number {
  const likes = Math.max(0, Number(post.likes_count || 0));
  const comments = Math.max(0, Number(post.comments_count || 0));
  const content = stripPostMetadata(post.content);
  const rawContent = String(post.content || '');

  // Weighted raw engagement: discussions matter more than passive likes
  const rawEngagement = likes * 1.0 + comments * 2.8;

  // Logarithmic dampening (prevents one giant post from burying everything)
  const dampenedEngagement =
    rawEngagement > 0 ? Math.log10(rawEngagement + 1) * 14 + Math.min(rawEngagement, 25) * 0.35 : 0;

  // Richness / craft signals
  let qualityBonus = 0;
  const hasImage =
    (Array.isArray(post.images) && post.images.length > 0) ||
    Boolean(post.image_url || post.media_url);
  if (hasImage) qualityBonus += 2.6;
  if (rawContent.includes('<!--MEDIA_ATTACH:')) qualityBonus += 1.8;
  if (rawContent.includes('<!--POLL_DATA:')) qualityBonus += 2.2;
  if (content.length >= 24 && content.length <= 420) qualityBonus += 1.2;
  if (content.includes('#')) qualityBonus += 0.6;

  // Subtle staff / verified creator boost (never overpowers community engagement)
  const role = String(post.user?.role || '').toLowerCase();
  if (role === 'admin' || role === 'owner') qualityBonus += 1.1;
  else if (role === 'moderator') qualityBonus += 0.6;

  return 1.5 + dampenedEngagement + qualityBonus;
}

/** Computes final personalized feed score for a single post. */
export function scoreSocialPost(
  post: SocialPostLike,
  ctx: SocialRankingContext = {},
  feedback?: SocialFeedbackState
): number {
  const mode = ctx.mode || 'for_you';
  const createdMs = post.created_at ? new Date(post.created_at).getTime() : Date.now();
  const ageHours = Math.max(0.05, (Date.now() - (Number.isNaN(createdMs) ? Date.now() : createdMs)) / 3_600_000);

  if (mode === 'latest') {
    return -ageHours;
  }

  const base = computeEngagementScore(post);

  // Gravity controls how fast older posts decay
  const gravity = mode === 'trending' ? 1.48 : mode === 'following' ? 1.15 : 1.28;
  let score = base / Math.pow(ageHours + 2.2, gravity);

  // Affinity & relationship multipliers
  const authorId = post.user_id || post.user?.id || '';
  if (authorId && ctx.followedUserIds?.includes(authorId)) {
    score *= mode === 'following' ? 2.8 : 1.9;
  }
  if (post.clan_id && ctx.joinedClanIds?.includes(post.clan_id)) {
    score *= 1.55;
  }
  if (authorId && feedback?.interactedAuthors?.[authorId]) {
    const interactions = feedback.interactedAuthors[authorId];
    score *= 1 + Math.min(0.45, Math.log10(interactions + 1) * 0.25);
  }
  if (post.is_bookmarked) {
    score *= 1.08;
  }

  // Freshness boost for very recent posts so new community voices get discovered
  if (ageHours < 1.5) {
    score *= 1.38;
  } else if (ageHours < 6) {
    score *= 1.15;
  }

  // Trending velocity bonus: high ratio of engagement relative to age
  if (mode === 'trending') {
    const likes = Math.max(0, Number(post.likes_count || 0));
    const comments = Math.max(0, Number(post.comments_count || 0));
    const velocity = (likes + comments * 2.5) / Math.pow(ageHours + 1.5, 0.9);
    score += velocity * 0.65;
  }

  return score;
}

/**
 * Re-orders ranked posts so the same creator never appears back-to-back
 * in the top portion of the feed (diversity / anti-fatigue pass).
 */
function applyAuthorDiversity<T extends SocialPostLike>(sorted: T[]): T[] {
  if (sorted.length <= 2) return sorted;
  const result: T[] = [];
  const pool = [...sorted];

  while (pool.length > 0) {
    const lastAuthor = result.length > 0 ? result[result.length - 1].user_id || result[result.length - 1].user?.username : null;
    const nextIdx = pool.findIndex((p) => {
      const a = p.user_id || p.user?.username;
      return !lastAuthor || a !== lastAuthor;
    });
    const picked = pool.splice(nextIdx >= 0 ? nextIdx : 0, 1)[0];
    result.push(picked);
  }

  return result;
}

/**
 * Ranks a list of posts using the full social algorithm + negative signal filtering
 * + author-diversity interleaving.
 */
export function rankSocialFeed<T extends SocialPostLike>(
  posts: T[],
  ctx: SocialRankingContext = {}
): T[] {
  const applyFeedback = ctx.applyFeedback !== false && typeof window !== 'undefined';
  const feedback = applyFeedback ? loadSocialFeedback() : undefined;

  const filtered = feedback
    ? posts.filter((p) => {
        if (feedback.hiddenPostIds.includes(p.id)) return false;
        const authorId = p.user_id || p.user?.id || '';
        const authorName = p.user?.username || '';
        if (authorId && isAuthorMuted(authorId, feedback)) return false;
        if (authorName && isAuthorMuted(authorName, feedback)) return false;
        return true;
      })
    : posts;

  const scored = filtered
    .map((post) => ({
      post,
      score: scoreSocialPost(post, ctx, feedback),
    }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.post);

  return ctx.mode === 'latest' ? scored : applyAuthorDiversity(scored);
}

/** Dedicated trending selector for the Home page Community / OtakuVerse section. */
export function rankTrendingPosts<T extends SocialPostLike>(
  posts: T[],
  limit = 10
): T[] {
  return rankSocialFeed(posts, { mode: 'trending', applyFeedback: false }).slice(0, limit);
}

export { THIRTY_DAYS_MS };
