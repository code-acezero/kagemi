'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useAuth } from '@/context/AuthContext';
import { playTapSound } from '@/lib/audioManager';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
  RatingMediaType,
  MediaRatingSummary,
  buildEmptySummary,
  fetchMediaRatingSummary,
  submitMediaRating,
  removeMediaRating,
  resolveDisplayScore,
} from '@/lib/ratingsEngine';

interface KagemiRatingWidgetProps {
  mediaType: RatingMediaType;
  mediaId: string;
  title?: string;
  poster?: string;
  externalScore?: string | number | null;
  className?: string;
  onRated?: (level5: number | null, summary: MediaRatingSummary) => void;
}

const RATING_LEVELS = [
  { level: 1, label: 'Skip', accent: '#94a3b8' },
  { level: 2, label: 'Meh', accent: '#d4a373' },
  { level: 3, label: 'Good', accent: '#f3e6cc' },
  { level: 4, label: 'Great', accent: '#fb7185' },
  { level: 5, label: 'Peak', accent: '#e11d48' },
] as const;

/**
 * 5 custom cute puffed rounded mood icons with true `evenodd` cutouts.
 * Designed specifically for Kagemi's Nholm UI 5-level rating bar.
 */
function CuteRatingGlyph({
  level,
  active,
  size = 26,
}: {
  level: 1 | 2 | 3 | 4 | 5;
  active: boolean;
  size?: number;
}) {
  // Base plush rounded squircle-circle face path (24x24 viewBox)
  const facePath = 'M12 2.2C6.4 2.2 2.2 6.4 2.2 12C2.2 17.6 6.4 21.8 12 21.8C17.6 21.8 21.8 17.6 21.8 12C21.8 6.4 17.6 2.2 12 2.2Z';

  if (active) {
    // Solid plump silhouette with true transparent `evenodd` facial cutouts
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        {level === 1 && (
          /* 1/5 Skip — cute droopy sad face */
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d={`${facePath} M8.4 8.6C7.6 8.6 7 9.2 7 10C7 10.8 7.6 11.4 8.4 11.4C9.2 11.4 9.8 10.8 9.8 10C9.8 9.2 9.2 8.6 8.4 8.6Z M15.6 8.6C14.8 8.6 14.2 9.2 14.2 10C14.2 10.8 14.8 11.4 15.6 11.4C16.4 11.4 17 10.8 17 10C17 9.2 16.4 8.6 15.6 8.6Z M8.2 16.7C8.6 15.1 10.1 14 12 14C13.9 14 15.4 15.1 15.8 16.7C15.9 17.2 15.5 17.6 15 17.6C14.6 17.6 14.2 17.3 14.1 16.9C13.8 16.1 13 15.6 12 15.6C11 15.6 10.2 16.1 9.9 16.9C9.8 17.3 9.4 17.6 9 17.6C8.5 17.6 8.1 17.2 8.2 16.7Z`}
          />
        )}
        {level === 2 && (
          /* 2/5 Meh — cute flat unimpressed face */
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d={`${facePath} M8.5 8.8C7.7 8.8 7.1 9.4 7.1 10.2C7.1 11 7.7 11.6 8.5 11.6C9.3 11.6 9.9 11 9.9 10.2C9.9 9.4 9.3 8.8 8.5 8.8Z M15.5 8.8C14.7 8.8 14.1 9.4 14.1 10.2C14.1 11 14.7 11.6 15.5 11.6C16.3 11.6 16.9 11 16.9 10.2C16.9 9.4 16.3 8.8 15.5 8.8Z M8.6 14.9H15.4C15.9 14.9 16.3 15.3 16.3 15.8C16.3 16.3 15.9 16.7 15.4 16.7H8.6C8.1 16.7 7.7 16.3 7.7 15.8C7.7 15.3 8.1 14.9 8.6 14.9Z`}
          />
        )}
        {level === 3 && (
          /* 3/5 Good — cute soft smile face */
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d={`${facePath} M8.5 8.7C7.7 8.7 7.1 9.3 7.1 10.1C7.1 10.9 7.7 11.5 8.5 11.5C9.3 11.5 9.9 10.9 9.9 10.1C9.9 9.3 9.3 8.7 8.5 8.7Z M15.5 8.7C14.7 8.7 14.1 9.3 14.1 10.1C14.1 10.9 14.7 11.5 15.5 11.5C16.3 11.5 16.9 10.9 16.9 10.1C16.9 9.3 16.3 8.7 15.5 8.7Z M8.1 14.2C8.5 13.8 9.1 13.9 9.4 14.3C10 15.1 10.9 15.6 12 15.6C13.1 15.6 14 15.1 14.6 14.3C14.9 13.9 15.5 13.8 15.9 14.2C16.3 14.5 16.3 15.1 16 15.5C15 16.7 13.6 17.4 12 17.4C10.4 17.4 9 16.7 8 15.5C7.7 15.1 7.7 14.5 8.1 14.2Z`}
          />
        )}
        {level === 4 && (
          /* 4/5 Great — cute happy grin with smiling cheek eyes */
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d={`${facePath} M6.7 10.7C6.6 10.2 6.9 9.7 7.4 9.5C8.3 9.1 9.3 9.1 10.2 9.5C10.6 9.7 10.8 10.2 10.6 10.7C10.4 11.1 9.9 11.3 9.5 11.1C9 10.9 8.5 10.9 8 11.1C7.5 11.3 6.9 11.1 6.7 10.7Z M13.4 10.7C13.2 10.2 13.4 9.7 13.8 9.5C14.7 9.1 15.7 9.1 16.6 9.5C17.1 9.7 17.4 10.2 17.3 10.7C17.1 11.1 16.5 11.3 16 11.1C15.5 10.9 15 10.9 14.5 11.1C14.1 11.3 13.6 11.1 13.4 10.7Z M7.7 13.9C7.7 13.4 8.1 13.1 8.6 13.1H15.4C15.9 13.1 16.3 13.4 16.3 13.9C16.1 16.3 14.3 18 12 18C9.7 18 7.9 16.3 7.7 13.9Z`}
          />
        )}
        {level === 5 && (
          /* 5/5 Peak — cute heart-eyes ecstatic face */
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d={`${facePath} M8.6 11.6L6.6 9.7C6 9.1 6.1 8.1 6.8 7.6C7.4 7.2 8.2 7.4 8.6 8C9 7.4 9.8 7.2 10.4 7.6C11.1 8.1 11.2 9.1 10.6 9.7L8.6 11.6Z M15.4 11.6L13.4 9.7C12.8 9.1 12.9 8.1 13.6 7.6C14.2 7.2 15 7.4 15.4 8C15.8 7.4 16.6 7.2 17.2 7.6C17.9 8.1 18 9.1 17.4 9.7L15.4 11.6Z M7.7 13.9C7.7 13.4 8.1 13.1 8.6 13.1H15.4C15.9 13.1 16.3 13.4 16.3 13.9C16.1 16.4 14.3 18.1 12 18.1C9.7 18.1 7.9 16.4 7.7 13.9Z`}
          />
        )}
      </svg>
    );
  }

  // Inactive: soft translucent cushion + gentle rounded stroke features
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.4" fill="currentColor" fillOpacity="0.12" />
      <circle
        cx="12"
        cy="12"
        r="9.4"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.65"
      />
      {level === 1 && (
        <>
          <circle cx="8.5" cy="10" r="1.2" fill="currentColor" fillOpacity="0.65" />
          <circle cx="15.5" cy="10" r="1.2" fill="currentColor" fillOpacity="0.65" />
          <path d="M8.8 16.2C9.6 14.9 10.7 14.4 12 14.4C13.3 14.4 14.4 14.9 15.2 16.2" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1.65" strokeLinecap="round" />
        </>
      )}
      {level === 2 && (
        <>
          <circle cx="8.5" cy="10" r="1.2" fill="currentColor" fillOpacity="0.65" />
          <circle cx="15.5" cy="10" r="1.2" fill="currentColor" fillOpacity="0.65" />
          <path d="M9 15.5H15" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1.65" strokeLinecap="round" />
        </>
      )}
      {level === 3 && (
        <>
          <circle cx="8.5" cy="10" r="1.2" fill="currentColor" fillOpacity="0.65" />
          <circle cx="15.5" cy="10" r="1.2" fill="currentColor" fillOpacity="0.65" />
          <path d="M8.8 14.6C9.6 15.8 10.7 16.3 12 16.3C13.3 16.3 14.4 15.8 15.2 14.6" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1.65" strokeLinecap="round" />
        </>
      )}
      {level === 4 && (
        <>
          <path d="M7.3 10.4C7.9 9.5 9.1 9.5 9.7 10.4" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.65" strokeLinecap="round" />
          <path d="M14.3 10.4C14.9 9.5 16.1 9.5 16.7 10.4" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.65" strokeLinecap="round" />
          <path d="M8.3 14.1H15.7C15.5 16 14 17.2 12 17.2C10 17.2 8.5 16 8.3 14.1Z" fill="currentColor" fillOpacity="0.55" />
        </>
      )}
      {level === 5 && (
        <>
          <path d="M8.6 11.3L6.9 9.6C6.4 9.1 6.5 8.3 7.1 7.9C7.6 7.6 8.2 7.8 8.6 8.3C9 7.8 9.6 7.6 10.1 7.9C10.7 8.3 10.8 9.1 10.3 9.6L8.6 11.3Z" fill="currentColor" fillOpacity="0.68" />
          <path d="M15.4 11.3L13.7 9.6C13.2 9.1 13.3 8.3 13.9 7.9C14.4 7.6 15 7.8 15.4 8.3C15.8 7.8 16.4 7.6 16.9 7.9C17.5 8.3 17.6 9.1 17.1 9.6L15.4 11.3Z" fill="currentColor" fillOpacity="0.68" />
          <path d="M8.3 14.1H15.7C15.5 16 14 17.2 12 17.2C10 17.2 8.5 16 8.3 14.1Z" fill="currentColor" fillOpacity="0.55" />
        </>
      )}
    </svg>
  );
}

