import React from 'react';
import { getEquippedTitle, getTitleDefinition, isUserAdWhitelisted } from '@/lib/userTitles';
import { cn } from '@/lib/utils';

export interface UserTitleProfile {
  id?: string;
  username?: string | null;
  full_name?: string | null;
  admin_title?: string | null;
  custom_title?: string | null;
  equipped_title?: string | null;
  title?: string | null;
  role?: string | null;
  level?: number | null;
  show_title?: boolean | null;
  [key: string]: any;
}

export function getUserTitle(profile?: UserTitleProfile | null): string {
  return getEquippedTitle(profile);
}

interface UserTitleBadgeProps {
  user?: UserTitleProfile | null;
  variant?: 'bracket' | 'badge' | 'text' | 'pill';
  className?: string;
  showPrefix?: boolean;
}

export function isUserOnline(user?: UserTitleProfile | null): boolean {
  if (!user || typeof user !== 'object') return false;
  if (
    user.id === '5d38da6e-b568-4499-ab67-f588354add5d' ||
    (user.username && user.username.toLowerCase() === 'alpha') ||
    user.role === 'ai_leader' ||
    user.role === 'ai'
  ) {
    return true;
  }
  if (user.is_online === true || user.online === true) return true;
  const timeSource = user.updated_at || user.last_seen_at || user.last_active;
  if (timeSource) {
    const lastActive = new Date(timeSource).getTime();
    if (!isNaN(lastActive) && Date.now() - lastActive < 15 * 60 * 1000) {
      return true;
    }
  }
  return false;
}

// Rule 4: No random green dots or status indicator dots anywhere
export function UserOnlinePulse(_props: { user?: UserTitleProfile | null; className?: string }) {
  return null;
}

export interface RankMonetAccent {
  text: string;
  bg: string;
  tier: string;
}

/**
 * Monet-inspired tonal ranking palette for profile titles.
 * Progresses smoothly from serene slate (Novice) through sky, iris,
 * sage, cyan, wisteria, rose, orchid, up to luminous champagne gold (Supreme).
 */
export function resolveRankMonetAccent(
  title: string,
  user?: UserTitleProfile | null
): RankMonetAccent {
  const isWhitelisted = isUserAdWhitelisted(user);
  const role = String(user?.role || '').toLowerCase();
  const titleDef = getTitleDefinition(title, user);
  const lower = title.toLowerCase();
  const level = Number(user?.level || titleDef.minLevel || 0);

  // Supreme / Founder / Staff / Whitelisted / Monarch (Rank 9)
  if (
    isWhitelisted ||
    title === 'Shadow' ||
    title === 'Guild Master' ||
    titleDef.category === 'staff' ||
    role === 'admin' ||
    role === 'owner' ||
    role === 'ai_leader' ||
    lower.includes('monarch') ||
    level >= 100
  ) {
    return {
      text: '#f6dfab',
      bg: 'rgba(246, 223, 171, 0.14)',
      tier: 'supreme',
    };
  }

  // Overlord (Rank 8 — Orchid Amethyst)
  if (lower.includes('overlord') || level >= 90) {
    return {
      text: '#d8b4fe',
      bg: 'rgba(216, 180, 254, 0.14)',
      tier: 'overlord',
    };
  }

  // Conqueror (Rank 7 — Soft Rose Camellia)
  if (lower.includes('conqueror') || level >= 80) {
    return {
      text: '#fda4af',
      bg: 'rgba(253, 164, 175, 0.14)',
      tier: 'conqueror',
    };
  }

  // Sovereign / Former Honors (Rank 6 — Wisteria Lavender)
  if (
    lower.includes('sovereign') ||
    titleDef.category === 'former' ||
    level >= 65
  ) {
    return {
      text: '#c4b5fd',
      bg: 'rgba(196, 181, 253, 0.14)',
      tier: 'sovereign',
    };
  }

  // Grandmaster / Moderator / Special (Rank 5 — Seafoam Mint)
  if (
    lower.includes('grandmaster') ||
    role === 'moderator' ||
    titleDef.category === 'special' ||
    level >= 50
  ) {
    return {
      text: '#5eead4',
      bg: 'rgba(94, 234, 212, 0.13)',
      tier: 'grandmaster',
    };
  }

  // Vanguard (Rank 4 — Sage Emerald)
  if (lower.includes('vanguard') || level >= 35) {
    return {
      text: '#86efac',
      bg: 'rgba(134, 239, 172, 0.13)',
      tier: 'vanguard',
    };
  }

  // Commander (Rank 3 — Periwinkle Iris)
  if (lower.includes('commander') || level >= 20) {
    return {
      text: '#a5b4fc',
      bg: 'rgba(165, 180, 252, 0.13)',
      tier: 'commander',
    };
  }

  // Champion (Rank 2 — Sky Cerulean)
  if (lower.includes('champion') || level >= 10) {
    return {
      text: '#7dd3fc',
      bg: 'rgba(125, 211, 252, 0.13)',
      tier: 'champion',
    };
  }

  // Pathfinder (Rank 1 — Warm Mist)
  if (lower.includes('pathfinder') || level >= 5) {
    return {
      text: '#e2e8f0',
      bg: 'rgba(226, 232, 240, 0.10)',
      tier: 'pathfinder',
    };
  }

  // Novice (Rank 0 — Quiet Stone)
  return {
    text: '#a1a1aa',
    bg: 'rgba(255, 255, 255, 0.065)',
    tier: 'novice',
  };
}

export function UserTitleBadge({
  user,
  variant = 'pill',
  className = '',
}: UserTitleBadgeProps) {
  if (user && user.show_title === false) return null;
  if (
    user &&
    user.id &&
    typeof window !== 'undefined' &&
    localStorage.getItem(`shadow_show_title_${user.id}`) === 'false'
  ) {
    return null;
  }

  const title = getEquippedTitle(user);
  if (!title) return null;

  const accent = resolveRankMonetAccent(title, user);

  if (variant === 'text') {
    return (
      <span
        data-title-tier={accent.tier}
        className={cn(
          'inline-flex items-center text-[12px] font-medium leading-none whitespace-nowrap font-sans',
          className
        )}
        style={{ color: accent.text }}
      >
        {title}
      </span>
    );
  }

  // Default: sleek nickname-style bracketed title colored by Monet rank tier
  return (
    <span
      data-title-tier={accent.tier}
      className={cn(
        'inline-flex items-center text-[12px] font-medium leading-none whitespace-nowrap font-sans tracking-[0.01em] transition-colors',
        className
      )}
      style={{ color: accent.text }}
    >
      <span className="opacity-55">(</span>
      <span>{title}</span>
      <span className="opacity-55">)</span>
    </span>
  );
}

export default UserTitleBadge;
