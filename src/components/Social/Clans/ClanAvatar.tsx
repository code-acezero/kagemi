import React from 'react';
import { getClanBadgeInfo, ClanShieldBadge } from './ClanLevelBadge';
import { cn } from '@/lib/utils';

interface ClanAvatarProps {
  clan?: {
    id?: string;
    avatar_url?: string | null;
    level?: number;
    name?: string;
    [key: string]: any;
  } | null;
  className?: string;
  /** Optional corner crest badge (off by default for clean cards). */
  showBadge?: boolean;
}

export default function ClanAvatar({
  clan,
  className = 'w-12 h-12',
  showBadge = false,
}: ClanAvatarProps) {
  const CLAN_FALLBACK = 'https://cdn.myanimelist.net/images/characters/8/422170.jpg';
  const avatarUrl = clan?.avatar_url || CLAN_FALLBACK;
  const clanLevel = clan?.level || 1;
  const badgeInfo = getClanBadgeInfo(clanLevel);
  const colors = badgeInfo.color;

  return (
    <div className={cn('relative shrink-0', className)}>
      {/* Slim Monet Rank Frame — crisp tonal depth without heavy neon glow */}
      <div
        className="h-full w-full overflow-hidden rounded-[20px] p-[1.75px]"
        style={{
          background: `linear-gradient(145deg, ${colors.from}cc, ${colors.primary}99, ${colors.secondary}66)`,
          boxShadow: `0 6px 20px -8px ${colors.glow}`,
        }}
      >
        <img
          src={avatarUrl}
          alt={clan?.name || 'Clan emblem'}
          className="h-full w-full rounded-[18px] bg-[#0e0e12] object-cover"
          onError={(e) => {
            (e.target as HTMLImageElement).src = CLAN_FALLBACK;
          }}
        />
      </div>

      {/* Subtle Bottom-Right Corner Crest (only when requested) */}
      {showBadge && (
        <div className="pointer-events-none absolute -bottom-1 -right-1 z-20 flex items-center justify-center rounded-full bg-[#09090b] p-[2px]">
          <ClanShieldBadge level={clanLevel} size={18} showLevel />
        </div>
      )}
    </div>
  );
}
