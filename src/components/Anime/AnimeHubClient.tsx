'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ExploreCard from '@/components/Explore/ExploreCard';
import LibraryPickerModal from '@/components/Explore/LibraryPickerModal';
import HomeContinueRow from '@/components/Home/v2/HomeContinueRow';
import Footer from '@/components/Anime/Footer';
import { ExploreItem, ExploreResponse } from '@/lib/exploreEngine';
import {
  isExploreSaved,
  recordExploreInteraction,
  subscribeExploreState,
} from '@/lib/exploreTaste';
import { playGummyTap } from '@/lib/audioManager';
import {
  applyMonetToElement,
  buildMonetPalette,
  extractMonetSeed,
  fallbackSeedFromString,
  resetGlobalMonet,
} from '@/lib/monetTheme';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

const ANIME_GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Horror',
  'Isekai',
  'Mecha',
  'Music',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Seinen',
  'Shounen',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
];

const ANIME_SORT_OPTIONS: { id: string; label: string; icon: 'flame' | 'star' | 'clock' | 'calendar' | 'sort-az' }[] = [
  { id: 'trending', label: 'Trending', icon: 'flame' },
  { id: 'score', label: 'Top Rated', icon: 'star' },
  { id: 'newest', label: 'Latest', icon: 'clock' },
  { id: 'year', label: 'Release Year', icon: 'calendar' },
  { id: 'title', label: 'Name A–Z', icon: 'sort-az' },
];

function useGridColumns() {
  const [cols, setCols] = useState(5);
  useEffect(() => {
    const calc = () => {
      const w = window.innerWidth;
      if (w >= 1536) return 6;
      if (w >= 1024) return 5;
      if (w >= 768) return 4;
      if (w >= 640) return 3;
      return 2;
    };
    const update = () => setCols(calc());
    update();
    window.addEventListener('resize', update, { passive: true });
    return () => window.removeEventListener('resize', update);
  }, []);
  return cols;
}

function ShelfSkeleton({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="exp-skeleton aspect-[3/4] w-full rounded-[22px] sm:rounded-[26px]"
        />
      ))}
    </div>
  );
}

function GridSkeleton({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="exp-skeleton aspect-[3/4] w-full rounded-[22px] sm:rounded-[26px]"
        />
      ))}
    </div>
  );
}

function SectionPager({
  page,
  hasNext,
  loading,
  onPrev,
  onNext,
  compact = false,
}: {
  page: number;
  hasNext: boolean;
  loading: boolean;
  onPrev: () => void;
  onNext: () => void;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        disabled={page <= 1 || loading}
        onClick={() => {
          playGummyTap();
          onPrev();
        }}
        aria-label="Previous page"
        className={cn(
          'exp-arrow-btn flex items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30',
          compact ? 'h-8 w-8' : 'h-9 w-9'
        )}
      >
        <KagemiIcon name="chevron-left" size={compact ? 14 : 15} />
      </button>

      <span
        className={cn(
          'inline-flex items-center justify-center rounded-full bg-white/[0.04] font-semibold text-zinc-200 tabular-nums',
          compact ? 'h-8 min-w-[32px] px-2.5 text-[12.5px]' : 'h-9 min-w-[38px] px-3 text-[13.5px]'
        )}
      >
        {page}
      </span>

      <button
        type="button"
        disabled={!hasNext || loading}
        onClick={() => {
          playGummyTap();
          onNext();
        }}
        aria-label="Next page"
        className={cn(
          'exp-arrow-btn flex items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30',
          compact ? 'h-8 w-8' : 'h-9 w-9'
        )}
      >
        <KagemiIcon name="chevron-right" size={compact ? 14 : 15} />
      </button>
    </div>
  );
}

