'use client';

import React from 'react';

function ShimmerBar({ className = '' }: { className?: string }) {
  return (
    <div
      className={`relative overflow-hidden bg-white/[0.05] ${className}`}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/[0.06] to-transparent"
        style={{ animation: 'kagemiShimmer 1.6s ease-in-out infinite' }}
      />
    </div>
  );
}

/**
 * Pixel-matched Nholm UI Profile Skeleton Loader.
 * Mirrors the full-width banner, centered avatar/identity stack,
 * 2-row stats + pill tab dock, and content feed grid with smooth GPU shimmer.
 */
export default function ProfileSkeleton() {
  return (
    <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans safe-top">
      <style>{`
        @keyframes kagemiShimmer {
          100% { transform: translateX(100%); }
        }
      `}</style>

      <div className="w-full flex-1 px-3 pb-24 sm:px-5 md:px-6">
        {/* Hero Container */}
        <section className="relative overflow-hidden rounded-[32px] bg-white/[0.025]">
          {/* Cover Banner */}
          <ShimmerBar className="h-[180px] w-full rounded-t-[32px] sm:h-[240px]" />

          {/* Swiss-Grid 2-Band Identity Stack */}
          <div className="relative z-10 px-6 pb-7 sm:px-8">
            {/* Band 1: Avatar + Identity + Actions */}
            <div className="flex flex-col items-center gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
              <div className="flex flex-col items-center gap-3 md:flex-row md:items-center md:gap-6">
                {/* Avatar Circle with solid backing ring */}
                <div className="relative z-20 -mt-16 flex h-28 w-28 shrink-0 items-center justify-center rounded-full bg-[#0d0d11] p-1.5 sm:-mt-[72px] sm:h-32 sm:w-32 md:h-[132px] md:w-[132px]">
                  <ShimmerBar className="h-full w-full rounded-full" />
                </div>

                {/* Tight 2-line Identity Lockup */}
                <div className="flex flex-col items-center gap-2 md:items-start md:py-3">
                  <div className="flex items-center gap-2.5">
                    <ShimmerBar className="h-8 w-44 rounded-full sm:h-9 sm:w-52" />
                    <ShimmerBar className="h-4 w-24 rounded-full" />
                  </div>
                  <ShimmerBar className="h-3.5 w-24 rounded-full" />
                </div>
              </div>

              {/* Action Pills */}
              <div className="flex items-center justify-center gap-2.5 md:justify-end">
                <ShimmerBar className="h-11 w-36 rounded-full" />
                <ShimmerBar className="h-11 w-11 rounded-full" />
                <ShimmerBar className="h-11 w-11 rounded-full" />
              </div>
            </div>

            {/* Band 2: Full-width Bio + Context Row */}
            <div className="mt-5 flex flex-col items-center gap-2.5 md:items-start">
              <ShimmerBar className="h-4 w-52 rounded-full" />
              <ShimmerBar className="h-3.5 w-60 max-w-full rounded-full" />
            </div>

            {/* Row 1: Single-Row Stats Dock */}
            <div className="mt-7 grid grid-cols-5 gap-2 rounded-[28px] bg-white/[0.032] p-2 sm:grid-cols-5 sm:p-2.5">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex flex-col items-center gap-2 py-3">
                  <ShimmerBar className="h-6 w-12 rounded-full sm:h-7 sm:w-14" />
                  <ShimmerBar className="h-2.5 w-14 rounded-full" />
                </div>
              ))}
            </div>
          </div>

          {/* Row 2: Single-Row Pill Tab Dock */}
          <div className="px-5 pb-6 sm:px-7">
            <div className="grid grid-cols-6 gap-1.5 rounded-full bg-white/[0.038] p-1.5">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <ShimmerBar
                  key={i}
                  className={`h-10 rounded-full sm:h-11 ${
                    i === 0 ? 'bg-white/[0.12]' : ''
                  }`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Content Grid Skeleton */}
        <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="flex flex-col gap-3 rounded-[26px] bg-white/[0.028] p-5"
            >
              <div className="flex items-center gap-3">
                <ShimmerBar className="h-10 w-10 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <ShimmerBar className="h-3.5 w-28 rounded-full" />
                  <ShimmerBar className="h-2.5 w-20 rounded-full" />
                </div>
              </div>
              <ShimmerBar className="h-3.5 w-full rounded-full" />
              <ShimmerBar className="h-3.5 w-3/4 rounded-full" />
              <ShimmerBar className="mt-1 h-40 w-full rounded-[18px]" />
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
