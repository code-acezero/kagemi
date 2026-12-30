'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import HomeTopTenRow from '@/components/Home/v2/HomeTopTenRow';
import Footer from '@/components/Anime/Footer';
import { AnimeService } from '@/lib/api';
import type { ScoredCandidate } from '@/lib/homeAlgorithm';
import { playGummyTap } from '@/lib/audioManager';
import { cn, getSafeImageUrl } from '@/lib/utils';
import '../explore/explore-nholm.css';

type CategoryFilter = 'all' | 'anime' | 'donghua' | 'hindi' | 'movie';
type TopTab = 'today' | 'week' | 'month';

interface ScheduleItem {
  id: string;
  title: string;
  name?: string;
  poster?: string;
  image?: string;
  episode?: number;
  score?: number;
  type?: string;
  airingAt?: number;
  isHindi?: boolean;
  isEnglish?: boolean;
  isDonghua?: boolean;
  watchUrl?: string;
}

const CATEGORY_OPTIONS: {
  id: CategoryFilter;
  label: string;
  icon: 'globe' | 'anime' | 'flame' | 'mic' | 'cinema';
}[] = [
  { id: 'all', label: 'All', icon: 'globe' },
  { id: 'anime', label: 'Anime', icon: 'anime' },
  { id: 'donghua', label: 'Donghua', icon: 'flame' },
  { id: 'hindi', label: 'Hindi Dub', icon: 'mic' },
  { id: 'movie', label: 'Movies', icon: 'cinema' },
];

const TOP_TABS: { id: TopTab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
];

const DAY_OFFSETS = Array.from({ length: 29 }, (_, i) => i - 14); // -14 .. Today .. +14

function getDayMeta(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const shortLabel =
    offset === 0
      ? 'Today'
      : offset === -1
        ? 'Yesterday'
        : offset === 1
          ? 'Tomorrow'
          : d.toLocaleDateString('en-US', { weekday: 'short' });
  const dateLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const fullLabel = d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  return { offset, shortLabel, dateLabel, fullLabel };
}

function cleanTitle(raw: any): string {
  const s =
    typeof raw === 'string'
      ? raw
      : raw?.english || raw?.userPreferred || raw?.romaji || raw?.title || 'Untitled';
  return String(s)
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?|Dual\s*Audio|S\d+)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeScore(raw: any): number | undefined {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n > 10 ? Number((n / 10).toFixed(1)) : Number(n.toFixed(1));
}

