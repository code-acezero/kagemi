/**
 * Kagemi Profile Algorithm & Security Utilities
 * Pure, deterministic, zero-network functions shared across Private & Public Profiles.
 */

export interface ProfileRecord {
  id: string;
  username?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
  banner_url?: string | null;
  banner_pos?: number | null;
  bio?: string | null;
  role?: string | null;
  is_banned?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
  gender?: string | null;
  website?: string | null;
  location?: string | null;
  twitter_url?: string | null;
  discord_id?: string | null;
  instagram_url?: string | null;
  github_url?: string | null;
  telegram_handle?: string | null;
  follower_count?: number | null;
  following_count?: number | null;
  post_count?: number | null;
  rank?: string | null;
  level?: number | null;
  xp?: number | null;
  coins?: number | null;
  title?: string | null;
  equipped_title?: string | null;
  admin_title?: string | null;
  custom_title?: string | null;
  show_title?: boolean | null;
  show_level?: boolean | null;
  frame_id?: string | null;
  purchased_frames?: string[] | null;
  pfp_history?: string[] | null;
  banner_history?: string[] | null;
  accent_color?: string | null;
  privacy_mode?: boolean | null;
  daily_streak?: number | null;
  last_seen_at?: string | null;
  username_changed_at?: string | null;
  display_name_updated_at?: string | null;
  [key: string]: any;
}

export interface SafeSocialLink {
  id: 'website' | 'twitter' | 'instagram' | 'github' | 'telegram' | 'discord';
  label: string;
  display: string;
  href: string | null;
}

export interface LevelProgress {
  level: number;
  xp: number;
  xpForCurrentLevel: number;
  xpForNextLevel: number;
  xpInLevel: number;
  xpNeeded: number;
  percent: number;
  tierName: string;
  tierColor: string;
}

/**
 * Progressive RPG curve (smooth & motivating, capped display at Lv 100+).
 */
export function xpRequiredForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  if (lv <= 1) return 0;
  return Math.round(120 * Math.pow(lv - 1, 1.55));
}

export function getTierMeta(level: number): { name: string; color: string } {
  const lv = Math.max(1, level);
  if (lv >= 90) return { name: 'Eternal', color: '#f6dfab' };     // Champagne Gold
  if (lv >= 70) return { name: 'Monarch', color: '#d8b4fe' };     // Orchid
  if (lv >= 50) return { name: 'Sovereign', color: '#fda4af' };   // Camellia Rose
  if (lv >= 35) return { name: 'Vanguard', color: '#5eead4' };    // Seafoam Mint
  if (lv >= 20) return { name: 'Commander', color: '#a5b4fc' };   // Iris
  if (lv >= 10) return { name: 'Champion', color: '#7dd3fc' };    // Cerulean
  if (lv >= 5) return { name: 'Pathfinder', color: '#cbd5e1' };   // Mist
  return { name: 'Novice', color: '#a1a1aa' };                    // Stone
}

export function computeLevelProgress(rawLevel?: number | null, rawXp?: number | null): LevelProgress {
  const level = Math.max(1, Number(rawLevel) || 1);
  const xp = Math.max(0, Number(rawXp) || 0);
  const xpForCurrentLevel = xpRequiredForLevel(level);
  const xpForNextLevel = xpRequiredForLevel(level + 1);
  const span = Math.max(100, xpForNextLevel - xpForCurrentLevel);
  const xpInLevel = Math.max(0, Math.min(span, xp - xpForCurrentLevel));
  const percent = Math.max(0, Math.min(100, Math.round((xpInLevel / span) * 100)));
  const tier = getTierMeta(level);
  return {
    level,
    xp,
    xpForCurrentLevel,
    xpForNextLevel,
    xpInLevel,
    xpNeeded: Math.max(0, span - xpInLevel),
    percent,
    tierName: tier.name,
    tierColor: tier.color,
  };
}

/**
 * Strictly sanitize external URLs (blocks javascript:, data:, vbscript: XSS vectors).
 */
