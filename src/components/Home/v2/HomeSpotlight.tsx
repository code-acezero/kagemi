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
import { cn } from '@/lib/utils';

const SLIDE_DURATION_MS = 8500;

type HeroLayoutVariant = 'left' | 'center' | 'right';

interface HeroLayoutProfile {
  align: HeroLayoutVariant;
  density: 'spacious' | 'compact';
  showPosterDeck: boolean;
  verticalAnchor: 'center' | 'bottom';
}

// Module-level cache of smart poster-analyzed hero layout profiles (0ms on revisit)
const heroLayoutCache = new Map<string, HeroLayoutProfile>();

function fallbackProfileFromKey(key: string, titleLen = 0): HeroLayoutProfile {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  const r = Math.abs(h) % 3;
  const align: HeroLayoutVariant = r === 1 ? 'center' : r === 2 ? 'right' : 'left';
  const compact = titleLen > 34;
  return {
    align,
    density: compact ? 'compact' : 'spacious',
    showPosterDeck: align !== 'center' && !compact,
    verticalAnchor: 'bottom',
  };
}

/**
 * Analyzes a backdrop/poster image on a tiny 48x24 canvas (via CORS-safe /api/monet)
 * across a 3x2 grid (Left/Center/Right x Top/Bottom) to decide:
 *  - `align`: calmest horizontal zone ('left' | 'center' | 'right')
 *  - `verticalAnchor`: 'bottom' if faces/subjects dominate the top half, else 'center'
 *  - `density`: 'compact' when the image is busy overall or the title is long
 *  - `showPosterDeck`: hides the side 3D poster when the frame is too crowded to fit cleanly
 */
async function detectSmartHeroProfile(
  url: string,
  cacheKey: string,
  titleLen: number
): Promise<HeroLayoutProfile> {
  const hit = heroLayoutCache.get(cacheKey);
  if (hit) return hit;

  if (typeof window === 'undefined' || !url) {
    return fallbackProfileFromKey(cacheKey, titleLen);
  }

  return new Promise<HeroLayoutProfile>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    const finish = (v: HeroLayoutProfile) => {
      heroLayoutCache.set(cacheKey, v);
      resolve(v);
    };

    const timer = setTimeout(() => finish(fallbackProfileFromKey(cacheKey, titleLen)), 2200);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const w = 48;
        const h = 24;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return finish(fallbackProfileFromKey(cacheKey, titleLen));

        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;

        const thirdW = w / 3;
        const halfH = h / 2;
        const energyH = [0, 0, 0]; // left, center, right
        const countH = [0, 0, 0];
        const energyV = [0, 0]; // top, bottom
        const countV = [0, 0];

        const lumAt = (x: number, y: number) => {
          const i = (y * w + x) * 4;
          return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        };

        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = (y * w + x) * 4;
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

            const l = lumAt(x, y);
            const gx = Math.abs(lumAt(x + 1, y) - lumAt(x - 1, y));
            const gy = Math.abs(lumAt(x, y + 1) - lumAt(x, y - 1));
            const edge = gx + gy;
            const weight = edge * 0.72 + sat * 48 + l * 0.08;

            const z = Math.min(2, Math.floor(x / thirdW));
            energyH[z] += weight;
            countH[z] += 1;

            const vy = y < halfH ? 0 : 1;
            energyV[vy] += weight;
            countV[vy] += 1;
          }
        }

        const scoreLeft = energyH[0] / Math.max(1, countH[0]);
        const scoreCenter = energyH[1] / Math.max(1, countH[1]);
        const scoreRight = energyH[2] / Math.max(1, countH[2]);
        const avgEnergy = (scoreLeft + scoreCenter + scoreRight) / 3;

        const scoreTop = energyV[0] / Math.max(1, countV[0]);
        const scoreBottom = energyV[1] / Math.max(1, countV[1]);

        const sideMax = Math.max(scoreLeft, scoreRight, 1);
        const sideDiffRatio = Math.abs(scoreLeft - scoreRight) / sideMax;

        // Choose calmest horizontal zone for copy
        let align: HeroLayoutVariant;
        if (sideDiffRatio < 0.14 || (scoreCenter > scoreLeft * 1.12 && scoreCenter > scoreRight * 1.12)) {
          align = 'center';
        } else if (scoreRight > scoreLeft) {
          align = 'left';
        } else {
          align = 'right';
        }

        // If top half holds stronger subject detail (faces/heads), anchor copy toward lower-third
        const verticalAnchor: 'center' | 'bottom' = scoreTop > scoreBottom * 1.05 ? 'bottom' : 'center';

        // Decide compact vs spacious from global visual clutter + title length
        const isBusyFrame = avgEnergy > 56;
        const isLongTitle = titleLen > 32;
        const hasQuietSide = Math.min(scoreLeft, scoreRight) < 48;
        const density: 'spacious' | 'compact' = isBusyFrame || isLongTitle ? 'compact' : 'spacious';

        // Show 3D poster deck only when layout is asymmetric AND frame/title leave breathing room
        const showPosterDeck = align !== 'center' && hasQuietSide && !isLongTitle;

        return finish({ align, density, showPosterDeck, verticalAnchor });
      } catch {
        return finish(fallbackProfileFromKey(cacheKey, titleLen));
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      finish(fallbackProfileFromKey(cacheKey, titleLen));
    };

    const proxyUrl = url.startsWith('http')
      ? `/api/monet?u=${encodeURIComponent(url)}`
      : url;
    img.src = proxyUrl;
  });
}

