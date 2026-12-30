"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ChevronDown, Check, RefreshCw } from 'lucide-react';
import { omni, DramaCard, DramaHomeMeta } from '@/lib/omni';
import { cn } from '@/lib/utils';
import MediaCard from '@/components/Cinema/MediaCard';
import {
  FeedMode,
  rankFeed,
  getEditorialGreeting,
} from '@/lib/flixverseFeed';

interface CacheData {
  [key: string]: {
    data: DramaCard[];
    timestamp: number;
  };
}

const CACHE_DURATION = 60000;

const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'dramas', label: 'Dramas' },
  { id: 'movies', label: 'Movies' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'series', label: 'Series' },
] as const;

const FEED_MODES: { id: FeedMode; label: string; desc: string }[] = [
  { id: 'smart', label: 'For You', desc: 'Balanced quality & taste' },
  { id: 'trending', label: 'Trending', desc: 'Momentum right now' },
  { id: 'top_rated', label: 'Top Rated', desc: 'Highest acclaim' },
  { id: 'newest', label: 'Newest', desc: 'Latest releases' },
];

type FilterType = typeof FILTER_OPTIONS[number]['id'];

interface FlixverseRecentUpdatesSectionProps {
  initialData?: DramaCard[];
  meta?: DramaHomeMeta;
  onRefreshHome?: () => Promise<void> | void;
}