export function sanitizeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractSocialLinks(profile?: ProfileRecord | null): SafeSocialLink[] {
  if (!profile) return [];
  const links: SafeSocialLink[] = [];
  const seen = new Set<string>();

  const pushLink = (item: SafeSocialLink) => {
    const key = `${item.id}:${item.display.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push(item);
  };

  // Support legacy JSON array stored inside `profiles.website`
  if (profile.website) {
    const rawSite = profile.website.trim();
    if (rawSite.startsWith('[')) {
      try {
        const arr = JSON.parse(rawSite);
        if (Array.isArray(arr)) {
          for (const entry of arr) {
            const platform = String(entry?.platform || '').toLowerCase();
            const val = String(entry?.url || '').trim();
            if (!val) continue;
            if (platform === 'instagram') {
              const handle = val.replace(/^https?:\/\/(www\.)?instagram\.com\/?/i, '').replace(/^@+/, '').replace(/\/$/, '');
              if (handle) pushLink({ id: 'instagram', label: 'Instagram', display: `@${handle}`, href: `https://instagram.com/${encodeURIComponent(handle)}` });
            } else if (platform === 'twitter' || platform === 'x') {
              const handle = val.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\/?/i, '').replace(/^@+/, '').replace(/\/$/, '');
              if (handle) pushLink({ id: 'twitter', label: 'X / Twitter', display: `@${handle}`, href: `https://x.com/${encodeURIComponent(handle)}` });
            } else if (platform === 'github') {
              const handle = val.replace(/^https?:\/\/(www\.)?github\.com\/?/i, '').replace(/^@+/, '').replace(/\/$/, '');
              if (handle) pushLink({ id: 'github', label: 'GitHub', display: handle, href: `https://github.com/${encodeURIComponent(handle)}` });
            } else if (platform === 'telegram') {
              const handle = val.replace(/^https?:\/\/(www\.)?t\.me\/?/i, '').replace(/^@+/, '').replace(/\/$/, '');
              if (handle) pushLink({ id: 'telegram', label: 'Telegram', display: `@${handle}`, href: `https://t.me/${encodeURIComponent(handle)}` });
            } else if (platform === 'discord') {
              pushLink({ id: 'discord', label: 'Discord', display: val.slice(0, 48), href: null });
            } else {
              const href = sanitizeExternalUrl(val);
              if (href) pushLink({ id: 'website', label: 'Website', display: href.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''), href });
            }
          }
        }
      } catch {}
    } else {
      const href = sanitizeExternalUrl(rawSite);
      if (href) {
        pushLink({
          id: 'website',
          label: 'Website',
          display: href.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''),
          href,
        });
      }
    }
  }

  if (profile.twitter_url) {
    const handle = profile.twitter_url.trim().replace(/^https?:\/\/(www\.)?(x|twitter)\.com\/?/i, '').replace(/^@+/, '').replace(/\/$/, '');
    if (handle) {
      links.push({
        id: 'twitter',
        label: 'X / Twitter',
        display: `@${handle}`,
        href: `https://x.com/${encodeURIComponent(handle)}`,
      });
    }
  }

  if (profile.instagram_url) {
    const handle = profile.instagram_url.trim().replace(/^https?:\/\/(www\.)?instagram\.com\/?/i, '').replace(/^@+/, '').replace(/\/$/, '');
    if (handle) {
      links.push({
        id: 'instagram',
        label: 'Instagram',
        display: `@${handle}`,
        href: `https://instagram.com/${encodeURIComponent(handle)}`,
      });
    }
  }

  if (profile.github_url) {
    const handle = profile.github_url.trim().replace(/^https?:\/\/(www\.)?github\.com\/?/i, '').replace(/^@+/, '').replace(/\/$/, '');
    if (handle) {
      links.push({
        id: 'github',
        label: 'GitHub',
        display: handle,
        href: `https://github.com/${encodeURIComponent(handle)}`,
      });
    }
  }

  if (profile.telegram_handle) {
    const handle = profile.telegram_handle.trim().replace(/^https?:\/\/(www\.)?t\.me\/?/i, '').replace(/^@+/, '').replace(/\/$/, '');
    if (handle) {
      links.push({
        id: 'telegram',
        label: 'Telegram',
        display: `@${handle}`,
        href: `https://t.me/${encodeURIComponent(handle)}`,
      });
    }
  }

  if (profile.discord_id) {
    const clean = profile.discord_id.trim().slice(0, 48);
    if (clean) {
      links.push({
        id: 'discord',
        label: 'Discord',
        display: clean,
        href: null,
      });
    }
  }

  return links;
}

