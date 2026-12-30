"use client";

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { cn } from '@/lib/utils';

interface PlayerAdBreakOverlayProps {
  isOpen: boolean;
  onResume: () => void;
  onSkip?: () => void;
  title?: string;
  nextEpisodeNumber?: number | string;
  className?: string;
}

export default function PlayerAdBreakOverlay({
  isOpen,
  onResume,
  onSkip,
  nextEpisodeNumber,
  className,
}: PlayerAdBreakOverlayProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          data-ad-overlay="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className={cn(
            "absolute inset-0 z-[95] flex items-center justify-center p-4 bg-black/[0.72] backdrop-blur-2xl select-none pointer-events-auto font-sans",
            className
          )}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onMouseUp={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 6 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[360px] rounded-[32px] bg-[#121217]/[0.92] backdrop-blur-2xl px-7 py-7 sm:px-8 sm:py-8 shadow-[0_28px_80px_rgba(0,0,0,0.85)] flex flex-col items-center text-center gap-5 pointer-events-auto"
          >
            {/* Subtle Kagemi icon emblem */}
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.08] text-[#f3e6cc]">
              <KagemiIcon name="play" size={22} active cutoutColor="#1e1e24" />
            </div>

            {/* Clean rounded heading & concise copy */}
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold tracking-wide text-[#f3e6cc]/80">
                Up next{nextEpisodeNumber ? ` · Episode ${nextEpisodeNumber}` : ''}
              </p>
              <h3 className="text-[22px] sm:text-[24px] font-bold leading-[1.15] tracking-tight text-white">
                Keeping Kagemi Free
              </h3>
              <p className="text-[13.5px] leading-relaxed text-white/55 max-w-[270px] mx-auto pt-0.5">
                A quick break between episodes keeps streams fast, stable, and ad-free during playback.
              </p>
            </div>

            {/* Minimal support link (no heavy box) */}
            <a
              href="https://t.me/code_atrax"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-white/60 hover:text-[#f3e6cc] transition-colors cursor-pointer"
            >
              <KagemiIcon name="heart" size={14} className="text-rose-400" />
              <span>Support via @code_atrax</span>
            </a>

            {/* Primary white Nholm pill + clean dismiss */}
            <div className="w-full flex flex-col items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onResume();
                }}
                className="w-full h-11 rounded-full bg-white hover:bg-[#f3e6cc] text-[#09090b] font-semibold text-[14.5px] transition-all active:scale-[0.97] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <KagemiIcon name="play" size={15} active cutoutColor="#ffffff" />
                <span>{nextEpisodeNumber ? `Play Episode ${nextEpisodeNumber}` : 'Next Episode'}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (onSkip) onSkip();
                  else onResume();
                }}
                className="text-[12.5px] font-semibold text-white/45 hover:text-white/85 transition-colors cursor-pointer py-1 bg-transparent border-0"
              >
                Skip break
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
