import React from 'react';
import '../explore/explore-nholm.css';

export default function Loading() {
  return (
    <div className="exp-scope min-h-screen w-full bg-[#09090b] text-white">
      <div className="w-full space-y-12 px-3 pb-12 pt-2 sm:space-y-14 sm:px-5 sm:pt-3">
        {/* Hero Stage silhouette matching HomeSpotlight */}
        <div className="exp-skeleton relative flex min-h-[380px] w-full flex-col justify-between rounded-[34px] p-6 sm:min-h-[446px] sm:rounded-[40px] sm:p-10 lg:min-h-[504px] lg:p-14 xl:min-h-[540px]">
          <div className="flex flex-1 items-end justify-between gap-10 pb-2">
            <div className="w-full max-w-xl space-y-3">
              <div className="h-3.5 w-40 rounded-full bg-white/[0.06]" />
              <div className="h-10 w-4/5 rounded-full bg-white/[0.075] sm:h-12" />
              <div className="h-4 w-3/4 rounded-full bg-white/[0.045]" />
              <div className="flex items-center gap-2.5 pt-2">
                <div className="h-10 w-32 rounded-full bg-white/[0.08] sm:h-11" />
                <div className="h-10 w-24 rounded-full bg-white/[0.05] sm:h-11" />
              </div>
            </div>
            <div className="hidden aspect-[3/4] w-[228px] shrink-0 rounded-[32px] bg-white/[0.05] lg:block xl:w-[258px]" />
          </div>
          <div className="mx-auto flex items-center gap-2 pt-4">
            <div className="h-9 w-9 rounded-full bg-white/[0.05]" />
            <div className="h-2 w-10 rounded-full bg-white/[0.08]" />
            <div className="h-2 w-2.5 rounded-full bg-white/[0.04]" />
            <div className="h-2 w-2.5 rounded-full bg-white/[0.04]" />
            <div className="h-9 w-9 rounded-full bg-white/[0.05]" />
          </div>
        </div>

        {/* Top 10 Rail silhouette */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="exp-skeleton h-7 w-28 rounded-full" />
            <div className="hidden gap-1.5 sm:flex">
              <div className="exp-skeleton h-8 w-8 rounded-full" />
              <div className="exp-skeleton h-8 w-8 rounded-full" />
            </div>
          </div>
          <div className="flex gap-6 overflow-hidden py-2 sm:gap-8">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="exp-skeleton aspect-[3/4] w-[146px] shrink-0 rounded-[30px] sm:w-[170px] sm:rounded-[34px]"
              />
            ))}
          </div>
        </div>

        {/* For You Compact Rail silhouette */}
        <div className="space-y-4">
          <div className="exp-skeleton h-7 w-32 rounded-full" />
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="exp-skeleton h-[88px] w-[240px] shrink-0 rounded-[22px] sm:w-[272px]"
              />
            ))}
          </div>
        </div>

        {/* Double Feature 7/5 silhouette */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="exp-skeleton min-h-[280px] rounded-[28px] sm:min-h-[340px] sm:rounded-[34px] lg:col-span-7 lg:min-h-[380px]" />
          <div className="exp-skeleton min-h-[260px] rounded-[28px] sm:min-h-[320px] sm:rounded-[34px] lg:col-span-5 lg:min-h-[380px]" />
        </div>
      </div>
    </div>
  );
}
