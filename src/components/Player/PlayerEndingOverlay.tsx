'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';

export interface PlayerEndingOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onReplay?: () => void;
  animeTitle?: string;
  currentEpisodeNumber?: number | string;
  totalEpisodes?: number;
  status?: string;
  nextAiringEpisode?: {
    episode?: number;
    airingAt?: number;
    timeUntilAiring?: number;
    airingISOTimestamp?: string;
    airingTimestamp?: number;
  } | null;
}

export const PlayerEndingOverlay: React.FC<PlayerEndingOverlayProps> = ({
  isOpen,
  onClose,
  onReplay,
  animeTitle,
  currentEpisodeNumber,
  status = '',
  nextAiringEpisode,
}) => {
  const statusLower = (status || '').toLowerCase();
  const isFinished =
    (statusLower.includes('finished') ||
      statusLower.includes('completed') ||
      statusLower.includes('ended') ||
      statusLower.includes('aired')) &&
    !nextAiringEpisode;

  const targetTimestamp = useMemo(() => {
    if (!nextAiringEpisode) return null;
    if (nextAiringEpisode.airingISOTimestamp) {
      const parsed = new Date(nextAiringEpisode.airingISOTimestamp).getTime();
      if (!isNaN(parsed)) return parsed;
    }
    if (nextAiringEpisode.airingAt) {
      return Number(nextAiringEpisode.airingAt) * 1000;
    }
    if (nextAiringEpisode.airingTimestamp) {
      return Number(nextAiringEpisode.airingTimestamp) * 1000;
    }
    if (nextAiringEpisode.timeUntilAiring) {
      return Date.now() + Number(nextAiringEpisode.timeUntilAiring) * 1000;
    }
    return null;
  }, [nextAiringEpisode]);

  const [timeLeft, setTimeLeft] = useState<{
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    isExpired: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || isFinished || !targetTimestamp) {
      setTimeLeft(null);
      return;
    }

    const calcTime = () => {
      const diff = targetTimestamp - Date.now();
      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true });
        return;
      }

      setTimeLeft({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
        minutes: Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)),
        seconds: Math.floor((diff % (1000 * 60)) / 1000),
        isExpired: false,
      });
    };

    calcTime();
    const interval = setInterval(calcTime, 1000);
    return () => clearInterval(interval);
  }, [isOpen, isFinished, targetTimestamp]);

  const nextEpLabel = nextAiringEpisode?.episode
    ? `Episode ${nextAiringEpisode.episode}`
    : 'Next episode';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
          style={{
            backgroundColor: 'rgba(10, 10, 14, 0.9)',
            backdropFilter: 'blur(26px)',
            WebkitBackdropFilter: 'blur(26px)',
          }}
          className="absolute inset-0 z-[80] w-full h-full flex flex-col items-center justify-center p-4 sm:p-8 select-none overflow-hidden font-sans"
        >
          {/* Soft ambient vignette */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(243,230,204,0.08)_0%,_transparent_68%)] pointer-events-none" />

          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="relative z-10 w-full max-w-2xl flex flex-col items-center text-center gap-4 sm:gap-6 px-3"
          >
            {isFinished ? (
              <>
                <div className="space-y-2">
                  <p className="text-[13px] font-semibold text-[#f3e6cc]/80">
                    Series Complete
                  </p>
                  <h2 className="text-5xl sm:text-7xl md:text-8xl font-bold tracking-tight text-white leading-[1.05]">
                    The End
                  </h2>
                  {animeTitle && (
                    <p className="text-[14px] sm:text-[15.5px] font-medium text-white/60 max-w-lg mx-auto truncate">
                      {animeTitle}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-center gap-3 pt-1">
                  {onReplay && (
                    <button
                      type="button"
                      onClick={onReplay}
                      className="h-11 px-7 rounded-full bg-white hover:bg-[#f3e6cc] text-[#09090b] font-semibold text-[14.5px] inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
                    >
                      <KagemiIcon name="refresh" size={16} />
                      <span>Replay</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-11 px-7 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-white font-semibold text-[14.5px] transition-all active:scale-95 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  {animeTitle && (
                    <p className="text-[13.5px] sm:text-[15px] font-semibold text-white/70 max-w-xl truncate mx-auto">
                      {animeTitle}
                    </p>
                  )}
                  <h2 className="text-[20px] sm:text-[26px] font-bold tracking-tight text-white leading-[1.15]">
                    {nextEpLabel} premieres in
                  </h2>
                </div>

                {timeLeft && !timeLeft.isExpired ? (
                  <div className="flex items-center justify-center gap-2 sm:gap-4 w-full max-w-xl">
                    {[
                      { label: 'Days', val: timeLeft.days, accent: false },
                      { label: 'Hours', val: timeLeft.hours, accent: false },
                      { label: 'Mins', val: timeLeft.minutes, accent: false },
                      { label: 'Secs', val: timeLeft.seconds, accent: true },
                    ].map((unit, idx) => (
                      <div
                        key={unit.label}
                        className="flex-1 min-w-[60px] rounded-[24px] bg-white/[0.065] backdrop-blur-xl py-3.5 sm:py-5 px-2 sm:px-3 flex flex-col items-center justify-center"
                      >
                        <span
                          className={
                            unit.accent
                              ? 'text-3xl sm:text-5xl md:text-6xl font-bold leading-none tabular-nums tracking-tight text-[#f3e6cc]'
                              : 'text-3xl sm:text-5xl md:text-6xl font-bold leading-none tabular-nums tracking-tight text-white'
                          }
                        >
                          {String(unit.val).padStart(2, '0')}
                        </span>
                        <span className="mt-1.5 text-[11px] sm:text-[12.5px] font-semibold text-white/50">
                          {unit.label}
                        </span>
                        {idx < 3 && null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-[24px] bg-white/[0.06] px-7 py-5 flex flex-col items-center gap-1 max-w-md">
                    <span className="text-[20px] sm:text-[24px] font-bold text-[#f3e6cc]">
                      {timeLeft?.isExpired ? 'Airing Soon' : 'Schedule TBA'}
                    </span>
                    <span className="text-[13px] text-white/55">
                      {timeLeft?.isExpired
                        ? 'The next episode should be available shortly.'
                        : 'Simulcast release timing will update automatically.'}
                    </span>
                  </div>
                )}

                {currentEpisodeNumber && (
                  <p className="text-[12.5px] font-medium text-white/45">
                    Finished Episode {currentEpisodeNumber}
                  </p>
                )}

                <div className="flex items-center justify-center gap-3 pt-1">
                  {onReplay && (
                    <button
                      type="button"
                      onClick={onReplay}
                      className="h-11 px-7 rounded-full bg-white hover:bg-[#f3e6cc] text-[#09090b] font-semibold text-[14.5px] inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
                    >
                      <KagemiIcon name="refresh" size={16} />
                      <span>Replay</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-11 px-7 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-white font-semibold text-[14.5px] transition-all active:scale-95 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlayerEndingOverlay;
