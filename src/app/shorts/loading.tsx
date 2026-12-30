import React from 'react';
import '../explore/explore-nholm.css';

export default function Loading() {
  return (
    <div className="exp-scope min-h-screen w-full bg-[#09090b] text-white">
      <div className="w-full space-y-10 px-3 pb-12 pt-2 sm:space-y-12 sm:px-5 sm:pt-3">
        <div className="exp-skeleton min-h-[290px] w-full rounded-[32px] sm:min-h-[360px] sm:rounded-[38px] lg:min-h-[410px]" />
        <div className="space-y-4">
          <div className="exp-skeleton h-7 w-40 rounded-full" />
          <div className="flex gap-4 overflow-hidden sm:gap-5">
            {Array.from({ length: 14 }).map((_, i) => (
              <div
                key={i}
                className="exp-skeleton aspect-[9/14] w-[144px] shrink-0 rounded-[22px] sm:w-[164px] sm:rounded-[26px]"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