export default function KagemiRatingWidget({
  mediaType,
  mediaId,
  title,
  poster,
  externalScore,
  className,
  onRated,
}: KagemiRatingWidgetProps) {
  const { user } = useAuth();
  const [hoverLevel, setHoverLevel] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<MediaRatingSummary>(() =>
    buildEmptySummary(mediaType, mediaId, externalScore)
  );

  useEffect(() => {
    let active = true;
    fetchMediaRatingSummary(mediaType, mediaId, externalScore).then((res) => {
      if (active) setSummary(res);
    });
    return () => {
      active = false;
    };
  }, [mediaType, mediaId, externalScore, user?.id]);

  // Convert 1-10 engine scale cleanly to 1-5 cute rating scale
  const userLevel5 = summary.userScore
    ? Math.max(1, Math.min(5, Math.round(summary.userScore / 2)))
    : null;
  const avgOutOf5 = summary.displayScore > 0 ? summary.displayScore / 2 : 0;

  const handleSelectLevel = async (level: 1 | 2 | 3 | 4 | 5) => {
    playTapSound();
    if (!user) {
      window.dispatchEvent(
        new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } })
      );
      return;
    }

    const prevSummary = summary;
    const prevUser10 = prevSummary.userScore;

    // Clicking the already selected mood clears the rating
    if (userLevel5 === level) {
      const nextCount = Math.max(0, prevSummary.voteCount - 1);
      const prevTotal = prevSummary.avgScore * prevSummary.voteCount;
      const nextAvg =
        nextCount > 0 ? Number(((prevTotal - (prevUser10 || 0)) / nextCount).toFixed(2)) : 0;
      const resolved = resolveDisplayScore(nextAvg, nextCount, externalScore);

      const optimistic: MediaRatingSummary = {
        ...prevSummary,
        voteCount: nextCount,
        avgScore: nextAvg,
        bayesianScore: resolved.score,
        displayScore: resolved.score,
        userScore: null,
        source: resolved.source,
      };
      setSummary(optimistic);
      setSaving(true);
      const res = await removeMediaRating({ userId: user.id, mediaType, mediaId });
      setSaving(false);
      if (!res.ok) {
        setSummary(prevSummary);
        toast.error(res.error || 'Could not remove rating');
        return;
      }
      toast.success('Rating cleared');
      onRated?.(null, optimistic);
      return;
    }

    const score10 = level * 2;
    const nextCount = prevUser10 ? prevSummary.voteCount : prevSummary.voteCount + 1;
    const prevTotal = prevSummary.avgScore * prevSummary.voteCount;
    const nextAvg =
      nextCount > 0
        ? Number(((prevTotal - (prevUser10 || 0) + score10) / nextCount).toFixed(2))
        : 0;
    const resolved = resolveDisplayScore(nextAvg, nextCount, externalScore);

    const optimistic: MediaRatingSummary = {
      ...prevSummary,
      voteCount: nextCount,
      avgScore: nextAvg,
      bayesianScore: resolved.score,
      displayScore: resolved.score,
      userScore: score10,
      source: resolved.source,
    };

    setSummary(optimistic);
    setSaving(true);
    const res = await submitMediaRating({
      userId: user.id,
      mediaType,
      mediaId,
      score: score10,
      title,
      poster,
    });
    setSaving(false);

    if (!res.ok) {
      setSummary(prevSummary);
      toast.error(res.error || 'Could not save rating');
      return;
    }

    toast.success(`Rated ${level}/5 · ${RATING_LEVELS[level - 1].label}`);
    onRated?.(level, optimistic);
  };

  const activeVisualLevel = hoverLevel ?? userLevel5;
  const activeMeta = activeVisualLevel ? RATING_LEVELS[activeVisualLevel - 1] : null;
  const avgPct = avgOutOf5 > 0 ? Math.round((avgOutOf5 / 5) * 100) : 0;

  return (
    <div
      className={cn(
        'inline-flex flex-wrap items-center gap-3 font-sans',
        className
      )}
    >
      {/* 5 Inline Cute Puffed Rating Icons (Container-less) */}
      <div
        className="flex items-center gap-1.5"
        onMouseLeave={() => setHoverLevel(null)}
        role="radiogroup"
        aria-label="Rate out of 5"
      >
        {RATING_LEVELS.map(({ level, label, accent }) => {
          const isSelected = userLevel5 === level;
          const isHovered = hoverLevel === level;
          const isLit = isSelected || isHovered;
          return (
            <motion.button
              key={level}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`${level} out of 5 - ${label}`}
              title={`${level}/5 · ${label}`}
              disabled={saving}
              whileHover={{ scale: 1.18, y: -2 }}
              whileTap={{ scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              onMouseEnter={() => setHoverLevel(level)}
              onClick={() => handleSelectLevel(level)}
              className="flex h-8 w-8 items-center justify-center rounded-full outline-none cursor-pointer disabled:opacity-50"
              style={{
                color: isLit ? accent : 'rgba(255,255,255,0.68)',
              }}
            >
              <CuteRatingGlyph level={level} active={isLit} size={27} />
            </motion.button>
          );
        })}
      </div>

      {/* Live Average / Percentage / Vote Count / Your Rating Readout */}
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] leading-none">
        {activeMeta && (
          <span
            className="font-semibold tabular-nums"
            style={{ color: activeMeta.accent }}
          >
            {activeVisualLevel}/5 · {activeMeta.label}
          </span>
        )}

        {avgOutOf5 > 0 ? (
          <span className="inline-flex items-baseline gap-1.5 text-white/75 tabular-nums">
            {activeMeta && <span className="text-white/25">·</span>}
            <span className="font-semibold text-white/90">{avgOutOf5.toFixed(1)}/5</span>
            <span className="font-medium text-white/55">({avgPct}%)</span>
            {summary.voteCount > 0 && (
              <span className="text-[12px] text-white/42">
                · {summary.voteCount} {summary.voteCount === 1 ? 'rating' : 'ratings'}
              </span>
            )}
          </span>
        ) : !activeMeta ? (
          <span className="font-medium text-white/45">No ratings yet</span>
        ) : null}
      </div>
    </div>
  );
}