function formatClock(rawTs?: number): string {
  if (!rawTs || !Number.isFinite(rawTs)) return '';
  const ms = rawTs > 1e12 ? rawTs : rawTs * 1000;
  return new Date(ms).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatRelative(rawTs?: number): { label: string; isAired: boolean } {
  if (!rawTs || !Number.isFinite(rawTs)) return { label: '', isAired: true };
  const sec = rawTs > 1e12 ? rawTs / 1000 : rawTs;
  const diffMin = Math.round((sec - Date.now() / 1000) / 60);
  if (diffMin > 60) {
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return { label: m > 0 ? `In ${h}h ${m}m` : `In ${h}h`, isAired: false };
  }
  if (diffMin > 0) return { label: `In ${diffMin}m`, isAired: false };
  if (diffMin >= -2) return { label: 'Just aired', isAired: true };
  const agoMin = Math.abs(diffMin);
  if (agoMin < 60) return { label: `${agoMin}m ago`, isAired: true };
  const h = Math.round(agoMin / 60);
  if (h < 24) return { label: `${h}h ago`, isAired: true };
  return { label: `${Math.round(h / 24)}d ago`, isAired: true };
}

function ScheduleCard({ item }: { item: ScheduleItem }) {
  const title = cleanTitle(item.name || item.title);
  const img = getSafeImageUrl(item.poster || item.image || '/images/no-poster.png');
  const href =
    item.watchUrl ||
    (item.isDonghua
      ? `/donghua-watch/${item.id}${item.episode ? `?ep=${item.episode}` : ''}`
      : `/watch/${item.id}${item.episode ? `?ep=${item.episode}` : ''}`);
  const clock = formatClock(item.airingAt);
  const rel = formatRelative(item.airingAt);

  return (
    <Link
      href={href}
      onClick={() => playGummyTap()}
      className="exp-press group flex items-center gap-4 rounded-[24px] bg-white/[0.032] p-3 pr-4 transition-colors hover:bg-white/[0.06]"
    >
      <div className="relative aspect-[3/4] w-[70px] shrink-0 overflow-hidden rounded-[16px] bg-[#14141a] sm:w-[80px]">
        <img
          src={img}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.05]"
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium text-zinc-400">
          {clock && <span className="tabular-nums text-zinc-200">{clock}</span>}
          {rel.label && (
            <span
              className="tabular-nums"
              style={!rel.isAired ? { color: 'var(--exp-cream)' } : undefined}
            >
              {rel.label}
            </span>
          )}
          {item.isDonghua && <span className="text-zinc-400">· Donghua</span>}
        </div>

        <h3 className="line-clamp-2 text-[15px] font-semibold leading-[1.2] text-white transition-colors group-hover:text-[color:var(--exp-cream)] sm:text-[16px]">
          {title}
        </h3>

        <div className="flex flex-wrap items-center gap-2.5 text-[12px] font-medium text-zinc-400">
          {item.episode ? <span className="text-zinc-300">EP {item.episode}</span> : null}

          {item.isHindi ? (
            <span
              className="inline-flex items-center gap-0.5 text-orange-400"
              style={{ fontFamily: 'var(--font-m3-display), ui-rounded, sans-serif' }}
            >
              <span className="font-bold leading-none">H</span>
              <KagemiIcon name="mic" size={12} strokeWidth={2.35} />
            </span>
          ) : item.isEnglish ? (
            <span className="inline-flex items-center gap-1 text-zinc-200">
              <KagemiIcon name="mic" size={12} strokeWidth={2.2} />
              <span>Dub</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-zinc-400">
              <KagemiIcon name="cc" size={13} strokeWidth={2} />
              <span>Sub</span>
            </span>
          )}

          {item.score && item.score > 0 ? (
            <span className="tabular-nums text-zinc-400">
              {item.score > 10 ? (item.score / 10).toFixed(1) : item.score.toFixed(1)}
            </span>
          ) : null}
        </div>
      </div>

      <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-zinc-200 transition-colors group-hover:bg-[color:var(--exp-cream)] group-hover:text-[color:var(--exp-cream-ink)] sm:flex">
        <KagemiIcon name="play" size={14} active cutoutColor="#141419" className="translate-x-[0.5px]" />
      </span>
    </Link>
  );
}

