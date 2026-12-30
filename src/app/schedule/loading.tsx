import React from 'react';
import '../explore/explore-nholm.css';

export default function Loading() {
  return (
    <div className="exp-scope min-h-screen w-full bg-[#09090b] text-white">
      <div className="w-full space-y-8 px-3 pb-12 pt-6 sm:space-y-10 sm:px-5 sm:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <div className="exp-skeleton h-9 w-36 rounded-full" />
            <div className="exp-skeleton h-5 w-48 rounded-full" />
          </div>
          <div className="flex gap-2">
            <div className="exp-skeleton h-9 w-28 rounded-full" />
            <div className="exp-skeleton h-9 w-9 rounded-full" />
            <div className="exp-skeleton h-9 w-9 rounded-full" />
          </div>
        </div>
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 20 }).map((_, i) => (
            <div key={i} className="exp-skeleton h-16 w-[92px] shrink-0 rounded-[20px]" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="exp-skeleton h-[112px] w-full rounded-[24px]" />
          ))}
        </div>
      </div>
    </div>
  );
}
