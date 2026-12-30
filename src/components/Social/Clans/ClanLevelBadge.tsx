"use client";

import React, { useId } from 'react';
import { TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ClanLevelBadgeProps {
  level?: number;
  xp?: number;
  className?: string;
  showTitle?: boolean;
}

/**
 * Monet-inspired ranking palette for Clan tiers (harmonized with UserTitleBadge).
 * Progresses smoothly from serene stone -> slate -> cerulean -> iris -> sage ->
 * seafoam mint -> wisteria -> rose -> orchid -> champagne gold.
 */
export function getClanBadgeInfo(level: number = 1) {
  const lvl = typeof level === 'string' ? parseInt(level, 10) || 1 : level || 1;

  if (lvl >= 150) {
    return {
      tier: 10,
      title: 'Celestial Realm',
      color: {
        primary: '#f6dfab',
        secondary: '#d4a359',
        bg: '#1c1811',
        stroke: '#fff7e6',
        glow: 'rgba(246, 223, 171, 0.28)',
        from: '#fff3d4',
        via: '#f6dfab',
        to: '#d4a359',
      },
    };
  }
  if (lvl >= 100) {
    return {
      tier: 9,
      title: 'Shadow Crown',
      color: {
        primary: '#d8b4fe',
        secondary: '#7e22ce',
        bg: '#181221',
        stroke: '#f3e8ff',
        glow: 'rgba(216, 180, 254, 0.26)',
        from: '#f3e8ff',
        via: '#d8b4fe',
        to: '#9333ea',
      },
    };
  }
  if (lvl >= 90) {
    return {
      tier: 8,
      title: 'Mythic Phoenix',
      color: {
        primary: '#fda4af',
        secondary: '#be123c',
        bg: '#1d1216',
        stroke: '#ffe4e6',
        glow: 'rgba(253, 164, 175, 0.25)',
        from: '#ffe4e6',
        via: '#fda4af',
        to: '#e11d48',
      },
    };
  }
  if (lvl >= 70) {
    return {
      tier: 7,
      title: 'Wisteria Sovereign',
      color: {
        primary: '#c4b5fd',
        secondary: '#6d28d9',
        bg: '#161321',
        stroke: '#ede9fe',
        glow: 'rgba(196, 181, 253, 0.24)',
        from: '#ede9fe',
        via: '#c4b5fd',
        to: '#7c3aed',
      },
    };
  }
  if (lvl >= 50) {
    return {
      tier: 6,
      title: 'Seafoam Legion',
      color: {
        primary: '#5eead4',
        secondary: '#0f766e',
        bg: '#101d1c',
        stroke: '#ccfbf1',
        glow: 'rgba(94, 234, 212, 0.24)',
        from: '#ccfbf1',
        via: '#5eead4',
        to: '#0d9488',
      },
    };
  }
  if (lvl >= 40) {
    return {
      tier: 5,
      title: 'Sage Order',
      color: {
        primary: '#86efac',
        secondary: '#15803d',
        bg: '#101b14',
        stroke: '#dcfce7',
        glow: 'rgba(134, 239, 172, 0.22)',
        from: '#dcfce7',
        via: '#86efac',
        to: '#16a34a',
      },
    };
  }
  if (lvl >= 30) {
    return {
      tier: 4,
      title: 'Iris Guild',
      color: {
        primary: '#a5b4fc',
        secondary: '#4338ca',
        bg: '#121524',
        stroke: '#e0e7ff',
        glow: 'rgba(165, 180, 252, 0.22)',
        from: '#e0e7ff',
        via: '#a5b4fc',
        to: '#4f46e5',
      },
    };
  }
  if (lvl >= 20) {
    return {
      tier: 3,
      title: 'Cerulean Knight',
      color: {
        primary: '#7dd3fc',
        secondary: '#0369a1',
        bg: '#101820',
        stroke: '#e0f2fe',
        glow: 'rgba(125, 211, 252, 0.2)',
        from: '#e0f2fe',
        via: '#7dd3fc',
        to: '#0284c7',
      },
    };
  }
  if (lvl >= 10) {
    return {
      tier: 2,
      title: 'Mist Vanguard',
      color: {
        primary: '#cbd5e1',
        secondary: '#475569',
        bg: '#14171c',
        stroke: '#f1f5f9',
        glow: 'rgba(203, 213, 225, 0.16)',
        from: '#f1f5f9',
        via: '#cbd5e1',
        to: '#64748b',
      },
    };
  }
  return {
    tier: 1,
    title: 'Novice Clan',
    color: {
      primary: '#e4e4e7',
      secondary: '#52525b',
      bg: '#16161a',
      stroke: '#fafafa',
      glow: 'rgba(255, 255, 255, 0.12)',
      from: '#f4f4f5',
      via: '#a1a1aa',
      to: '#52525b',
    },
  };
}

export const CLAN_RANKS = [
  { level: 1, title: 'Novice Clan', cpRequired: 0, description: 'Newly formed clan starting its journey.' },
  { level: 10, title: 'Mist Vanguard', cpRequired: 5000, description: 'Active community building momentum.' },
  { level: 20, title: 'Cerulean Knight', cpRequired: 12000, description: 'Trusted clan known for lively threads.' },
  { level: 30, title: 'Iris Guild', cpRequired: 22000, description: 'Established guild climbing the rankings.' },
  { level: 40, title: 'Sage Order', cpRequired: 36000, description: 'Seasoned order with strong member synergy.' },
  { level: 50, title: 'Seafoam Legion', cpRequired: 55000, description: 'Respected legion across OtakuVerse.' },
  { level: 70, title: 'Wisteria Sovereign', cpRequired: 80000, description: 'Refined sovereign circle of top creators.' },
  { level: 90, title: 'Mythic Phoenix', cpRequired: 115000, description: 'Rare mythic clan of enduring influence.' },
  { level: 100, title: 'Shadow Crown', cpRequired: 160000, description: 'Imperial crest of the realm.' },
  { level: 150, title: 'Celestial Realm', cpRequired: 220000, description: 'The highest tier of clan prestige.' },
];

export function getRequiredClanXP(level: number = 1): number {
  const lvl = Math.max(1, Math.floor(level));
  return Math.floor(500 * lvl + Math.pow(lvl - 1, 1.85) * 600);
}

export async function addClanXP(supabase: any, clanId: string, amount: number) {
  if (!supabase || !clanId) return;
  try {
    const { data: clan, error } = await supabase
      .from('clans')
      .select('level, xp, name')
      .eq('id', clanId)
      .single();
    if (error || !clan) return;
    let currentLevel = Number(clan.level) || 1;
    let currentXp = (Number(clan.xp) || 0) + amount;
    let requiredXp = getRequiredClanXP(currentLevel);
    let leveledUp = false;
    while (currentXp >= requiredXp) {
      currentXp -= requiredXp;
      currentLevel++;
      requiredXp = getRequiredClanXP(currentLevel);
      leveledUp = true;
    }
    await supabase.from('clans').update({ level: currentLevel, xp: currentXp }).eq('id', clanId);
    if (leveledUp) {
      const badge = getClanBadgeInfo(currentLevel);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('clan-level-up', {
            detail: { clanId, level: currentLevel, title: badge.title },
          })
        );
      }
    }
  } catch (err) {
    console.error('Failed to update clan XP:', err);
  }
}

