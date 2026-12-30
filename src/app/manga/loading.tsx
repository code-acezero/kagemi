import React from 'react';
import '../explore/explore-nholm.css';

export default function Loading() {
  return (
    <div className="exp-scope min-h-screen w-full bg-[#09090b] text-white">
      <div className="w-full space-y-12 px-3 pb-12 pt-2 sm:space-y-14 sm:px-5 sm:pt-3">
        {/* Centered Compact Mangvels Spotlight silhouette */}
        <div className="exp-skeleton relative flex min-h-[280px] w-full flex-col items-center justify-end rounded-[30px] p-6 sm:min-h-[340px] sm:rounded-[34px] lg:min-h-[390px]">
          <div className="flex w-full max-w-xl flex-col items-center space-y-2 text-center">
            <div className="h-3.5 w-32 rounded-full bg-white/[0.06]" />
            <div className="h-9 w-3/4 rounded-full bg-white/[0.075]" />
            <div className="h-3.5 w-2/3 rounded-full bg-white/[0.045]" />
            <div className="flex items-center gap-2.5 pt-2">
              <div className="h-10 w-28 rounded-full bg-white/[0.08]" />
              <div className="h-10 w-10 rounded-full bg-white/[0.05]" />
            </div>
            <div className="flex items-center gap-2 pt-3">
              <div className="h-8 w-8 rounded-full bg-white/[0.05]" />
              <div className="h-1.5 w-8 rounded-full bg-white/[0.08]" />
              <div className="h-1.5 w-2 rounded-full bg-white/[0.04]" />
              <div className="h-8 w-8 rounded-full bg-white/[0.05]" />
            </div>
          </div>
        </div>

        {/* Recently Updated shelf */}
        <div className="space-y-4">
          <div className="exp-skeleton h-7 w-44 rounded-full" />
          <div className="flex gap-4 overflow-hidden sm:gap-5">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="exp-skeleton aspect-[3/4] w-[164px] shrink-0 rounded-[22px] sm:w-[192px] sm:rounded-[26px]"
              />
            ))}
          </div>
        </div>

        {/* Tall Webtoons shelf */}
        <div className="space-y-4">
          <div className="exp-skeleton h-7 w-32 rounded-full" />
          <div className="flex gap-4 overflow-hidden sm:gap-5">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="exp-skeleton aspect-[2/3] w-[156px] shrink-0 rounded-[20px] sm:w-[178px] sm:rounded-[24px]"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