function InfiniteAnimeRow({
  title,
  initialItems,
  endpoint,
  href,
}: {
  title: string;
  initialItems: ExploreItem[];
  endpoint: string;
  href?: string;
}) {
  const [items, setItems] = useState<ExploreItem[]>(initialItems);
  const [loadingMore, setLoadingMore] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(1);
  const hasNextRef = useRef(true);
  const loadingRef = useRef(false);

  useEffect(() => {
    if (initialItems.length > 0 && pageRef.current === 1) {
      setItems(initialItems);
    }
  }, [initialItems]);

  const loadMore = useCallback(() => {
    if (loadingRef.current || !hasNextRef.current) return;
    loadingRef.current = true;
    setLoadingMore(true);
    const nextPage = pageRef.current + 1;

    fetch(`${endpoint}&page=${nextPage}`)
      .then((r) => r.json())
      .then((json: ExploreResponse) => {
        const fresh = json.items || [];
        let added = 0;
        setItems((prev) => {
          const seen = new Set(prev.map((x) => x.key));
          const uniq = fresh.filter((x) => !seen.has(x.key));
          added = uniq.length;
          return uniq.length > 0 ? [...prev, ...uniq] : prev;
        });
        pageRef.current = nextPage;
        hasNextRef.current = Boolean(json.hasNextPage) && added > 0;
      })
      .catch(() => {
        hasNextRef.current = false;
      })
      .finally(() => {
        loadingRef.current = false;
        setLoadingMore(false);
      });
  }, [endpoint]);

  const onScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    if (el.scrollWidth - (el.scrollLeft + el.clientWidth) < 420) {
      loadMore();
    }
  };

  const nudge = (dir: number) => {
    playGummyTap();
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 640, behavior: 'smooth' });
    if (dir > 0 && el.scrollWidth - (el.scrollLeft + el.clientWidth) < 900) {
      loadMore();
    }
  };

  if (!items.length) return null;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="pb-0.5 text-[22px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[26px]">
            {title}
          </h2>
          {href && (
            <Link
              href={href}
              onClick={() => playGummyTap()}
              className="text-[13px] font-medium text-zinc-400 transition-colors hover:text-[#f3e6cc]"
            >
              See all
            </Link>
          )}
        </div>

        <div className="hidden items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={() => nudge(-1)}
            aria-label={`Scroll ${title} left`}
            className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
          >
            <KagemiIcon name="chevron-left" size={14} />
          </button>
          <button
            type="button"
            onClick={() => nudge(1)}
            aria-label={`Scroll ${title} right`}
            className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
          >
            <KagemiIcon name="chevron-right" size={14} />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="exp-shelf-scroll -mx-3 flex gap-4 overflow-x-auto px-3 pb-1 sm:-mx-5 sm:gap-5 sm:px-5"
      >
        {items.map((it) => (
          <div key={it.key} className="w-[164px] shrink-0 sm:w-[196px] lg:w-[218px]">
            <ExploreCard item={it} />
          </div>
        ))}

        {loadingMore &&
          Array.from({ length: 3 }).map((_, i) => (
            <div
              key={`sk-${i}`}
              className="exp-skeleton aspect-[3/4] w-[164px] shrink-0 rounded-[22px] sm:w-[196px] sm:rounded-[26px] lg:w-[218px]"
            />
          ))}
      </div>
    </section>
  );
}

function formatDateLabel(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return 'Today';
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getItemsDateRange(items: ExploreItem[]): string | null {
  const stamps = items
    .map((it) => it.updatedAt)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t > 0)
    .sort((a, b) => b - a);
  if (stamps.length === 0) return null;
  const newest = formatDateLabel(stamps[0]);
  const oldest = formatDateLabel(stamps[stamps.length - 1]);
  return newest === oldest ? newest : `${newest} – ${oldest}`;
}

function withLatestEpisode(item: ExploreItem): ExploreItem {
  const latestEp = Math.max(
    Number(item.subCount || 0),
    Number(item.dubCount || 0),
    Number(item.episodeCount || 0)
  );
  if (!latestEp || latestEp <= 0 || !item.href) return item;
  if (/[?&]ep=/.test(item.href)) return item;
  const sep = item.href.includes('?') ? '&' : '?';
  return { ...item, href: `${item.href}${sep}ep=${latestEp}` };
}

