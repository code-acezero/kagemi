"use client";

import React from 'react';
import dynamic from 'next/dynamic';
import type { ShortDramaDetail } from '@/lib/shorts/types';

const VerticalWatchFeed = dynamic(
  () => import('@/components/Shorts/VerticalWatchFeed'),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-[#09090b]">
        <div className="relative h-[calc(100dvh-28px)] w-full max-w-[460px] overflow-hidden rounded-[32px] bg-white/[0.04]">
          <div className="absolute inset-x-4 bottom-6 space-y-2.5">
            <div className="h-3.5 w-28 rounded-full bg-white/[0.07]" />
            <div className="h-5 w-3/4 rounded-full bg-white/[0.09]" />
            <div className="h-1 w-full rounded-full bg-white/[0.06]" />
          </div>
        </div>
      </div>
    ),
  }
);

interface WatchClientLoaderProps {
  drama: ShortDramaDetail;
  initialEpisode: number;
}

export default function WatchClientLoader({ drama, initialEpisode }: WatchClientLoaderProps) {
  return <VerticalWatchFeed key={drama.id} drama={drama} initialEpisode={initialEpisode} />;
}