// ─── Puffed Rounded Hex-Crest Clan Badge (Nholm UI, hydration-safe) ──────────
export function ClanShieldBadge({
  level = 1,
  size = 28,
  showLevel = false,
  className = '',
}: {
  level?: number | string;
  size?: number;
  showLevel?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const numLevel = typeof level === 'string' ? parseInt(level, 10) || 1 : level;
  const info = getClanBadgeInfo(numLevel);
  const c = info.color;
  const tier = info.tier;

  return (
    <div
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      title={`${info.title} · Lv. ${numLevel}`}
    >
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full"
      >
        <defs>
          <linearGradient id={`nhc-fill-${uid}`} x1="6" y1="4" x2="30" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={c.from} stopOpacity="0.95" />
            <stop offset="55%" stopColor={c.primary} stopOpacity="0.9" />
            <stop offset="100%" stopColor={c.secondary} stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={`nhc-inner-${uid}`} x1="18" y1="6" x2="18" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.22)" />
          </linearGradient>
        </defs>

        {/* Soft puffed rounded hex-shield silhouette */}
        <path
          d="M15.2 4.1C16.9 3.1 19.1 3.1 20.8 4.1L28.8 8.7C30.5 9.7 31.6 11.6 31.6 13.6V22.4C31.6 24.4 30.5 26.3 28.8 27.3L20.8 31.9C19.1 32.9 16.9 32.9 15.2 31.9L7.2 27.3C5.5 26.3 4.4 24.4 4.4 22.4V13.6C4.4 11.6 5.5 9.7 7.2 8.7L15.2 4.1Z"
          fill={`url(#nhc-fill-${uid})`}
        />
        {/* Recessed matte dark face for crisp contrast */}
        <path
          d="M16.1 6.7C17.3 6 18.7 6 19.9 6.7L26.7 10.6C27.9 11.3 28.6 12.6 28.6 13.9V22.1C28.6 23.4 27.9 24.7 26.7 25.4L19.9 29.3C18.7 30 17.3 30 16.1 29.3L9.3 25.4C8.1 24.7 7.4 23.4 7.4 22.1V13.9C7.4 12.6 8.1 11.3 9.3 10.6L16.1 6.7Z"
          fill={c.bg}
        />
        <path
          d="M16.1 6.7C17.3 6 18.7 6 19.9 6.7L26.7 10.6C27.9 11.3 28.6 12.6 28.6 13.9V22.1C28.6 23.4 27.9 24.7 26.7 25.4L19.9 29.3C18.7 30 17.3 30 16.1 29.3L9.3 25.4C8.1 24.7 7.4 23.4 7.4 22.1V13.9C7.4 12.6 8.1 11.3 9.3 10.6L16.1 6.7Z"
          fill={`url(#nhc-inner-${uid})`}
          opacity="0.45"
        />

        {/* Minimal geometric emblem when not displaying numeral */}
        {!showLevel && (
          <>
            {tier <= 2 && (
              <path
                d="M13 19.4L18 14.8L23 19.4"
                stroke={c.primary}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {tier >= 3 && tier <= 5 && (
              <path
                d="M13 21.2L18 16.8L23 21.2M14.2 16.6L18 13.2L21.8 16.6"
                stroke={c.primary}
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {tier >= 6 && tier <= 8 && (
              <rect
                x="14.2"
                y="14.2"
                width="7.6"
                height="7.6"
                rx="2"
                transform="rotate(45 18 18)"
                fill={c.primary}
              />
            )}
            {tier >= 9 && (
              <path
                d="M18 11.5L23.5 18L18 24.5L12.5 18L18 11.5Z"
                fill={c.primary}
                stroke={c.stroke}
                strokeWidth="1"
              />
            )}
          </>
        )}
      </svg>

      {showLevel && (
        <span
          className="pointer-events-none absolute inset-0 flex items-center justify-center font-sans font-semibold leading-none"
          style={{
            color: c.primary,
            fontSize: size >= 32 ? (numLevel >= 100 ? 10 : 12) : numLevel >= 100 ? 7.5 : 9,
          }}
        >
          {numLevel}
        </span>
      )}
    </div>
  );
}

// ─── Borderless Nholm XP Progress Bar ─────────────────────────────────────────
export function ClanXPProgressBar({
  level = 1,
  xp = 0,
  className = '',
  themeColor,
}: {
  level?: number;
  xp?: number;
  className?: string;
  themeColor?: string;
}) {
  const info = getClanBadgeInfo(level);
  const requiredCp = getRequiredClanXP(level);
  const percentage = Math.min(100, Math.floor((xp / requiredCp) * 100));
  const c = info.color;
  const accent = themeColor || c.primary;

  return (
    <div
      className={cn(
        'relative w-full space-y-3 overflow-hidden rounded-[24px] bg-white/[0.035] p-4 sm:p-5',
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <ClanShieldBadge level={level} size={36} showLevel />
          <div className="min-w-0">
            <p className="truncate text-[14.5px] font-semibold leading-tight text-white">
              {info.title}
            </p>
            <p className="text-[12px] text-white/48">
              Level {level} · {xp.toLocaleString()} CP
            </p>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <span className="text-[14px] font-semibold" style={{ color: accent }}>
            {percentage}%
          </span>
          <p className="text-[11.5px] text-white/40">
            {(requiredCp - xp).toLocaleString()} to go
          </p>
        </div>
      </div>

      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className="h-full rounded-full transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{
            width: `${Math.max(percentage, 3)}%`,
            background: `linear-gradient(90deg, ${c.secondary}, ${accent})`,
          }}
        />
      </div>

      <div className="flex items-center justify-between text-[11.5px] font-medium text-white/42">
        <span className="inline-flex items-center gap-1">
          <TrendingUp size={12} style={{ color: accent }} />
          Clan Progress
        </span>
        <span>
          {xp.toLocaleString()} / {requiredCp.toLocaleString()} CP
        </span>
      </div>
    </div>
  );
}

// ─── Default Inline Nholm Clan Badge ──────────────────────────────────────────
export default function ClanLevelBadge({
  level = 1,
  xp = 0,
  className = '',
}: ClanLevelBadgeProps) {
  const info = getClanBadgeInfo(level);
  const c = info.color;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium leading-none font-sans whitespace-nowrap',
        className
      )}
      style={{
        backgroundColor: `${c.primary}1a`,
        color: c.primary,
      }}
      title={`${info.title}${xp ? ` · ${xp.toLocaleString()} CP` : ''}`}
    >
      <ClanShieldBadge level={level} size={14} showLevel={false} />
      <span>{info.title}</span>
    </span>
  );
}
