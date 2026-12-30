import React, { useEffect, useRef } from 'react';
import { UserProfile } from '@/lib/types';
import UserTitleBadge from './UserTitleBadge';
import { Loader2 } from 'lucide-react';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { getDisplayName, getUsernameHandle } from '@/lib/identity';
import { cn } from '@/lib/utils';

interface MentionDropdownProps {
  suggestions: UserProfile[];
  selectedIndex: number;
  onSelect: (username: string) => void;
  isFetching?: boolean;
  position?: 'top' | 'bottom';
}

export default function MentionDropdown({
  suggestions,
  selectedIndex,
  onSelect,
  isFetching,
  position = 'bottom',
}: MentionDropdownProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const selectedEl = containerRef.current?.children[selectedIndex] as HTMLElement;
    if (selectedEl) {
      selectedEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (suggestions.length === 0 && !isFetching) return null;

  return (
    <div
      ref={containerRef}
      className={cn(
        'absolute left-0 z-[9999] flex max-h-56 w-72 flex-col gap-0.5 overflow-y-auto rounded-[22px] bg-[#141418]/95 p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.75)] backdrop-blur-2xl custom-scrollbar',
        position === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
      )}
    >
      {isFetching && suggestions.length === 0 && (
        <div className="flex items-center justify-center p-3 text-white/45">
          <Loader2 className="h-4 w-4 animate-spin text-[#f3e6cc]" />
        </div>
      )}

      {suggestions.map((user, idx) => {
        const displayName = getDisplayName(user);
        const handle = getUsernameHandle(user);

        return (
          <button
            key={user.id}
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelect(user.username);
            }}
            className={cn(
              'flex w-full items-center gap-3 rounded-[16px] px-3 py-2 text-left transition-colors cursor-pointer',
              idx === selectedIndex ? 'bg-white/[0.11]' : 'hover:bg-white/[0.06]'
            )}
          >
            <ProfileAvatar profile={user} className="h-8 w-8 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="truncate text-[13px] font-semibold text-white">
                  {displayName}
                </span>
                <UserTitleBadge user={user} variant="pill" className="shrink-0" />
              </div>
              {handle && (
                <span className="truncate text-[11.5px] text-white/42">{handle}</span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