function CompactListColumn({
  title,
  items,
  align = 'left',
}: {
  title: string;
  items: any[];
  align?: 'left' | 'right';
}) {
  if (!items || items.length === 0) return null;
  const isRight = align === 'right';

  return (
    <div className="space-y-3 rounded-[28px] bg-white/[0.028] p-4 sm:p-5">
      <h3
        className={cn(
          'pb-1 text-[17px] font-semibold tracking-tight text-white',
          isRight && 'text-right'
        )}
      >
        {title}
      </h3>
      <div className="space-y-2.5">
        {items.slice(0, 5).map((a: any, idx: number) => {
          const id = String(a?.id || a?.animeId || idx);
          const name = cleanTitle(a?.title || a?.name);
          const poster = getSafeImageUrl(a?.poster || a?.image || a?.coverImage || '/images/no-poster.png');
          const subCount = Number(a?.episodes?.sub || a?.sub || 0);
          const dubCount = Number(a?.episodes?.dub || a?.dub || 0);
          const score = normalizeScore(a?.score ?? a?.averageScore ?? a?.rating);
          const meta = [
            a?.type || '',
            subCount > 0 ? `${subCount} EP` : '',
            score ? score.toFixed(1) : '',
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <Link
              key={`${id}-${idx}`}
              href={`/play/${id}`}
              onClick={() => playGummyTap()}
              className={cn(
                'exp-press group flex items-center gap-3 rounded-[18px] p-1.5 transition-colors hover:bg-white/[0.055]',
                isRight && 'flex-row-reverse text-right'
              )}
            >
              <div className="relative aspect-[3/4] w-[46px] shrink-0 overflow-hidden rounded-[12px] bg-[#14141a]">
                <img
                  src={poster}
                  alt={name}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-top"
                />
              </div>
              <div className={cn('min-w-0 flex-1 space-y-0.5', isRight && 'text-right')}>
                <p className="line-clamp-1 text-[13.5px] font-semibold text-zinc-100 transition-colors group-hover:text-[color:var(--exp-cream)]">
                  {name}
                </p>
                <div
                  className={cn(
                    'flex items-center gap-2 text-[11.5px] font-medium text-zinc-400',
                    isRight && 'justify-end'
                  )}
                >
                  {meta && <span className="truncate">{meta}</span>}
                  {dubCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[#f3e6cc]">
                      <KagemiIcon name="mic" size={11} strokeWidth={2.2} />
                      <span>{dubCount}</span>
                    </span>
                  )}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export default function SchedulePage() {
  const [dayOffset, setDayOffset] = useState(0);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const filterMenuRef = React.useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Top Charts state
  const [topTab, setTopTab] = useState<TopTab>('week');
  const [dashboard, setDashboard] = useState<{
    completed: any[];
    newAdded: any[];
    released: any[];
    popular: any[];
    topTen: Record<TopTab, any[]> | null;
  }>({ completed: [], newAdded: [], released: [], popular: [], topTen: null });

  // Upcoming paginated state
  const [upcomingPage, setUpcomingPage] = useState(1);
  const [upcomingItems, setUpcomingItems] = useState<any[]>([]);
  const [upcomingTotalPages, setUpcomingTotalPages] = useState(1);
  const [upcomingLoading, setUpcomingLoading] = useState(true);

  const [mounted, setMounted] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [upcomingCols, setUpcomingCols] = useState(6);
  const dayBarRef = React.useRef<HTMLDivElement>(null);
  const todayBtnRef = React.useRef<HTMLButtonElement>(null);

  const dayMeta = useMemo(() => getDayMeta(dayOffset), [dayOffset]);

  useEffect(() => {
    setMounted(true);
    const calcCols = () => {
      const w = window.innerWidth;
      if (w >= 1280) return 6;
      if (w >= 1024) return 5;
      if (w >= 768) return 4;
      if (w >= 640) return 3;
      return 2;
    };
    const onResize = () => setUpcomingCols(calcCols());
    onResize();
    window.addEventListener('resize', onResize, { passive: true });
    const onScroll = () => setShowTopBtn(window.scrollY > 300);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    // Center Today cleanly inside the full 29-day schedule bar
    requestAnimationFrame(() => {
      const bar = dayBarRef.current;
      const btn = todayBtnRef.current;
      if (bar && btn) {
        bar.scrollLeft = btn.offsetLeft - bar.clientWidth / 2 + btn.clientWidth / 2;
      }
    });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    if (!filterMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [filterMenuOpen]);

  // 1. Fetch day schedule (unified Anime + Donghua + Hindi)
  useEffect(() => {
    let active = true;
    setLoading(true);
    const audioParam = category === 'hindi' ? 'hi' : 'all';
    fetch(
      `/api/anime/airing-today?page=1&perPage=40&releasedOnly=false&audio=${audioParam}&dayOffset=${dayOffset}`
    )
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        const rows: ScheduleItem[] = Array.isArray(json?.results) ? json.results : [];
        rows.sort((a, b) => Number(a.airingAt || 0) - Number(b.airingAt || 0));
        setItems(rows);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dayOffset, category]);

  // 2. Fetch dashboard lists (Completed / Recently Added / Released / Popular / Top 10)
  useEffect(() => {
    let active = true;
    Promise.allSettled([
      AnimeService.getCompleted?.() || Promise.resolve([]),
      AnimeService.getRecentlyAdded?.() || Promise.resolve([]),
      AnimeService.getRecentlyUpdated?.() || Promise.resolve([]),
      AnimeService.getMostPopular?.() || Promise.resolve([]),
      AnimeService.getTopTen?.() || Promise.resolve(null),
    ]).then(([compR, addR, relR, popR, topR]) => {
      if (!active) return;
      setDashboard({
        completed: compR.status === 'fulfilled' && Array.isArray(compR.value) ? compR.value.slice(0, 5) : [],
        newAdded: addR.status === 'fulfilled' && Array.isArray(addR.value) ? addR.value.slice(0, 5) : [],
        released: relR.status === 'fulfilled' && Array.isArray(relR.value) ? relR.value.slice(0, 5) : [],
        popular: popR.status === 'fulfilled' && Array.isArray(popR.value) ? popR.value.slice(0, 5) : [],
        topTen: topR.status === 'fulfilled' && topR.value ? (topR.value as any) : null,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // 3. Fetch unified paginated Upcoming Releases (Anime + Donghua + Movies)
  useEffect(() => {
    let active = true;
    setUpcomingLoading(true);
    fetch(`/api/schedule/upcoming?page=${upcomingPage}&perPage=18`)
      .then((r) => r.json())
      .then((res: any) => {
        if (!active) return;
        const rows = Array.isArray(res?.items) ? res.items : [];
        setUpcomingItems(rows);
        setUpcomingTotalPages(Number(res?.totalPages || 1));
      })
      .catch(() => {
        if (active) setUpcomingItems([]);
      })
      .finally(() => {
        if (active) setUpcomingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [upcomingPage]);

  // Apply category filter cleanly
  const filteredItems = useMemo(() => {
    if (category === 'all' || category === 'hindi') return items;
    if (category === 'donghua') return items.filter((it) => Boolean(it.isDonghua));
    if (category === 'movie') return items.filter((it) => /movie/i.test(String(it.type || '')));
    return items.filter((it) => !it.isDonghua && !it.isHindi && !/movie/i.test(String(it.type || '')));
  }, [items, category]);

  const { aired, upcoming } = useMemo(() => {
    const nowSec = Date.now() / 1000;
    const airedList: ScheduleItem[] = [];
    const upcomingList: ScheduleItem[] = [];
    for (const it of filteredItems) {
      const sec = it.airingAt ? (it.airingAt > 1e12 ? it.airingAt / 1000 : it.airingAt) : 0;
      if (!sec || sec <= nowSec) airedList.push(it);
      else upcomingList.push(it);
    }
    return { aired: airedList, upcoming: upcomingList };
  }, [filteredItems]);

  const topChartCandidates = useMemo<ScoredCandidate[]>(() => {
    const raw = dashboard.topTen?.[topTab] || [];
    return raw.slice(0, 10).map((a: any, idx: number) => ({
      rel: 1 - idx * 0.05,
      reason: `Rank #${idx + 1}`,
      item: {
        id: String(a?.id || idx),
        key: `sched-top:${topTab}:${a?.id || idx}`,
        realm: 'anime',
        title: cleanTitle(a?.title || a?.name),
        poster: getSafeImageUrl(a?.poster || a?.image || '/images/no-poster.png'),
        href: `/watch/${a?.id || ''}`,
        score: normalizeScore(a?.score ?? a?.stats?.malScore),
        genres: [],
      },
    }));
  }, [dashboard.topTen, topTab]);

  // Always fill complete rows for the active screen column count
  const visibleUpcoming = useMemo(() => {
    if (upcomingItems.length <= upcomingCols) return upcomingItems;
    const rem = upcomingItems.length % upcomingCols;
    return rem === 0 ? upcomingItems : upcomingItems.slice(0, upcomingItems.length - rem);
  }, [upcomingItems, upcomingCols]);

  return (
    <div className="exp-scope relative min-h-screen w-full text-white">
      <div className="exp-monet-wash pointer-events-none absolute inset-x-0 top-0 z-0 h-[440px]" />

      <main className="relative z-10 w-full space-y-12 px-3 pb-14 pt-6 sm:space-y-16 sm:px-5 sm:pt-8">
        {/* ── SECTION 1: UNIFIED SCHEDULE ─────────────────────────────────── */}
        <section className="space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
              <h1 className="pb-0.5 text-[30px] font-semibold leading-[1.15] tracking-tight text-white sm:text-[38px]">
                Schedule
              </h1>
              <p className="text-[14px] font-medium text-zinc-400">
                {dayMeta.fullLabel} · {filteredItems.length} episodes
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Compact Filter Dropdown Menu */}
              <div ref={filterMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    setFilterMenuOpen((p) => !p);
                  }}
                  className={cn(
                    'exp-press inline-flex h-9 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium transition-colors',
                    filterMenuOpen
                      ? 'bg-white/14 text-white'
                      : category !== 'all'
                        ? 'bg-[color:var(--exp-cream)] text-[color:var(--exp-cream-ink)]'
                        : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                  )}
                >
                  <KagemiIcon
                    name={CATEGORY_OPTIONS.find((o) => o.id === category)?.icon || 'globe'}
                    size={15}
                    active={category !== 'all'}
                    cutoutColor="var(--exp-cream)"
                  />
                  <span>
                    {CATEGORY_OPTIONS.find((o) => o.id === category)?.label || 'All'}
                  </span>
                  <KagemiIcon
                    name="chevron-down"
                    size={13}
                    className={cn('transition-transform duration-200', filterMenuOpen && 'rotate-180')}
                  />
                </button>

                <AnimatePresence>
                  {filterMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                      className="absolute right-0 top-full z-50 mt-2 w-48 rounded-[24px] p-2"
                      style={{
                        backgroundColor: 'rgba(20, 20, 25, 0.86)',
                        backdropFilter: 'blur(28px) saturate(1.5)',
                        WebkitBackdropFilter: 'blur(28px) saturate(1.5)',
                        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
                      }}
                    >
                      {CATEGORY_OPTIONS.map((opt) => {
                        const active = category === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              playGummyTap();
                              setCategory(opt.id);
                              setFilterMenuOpen(false);
                            }}
                            className={cn(
                              'flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13.5px] font-medium transition-colors',
                              active
                                ? 'bg-[color:var(--exp-cream)] text-[color:var(--exp-cream-ink)]'
                                : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                            )}
                          >
                            <KagemiIcon
                              name={opt.icon}
                              size={15}
                              active={active}
                              cutoutColor="var(--exp-cream)"
                            />
                            <span className="flex-1 text-left">{opt.label}</span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Unified Day Stepper Arrows */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={dayOffset <= -14}
                  onClick={() => {
                    playGummyTap();
                    setDayOffset((d) => Math.max(-14, d - 1));
                  }}
                  aria-label="Previous day"
                  className="exp-arrow-btn flex h-9 w-9 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <KagemiIcon name="chevron-left" size={15} />
                </button>
                <button
                  type="button"
                  disabled={dayOffset >= 14}
                  onClick={() => {
                    playGummyTap();
                    setDayOffset((d) => Math.min(14, d + 1));
                  }}
                  aria-label="Next day"
                  className="exp-arrow-btn flex h-9 w-9 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <KagemiIcon name="chevron-right" size={15} />
                </button>
              </div>
            </div>
          </header>

          {/* Full 29-Day Scrollable Schedule Bar (-14 to +14, Today centered on load) */}
          <div
            ref={dayBarRef}
            className="exp-shelf-scroll -mx-3 flex items-center gap-2 overflow-x-auto px-3 pb-1 sm:-mx-5 sm:px-5"
          >
            {DAY_OFFSETS.map((off) => {
              const meta = getDayMeta(off);
              const active = off === dayOffset;
              return (
                <button
                  key={off}
                  ref={off === 0 ? todayBtnRef : undefined}
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    setDayOffset(off);
                  }}
                  className={cn(
                    'exp-press flex min-w-[92px] shrink-0 flex-col items-center rounded-[20px] px-3.5 py-2.5 transition-colors',
                    active
                      ? 'bg-[color:var(--exp-cream)] text-[color:var(--exp-cream-ink)]'
                      : 'bg-white/[0.045] text-zinc-300 hover:bg-white/[0.09] hover:text-white'
                  )}
                >
                  <span className="text-[13.5px] font-semibold leading-tight">
                    {meta.shortLabel}
                  </span>
                  <span
                    className={cn(
                      'mt-0.5 text-[11.5px] font-medium tabular-nums',
                      active ? 'opacity-75' : 'text-zinc-500'
                    )}
                  >
                    {meta.dateLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="exp-skeleton h-[112px] w-full rounded-[24px]" />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex min-h-[26vh] flex-col items-center justify-center gap-3 rounded-[30px] bg-white/[0.025] px-6 py-12 text-center">
              <p className="text-[16px] font-medium text-zinc-300">
                No {category === 'all' ? '' : `${category} `}releases scheduled for {dayMeta.shortLabel.toLowerCase()}.
              </p>
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  setCategory('all');
                  setDayOffset(0);
                }}
                className="exp-press exp-accent-pill h-10 rounded-full px-6 text-[13.5px] font-semibold"
              >
                Reset to Today
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {upcoming.length > 0 && (
                <div className="space-y-4">
                  <h2 className="pb-0.5 text-[20px] font-semibold tracking-tight text-white sm:text-[22px]">
                    Upcoming
                  </h2>
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                    {upcoming.map((it, i) => (
                      <ScheduleCard key={`up-${it.id}-${it.episode || i}-${i}`} item={it} />
                    ))}
                  </div>
                </div>
              )}

              {aired.length > 0 && (
                <div className="space-y-4">
                  <h2 className="pb-0.5 text-[20px] font-semibold tracking-tight text-white sm:text-[22px]">
                    {dayOffset > 0 ? 'Scheduled' : 'Released'}
                  </h2>
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                    {aired.map((it, i) => (
                      <ScheduleCard key={`ai-${it.id}-${it.episode || i}-${i}`} item={it} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* ── SECTION 2: TOP CHARTS (TODAY / WEEK / MONTH) ────────────────── */}
        {topChartCandidates.length > 0 && (
          <HomeTopTenRow
            items={topChartCandidates}
            title="Top Charts"
            headerAction={
              <div className="flex items-center rounded-full bg-white/[0.05] p-1">
                {TOP_TABS.map((t) => {
                  const active = topTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        playGummyTap();
                        setTopTab(t.id);
                      }}
                      className={cn(
                        'exp-press h-7 rounded-full px-3.5 text-[12px] font-semibold transition-colors whitespace-nowrap',
                        active
                          ? 'bg-[color:var(--exp-cream)] text-[color:var(--exp-cream-ink)]'
                          : 'text-zinc-400 hover:text-zinc-100'
                      )}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            }
          />
        )}

        {/* ── SECTION 3: LIVE ACTIVITY DASHBOARD (4 COMPACT COLUMNS) ──────── */}
        {(dashboard.completed.length > 0 ||
          dashboard.newAdded.length > 0 ||
          dashboard.released.length > 0 ||
          dashboard.popular.length > 0) && (
          <section className="space-y-5">
            <h2 className="pb-0.5 text-center text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
              Highlights
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <CompactListColumn title="Most Popular" items={dashboard.popular} align="left" />
              <CompactListColumn title="Recently Updated" items={dashboard.released} align="right" />
              <CompactListColumn title="Recently Added" items={dashboard.newAdded} align="left" />
              <CompactListColumn title="Latest Completed" items={dashboard.completed} align="right" />
            </div>
          </section>
        )}

        {/* ── SECTION 4: UPCOMING RELEASES (PAGINATED GRID) ───────────────── */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="pb-0.5 text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
              Upcoming Releases
            </h2>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={upcomingPage <= 1 || upcomingLoading}
                onClick={() => {
                  playGummyTap();
                  setUpcomingPage((p) => Math.max(1, p - 1));
                }}
                aria-label="Previous upcoming page"
                className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30"
              >
                <KagemiIcon name="chevron-left" size={14} />
              </button>
              <span className="inline-flex h-8 min-w-[36px] items-center justify-center rounded-full bg-white/[0.04] px-2.5 text-[12.5px] font-semibold tabular-nums text-zinc-200">
                {upcomingPage}
              </span>
              <button
                type="button"
                disabled={upcomingPage >= upcomingTotalPages || upcomingLoading}
                onClick={() => {
                  playGummyTap();
                  setUpcomingPage((p) => Math.min(upcomingTotalPages, p + 1));
                }}
                aria-label="Next upcoming page"
                className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30"
              >
                <KagemiIcon name="chevron-right" size={14} />
              </button>
            </div>
          </div>

          {upcomingLoading ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="exp-skeleton aspect-[3/4] w-full rounded-[22px] sm:rounded-[26px]"
                />
              ))}
            </div>
          ) : upcomingItems.length === 0 ? (
            <div className="flex h-36 items-center justify-center rounded-[26px] bg-white/[0.025] text-[14px] font-medium text-zinc-400">
              No upcoming titles found.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {visibleUpcoming.map((u: any, idx: number) => {
                const name = cleanTitle(u?.title || u?.name);
                const img = getSafeImageUrl(u?.poster || u?.image || '/images/no-poster.png');
                const href = u?.href || `/watch/${u?.id || ''}`;
                return (
                  <Link
                    key={`up-grid-${u?.key || u?.id || idx}-${idx}`}
                    href={href}
                    onClick={() => playGummyTap()}
                    className="exp-card exp-press group block w-full rounded-[24px] select-none sm:rounded-[26px]"
                  >
                    <div className="exp-card-wrap relative aspect-[3/4] w-full overflow-hidden rounded-[22px] bg-[#121216] sm:rounded-[26px]">
                      {/* Noir grayscale at rest, glides smoothly into full color on hover */}
                      <img
                        src={img}
                        alt={name}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover object-top grayscale brightness-[0.82] contrast-[1.06] transition-[filter,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.045] group-hover:grayscale-0 group-hover:brightness-100 group-hover:contrast-100"
                      />
                      <div
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%]"
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(10,10,13,0) 0%, rgba(10,10,13,0.68) 65%, rgba(10,10,13,0.96) 100%)',
                        }}
                      />
                      {u?.type && (
                        <div className="absolute left-3 top-3">
                          <span className="inline-flex h-6 items-center rounded-full bg-black/55 px-2.5 text-[10.5px] font-semibold text-zinc-200 transition-colors duration-300 group-hover:text-white">
                            {u.type}
                          </span>
                        </div>
                      )}
                      <div className="relative z-10 flex h-full flex-col justify-end p-3.5 text-center">
                        <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.2] text-white transition-colors duration-300 group-hover:text-[color:var(--exp-cream)]">
                          {name}
                        </h3>
                        {u?.releaseDate && (
                          <p className="mt-1 truncate text-[11.5px] font-medium text-zinc-300/80">
                            {u.releaseDate}
                          </p>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Bottom Page Switcher */}
          <div className="flex items-center justify-center gap-1.5 pt-2">
            <button
              type="button"
              disabled={upcomingPage <= 1 || upcomingLoading}
              onClick={() => {
                playGummyTap();
                setUpcomingPage((p) => Math.max(1, p - 1));
              }}
              aria-label="Previous upcoming page"
              className="exp-arrow-btn flex h-9 w-9 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30"
            >
              <KagemiIcon name="chevron-left" size={15} />
            </button>
            <span className="inline-flex h-9 min-w-[40px] items-center justify-center rounded-full bg-white/[0.04] px-3 text-[13.5px] font-semibold tabular-nums text-zinc-200">
              {upcomingPage}
            </span>
            <button
              type="button"
              disabled={upcomingPage >= upcomingTotalPages || upcomingLoading}
              onClick={() => {
                playGummyTap();
                setUpcomingPage((p) => Math.min(upcomingTotalPages, p + 1));
              }}
              aria-label="Next upcoming page"
              className="exp-arrow-btn flex h-9 w-9 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30"
            >
              <KagemiIcon name="chevron-right" size={15} />
            </button>
          </div>
        </section>
      </main>

      <Footer />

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