export default function FlixverseRecentUpdatesSection({
  initialData = [],
  onRefreshHome,
}: FlixverseRecentUpdatesSectionProps) {
  const [rawData, setRawData] = useState<DramaCard[]>(initialData);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<FilterType>('all');
  const [feedMode, setFeedMode] = useState<FeedMode>('smart');
  const [openMenu, setOpenMenu] = useState<'mode' | 'filter' | null>(null);
  const [greeting, setGreeting] = useState('Discover');

  const controlsRef = useRef<HTMLDivElement>(null);
  const cache = useRef<CacheData>({});

  useEffect(() => {
    if (filter === 'all' && page === 1 && initialData.length > 0) {
      setRawData(initialData);
      cache.current['all_1'] = { data: initialData, timestamp: Date.now() };
    }
  }, [initialData, filter, page]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (controlsRef.current && !controlsRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    setIsMounted(true);
    setGreeting(getEditorialGreeting());
  }, []);

  const fetchFeedPage = useCallback(async (targetFilter: FilterType, targetPage: number, bypassCache = false) => {
    const cacheKey = `${targetFilter}_${targetPage}`;
    const cached = cache.current[cacheKey];
    if (!bypassCache && cached && Date.now() - cached.timestamp < CACHE_DURATION) {
      setRawData(cached.data);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      if (targetFilter === 'all') {
        if (!bypassCache && targetPage === 1 && initialData.length >= 18) {
          setRawData(initialData);
          cache.current[cacheKey] = { data: initialData, timestamp: Date.now() };
        } else {
          const [d, m, h, s] = await Promise.allSettled([
            omni.drama.getDramas('all', targetPage),
            omni.drama.getMovies('all', targetPage),
            omni.drama.getHindi('all', targetPage),
            omni.drama.getSeries('all', targetPage),
          ]);
          const combined: DramaCard[] = [];
          const seen = new Set<string>();
          for (const res of [d, m, h, s]) {
            if (res.status === 'fulfilled') {
              for (const item of res.value.items) {
                if (item?.id && !seen.has(item.id)) {
                  seen.add(item.id);
                  combined.push(item);
                }
              }
            }
          }
          const finalData = combined.length > 0 ? combined : initialData;
          setRawData(finalData);
          cache.current[cacheKey] = { data: finalData, timestamp: Date.now() };
        }
      } else {
        const res =
          targetFilter === 'dramas'
            ? await omni.drama.getDramas('all', targetPage)
            : targetFilter === 'movies'
              ? await omni.drama.getMovies('all', targetPage)
              : targetFilter === 'hindi'
                ? await omni.drama.getHindi('all', targetPage)
                : await omni.drama.getSeries('all', targetPage);
        setRawData(res.items);
        cache.current[cacheKey] = { data: res.items, timestamp: Date.now() };
      }
    } catch {
      setRawData(targetPage === 1 ? initialData : []);
    } finally {
      setLoading(false);
    }
  }, [initialData]);

  useEffect(() => {
    if (!isMounted) return;
    fetchFeedPage(filter, page);
  }, [page, filter, isMounted, fetchFeedPage]);

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    cache.current = {};
    try {
      if (filter === 'all' && page === 1 && onRefreshHome) {
        await onRefreshHome();
      } else {
        await fetchFeedPage(filter, page, true);
      }
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, filter, page, onRefreshHome, fetchFeedPage]);

  const rankedData = useMemo(() => {
    return rankFeed(rawData, feedMode, {
      diversify: filter === 'all' && (feedMode === 'smart' || feedMode === 'trending'),
      limit: 24,
    });
  }, [rawData, feedMode, filter]);

  const activeMode = FEED_MODES.find(m => m.id === feedMode) || FEED_MODES[0];
  const activeFilter = FILTER_OPTIONS.find(f => f.id === filter) || FILTER_OPTIONS[0];
  const canNext = rankedData.length >= 12;

  return (
    <section className="w-full relative z-10">
      {/* Calm, Borderless Material You Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 md:mb-8">
        <div>
          <h2
            className="m3-display text-2xl sm:text-3xl font-bold leading-tight"
            style={{ color: 'var(--m3-on-surface)' }}
          >
            {greeting}
          </h2>
          <p
            className="m3-body text-sm font-medium mt-1"
            style={{ color: 'var(--m3-on-surface-variant)' }}
          >
            {rankedData.length} picks · {activeMode.label}
          </p>
        </div>

        {/* Borderless Tonal Pill Controls */}
        <div ref={controlsRef} className="flex flex-wrap items-center gap-2.5">
          {/* Sort Dropdown Pill */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(prev => (prev === 'mode' ? null : 'mode'))}
              className="m3-press inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-[13px] font-semibold whitespace-nowrap"
              style={{
                backgroundColor: 'var(--m3-surface-container)',
                color: 'var(--m3-on-surface)',
              }}
            >
              <span>{activeMode.label}</span>
              <ChevronDown
                size={15}
                style={{ color: 'var(--m3-on-surface-variant)' }}
                className={cn('transition-transform duration-200', openMenu === 'mode' && 'rotate-180')}
              />
            </button>

            {openMenu === 'mode' && (
              <div
                className="m3-fade-up absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-50 w-56 p-2 rounded-[24px] shadow-[0_18px_42px_rgba(0,0,0,0.45)] flex flex-col gap-0.5"
                style={{ backgroundColor: 'var(--m3-surface-high)' }}
              >
                {FEED_MODES.map(mode => {
                  const selected = feedMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setFeedMode(mode.id);
                        setOpenMenu(null);
                      }}
                      className="m3-press w-full flex items-center justify-between px-3.5 py-2.5 rounded-[16px] text-left"
                      style={{
                        backgroundColor: selected ? 'var(--m3-primary-container)' : 'transparent',
                        color: selected ? 'var(--m3-on-primary-container)' : 'var(--m3-on-surface)',
                      }}
                    >
                      <div className="flex flex-col">
                        <span className="m3-display text-[13.5px] font-semibold leading-tight">
                          {mode.label}
                        </span>
                        <span
                          className="text-[11px] mt-0.5 leading-tight"
                          style={{
                            color: selected ? 'var(--m3-on-primary-container)' : 'var(--m3-on-surface-variant)',
                            opacity: selected ? 0.85 : 1,
                          }}
                        >
                          {mode.desc}
                        </span>
                      </div>
                      {selected && <Check size={15} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Filter Dropdown Pill */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(prev => (prev === 'filter' ? null : 'filter'))}
              className="m3-press inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-[13px] font-semibold whitespace-nowrap"
              style={{
                backgroundColor: 'var(--m3-surface-container)',
                color: 'var(--m3-on-surface)',
              }}
            >
              <span>{activeFilter.label}</span>
              <ChevronDown
                size={15}
                style={{ color: 'var(--m3-on-surface-variant)' }}
                className={cn('transition-transform duration-200', openMenu === 'filter' && 'rotate-180')}
              />
            </button>

            {openMenu === 'filter' && (
              <div
                className="m3-fade-up absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-50 w-40 p-2 rounded-[24px] shadow-[0_18px_42px_rgba(0,0,0,0.45)] flex flex-col gap-0.5"
                style={{ backgroundColor: 'var(--m3-surface-high)' }}
              >
                {FILTER_OPTIONS.map(opt => {
                  const selected = filter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setFilter(opt.id);
                        setPage(1);
                        setOpenMenu(null);
                      }}
                      className="m3-press w-full flex items-center justify-between px-3.5 py-2.5 rounded-[16px] text-left text-[13.5px] font-semibold"
                      style={{
                        backgroundColor: selected ? 'var(--m3-primary-container)' : 'transparent',
                        color: selected ? 'var(--m3-on-primary-container)' : 'var(--m3-on-surface)',
                      }}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check size={15} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Refresh Icon Pill */}
          <button
            type="button"
            onClick={handleRefresh}
            aria-label="Refresh feed"
            className="m3-press w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--m3-surface-container)',
              color: 'var(--m3-on-surface-variant)',
            }}
          >
            <RefreshCw size={15} className={cn(refreshing && 'animate-spin')} />
          </button>

          {/* Clean Borderless Pagination Pill */}
          <div
            className="inline-flex items-center h-10 rounded-full px-1 gap-0.5"
            style={{ backgroundColor: 'var(--m3-surface-container)' }}
          >
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="m3-press w-8 h-8 rounded-full inline-flex items-center justify-center disabled:opacity-30"
              style={{ color: 'var(--m3-on-surface)' }}
            >
              <ChevronLeft size={16} />
            </button>
            <span
              className="m3-display text-[13px] font-bold min-w-[26px] text-center"
              style={{ color: 'var(--m3-on-surface)' }}
            >
              {page}
            </span>
            <button
              type="button"
              disabled={!canNext || loading}
              onClick={() => setPage(p => p + 1)}
              aria-label="Next page"
              className="m3-press w-8 h-8 rounded-full inline-flex items-center justify-center disabled:opacity-30"
              style={{ color: 'var(--m3-on-surface)' }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Ultra-Light Borderless Grid with Generous Breathing Space */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-7 sm:gap-x-5 sm:gap-y-8 md:gap-x-6 md:gap-y-10">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-2.5">
              <div className="m3-skeleton aspect-[2/3] w-full rounded-[24px]" />
              <div className="m3-skeleton h-4 w-3/4 rounded-full" />
              <div className="m3-skeleton h-3 w-2/5 rounded-full" />
            </div>
          ))}
        </div>
      ) : rankedData.length > 0 ? (
        <div
          key={`${filter}-${feedMode}-${page}`}
          className="m3-fade-up grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-7 sm:gap-x-5 sm:gap-y-8 md:gap-x-6 md:gap-y-10"
        >
          {rankedData.map((item, idx) => (
            <MediaCard key={item.id} item={item} priority={idx < 6} />
          ))}
        </div>
      ) : (
        <div
          className="w-full py-20 rounded-[32px] flex flex-col items-center justify-center gap-2"
          style={{ backgroundColor: 'var(--m3-surface-low)' }}
        >
          <p className="m3-display text-lg font-semibold" style={{ color: 'var(--m3-on-surface)' }}>
            Nothing here yet
          </p>
          <p className="text-sm" style={{ color: 'var(--m3-on-surface-variant)' }}>
            Try another filter or refresh.
          </p>
        </div>
      )}

      {/* Calm Footer Actions: Load Next Page + Explore */}
      <div className="w-full flex items-center justify-center gap-3 mt-10">
        <div
          className="inline-flex items-center h-11 rounded-full px-1.5 gap-1"
          style={{ backgroundColor: 'var(--m3-surface-container)' }}
        >
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            aria-label="Previous page"
            className="m3-press w-9 h-9 rounded-full inline-flex items-center justify-center disabled:opacity-30"
            style={{ color: 'var(--m3-on-surface)' }}
          >
            <ChevronLeft size={18} />
          </button>
          <span
            className="m3-display text-sm font-bold px-3"
            style={{ color: 'var(--m3-on-surface)' }}
          >
            Page {page}
          </span>
          <button
            type="button"
            disabled={!canNext || loading}
            onClick={() => setPage(p => p + 1)}
            aria-label="Next page"
            className="m3-press w-9 h-9 rounded-full inline-flex items-center justify-center disabled:opacity-30"
            style={{ color: 'var(--m3-on-surface)' }}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <Link
          href="/explore?library=drama&keyword=recent"
          className="m3-press h-11 px-5 rounded-full inline-flex items-center text-[13.5px] font-semibold"
          style={{
            backgroundColor: 'var(--m3-primary-container)',
            color: 'var(--m3-on-primary-container)',
          }}
        >
          Browse all
        </Link>
      </div>
    </section>
  );
}
