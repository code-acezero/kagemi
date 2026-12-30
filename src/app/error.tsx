'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import PageMascot, { PetFinish } from '@/components/Mascot/PageMascot';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { playGummyPop, playGummyTap } from '@/lib/audioManager';

const FINISH_MAP: Record<string, PetFinish> = {
  noir: 'noir',
  carbon: 'carbon',
  mint: 'mint',
  ivory: 'ivory',
  color: 'original',
};

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const [pet, setPet] = useState<{ id: string; finish: PetFinish }>({
    id: 'cat',
    finish: 'noir',
  });

  useEffect(() => {
    console.error('Kagemi error caught:', error);
    try {
      const saved = localStorage.getItem('shadow_mascot_config');
      if (saved) {
        const cfg = JSON.parse(saved);
        if (cfg?.characterId) {
          setPet({
            id: cfg.characterId,
            finish: FINISH_MAP[cfg.styleId] || 'noir',
          });
        }
      }
    } catch {}
  }, [error]);

  useEffect(() => {
    const orig = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = orig;
    };
  }, []);

  const displayFont = {
    fontFamily: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif',
  };

  return (
    <div
      className="fixed inset-0 z-40 w-full h-[100dvh] flex flex-col items-center justify-center px-5 bg-[#09090b] text-white select-none overflow-hidden"
      style={displayFont}
    >
      {/* Subtle monochrome + mint atmospheric halo (zero purple/cyan slop) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[380px] rounded-full blur-[120px] opacity-60"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(20, 184, 166, 0.14) 0%, rgba(255, 255, 255, 0.04) 45%, transparent 74%)',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.38, ease: [0.32, 0.72, 0, 1] }}
        className="relative z-10 w-full max-w-md flex flex-col items-center text-center"
      >
        {/* Interactive Companion (defaults to Kage in Noir Mint finish) */}
        <div className="mb-5 flex items-center justify-center">
          <div className="w-[132px] h-[132px] rounded-full bg-white/[0.035] flex items-center justify-center transition-transform duration-300 hover:scale-[1.04] active:scale-[0.96]">
            <PageMascot
              directions={`/mascots/${pet.id}-directions.webp`}
              reactions={`/mascots/${pet.id}-reactions.webp`}
              finish={pet.finish}
              size={108}
              onBoop={() => playGummyPop()}
              enableSound
              className="select-none"
            />
          </div>
        </div>

        {/* Calm Rounded Puffed Heading */}
        <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight leading-[1.2] pb-1 text-white">
          Something went wrong
        </h1>

        <p className="text-[14.5px] sm:text-[15.5px] text-zinc-400 font-medium max-w-sm leading-relaxed mb-7">
          This page ran into a hiccup. Try refreshing or head back home.
        </p>

        {/* Borderless Rounded-Full Pill Actions */}
        <div className="flex flex-wrap items-center justify-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              reset();
            }}
            className="h-12 px-7 rounded-full bg-white hover:bg-zinc-200 text-[#09090b] text-[15px] font-semibold inline-flex items-center gap-2 transition-colors ios-tap cursor-pointer"
          >
            <KagemiIcon name="refresh" size={18} strokeWidth={2.6} />
            <span>Try again</span>
          </button>

          <Link
            href="/home"
            onClick={() => playGummyTap()}
            className="h-12 px-7 rounded-full bg-white/[0.09] hover:bg-white/[0.15] text-zinc-100 text-[15px] font-semibold inline-flex items-center gap-2 transition-colors ios-tap"
          >
            <KagemiIcon name="home" size={19} active cutoutColor="#1f1f24" />
            <span>Go home</span>
          </Link>
        </div>

        {/* Subtle Collapsible Technical Details */}
        {error && (error.message || error.digest) && (
          <div className="w-full">
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                setShowDetails((v) => !v);
              }}
              className="h-8 px-3.5 rounded-full text-[13px] font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <KagemiIcon name="alert" size={15} />
              <span>Details</span>
              <KagemiIcon name={showDetails ? 'chevron-up' : 'chevron-down'} size={14} strokeWidth={2.6} />
            </button>

            <AnimatePresence>
              {showDetails && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                  className="overflow-hidden mt-3 text-left"
                >
                  <div
                    className="p-4 rounded-[22px] text-[12.5px] text-zinc-300 break-words leading-relaxed select-text max-h-32 overflow-y-auto no-scrollbar"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.05)',
                    }}
                  >
                    {error.message && (
                      <p className="text-rose-300 font-medium mb-1">
                        {error.message}
                      </p>
                    )}
                    {error.digest && (
                      <p className="text-zinc-500 text-[11.5px]">
                        Digest: {error.digest}
                      </p>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </motion.div>
    </div>
  );
}
