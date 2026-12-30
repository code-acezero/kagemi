'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import LibraryPickerModal from '@/components/Explore/LibraryPickerModal';
import type { ScoredCandidate } from '@/lib/homeAlgorithm';
import {
  isExploreSaved,
  recordExploreInteraction,
  subscribeExploreState,
} from '@/lib/exploreTaste';
import {
  applyMonetToElement,
  buildMonetPalette,
  extractMonetSeed,
  fallbackSeedFromString,
} from '@/lib/monetTheme';
import { playGummyTap } from '@/lib/audioManager';

const SLIDE_DURATION_MS = 8500;

export function shortenHeroTitle(raw: string, maxChars = 42): string {
  const cleaned = (raw || '')
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?|Dual\s*Audio)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxChars) return cleaned;

  // Prefer trimming after a natural subtitle separator (:, -, –, —) if the main title is crisp
  const colonSplit = cleaned.split(/\s*[:\-–—]\s*/)[0]?.trim();
  if (colonSplit && colonSplit.length >= 10 && colonSplit.length <= maxChars) {
    return colonSplit;
  }

  // Otherwise break cleanly at word boundary with ellipsis
  const sliced = cleaned.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > maxChars * 0.5 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.replace(/[,;:\s]+$/, '')}…`;
}

export default function StandardHeroSlider({
  items,
  actionLabel,
  align = 'left',
  compactHeight = false,
}: {
  items: ScoredCandidate[];
  actionLabel?: string;
  align?: 'left' | 'center';
  compactHeight?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);
  const [saved, setSaved] = useState(false);
  const heroRef = React.useRef<HTMLElement | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const dragStartX = useRef<number | null>(null);

  const safe = useMemo(
    () => items.filter((s) => s?.item && (s.item.backdrop || s.item.poster)),
    [items]
  );

  const len = safe.length;
  const activeIdx = len > 0 ? index % len : 0;
  const current = safe[activeIdx]?.item;

  const go = useCallback(
    (targetIdx: number, dir?: number) => {
      if (safe.length < 2) return;
      const wrapped = ((targetIdx % safe.length) + safe.length) % safe.length;
      setDirection(dir ?? (targetIdx > index ? 1 : -1));
      setIndex(wrapped);
    },
    [index, safe.length]
  );

  useEffect(() => {
    setIndex(0);
  }, [safe.length, items[0]?.item?.key]);

  useEffect(() => {
    if (!current) return;
    setSaved(isExploreSaved(current.key));
    const unsub = subscribeExploreState(() => setSaved(isExploreSaved(current.key)));

    let cancelled = false;
    const src = current.backdrop || current.poster;
    extractMonetSeed(src, current.id, current.title)
      .then((seed) => {
        if (!cancelled) applyMonetToElement(heroRef.current, buildMonetPalette(seed));
      })
      .catch(() => {
        if (!cancelled) {
          applyMonetToElement(heroRef.current, buildMonetPalette(fallbackSeedFromString(current.title)));
        }
      });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [current]);

  useEffect(() => {
    if (safe.length < 2 || paused) return;
    const t = setTimeout(() => go(index + 1, 1), SLIDE_DURATION_MS);
    return () => clearTimeout(t);
  }, [go, index, paused, safe.length]);

  useEffect(() => {
    if (safe.length < 2) return;
    const next = safe[(activeIdx + 1) % len]?.item;
    const url = next?.backdrop || next?.poster;
    if (url) {
      const pre = new Image();
      pre.decoding = 'async';
      pre.src = url;
    }
  }, [activeIdx, len, safe]);

  if (!current) return null;

  const isReader = current.realm === 'manga';
  const titleText = shortenHeroTitle(current.title, 40);
  const fullCleanTitle = current.title.replace(/\s+/g, ' ').trim();

  const metaParts: string[] = [];
  if (current.format) metaParts.push(current.format.replace(/_/g, ' '));
  if (current.year) metaParts.push(String(current.year));
  if (current.score && current.score > 0) metaParts.push(current.score.toFixed(1));
  if (current.ageRating) metaParts.push(current.ageRating);

  return (
    <section
      ref={heroRef}
      aria-label="Featured spotlight"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement)?.closest('button, a')) return;
        dragStartX.current = e.clientX;
      }}
      onPointerUp={(e) => {
        if (dragStartX.current === null) return;
        const dx = e.clientX - dragStartX.current;
        dragStartX.current = null;
        if (Math.abs(dx) > 52) {
          playGummyTap();
          go(dx < 0 ? index + 1 : index - 1, dx < 0 ? 1 : -1);
        }
      }}
      className={
        compactHeight
          ? 'relative min-h-[280px] w-full overflow-hidden rounded-[30px] bg-[#121216] select-none sm:min-h-[340px] sm:rounded-[34px] lg:min-h-[390px]'
          : 'relative min-h-[290px] w-full overflow-hidden rounded-[32px] bg-[#121216] select-none sm:min-h-[360px] sm:rounded-[38px] lg:min-h-[410px]'
      }
    >
      <style>{`
        @keyframes stdHeroProgress {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>

      {/* Clean Cross-Slide Backdrop */}
      <AnimatePresence initial={false} custom={direction} mode="sync">
        <motion.div
          key={current.key}
          custom={direction}
          variants={{
            enter: (d: number) => ({ opacity: 0, x: d > 0 ? 24 : -24 }),
            center: { opacity: 1, x: 0 },
            exit: (d: number) => ({ opacity: 0, x: d > 0 ? -24 : 24 }),
          }}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute inset-0"
        >
          <img
            src={current.backdrop || current.poster}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="h-full w-full object-cover object-[center_22%] opacity-80"
          />
        </motion.div>
      </AnimatePresence>

      {/* Calm Monochrome Feathered Scrims */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            align === 'center'
              ? 'radial-gradient(ellipse 75% 88% at 50% 44%, rgba(9,9,11,0.34) 0%, rgba(9,9,11,0.7) 72%, rgba(9,9,11,0.92) 100%)'
              : 'linear-gradient(90deg, rgba(9,9,11,0.94) 0%, rgba(9,9,11,0.68) 40%, rgba(9,9,11,0.16) 72%, rgba(9,9,11,0.06) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(9,9,11,0.08) 38%, rgba(9,9,11,0.92) 100%)',
        }}
      />

      <div
        className={
          compactHeight
            ? 'relative z-10 flex min-h-[280px] flex-col justify-end px-5 pb-6 pt-8 sm:min-h-[340px] sm:px-7 sm:pb-7 lg:min-h-[390px] lg:px-9 lg:pb-8'
            : 'relative z-10 flex min-h-[290px] flex-col justify-end px-5 pb-6 pt-8 sm:min-h-[360px] sm:px-7 sm:pb-8 lg:min-h-[410px] lg:px-9 lg:pb-9'
        }
      >
        <div
          className={
            align === 'center'
              ? 'flex flex-col items-center gap-4 text-center'
              : 'flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between'
          }
        >
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={current.key}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className={
                align === 'center'
                  ? 'mx-auto flex max-w-xl flex-col items-center space-y-1.5 text-center'
                  : 'max-w-lg space-y-2.5'
              }
            >
              {metaParts.length > 0 && (
                <p
                  className={
                    compactHeight
                      ? 'text-[12px] font-medium tracking-tight text-zinc-300/85'
                      : 'text-[13px] font-medium tracking-tight text-zinc-300/90'
                  }
                >
                  {metaParts.join(' · ')}
                </p>
              )}

              <h1
                title={fullCleanTitle}
                className={
                  compactHeight
                    ? 'pb-0.5 text-[24px] font-semibold leading-[1.1] tracking-tight text-white sm:text-[30px] lg:text-[36px]'
                    : 'pb-0.5 text-[28px] font-semibold leading-[1.12] tracking-tight text-white sm:text-[40px] lg:text-[44px]'
                }
              >
                {titleText}
              </h1>

              {current.overview && (
                <p
                  className={
                    compactHeight
                      ? 'line-clamp-1 max-w-md text-[13px] leading-[1.45] text-zinc-300/80 sm:text-[13.5px]'
                      : align === 'center'
                        ? 'line-clamp-2 max-w-lg text-[13.5px] leading-[1.5] text-zinc-300/85 sm:text-[14.5px]'
                        : 'line-clamp-2 max-w-md text-[14px] leading-[1.55] text-zinc-300/85 sm:text-[15px]'
                  }
                >
                  {current.overview}
                </p>
              )}

              <div
                className={
                  compactHeight
                    ? 'flex items-center justify-center gap-2 pt-1'
                    : align === 'center'
                      ? 'flex items-center justify-center gap-2.5 pt-1.5'
                      : 'flex items-center gap-2.5 pt-2'
                }
              >
                <Link
                  href={current.href}
                  onClick={() => {
                    playGummyTap();
                    recordExploreInteraction(current);
                  }}
                  className="exp-press exp-accent-pill inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14.5px] font-semibold"
                >
                  <KagemiIcon
                    name={isReader ? 'manga' : 'play'}
                    size={16}
                    active
                    cutoutColor="var(--exp-cream)"
                  />
                  <span>{actionLabel || (isReader ? 'Read' : 'Watch')}</span>
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    setPickerOpen(true);
                  }}
                  aria-label={saved ? 'Manage list' : 'Add to library'}
                  title={saved ? 'In library' : 'Add to library'}
                  className="exp-press flex h-11 w-11 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: saved ? 'var(--exp-cream)' : 'rgba(255,255,255,0.14)',
                    color: saved ? 'var(--exp-cream-ink)' : '#ffffff',
                  }}
                >
                  <KagemiIcon
                    name={saved ? 'check' : 'plus'}
                    size={18}
                    strokeWidth={saved ? 3.2 : 2.8}
                  />
                </button>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Unified Arrows flanking Progress Dots: <  • • ━ • •  > */}
          {len > 1 && (
            <div
              className={
                align === 'center'
                  ? 'flex items-center justify-center gap-2.5 pt-1'
                  : 'flex items-center gap-2.5 self-start sm:self-end'
              }
            >
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  go(index - 1, -1);
                }}
                aria-label="Previous"
                className="exp-arrow-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              >
                <KagemiIcon name="chevron-left" size={15} />
              </button>

              <div className="flex items-center gap-1.5">
                {safe.map((entry, idx) => {
                  const active = idx === activeIdx;
                  return (
                    <button
                      key={entry.item.key}
                      type="button"
                      onClick={() => {
                        playGummyTap();
                        go(idx);
                      }}
                      aria-label={`Slide ${idx + 1}`}
                      className="relative h-1.5 overflow-hidden rounded-full bg-white/25 transition-all duration-300"
                      style={{ width: active ? 32 : 8 }}
                    >
                      {active && (
                        <span
                          key={`std-prog-${current.key}`}
                          className="absolute inset-0 origin-left rounded-full"
                          style={{
                            backgroundColor: 'var(--exp-cream)',
                            animation: `stdHeroProgress ${SLIDE_DURATION_MS}ms linear forwards`,
                            animationPlayState: paused ? 'paused' : 'running',
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  go(index + 1, 1);
                }}
                aria-label="Next"
                className="exp-arrow-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              >
                <KagemiIcon name="chevron-right" size={15} />
              </button>
            </div>
          )}
        </div>
      </div>

      {pickerOpen && (
        <LibraryPickerModal
          item={current}
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </section>
  );
}
