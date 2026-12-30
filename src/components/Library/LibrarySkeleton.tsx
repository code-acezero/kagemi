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
 * Pixel-matched Nholm UI Library Skeleton Loader.
 */
export default function LibrarySkeleton() {
  return (
    <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans safe-top">
      <style>{`
        @keyframes kagemiShimmer {
          100% { transform: translateX(100%); }
        }
      `}</style>

      <div className="w-full flex-1 px-3 pb-24 sm:px-5 md:px-6 space-y-6">
        {/* Header Row */}
        <div className="flex flex-col gap-4 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <ShimmerBar className="h-11 w-11 shrink-0 rounded-[14px]" />
            <div className="space-y-2">
              <ShimmerBar className="h-7 w-40 rounded-full" />
              <ShimmerBar className="h-3.5 w-52 rounded-full" />
            </div>
          </div>
          <ShimmerBar className="h-11 w-56 rounded-full" />
        </div>

        {/* Status Pill Bar */}
        <div className="grid grid-cols-4 gap-1.5 rounded-full bg-white/[0.035] p-1.5 sm:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <ShimmerBar key={i} className={`h-10 rounded-full ${i === 0 ? 'bg-white/[0.12]' : ''}`} />
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ShimmerBar className="h-5 w-24 rounded-full" />
          <div className="flex items-center gap-2.5">
            <ShimmerBar className="h-11 w-36 rounded-full" />
            <ShimmerBar className="h-11 w-36 rounded-full" />
            <ShimmerBar className="h-11 w-52 rounded-full" />
          </div>
        </div>

        {/* Poster Grid */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="space-y-2.5">
              <ShimmerBar className="aspect-[2/3] w-full rounded-[24px]" />
              <ShimmerBar className="h-4 w-4/5 rounded-full" />
              <ShimmerBar className="h-3 w-1/2 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