export interface ProfileCompletionItem {
  id: string;
  label: string;
  done: boolean;
}

export function computeProfileCompletion(profile?: ProfileRecord | null): {
  score: number;
  items: ProfileCompletionItem[];
} {
  if (!profile) return { score: 0, items: [] };
  const items: ProfileCompletionItem[] = [
    { id: 'name', label: 'Display name', done: Boolean(profile.full_name && profile.full_name.trim().length >= 2) },
    { id: 'avatar', label: 'Profile avatar', done: Boolean(profile.avatar_url && profile.avatar_url.trim()) },
    { id: 'banner', label: 'Cover banner', done: Boolean(profile.banner_url && profile.banner_url.trim()) },
    { id: 'bio', label: 'Bio', done: Boolean(profile.bio && profile.bio.trim().length >= 8) },
    { id: 'social', label: 'Social link or location', done: Boolean(profile.location?.trim() || extractSocialLinks(profile).length > 0) },
  ];
  const doneCount = items.filter((i) => i.done).length;
  return {
    score: Math.round((doneCount / items.length) * 100),
    items,
  };
}

/**
 * Weighted community profile reputation score (used for sorting / insight cards).
 */
export function computeProfileReputation(profile?: ProfileRecord | null): number {
  if (!profile) return 0;
  const lv = Number(profile.level) || 1;
  const followers = Number(profile.follower_count) || 0;
  const posts = Number(profile.post_count) || 0;
  const streak = Number(profile.daily_streak) || 0;
  return Math.round(lv * 25 + followers * 18 + posts * 12 + streak * 10);
}

export interface LibraryStats {
  total: number;
  watching: number;
  completed: number;
  planToWatch: number;
  onHold: number;
  dropped: number;
  anime: number;
  manga: number;
}

export function computeLibraryStats(items: any[]): LibraryStats {
  const stats: LibraryStats = {
    total: items.length,
    watching: 0,
    completed: 0,
    planToWatch: 0,
    onHold: 0,
    dropped: 0,
    anime: 0,
    manga: 0,
  };
  for (const item of items) {
    const status = String(item.status || '').toLowerCase();
    if (status === 'watching' || status === 'reading' || status === 'current') stats.watching++;
    else if (status === 'completed') stats.completed++;
    else if (status === 'plan_to_watch' || status === 'planning' || status === 'planned') stats.planToWatch++;
    else if (status === 'on_hold' || status === 'paused') stats.onHold++;
    else if (status === 'dropped') stats.dropped++;

    const mType = String(item.media_type || 'anime').toLowerCase();
    if (mType === 'manga' || mType === 'manhwa' || mType === 'novel') stats.manga++;
    else stats.anime++;
  }
  return stats;
}

export function formatCompactNumber(val?: number | null): string {
  const n = Math.max(0, Number(val) || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Strip sensitive internal fields before sending a profile to another viewer.
 */
export function sanitizePublicProfile(profile: ProfileRecord, isOwner: boolean): ProfileRecord {
  if (isOwner) return profile;
  const {
    settings: _s,
    completed_tasks: _ct,
    player_settings: _ps,
    media_preferences: _mp,
    coins: _c,
    purchased_frames: _pf,
    ...safe
  } = profile;
  return safe;
}
