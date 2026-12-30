/**
 * Kagemi Hardened Identity System
 *
 * Rules:
 * - Display Name (`full_name`) can be changed anytime (1–40 chars, sanitized)
 *   and is shown prominently everywhere across Kagemi.
 * - Username (`username`, `@handle`) can be changed ONCE every 6 calendar months.
 *   Normalized to lowercase `[a-z0-9._]`, 3–24 chars, no leading/trailing/repeated
 *   punctuation, no reserved words, globally unique (case-insensitive).
 */

export const USERNAME_COOLDOWN_MONTHS = 6;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 24;
export const DISPLAY_NAME_MIN_LENGTH = 1;
export const DISPLAY_NAME_MAX_LENGTH = 40;

export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'alpha',
  'api',
  'auth',
  'cinema',
  'explore',
  'guest',
  'help',
  'kagemi',
  'login',
  'logout',
  'manga',
  'mangvels',
  'mod',
  'moderator',
  'null',
  'official',
  'otakuverse',
  'owner',
  'profile',
  'root',
  'schedule',
  'settings',
  'shadow',
  'shorts',
  'signup',
  'social',
  'staff',
  'support',
  'system',
  'undefined',
  'user',
  'watchlist',
]);

export interface IdentityProfileLike {
  id?: string | null;
  username?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  name?: string | null;
  username_changed_at?: string | null;
  [key: string]: any;
}

export interface ValidationResult {
  ok: boolean;
  value: string;
  error?: string;
}

export interface UsernameCooldownStatus {
  canChange: boolean;
  lastChangedAt: string | null;
  nextAllowedAt: string | null;
  daysRemaining: number;
  label: string;
}

/** Strips leading `@`, trims whitespace, and lowercases. */
export function normalizeUsername(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

/** Cleans display name: removes control/zero-width chars and collapses whitespace. */
export function sanitizeDisplayName(raw?: string | null): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateDisplayName(raw?: string | null): ValidationResult {
  const cleaned = sanitizeDisplayName(raw);
  if (cleaned.length < DISPLAY_NAME_MIN_LENGTH) {
    return { ok: false, value: cleaned, error: 'Name cannot be empty.' };
  }
  if (cleaned.length > DISPLAY_NAME_MAX_LENGTH) {
    return {
      ok: false,
      value: cleaned,
      error: `Name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, value: cleaned };
}

export function validateUsername(raw?: string | null, currentUsername?: string | null): ValidationResult {
  const normalized = normalizeUsername(raw);
  const currentNorm = normalizeUsername(currentUsername);

  if (normalized.length < USERNAME_MIN_LENGTH) {
    return {
      ok: false,
      value: normalized,
      error: `Username must be at least ${USERNAME_MIN_LENGTH} characters.`,
    };
  }
  if (normalized.length > USERNAME_MAX_LENGTH) {
    return {
      ok: false,
      value: normalized,
      error: `Username must be ${USERNAME_MAX_LENGTH} characters or fewer.`,
    };
  }
  if (!/^[a-z0-9](?:[a-z0-9._]*[a-z0-9])?$/.test(normalized)) {
    return {
      ok: false,
      value: normalized,
      error: 'Use only lowercase letters, numbers, dots, or underscores (cannot start or end with punctuation).',
    };
  }
  if (/[._]{2,}/.test(normalized)) {
    return {
      ok: false,
      value: normalized,
      error: 'Username cannot contain consecutive dots or underscores.',
    };
  }
  if (normalized !== currentNorm && RESERVED_USERNAMES.has(normalized)) {
    return {
      ok: false,
      value: normalized,
      error: 'That username is reserved.',
    };
  }
  return { ok: true, value: normalized };
}

/**
 * Adds exact calendar months (e.g. 6 months from Jan 15 -> Jul 15).
 * Clamps end-of-month safely (e.g. Aug 31 + 6 months -> Feb 28/29).
 */
export function addCalendarMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const targetDay = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const lastDayOfTargetMonth = new Date(
    result.getFullYear(),
    result.getMonth() + 1,
    0
  ).getDate();
  result.setDate(Math.min(targetDay, lastDayOfTargetMonth));
  return result;
}

export function getUsernameCooldownStatus(
  usernameChangedAt?: string | null,
  now: Date = new Date()
): UsernameCooldownStatus {
  if (!usernameChangedAt) {
    return {
      canChange: true,
      lastChangedAt: null,
      nextAllowedAt: null,
      daysRemaining: 0,
      label: 'Available to change',
    };
  }

  const last = new Date(usernameChangedAt);
  if (Number.isNaN(last.getTime())) {
    return {
      canChange: true,
      lastChangedAt: null,
      nextAllowedAt: null,
      daysRemaining: 0,
      label: 'Available to change',
    };
  }

  const nextAllowed = addCalendarMonths(last, USERNAME_COOLDOWN_MONTHS);
  const diffMs = nextAllowed.getTime() - now.getTime();

  if (diffMs <= 0) {
    return {
      canChange: true,
      lastChangedAt: last.toISOString(),
      nextAllowedAt: nextAllowed.toISOString(),
      daysRemaining: 0,
      label: 'Available to change',
    };
  }

  const daysRemaining = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const formattedDate = nextAllowed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return {
    canChange: false,
    lastChangedAt: last.toISOString(),
    nextAllowedAt: nextAllowed.toISOString(),
    daysRemaining,
    label: `Next change on ${formattedDate} (${daysRemaining}d left)`,
  };
}

/**
 * Returns the primary visible Name for a user everywhere in Kagemi.
 * Prefers `full_name` (changeable anytime), then `display_name`, `name`,
 * and falls back cleanly to `username`.
 */
export function getDisplayName(
  profile?: IdentityProfileLike | null,
  fallback = 'Kagemi Member'
): string {
  if (!profile) return fallback;
  const candidate =
    sanitizeDisplayName(profile.full_name) ||
    sanitizeDisplayName(profile.display_name) ||
    sanitizeDisplayName(profile.name) ||
    String(profile.username ?? '').trim();
  return candidate || fallback;
}

/** Returns `@handle` (normalized lowercase, never double `@@`). */
export function getUsernameHandle(profile?: IdentityProfileLike | null): string {
  const norm = normalizeUsername(profile?.username);
  return norm ? `@${norm}` : '';
}

/** Returns true when Display Name differs meaningfully from the `@username`. */
export function hasDistinctDisplayName(profile?: IdentityProfileLike | null): boolean {
  if (!profile) return false;
  const display = getDisplayName(profile, '').toLowerCase();
  const handle = normalizeUsername(profile.username);
  return Boolean(display && handle && display !== handle);
}
