import React from 'react';
import '../explore/explore-nholm.css';

export default function AnimeLoading() {
  return (
    <div className="exp-scope min-h-screen w-full bg-[#09090b] text-white">
      <div className="w-full space-y-10 px-3 pb-12 pt-2 sm:space-y-12 sm:px-5 sm:pt-3">
        {/* Hub Spotlight silhouette (no title row, matching live Anime/Hindi/Donghua hubs) */}
        <div className="exp-skeleton relative flex min-h-[280px] w-full flex-col justify-end rounded-[32px] p-5 sm:min-h-[360px] sm:rounded-[38px] sm:p-8 lg:min-h-[410px]">
          <div className="max-w-lg space-y-2.5">
            <div className="h-3.5 w-32 rounded-full bg-white/[0.06]" />
            <div className="h-9 w-4/5 rounded-full bg-white/[0.075] sm:h-11" />
            <div className="h-3.5 w-3/4 rounded-full bg-white/[0.045]" />
            <div className="flex items-center gap-2.5 pt-2">
              <div className="h-11 w-28 rounded-full bg-white/[0.08]" />
              <div className="h-11 w-11 rounded-full bg-white/[0.05]" />
            </div>
          </div>
        </div>

        {/* Airing Now header + 3-row responsive grid */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-baseline gap-3">
              <div className="exp-skeleton h-7 w-36 rounded-full" />
              <div className="exp-skeleton h-4 w-24 rounded-full" />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="exp-skeleton h-8 w-8 rounded-full" />
              <div className="exp-skeleton h-8 w-8 rounded-full" />
              <div className="exp-skeleton h-8 w-8 rounded-full" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="exp-skeleton aspect-[3/4] w-full rounded-[22px] sm:rounded-[26px]"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