const REALM_LABELS: Record<string, string> = {
  anime: 'Anime',
  cinema: 'Cinema',
  drama: 'Drama',
  donghua: 'Donghua',
  manga: 'Manga',
  hindi: 'Hindi Dub',
  shorts: 'Short',
};

function cleanTitle(raw: string, maxChars = 42): string {
  const cleaned = (raw || '')
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?|Dual\s*Audio)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxChars) return cleaned;

  const colonSplit = cleaned.split(/\s*[:\-–—]\s*/)[0]?.trim();
  if (colonSplit && colonSplit.length >= 10 && colonSplit.length <= maxChars) {
    return colonSplit;
  }

  const sliced = cleaned.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > maxChars * 0.5 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.replace(/[,;:\s]+$/, '')}…`;
}

export default function HomeSpotlight({
  items,
}: {
  items: ScoredCandidate[];
}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);
  const [saved, setSaved] = useState(false);
  const heroRef = useRef<HTMLElement | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const dragStartX = useRef<number | null>(null);

  const safe = useMemo(
    () => items.filter((s) => s?.item && (s.item.backdrop || s.item.poster)),
    [items]
  );

  const len = safe.length;
  const activeIdx = len > 0 ? index % len : 0;
  const nextIdx = len > 1 ? (activeIdx + 1) % len : 0;
  const prevIdx = len > 1 ? (activeIdx - 1 + len) % len : 0;

  const current = safe[activeIdx]?.item;
  const nextItem = len > 1 ? safe[nextIdx]?.item : null;

  const [profileMap, setProfileMap] = useState<Record<string, HeroLayoutProfile>>({});

  // Smart poster-driven layout profile (align + density + poster deck + vertical anchor)
  const layoutProfile: HeroLayoutProfile = current
    ? (profileMap[current.key] ??
        heroLayoutCache.get(current.key) ??
        fallbackProfileFromKey(current.key, cleanTitle(current.title).length))
    : { align: 'left', density: 'spacious', showPosterDeck: true, verticalAnchor: 'bottom' };

  const layoutVariant = layoutProfile.align;
  const isCompact = layoutProfile.density === 'compact';

  // Analyze all spotlight slides' visual weight in the background so switching is instant
  useEffect(() => {
    if (!safe.length) return;
    let cancelled = false;

    safe.forEach((entry) => {
      const it = entry.item;
      const key = it.key;
      const src = it.backdrop || it.poster;
      const titleLen = cleanTitle(it.title).length;
      if (!src) return;
      if (heroLayoutCache.has(key)) {
        setProfileMap((prev) => (prev[key] ? prev : { ...prev, [key]: heroLayoutCache.get(key)! }));
        return;
      }
      detectSmartHeroProfile(src, key, titleLen).then((detected) => {
        if (!cancelled) {
          setProfileMap((prev) => (prev[key] === detected ? prev : { ...prev, [key]: detected }));
        }
      });
    });

    return () => {
      cancelled = true;
    };
  }, [safe]);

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
    [safe[nextIdx]?.item, safe[prevIdx]?.item].forEach((it) => {
      if (it?.backdrop) {
        const pre = new Image();
        pre.decoding = 'async';
        pre.src = it.backdrop;
      }
      if (it?.poster) {
        const pre = new Image();
        pre.decoding = 'async';
        pre.src = it.poster;
      }
    });
  }, [nextIdx, prevIdx, safe]);

  useEffect(() => {
    if (safe.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowLeft') go(index - 1, -1);
      else if (e.key === 'ArrowRight') go(index + 1, 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, index, safe.length]);

  if (!current) return null;

  const isReader = current.realm === 'manga';
  const titleText = cleanTitle(current.title);
  const realmLabel = REALM_LABELS[current.realm] || current.realm;

  const metaParts: string[] = [realmLabel];
  if (current.format) metaParts.push(current.format.replace(/_/g, ' '));
  if (current.year) metaParts.push(String(current.year));
  if (current.score && current.score > 0) metaParts.push(current.score.toFixed(1));
  if (current.ageRating) metaParts.push(current.ageRating);

  const secondaryLine: string[] = [];
  if (current.genres?.length) secondaryLine.push(...current.genres.slice(0, 2));
  const epCount = current.totalEpisodes || current.episodeCount;
  if (epCount && epCount > 0) secondaryLine.push(`${epCount} EP`);

  const scrimGradient =
    layoutVariant === 'center'
      ? 'radial-gradient(ellipse 75% 85% at 50% 48%, rgba(9,9,11,0.56) 0%, rgba(9,9,11,0.82) 72%, rgba(9,9,11,0.95) 100%)'
      : layoutVariant === 'right'
        ? 'linear-gradient(270deg, rgba(9,9,11,0.96) 0%, rgba(9,9,11,0.8) 42%, rgba(9,9,11,0.34) 74%, rgba(9,9,11,0.54) 100%)'
        : 'linear-gradient(90deg, rgba(9,9,11,0.96) 0%, rgba(9,9,11,0.8) 42%, rgba(9,9,11,0.34) 74%, rgba(9,9,11,0.54) 100%)';

  const posterDeck = (side: 'left' | 'right') => {
    const isLeftSide = side === 'left';
    return (
      <div
        className={cn(
          'relative hidden shrink-0 lg:block',
          isLeftSide ? 'lg:pl-10 xl:pl-12' : 'lg:pr-10 xl:pr-12'
        )}
        style={{ perspective: '950px' }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-12 rounded-full opacity-75"
          style={{
            background:
              'radial-gradient(circle, var(--kagemi-ambient, rgba(243,230,204,0.16)) 0%, transparent 68%)',
          }}
        />

        {nextItem && (
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              go(index + 1, 1);
            }}
            aria-label={`Next: ${cleanTitle(nextItem.title)}`}
            title={`Next: ${cleanTitle(nextItem.title)}`}
            className={cn(
              'absolute top-1/2 z-0 block aspect-[3/4] w-[186px] overflow-hidden rounded-[28px] bg-[#14141a] opacity-45 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-80 xl:w-[210px]',
              isLeftSide ? 'left-0' : 'right-0'
            )}
            style={{
              transform: isLeftSide
                ? 'translateY(-50%) rotateY(22deg) translateZ(-30px)'
                : 'translateY(-50%) rotateY(-22deg) translateZ(-30px)',
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              isolation: 'isolate',
              boxShadow: '0 22px 50px -16px rgba(0, 0, 0, 0.85)',
            }}
          >
            <img
              src={nextItem.poster || nextItem.backdrop}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover object-top"
            />
          </button>
        )}

        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={`${current.key}-${side}`}
            initial={{ opacity: 0, x: direction > 0 ? 28 : -28, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: direction > 0 ? -28 : 28, scale: 0.96 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10"
          >
            <Link
              href={current.href}
              onClick={() => {
                playGummyTap();
                recordExploreInteraction(current);
              }}
              className={cn(
                'block aspect-[3/4] w-[228px] overflow-hidden rounded-[32px] bg-[#14141a] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] xl:w-[258px]',
                isLeftSide
                  ? '[transform:rotateY(14deg)_translateZ(0)] hover:[transform:rotateY(0deg)_translateZ(0)_scale(1.03)]'
                  : '[transform:rotateY(-14deg)_translateZ(0)] hover:[transform:rotateY(0deg)_translateZ(0)_scale(1.03)]'
              )}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                isolation: 'isolate',
                boxShadow: '0 28px 64px -18px rgba(0, 0, 0, 0.88)',
              }}
            >
              <img
                src={current.poster || current.backdrop}
                alt={titleText}
                decoding="async"
                className="h-full w-full object-cover object-top"
              />
            </Link>
          </motion.div>
        </AnimatePresence>
      </div>
    );
  };

  const textBlock = (
    <AnimatePresence mode="wait" custom={direction}>
      <motion.div
        key={`${current.key}-${layoutVariant}`}
        initial="hidden"
        animate="visible"
        exit="exit"
        variants={{
          hidden: {},
          visible: { transition: { staggerChildren: 0.048 } },
          exit: { transition: { duration: 0.13 } },
        }}
        className={cn(
          'flex flex-col space-y-2',
          layoutVariant === 'center'
            ? 'mx-auto max-w-xl items-center text-center'
            : layoutVariant === 'right'
              ? 'ml-auto max-w-xl items-end text-right'
              : 'max-w-xl items-start text-left'
        )}
      >
        <motion.p
          variants={{
            hidden: { opacity: 0, y: 8 },
            visible: { opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } },
            exit: { opacity: 0, y: -4 },
          }}
          className="text-[13.5px] font-medium tracking-tight text-zinc-300/90"
        >
          {metaParts.join(' · ')}
        </motion.p>

        <div className="overflow-hidden">
          <motion.h1
            variants={{
              hidden: { opacity: 0, y: 24 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] } },
              exit: { opacity: 0, y: -12 },
            }}
            className={cn(
              'pb-1 font-semibold leading-[1.06] tracking-tight text-white',
              isCompact
                ? 'text-[26px] sm:text-[34px] lg:text-[42px]'
                : layoutVariant === 'center'
                  ? 'text-[32px] sm:text-[46px] lg:text-[54px]'
                  : 'text-[30px] sm:text-[42px] lg:text-[50px]'
            )}
          >
            {titleText}
          </motion.h1>
        </div>

        {(secondaryLine.length > 0 || (current.subCount && current.subCount > 0) || (current.dubCount && current.dubCount > 0)) && (
          <motion.div
            variants={{
              hidden: { opacity: 0, y: 8 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } },
              exit: { opacity: 0 },
            }}
            className={cn(
              'flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] font-medium text-zinc-400',
              layoutVariant === 'center'
                ? 'justify-center'
                : layoutVariant === 'right'
                  ? 'justify-end'
                  : 'justify-start'
            )}
          >
            {secondaryLine.length > 0 && <span>{secondaryLine.join(' · ')}</span>}
            {current.subCount && current.subCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-zinc-300">
                <KagemiIcon name="cc" size={14} strokeWidth={2.1} />
                <span>{current.subCount}</span>
              </span>
            ) : null}
            {current.dubCount && current.dubCount > 0 ? (
              <span
                className={cn(
                  'inline-flex items-center',
                  current.isHindi ? 'gap-0.5 text-orange-400' : 'gap-1'
                )}
                style={current.isHindi ? undefined : { color: 'var(--exp-cream)' }}
              >
                {current.isHindi && <span className="font-bold leading-none">H</span>}
                <KagemiIcon name="mic" size={13} strokeWidth={2.2} />
                <span>{current.dubCount}</span>
              </span>
            ) : null}
          </motion.div>
        )}

        {current.overview && (
          <motion.p
            variants={{
              hidden: { opacity: 0, y: 12 },
              visible: { opacity: 1, y: 0, transition: { duration: 0.36, ease: [0.22, 1, 0.36, 1] } },
              exit: { opacity: 0, y: -6 },
            }}
            className={cn(
              'max-w-lg text-[14px] leading-[1.52] text-zinc-300/85',
              isCompact ? 'line-clamp-2 sm:text-[14.5px]' : 'line-clamp-2 sm:text-[15px]'
            )}
          >
            {current.overview}
          </motion.p>
        )}

        <motion.div
          variants={{
            hidden: { opacity: 0, y: 10 },
            visible: { opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] } },
            exit: { opacity: 0 },
          }}
          className={cn(
            'flex flex-wrap items-center gap-2.5 pt-1.5',
            layoutVariant === 'center'
              ? 'justify-center'
              : layoutVariant === 'right'
                ? 'justify-end'
                : 'justify-start'
          )}
        >
          <Link
            href={current.href}
            onClick={() => {
              playGummyTap();
              recordExploreInteraction(current);
            }}
            className="exp-press exp-accent-pill inline-flex h-10 items-center gap-2 rounded-full px-6 text-[14px] font-semibold sm:h-11 sm:text-[14.5px]"
          >
            <KagemiIcon
              name={isReader ? 'manga' : 'play'}
              size={16}
              active
              cutoutColor="var(--exp-cream)"
            />
            <span>{isReader ? 'Read now' : 'Watch now'}</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setPickerOpen(true);
            }}
            aria-label={saved ? 'Manage list' : 'Add to list'}
            title={saved ? 'Manage list' : 'Add to list'}
            className="exp-press inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13.5px] font-medium transition-colors sm:h-11 sm:text-[14px]"
            style={{
              backgroundColor: saved
                ? 'var(--exp-cream)'
                : 'rgba(255, 255, 255, 0.14)',
              color: saved ? 'var(--exp-cream-ink)' : '#ffffff',
            }}
          >
            <KagemiIcon
              name={saved ? 'check' : 'plus'}
              size={17}
              strokeWidth={saved ? 3 : 2.7}
            />
            <span>{saved ? 'In list' : 'My list'}</span>
          </button>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );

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
      className="group/hero relative min-h-[380px] w-full overflow-hidden rounded-[34px] bg-[#0d0d11] select-none sm:min-h-[446px] sm:rounded-[40px] lg:min-h-[504px] xl:min-h-[540px]"
    >
      <style>{`
        @keyframes heroProgressFill {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>

      {/* Atmospheric Full-Bleed Backdrop */}
      <AnimatePresence initial={false} custom={direction} mode="sync">
        <motion.div
          key={current.key}
          custom={direction}
          variants={{
            enter: (d: number) => ({ opacity: 0, x: d > 0 ? 32 : -32 }),
            center: { opacity: 1, x: 0 },
            exit: (d: number) => ({ opacity: 0, x: d > 0 ? -32 : 32 }),
          }}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.54, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute inset-0"
        >
          <img
            src={current.backdrop || current.poster}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="h-full w-full object-cover object-[center_20%] opacity-65"
          />
        </motion.div>
      </AnimatePresence>

      {/* Dynamic Layout-Matched Dual Scrims */}
      <div
        className="pointer-events-none absolute inset-0 transition-[background] duration-500"
        style={{ background: scrimGradient }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(9,9,11,0.22) 0%, rgba(9,9,11,0.08) 38%, rgba(9,9,11,0.78) 80%, rgba(9,9,11,0.97) 100%)',
        }}
      />

      {/* Main Stage (dynamically switches between Left, Center, and Right compositions) */}
      <div className="relative z-10 flex min-h-[380px] flex-col justify-between px-6 pb-6 pt-10 sm:min-h-[446px] sm:px-10 sm:pb-7 lg:min-h-[504px] lg:px-14 lg:pb-7 xl:min-h-[540px]">
        <div
          className={cn(
            'flex flex-1 gap-10 lg:gap-16',
            layoutProfile.verticalAnchor === 'bottom' ? 'items-end pb-2' : 'items-center',
            layoutVariant === 'center' ? 'justify-center' : 'justify-between'
          )}
        >
          {layoutVariant === 'right' && layoutProfile.showPosterDeck && posterDeck('left')}
          {textBlock}
          {layoutVariant === 'left' && layoutProfile.showPosterDeck && posterDeck('right')}
        </div>

        {/* Bottom Always-Visible Arrows + Centered Dot Progress Bar + Next Title Cue */}
        {len > 1 && (
          <div className="relative z-20 grid grid-cols-1 items-center gap-4 pt-6 lg:grid-cols-[1fr_auto_1fr]">
            {(() => {
              const prevItem = safe[(activeIdx - 1 + len) % len]?.item;
              return prevItem ? (
                <div className="hidden justify-start lg:flex">
                  <button
                    type="button"
                    onClick={() => {
                      playGummyTap();
                      go(index - 1, -1);
                    }}
                    className="inline-flex max-w-[220px] items-center gap-1.5 truncate text-[12.5px] font-medium text-zinc-400 transition-colors hover:text-[color:var(--exp-cream)] cursor-pointer"
                  >
                    <KagemiIcon name="chevron-left" size={13} className="shrink-0" />
                    <span className="truncate">{cleanTitle(prevItem.title)}</span>
                  </button>
                </div>
              ) : (
                <div className="hidden lg:block" />
              );
            })()}

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  go(index - 1, -1);
                }}
                aria-label="Previous slide"
                className="exp-arrow-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              >
                <KagemiIcon name="chevron-left" size={16} strokeWidth={2.6} />
              </button>

              <div className="flex items-center gap-2">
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
                      aria-label={`Slide ${idx + 1}: ${cleanTitle(entry.item.title)}`}
                      className="relative h-2 overflow-hidden rounded-full bg-white/30 transition-all duration-300 hover:bg-white/55"
                      style={{ width: active ? 42 : 10 }}
                    >
                      {active && (
                        <span
                          key={`prog-${current.key}`}
                          className="absolute inset-0 origin-left rounded-full"
                          style={{
                            backgroundColor: 'var(--exp-cream)',
                            animation: `heroProgressFill ${SLIDE_DURATION_MS}ms linear forwards`,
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
                aria-label="Next slide"
                className="exp-arrow-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              >
                <KagemiIcon name="chevron-right" size={16} strokeWidth={2.6} />
              </button>
            </div>

            {nextItem ? (
              <div className="hidden justify-end lg:flex">
                <button
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    go(index + 1, 1);
                  }}
                  className="inline-flex max-w-[220px] items-center gap-1.5 truncate text-[12.5px] font-medium text-zinc-400 transition-colors hover:text-[color:var(--exp-cream)]"
                >
                  <span className="truncate">{cleanTitle(nextItem.title)}</span>
                  <KagemiIcon name="chevron-right" size={13} className="shrink-0" />
                </button>
              </div>
            ) : (
              {(() => {
              const prevItem = safe[(activeIdx - 1 + len) % len]?.item;
              return prevItem ? (
                <div className="hidden justify-start lg:flex">
                  <button
                    type="button"
                    onClick={() => {
                      playGummyTap();
                      go(index - 1, -1);
                    }}
                    className="inline-flex max-w-[220px] items-center gap-1.5 truncate text-[12.5px] font-medium text-zinc-400 transition-colors hover:text-[color:var(--exp-cream)] cursor-pointer"
                  >
                    <KagemiIcon name="chevron-left" size={13} className="shrink-0" />
                    <span className="truncate">{cleanTitle(prevItem.title)}</span>
                  </button>
                </div>
              ) : (
                <div className="hidden lg:block" />
              );
            })()}
            )}
          </div>
        )}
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