function AnimeShelf({
  title,
  initialItems,
  endpoint,
  colCount,
  href,
  showDate = false,
  playLatest = false,
}: {
  title: string;
  initialItems: ExploreItem[];
  endpoint: string;
  colCount: number;
  href?: string;
  showDate?: boolean;
  playLatest?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [direction, setDirection] = useState(1);
  const [items, setItems] = useState<ExploreItem[]>(initialItems);
  const [hasNext, setHasNext] = useState(true);
  const [loading, setLoading] = useState(false);
  const cacheRef = useRef<Map<number, { items: ExploreItem[]; hasNext: boolean }>>(
    new Map([[1, { items: initialItems, hasNext: true }]])
  );
  const sectionRef = useRef<HTMLElement>(null);

  const prefetchPage = useCallback(
    (target: number) => {
      if (target < 2 || cacheRef.current.has(target)) return;
      fetch(`${endpoint}&page=${target}`)
        .then((r) => r.json())
        .then((json: ExploreResponse) => {
          const nextItems = (json.items || []).slice(0, 18);
          const canNext = Boolean(json.hasNextPage) && nextItems.length > 0;
          cacheRef.current.set(target, { items: nextItems, hasNext: canNext });
        })
        .catch(() => {});
    },
    [endpoint]
  );

  useEffect(() => {
    if (page === 1 && initialItems.length > 0) {
      setItems(initialItems);
      cacheRef.current.set(1, { items: initialItems, hasNext: true });
    }
  }, [initialItems, page]);

  const goToPage = (target: number) => {
    if (target < 1 || loading) return;
    setDirection(target > page ? 1 : -1);
    const cached = cacheRef.current.get(target);
    if (cached) {
      setItems(cached.items);
      setHasNext(cached.hasNext);
      setPage(target);
      if (cached.hasNext) prefetchPage(target + 1);
      return;
    }

    setLoading(true);
    fetch(`${endpoint}&page=${target}`)
      .then((r) => r.json())
      .then((json: ExploreResponse) => {
        const nextItems = (json.items || []).slice(0, 18);
        const canNext = Boolean(json.hasNextPage) && nextItems.length > 0;
        cacheRef.current.set(target, { items: nextItems, hasNext: canNext });
        setItems(nextItems);
        setHasNext(canNext);
        setPage(target);
      })
      .catch(() => {
        setHasNext(false);
      })
      .finally(() => setLoading(false));
  };

  if (!items.length && !loading) return null;

  // Show up to 3 complete rows with zero orphan cards
  const capped = items.slice(0, colCount * 3);
  const visible =
    capped.length <= colCount
      ? capped
      : capped.slice(0, capped.length - (capped.length % colCount));

  const dateLabel = showDate ? getItemsDateRange(visible) : null;

  return (
    <section
      ref={sectionRef}
      className="space-y-4 overflow-x-clip"
      onPointerEnter={() => prefetchPage(page + 1)}
    >
      {/* Top Heading + Live Date + See All + Top Page Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="pb-0.5 text-[22px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[26px]">
            {title}
          </h2>
          {dateLabel && (
            <AnimatePresence mode="wait">
              <motion.span
                key={`${page}-${dateLabel}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22, ease: 'easeInOut' }}
                className="text-[13.5px] font-medium text-[#f3e6cc]/85"
              >
                {dateLabel}
              </motion.span>
            </AnimatePresence>
          )}
          {href && (
            <Link
              href={href}
              onClick={() => playGummyTap()}
              className="text-[13px] font-medium text-zinc-400 transition-colors hover:text-[#f3e6cc]"
            >
              See all
            </Link>
          )}
        </div>

        <SectionPager
          page={page}
          hasNext={hasNext}
          loading={loading}
          onPrev={() => goToPage(page - 1)}
          onNext={() => goToPage(page + 1)}
          compact
        />
      </div>

      {/* True Seamless iOS Carousel Slide (old exits while new enters simultaneously — zero cut or snap) */}
      <div className="relative overflow-hidden">
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          {loading ? (
            <motion.div
              key={`sk-${page}`}
              custom={direction}
              initial={{ opacity: 0.4 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: 'easeInOut' }}
              className="w-full"
            >
              <ShelfSkeleton count={colCount * 3} />
            </motion.div>
          ) : (
            <motion.div
              key={`p-${page}`}
              custom={direction}
              variants={{
                enter: (d: number) => ({ x: d > 0 ? '100%' : '-100%', opacity: 0.92 }),
                center: { x: '0%', opacity: 1 },
                exit: (d: number) => ({ x: d > 0 ? '-100%' : '100%', opacity: 0.92 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.46, ease: [0.32, 0.72, 0, 1] }}
              className="grid w-full grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6"
            >
              {visible.map((it) => (
                <ExploreCard key={it.key} item={playLatest ? withLatestEpisode(it) : it} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Page Switcher */}
      <div className="flex justify-center pt-1">
        <SectionPager
          page={page}
          hasNext={hasNext}
          loading={loading}
          onPrev={() => goToPage(page - 1)}
          onNext={() => goToPage(page + 1)}
        />
      </div>
    </section>
  );
}

function AnimeSpotlight({
  items,
  backHref,
  backLabel,
}: {
  items: ExploreItem[];
  backHref?: string;
  backLabel?: string;
}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);
  const [saved, setSaved] = useState(false);
  const heroRef = useRef<HTMLElement | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const dragStartX = useRef<number | null>(null);

  const safe = useMemo(() => items.filter((it) => it && (it.backdrop || it.poster)), [items]);
  const current = safe[index % Math.max(1, safe.length)];

  const go = useCallback(
    (nextIdx: number, dir?: number) => {
      if (safe.length < 2) return;
      const wrapped = ((nextIdx % safe.length) + safe.length) % safe.length;
      setDirection(dir ?? (nextIdx > index ? 1 : -1));
      setIndex(wrapped);
    },
    [index, safe.length]
  );

  useEffect(() => {
    setIndex(0);
  }, [safe.length]);

  useEffect(() => {
    if (!current) return;
    setSaved(isExploreSaved(current.key));
    const unsub = subscribeExploreState(() => setSaved(isExploreSaved(current.key)));
    // Extract live Monet accent palette strictly scoped to this hero slider
    let cancelled = false;
    const src = current.backdrop || current.poster;
    extractMonetSeed(src, current.id, current.title)
      .then((seed) => {
        if (!cancelled) applyMonetToElement(heroRef.current, buildMonetPalette(seed));
      })
      .catch(() => {
        if (!cancelled) applyMonetToElement(heroRef.current, buildMonetPalette(fallbackSeedFromString(current.title)));
      });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [current]);

  useEffect(() => {
    return () => resetGlobalMonet();
  }, []);

  useEffect(() => {
    if (safe.length < 2 || paused) return;
    const t = setTimeout(() => {
      go(index + 1, 1);
    }, 8500);
    return () => clearTimeout(t);
  }, [go, index, paused, safe.length]);

  // Preload next slide backdrop for flash-free transitions
  useEffect(() => {
    if (safe.length < 2) return;
    const next = safe[(index + 1) % safe.length];
    const url = next?.backdrop || next?.poster;
    if (url) {
      const pre = new Image();
      pre.decoding = 'async';
      pre.src = url;
    }
  }, [index, safe]);

  if (!current) return null;

  const metaParts: string[] = [];
  if (current.format) metaParts.push(current.format.replace(/_/g, ' '));
  if (current.year) metaParts.push(String(current.year));
  if (current.score && current.score > 0) metaParts.push(current.score.toFixed(1));
  const cleanTitle = current.title
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?)\)\s*/gi, ' ')
    .trim();

  const handleSave = () => {
    playGummyTap();
    setPickerOpen(true);
  };

  return (
    <section
      ref={heroRef}
      aria-label="Featured anime"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onPointerDown={(e) => {
        dragStartX.current = e.clientX;
      }}
      onPointerUp={(e) => {
        if (dragStartX.current === null) return;
        const dx = e.clientX - dragStartX.current;
        dragStartX.current = null;
        if (Math.abs(dx) > 56) {
          playGummyTap();
          go(dx < 0 ? index + 1 : index - 1, dx < 0 ? 1 : -1);
        }
      }}
      className="relative min-h-[280px] w-full overflow-hidden rounded-[32px] bg-[#121216] select-none sm:min-h-[360px] sm:rounded-[38px] lg:min-h-[410px]"
    >
      {/* Directional parallax cross-slide + gentle Ken Burns drift */}
      <AnimatePresence initial={false} custom={direction} mode="sync">
        <motion.div
          key={current.key}
          custom={direction}
          variants={{
            enter: (d: number) => ({ opacity: 0, x: d > 0 ? '4%' : '-4%', scale: 1.07 }),
            center: { opacity: 1, x: '0%', scale: 1.0 },
            exit: (d: number) => ({ opacity: 0, x: d > 0 ? '-4%' : '4%', scale: 1.02 }),
          }}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{
            opacity: { duration: 0.65, ease: [0.32, 0.72, 0, 1] },
            x: { duration: 0.75, ease: [0.32, 0.72, 0, 1] },
            scale: { duration: 8.6, ease: 'easeOut' },
          }}
          className="pointer-events-none absolute inset-0"
          style={{ willChange: 'transform, opacity' }}
        >
          <img
            src={current.backdrop || current.poster}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover object-center opacity-80"
          />
        </motion.div>
      </AnimatePresence>

      {/* Smooth monochrome feathered scrims — richer artwork breathing on the right */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(9,9,11,0.94) 0%, rgba(9,9,11,0.68) 38%, rgba(9,9,11,0.16) 72%, rgba(9,9,11,0.06) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(9,9,11,0.04) 38%, rgba(9,9,11,0.9) 100%)',
        }}
      />

      <div className="relative z-10 flex min-h-[280px] flex-col justify-between px-5 pb-6 pt-5 sm:min-h-[360px] sm:px-7 sm:pb-8 sm:pt-6 lg:min-h-[410px] lg:px-8 lg:pb-9 lg:pt-7">
        {/* Optional Back Button for sub-hubs (Hindi Dub / Donghua) */}
        <div className="flex items-center">
          {backHref && (
            <Link
              href={backHref}
              onClick={() => playGummyTap()}
              aria-label={backLabel || 'Back to Anime'}
              className="exp-press inline-flex h-9 items-center gap-1.5 rounded-full bg-black/40 pl-2.5 pr-4 text-[13.5px] font-medium text-white backdrop-blur-md transition-colors hover:bg-black/60"
            >
              <KagemiIcon name="chevron-left" size={16} strokeWidth={2.7} />
              <span>{backLabel || 'Anime'}</span>
            </Link>
          )}
        </div>

        <div className="mt-auto flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          {/* Staggered mask-reveal text choreography */}
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={current.key}
              initial="hidden"
              animate="visible"
              exit="exit"
              variants={{
                hidden: {},
                visible: { transition: { staggerChildren: 0.055 } },
                exit: { transition: { duration: 0.16 } },
              }}
              className="max-w-lg space-y-2.5"
            >
              {metaParts.length > 0 && (
                <motion.p
                  variants={{
                    hidden: { opacity: 0, y: 10 },
                    visible: { opacity: 1, y: 0, transition: { duration: 0.36, ease: [0.32, 0.72, 0, 1] } },
                    exit: { opacity: 0, y: -6 },
                  }}
                  className="text-[13px] font-medium tracking-tight text-zinc-300/90"
                >
                  {metaParts.join(' · ')}
                </motion.p>
              )}

              <div className="overflow-hidden">
                <motion.h2
                  variants={{
                    hidden: { opacity: 0, y: 26 },
                    visible: { opacity: 1, y: 0, transition: { duration: 0.44, ease: [0.32, 0.72, 0, 1] } },
                    exit: { opacity: 0, y: -14 },
                  }}
                  className="pb-0.5 text-[30px] font-semibold leading-[1.12] tracking-tight text-white sm:text-[42px] lg:text-[46px]"
                >
                  {cleanTitle}
                </motion.h2>
              </div>

              {current.overview && (
                <motion.p
                  variants={{
                    hidden: { opacity: 0, y: 14 },
                    visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.32, 0.72, 0, 1] } },
                    exit: { opacity: 0, y: -8 },
                  }}
                  className="line-clamp-2 max-w-md text-[14px] leading-[1.55] text-zinc-300/85 sm:text-[15px]"
                >
                  {current.overview}
                </motion.p>
              )}

              <motion.div
                variants={{
                  hidden: { opacity: 0, y: 12, scale: 0.96 },
                  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.36, ease: [0.32, 0.72, 0, 1] } },
                  exit: { opacity: 0, scale: 0.96 },
                }}
                className="flex items-center gap-2.5 pt-2.5"
              >
                <Link
                  href={current.href}
                  onClick={() => {
                    playGummyTap();
                    recordExploreInteraction(current);
                  }}
                  className="exp-press exp-accent-pill inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14.5px] font-semibold"
                >
                  <KagemiIcon name="play" size={16} active cutoutColor="var(--exp-cream)" />
                  <span>Watch</span>
                </Link>

                <button
                  type="button"
                  onClick={handleSave}
                  aria-label={saved ? 'Remove from library' : 'Add to library'}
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
              </motion.div>
            </motion.div>
          </AnimatePresence>

          {safe.length > 1 && (
            <div className="flex items-center gap-3 self-start sm:self-end">
              {/* Live sweeping auto-advance progress pills */}
              <div className="hidden items-center gap-1.5 sm:flex">
                {safe.map((s, idx) => {
                  const active = idx === index % safe.length;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => {
                        playGummyTap();
                        go(idx);
                      }}
                      aria-label={`Slide ${idx + 1}: ${s.title}`}
                      className="relative h-1.5 overflow-hidden rounded-full bg-white/25 transition-all duration-300"
                      style={{ width: active ? 32 : 8 }}
                    >
                      {active && (
                        <motion.span
                          key={`prog-${current.key}-${paused ? 'p' : 'r'}`}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: paused ? undefined : 1 }}
                          transition={{ duration: 8.5, ease: 'linear' }}
                          className="absolute inset-0 origin-left rounded-full"
                          style={{ backgroundColor: 'var(--exp-cream)' }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    go(index - 1, -1);
                  }}
                  aria-label="Previous"
                  className="exp-press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/18"
                >
                  <KagemiIcon name="chevron-left" size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    go(index + 1, 1);
                  }}
                  aria-label="Next"
                  className="exp-press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/18"
                >
                  <KagemiIcon name="chevron-right" size={15} />
                </button>
              </div>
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

export type HubRealm = 'anime' | 'hindi' | 'donghua';

const HUB_CONFIG: Record<
  HubRealm,
  {
    label: string;
    exploreLabel: string;
    spotlightEndpoint: string;
    genres: string[];
  }
> = {
  anime: {
    label: 'Anime',
    exploreLabel: 'Explore more anime',
    spotlightEndpoint: '/api/explore?realm=anime&status=ongoing&sort=trending&page=1',
    genres: ANIME_GENRES,
  },
  hindi: {
    label: 'Hindi Dub',
    exploreLabel: 'Explore more Hindi dubs',
    spotlightEndpoint: '/api/explore?realm=hindi&page=1',
    genres: ['Action', 'Adventure', 'Comedy', 'Crime', 'Drama', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller'],
  },
  donghua: {
    label: 'Donghua',
    exploreLabel: 'Explore more donghua',
    spotlightEndpoint: '/api/explore?realm=donghua&status=ongoing&sort=trending&page=1',
    genres: ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Historical', 'Martial Arts', 'Mecha', 'Mystery', 'Romance', 'Sci-Fi', 'Supernatural'],
  },
};

export default function AnimeHubClient({ realm = 'anime' }: { realm?: HubRealm }) {
  const cfg = HUB_CONFIG[realm];
  const colCount = useGridColumns();
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [browseSort, setBrowseSort] = useState<string>('trending');
  const [genreModalOpen, setGenreModalOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  // Curated shelves
  const [airing, setAiring] = useState<ExploreItem[]>([]);
  const [topRated, setTopRated] = useState<ExploreItem[]>([]);
  const [movies, setMovies] = useState<ExploreItem[]>([]);
  const [hindi, setHindi] = useState<ExploreItem[]>([]);
  const [donghua, setDonghua] = useState<ExploreItem[]>([]);
  const [shelvesLoading, setShelvesLoading] = useState(true);

  // Infinite browse grid
  const [gridItems, setGridItems] = useState<ExploreItem[]>([]);
  const [gridLoading, setGridLoading] = useState(true);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    setMounted(true);
    const onScroll = () => setShowTopBtn(window.scrollY > 280);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      mountedRef.current = false;
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // Parallel load of curated shelves tailored to the active realm
  useEffect(() => {
    let active = true;
    setShelvesLoading(true);

    if (realm === 'hindi') {
      Promise.allSettled([
        fetch('/api/explore?realm=hindi&page=1').then((r) => r.json()),
        fetch('/api/explore?realm=hindi&sort=score&page=1').then((r) => r.json()),
      ])
        .then(([mainRes, topRes]) => {
          if (!active) return;
          if (mainRes.status === 'fulfilled') setHindi((mainRes.value?.items || []).slice(0, 18));
          if (topRes.status === 'fulfilled') setTopRated((topRes.value?.items || []).slice(0, 18));
        })
        .finally(() => {
          if (active) setShelvesLoading(false);
        });
      return () => {
        active = false;
      };
    }

    if (realm === 'donghua') {
      Promise.allSettled([
        fetch('/api/anime/recent-updates?realm=donghua&page=1&perPage=18').then((r) => r.json()),
        fetch('/api/explore?realm=donghua&sort=score&page=1').then((r) => r.json()),
      ])
        .then(([airRes, topRes]) => {
          if (!active) return;
          if (airRes.status === 'fulfilled') setDonghua((airRes.value?.items || []).slice(0, 18));
          if (topRes.status === 'fulfilled') setTopRated((topRes.value?.items || []).slice(0, 18));
        })
        .finally(() => {
          if (active) setShelvesLoading(false);
        });
      return () => {
        active = false;
      };
    }

    Promise.allSettled([
      fetch('/api/anime/recent-updates?realm=all&page=1&perPage=18').then((r) => r.json()),
      fetch('/api/explore?realm=anime&sort=score&page=1').then((r) => r.json()),
      fetch('/api/explore?realm=anime&format=MOVIE&sort=trending&page=1').then((r) => r.json()),
      fetch('/api/explore?realm=hindi&sort=newest&page=1').then((r) => r.json()),
      fetch('/api/explore?realm=donghua&sort=newest&page=1').then((r) => r.json()),
    ])
      .then(([airRes, topRes, movRes, hinRes, dongRes]) => {
        if (!active) return;
        const unifiedRecent: ExploreItem[] =
          airRes.status === 'fulfilled' ? (airRes.value?.items || []) : [];
        const rawHindi: ExploreItem[] =
          hinRes.status === 'fulfilled' ? (hinRes.value?.items || []) : [];
        const rawDonghua: ExploreItem[] =
          dongRes.status === 'fulfilled' ? (dongRes.value?.items || []) : [];

        setAiring(unifiedRecent.slice(0, 18));
        if (topRes.status === 'fulfilled') setTopRated((topRes.value?.items || []).slice(0, 18));
        if (movRes.status === 'fulfilled') setMovies((movRes.value?.items || []).slice(0, 18));
        setHindi(rawHindi.slice(0, 18));
        setDonghua(rawDonghua.slice(0, 18));
      })
      .finally(() => {
        if (active) setShelvesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [realm]);

  // Close sort dropdown on outside click
  useEffect(() => {
    if (!sortMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSortMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [sortMenuOpen]);

  // Limited Browse All fetcher (caps cleanly at 4 complete rows, no infinite scroll)
  const fetchGridPage = useCallback(() => {
    setGridLoading(true);
    const qs = new URLSearchParams({
      realm,
      sort: browseSort,
      page: '1',
    });
    if (selectedGenres.length > 0) qs.set('genres', selectedGenres.join(','));

    fetch(`/api/explore?${qs.toString()}`)
      .then((r) => r.json())
      .then((json: ExploreResponse) => {
        if (!mountedRef.current) return;
        setGridItems(json.items || []);
      })
      .catch(() => {
        if (mountedRef.current) setGridItems([]);
      })
      .finally(() => {
        if (mountedRef.current) setGridLoading(false);
      });
  }, [browseSort, realm, selectedGenres]);

  useEffect(() => {
    fetchGridPage();
  }, [fetchGridPage]);

  const spotlightItems = useMemo(() => {
    const source = realm === 'hindi' ? hindi : realm === 'donghua' ? donghua : airing;
    const withBackdrop = source.filter((it) => it.backdrop && it.overview);
    if (withBackdrop.length > 0) return withBackdrop.slice(0, 5);
    return source.filter((it) => it.backdrop || it.poster).slice(0, 5);
  }, [airing, donghua, hindi, realm]);

  const visibleGridItems = useMemo(() => {
    const capped = gridItems.slice(0, colCount * 4);
    if (capped.length <= colCount) return capped;
    const rem = capped.length % colCount;
    return rem === 0 ? capped : capped.slice(0, capped.length - rem);
  }, [gridItems, colCount]);

  const exploreMoreHref = useMemo(() => {
    const qs = new URLSearchParams({ realm });
    if (selectedGenres.length > 0) qs.set('genres', selectedGenres.join(','));
    if (browseSort !== 'trending') qs.set('sort', browseSort);
    return `/explore?${qs.toString()}`;
  }, [browseSort, realm, selectedGenres]);

  return (
    <div className="exp-scope relative min-h-screen w-full text-white">
      {/* Subtle Live Monet Ambient Wash behind Spotlight */}
      <div className="exp-monet-wash pointer-events-none fixed inset-x-0 top-0 h-[560px] z-0" />
      <main className="relative z-10 w-full space-y-10 px-3 pb-12 pt-2 sm:space-y-12 sm:px-5 sm:pt-3">
        {/* Spotlight Featured Stage (opens straight into media, like Flixverse) */}
        {shelvesLoading ? (
          <div className="exp-skeleton min-h-[280px] w-full rounded-[32px] sm:min-h-[360px] sm:rounded-[38px]" />
        ) : (
          spotlightItems.length > 0 && (
            <AnimeSpotlight
              items={spotlightItems}
              backHref={realm === 'anime' ? undefined : '/anime'}
              backLabel={realm === 'anime' ? undefined : 'Anime'}
            />
          )
        )}

        {/* Scoped Continue Watching row (anime / hindi / donghua) */}
        <HomeContinueRow scope={realm} />

        {/* Curated Shelves */}
        <section className="space-y-10 sm:space-y-12">
          {shelvesLoading ? (
            <>
              <div className="space-y-4">
                <div className="exp-skeleton h-7 w-36 rounded-full" />
                <ShelfSkeleton count={colCount * 3} />
              </div>
              <div className="space-y-4">
                <div className="exp-skeleton h-7 w-32 rounded-full" />
                <ShelfSkeleton count={colCount * 3} />
              </div>
            </>
          ) : realm === 'hindi' ? (
            <>
              <AnimeShelf
                title="Hindi Dubbed"
                initialItems={hindi}
                endpoint="/api/explore?realm=hindi"
                colCount={colCount}
                href="/explore?realm=hindi"
              />
              <InfiniteAnimeRow
                title="Top Rated"
                initialItems={topRated}
                endpoint="/api/explore?realm=hindi&sort=score"
                href="/explore?realm=hindi&sort=score"
              />
            </>
          ) : realm === 'donghua' ? (
            <>
              <AnimeShelf
                title="Airing Now"
                initialItems={donghua}
                endpoint="/api/anime/recent-updates?realm=donghua&perPage=18"
                colCount={colCount}
                href="/explore?realm=donghua&sort=newest"
                showDate
                playLatest
              />
              <InfiniteAnimeRow
                title="Top Rated"
                initialItems={topRated}
                endpoint="/api/explore?realm=donghua&sort=score"
                href="/explore?realm=donghua&sort=score"
              />
            </>
          ) : (
            <>
              <AnimeShelf
                title="Airing Now"
                initialItems={airing}
                endpoint="/api/anime/recent-updates?realm=all&perPage=18"
                colCount={colCount}
                href="/explore?realm=anime&sort=newest"
                showDate
                playLatest
              />
              <InfiniteAnimeRow
                title="Top Rated"
                initialItems={topRated}
                endpoint="/api/explore?realm=anime&sort=score"
                href="/explore?realm=anime&sort=score"
              />
              <InfiniteAnimeRow
                title="Movies"
                initialItems={movies}
                endpoint="/api/explore?realm=anime&format=MOVIE&sort=trending"
                href="/explore?realm=anime&format=MOVIE"
              />
              <AnimeShelf
                title="Hindi Dubbed"
                initialItems={hindi}
                endpoint="/api/explore?realm=hindi"
                colCount={colCount}
                href="/hindi"
              />
              <AnimeShelf
                title="Donghua"
                initialItems={donghua}
                endpoint="/api/explore?realm=donghua&sort=trending"
                colCount={colCount}
                href="/donghua"
              />
            </>
          )}
        </section>

        {/* Genre & Sort Browse All Infinite Anime Archive (no row tab menu) */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="pb-0.5 text-[22px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[26px]">
              Browse All
            </h2>

            <div className="flex items-center gap-2">
              {/* Genres Modal Trigger */}
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  setSortMenuOpen(false);
                  setGenreModalOpen(true);
                }}
                className={cn(
                  'exp-press inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium transition-colors',
                  selectedGenres.length > 0
                    ? 'bg-[#f3e6cc] text-[#161412] hover:bg-[#faf3e5]'
                    : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                )}
              >
                <KagemiIcon
                  name="sliders"
                  size={15}
                  active={selectedGenres.length > 0}
                  cutoutColor={selectedGenres.length > 0 ? '#f3e6cc' : '#09090b'}
                />
                <span>
                  {selectedGenres.length === 0
                    ? 'Genres'
                    : `Genres (${selectedGenres.length})`}
                </span>
              </button>

              {/* Sort Dropdown */}
              <div ref={sortRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    setSortMenuOpen((p) => !p);
                  }}
                  className={cn(
                    'exp-press inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium transition-colors',
                    sortMenuOpen
                      ? 'bg-white/14 text-white'
                      : browseSort !== 'trending'
                        ? 'bg-[#f3e6cc]/16 text-[#f3e6cc]'
                        : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                  )}
                >
                  <KagemiIcon
                    name={ANIME_SORT_OPTIONS.find((o) => o.id === browseSort)?.icon || 'flame'}
                    size={15}
                  />
                  <span className="hidden sm:inline">
                    {ANIME_SORT_OPTIONS.find((o) => o.id === browseSort)?.label || 'Trending'}
                  </span>
                </button>

                <AnimatePresence>
                  {sortMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                      className="absolute right-0 top-full z-50 mt-2.5 w-52 rounded-[26px] p-2"
                      style={{
                        backgroundColor: 'rgba(20, 20, 25, 0.84)',
                        backdropFilter: 'blur(28px) saturate(1.5)',
                        WebkitBackdropFilter: 'blur(28px) saturate(1.5)',
                        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
                      }}
                    >
                      {ANIME_SORT_OPTIONS.map((opt) => {
                        const active = browseSort === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              playGummyTap();
                              setBrowseSort(opt.id);
                              setSortMenuOpen(false);
                            }}
                            className={cn(
                              'flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13.5px] font-medium transition-colors',
                              active
                                ? 'bg-[#f3e6cc] text-[#161412]'
                                : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                            )}
                          >
                            <KagemiIcon
                              name={opt.icon}
                              size={15}
                              active={active}
                              cutoutColor="#f3e6cc"
                            />
                            <span className="flex-1 text-left">{opt.label}</span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          {gridLoading ? (
            <GridSkeleton count={colCount * 2} />
          ) : visibleGridItems.length === 0 ? (
            <div className="flex min-h-[28vh] flex-col items-center justify-center gap-3 rounded-[30px] bg-white/[0.025] px-6 py-12 text-center">
              <p className="text-[16px] font-medium text-zinc-300">
                No anime matched those genres.
              </p>
              <button
                type="button"
                onClick={() => setSelectedGenres([])}
                className="exp-press h-10 rounded-full bg-[#f3e6cc] px-5 text-[13.5px] font-semibold text-[#161412]"
              >
                Clear genres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6">
              {visibleGridItems.map((it) => (
                <ExploreCard key={it.key} item={it} />
              ))}
            </div>
          )}

          {!gridLoading && visibleGridItems.length > 0 && (
            <div className="flex justify-center pt-4">
              <Link
                href={exploreMoreHref}
                onClick={() => playGummyTap()}
                className="exp-press exp-accent-pill inline-flex h-11 items-center gap-2 rounded-full px-7 text-[14px] font-semibold"
              >
                <span>{cfg.exploreLabel}</span>
                <KagemiIcon name="arrow-right" size={16} />
              </Link>
            </div>
          )}
        </section>
      </main>

      <Footer />

      {/* Centered Frosted Genres Modal (same bg & nav clearance as Explore Filters) */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {genreModalOpen && (
              <div className="fixed inset-0 z-[99990] flex items-center justify-center px-4 pb-[96px] pt-[76px] sm:px-6 sm:pb-[104px] sm:pt-[80px]">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: 'easeInOut' }}
                  onClick={() => setGenreModalOpen(false)}
                  className="fixed inset-0"
                  style={{
                    backgroundColor: 'rgba(6, 6, 9, 0.42)',
                    backdropFilter: 'blur(18px) saturate(1.25)',
                    WebkitBackdropFilter: 'blur(18px) saturate(1.25)',
                  }}
                />
                <motion.div
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.96 }}
                  transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                  className="relative z-10 flex w-full max-w-[540px] max-h-full flex-col overflow-hidden rounded-[32px] p-6"
                  style={{
                    backgroundColor: 'rgba(20, 20, 25, 0.76)',
                    backdropFilter: 'blur(32px) saturate(1.6)',
                    WebkitBackdropFilter: 'blur(32px) saturate(1.6)',
                    boxShadow: '0 32px 84px rgba(0, 0, 0, 0.65)',
                  }}
                >
                  <div className="mb-4 flex shrink-0 items-center justify-between">
                    <h3 className="text-[20px] font-semibold text-white">Genres</h3>
                    <button
                      type="button"
                      onClick={() => setGenreModalOpen(false)}
                      aria-label="Close genres"
                      className="exp-press flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 hover:bg-white/12 hover:text-white"
                    >
                      <KagemiIcon name="close" size={15} />
                    </button>
                  </div>

                  <div className="exp-list-feather min-h-0 flex-1 overflow-y-auto py-1">
                    <div className="flex flex-wrap gap-2">
                      {cfg.genres.map((g) => {
                        const active = selectedGenres.includes(g);
                        return (
                          <button
                            key={g}
                            type="button"
                            onClick={() => {
                              playGummyTap();
                              setSelectedGenres((prev) =>
                                prev.includes(g)
                                  ? prev.filter((x) => x !== g)
                                  : [...prev, g]
                              );
                            }}
                            className={cn(
                              'exp-press rounded-full px-4 py-2 text-[13.5px] font-medium transition-colors',
                              active
                                ? 'bg-[#f3e6cc] text-[#161412]'
                                : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                            )}
                          >
                            {g}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-5 flex shrink-0 items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={selectedGenres.length === 0}
                      onClick={() => {
                        playGummyTap();
                        setSelectedGenres([]);
                      }}
                      className="exp-press h-10 rounded-full px-4 text-[13.5px] font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-35"
                    >
                      Clear all
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playGummyTap();
                        setGenreModalOpen(false);
                      }}
                      className="exp-press h-10 rounded-full bg-[#f3e6cc] px-7 text-[14px] font-semibold text-[#161412] hover:bg-[#faf3e5]"
                    >
                      Done
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Floating Back-to-Top Arrow */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {showTopBtn && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.88, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.88, y: 8 }}
                transition={{ duration: 0.22, ease: 'easeInOut' }}
                onClick={() => {
                  playGummyTap();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-label="Scroll to top"
                title="Back to top"
                className="exp-press exp-accent-pill fixed bottom-24 right-4 z-[99999] flex h-12 w-12 items-center justify-center rounded-full sm:bottom-6 sm:right-6"
                style={{ boxShadow: '0 14px 36px rgba(0, 0, 0, 0.58)' }}
              >
                <KagemiIcon name="chevron-up" size={22} strokeWidth={3} />
              </motion.button>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
