'use client';

import React, { useState } from 'react';
import { NholmCommentEngine } from '@/components/Comments/NholmCommentEngine';
import { playGummyTap } from '@/lib/audioManager';
import { cn } from '@/lib/utils';

interface ShortsCommentsPanelProps {
  dramaId: string;
  episodeNumber: number;
}

/**
 * Connects Shorts Watch Studio directly to Kagemi's NholmCommentEngine
 * (full threading, likes, replies, sorting, search, mentions, GIFs/stickers, spoilers, profile sync).
 */
export default function ShortsCommentsPanel({
  dramaId,
  episodeNumber,
}: ShortsCommentsPanelProps) {
  const [scope, setScope] = useState<'ep' | 'series'>('ep');
  const episodeId =
    scope === 'ep'
      ? `short_${dramaId}_ep_${episodeNumber}`
      : `short_${dramaId}`;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* Scope switch: current episode vs whole series */}
      <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
        <div className="inline-flex items-center rounded-full bg-white/[0.06] p-0.5 text-[12px] font-medium">
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setScope('ep');
            }}
            className={cn(
              'rounded-full px-3 py-1 transition-colors',
              scope === 'ep'
                ? 'bg-white/16 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            )}
          >
            EP {episodeNumber}
          </button>
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setScope('series');
            }}
            className={cn(
              'rounded-full px-3 py-1 transition-colors',
              scope === 'series'
                ? 'bg-white/16 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            )}
          >
            Series
          </button>
        </div>
      </div>

      {/* Main Kagemi Comments Engine */}
      <div
        className="min-h-0 flex-1 overflow-y-auto pr-0.5"
        style={{ overscrollBehavior: 'contain' }}
      >
        <NholmCommentEngine
          key={episodeId}
          episodeId={episodeId}
          compact
          themeColor="shorts"
        />
      </div>
    </div>
  );
}
