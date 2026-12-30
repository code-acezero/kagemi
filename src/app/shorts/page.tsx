'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import StandardHeroSlider from '@/components/Home/v2/StandardHeroSlider';
import HomeContinueRow from '@/components/Home/v2/HomeContinueRow';
import HomeTopTenRow from '@/components/Home/v2/HomeTopTenRow';
import HomeShelfRow from '@/components/Home/v2/HomeShelfRow';
import ExploreCard from '@/components/Explore/ExploreCard';
import Footer from '@/components/Anime/Footer';
import { CURATED_ENGLISH_DRAMAS, CURATED_HINDI_DRAMAS } from '@/lib/shorts/curated';
import { isAiDrama, SHORTS_FILTER_AI_KEY } from '@/lib/shorts/aiFilter';
import type { ExploreItem, ExploreResponse } from '@/lib/exploreEngine';
import { playGummyTap } from '@/lib/audioManager';
import { cn } from '@/lib/utils';
import '../explore/explore-nholm.css';

const SHORT_GENRES = [
  'Romance',
  'Revenge',
  'Billionaire',
  'Drama',
  'Fantasy',
  'Thriller',
  'Hindi',
  'Full Season',
];

function isVerifiedPlayable(id: string): boolean {
  // Exclude broken/SPA-only/localhost-403 sources so every card on /shorts plays cleanly
  return (
    !id.startsWith('hep_') &&
    !id.startsWith('narto_') &&
    !id.startsWith('dd_') &&
    !id.startsWith('dm_')
  );
}

function hasRealPoster(it: ExploreItem): boolean {
  return Boolean(it.poster && !it.poster.includes('no-poster.png'));
}

const SHORT_SORT_OPTIONS: {
  id: string;
  label: string;
  icon: 'flame' | 'star' | 'clock' | 'sort-az';
}[] = [
  { id: 'trending', label: 'Trending', icon: 'flame' },
  { id: 'score', label: 'Top Rated', icon: 'star' },
  { id: 'newest', label: 'Latest', icon: 'clock' },
  { id: 'title', label: 'Name A–Z', icon: 'sort-az' },
];

function normalizeTitleKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function rawShortToExplore(d: any, forceHindi = false): ExploreItem & { isAi?: boolean } {
  const id = String(d.id || '');
  const score =
    typeof d.rating === 'number' && d.rating > 0
      ? d.rating > 10
        ? Number((d.rating / 10).toFixed(1))
        : Number(d.rating.toFixed(1))
      : undefined;
  const lang = String(d.language || '').toLowerCase();
  const isHindi = forceHindi || lang.includes('hi') || /hindi/i.test(String(d.title || ''));
  return {
    id,
    key: `shorts:${id}`,
    realm: 'shorts',
    title: String(d.title || 'Untitled').trim(),
    poster: String(d.cover || d.poster || '/images/no-poster.png'),
    backdrop: d.banner || undefined,
    overview: d.description || undefined,
    href: `/shorts/watch?id=${encodeURIComponent(id)}&ep=1`,
    format: 'SHORT',
    year: Number(d.releaseYear || 0) || undefined,
    score,
    genres: Array.isArray(d.tags) ? d.tags.slice(0, 4) : [],
    episodeCount: Number(d.totalEpisodes || 0) || undefined,
    totalEpisodes: Number(d.totalEpisodes || 0) || undefined,
    isHindi,
    isAi: isAiDrama(d),
  };
}

function dedupeShorts(list: ExploreItem[]): ExploreItem[] {
  const seenId = new Set<string>();
  const seenTitle = new Set<string>();
  const out: ExploreItem[] = [];
  for (const it of list) {
    if (!it || !it.id || !it.poster) continue;
    const tk = normalizeTitleKey(it.title);
    if (!tk) continue;
    if (seenId.has(it.key) || seenTitle.has(tk)) continue;
    seenId.add(it.key);
    seenTitle.add(tk);
    out.push(it);
  }
  return out;
}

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

function ShortsContent() {
  const colCount = useGridColumns();
  const [items, setItems] = useState<ExploreItem[]>([]);
  const [newUpdates, setNewUpdates] = useState<ExploreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [sort, setSort] = useState('trending');
  const [genreModalOpen, setGenreModalOpen] = useState(false);
  const [filterAiDrama, setFilterAiDrama] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [mounted, setMounted] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const syncFilter = () => {
      try {
        setFilterAiDrama(localStorage.getItem(SHORTS_FILTER_AI_KEY) === '1');
      } catch {}
    };
    try {
      const stored = localStorage.getItem('yt_shorts_watchlist');
      if (stored) {
        const arr = JSON.parse(stored);
        if (Array.isArray(arr)) setSavedIds(new Set(arr));
      }
      syncFilter();
    } catch {}
    window.addEventListener('storage', syncFilter);
    window.addEventListener('kagemi-shorts-filter-ai-changed', syncFilter);
    const onScroll = () => setShowTopBtn(window.scrollY > 300);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('storage', syncFilter);
      window.removeEventListener('kagemi-shorts-filter-ai-changed', syncFilter);
    };
  }, []);

  // Fetch deep multi-page live catalog from all unlocked APIs:
  // /api/shorts/feed (trending + unlocked_67k across 13 MacCMS providers) + /api/shorts/aggregators (DramaFren + Dailymotion)
  useEffect(() => {
    let active = true;
    setLoading(true);

    const fetchJsonItems = (url: string) =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          const rows = Array.isArray(j?.dramas)
            ? j.dramas
            : Array.isArray(j?.items)
              ? j.items
              : Array.isArray(j?.data)
                ? j.data
                : [];
          return rows.map((d: any) => rawShortToExplore(d));
        })
        .catch(() => [] as ExploreItem[]);

    Promise.allSettled([
      fetchJsonItems('/api/shorts/feed?tab=trending&page=1'),
      fetchJsonItems('/api/shorts/feed?tab=unlocked_67k&page=1'),
      fetchJsonItems('/api/shorts/aggregators?source=all&page=1'),
    ])
      .then(([trendRes, unlockedRes, aggRes]) => {
        if (!active) return;
        const trend = trendRes.status === 'fulfilled' ? trendRes.value : [];
        const unlocked = unlockedRes.status === 'fulfilled' ? unlockedRes.value : [];
        const agg = aggRes.status === 'fulfilled' ? aggRes.value : [];
        const curated = [
          ...CURATED_HINDI_DRAMAS.map((d) => rawShortToExplore(d, true)),
          ...CURATED_ENGLISH_DRAMAS.map((d) => rawShortToExplore(d, false)),
        ];

        // Prioritize verified playable streams ahead of catalog-only links
        const all = dedupeShorts([...trend, ...unlocked, ...agg, ...curated]);
        const playable = all.filter((it) => isVerifiedPlayable(it.id));
        const catalogOnly = all.filter((it) => !isVerifiedPlayable(it.id));

        setNewUpdates(
          dedupeShorts(
            playable.filter(
              (it) =>
                hasRealPoster(it) &&
                (it.id.startsWith('modu_') ||
                  it.id.startsWith('wujin_') ||
                  it.id.startsWith('subo_') ||
                  it.id.startsWith('lzi_') ||
                  it.id.startsWith('bfzy_') ||
                  it.id.startsWith('ikun_') ||
                  it.id.startsWith('ffzy_') ||
                  it.id.startsWith('df_'))
            )
          )
        );
        setItems([...playable, ...catalogOnly]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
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

  const visibleItems = useMemo(() => {
    if (!filterAiDrama) return items;
    return items.filter((it: any) => !it.isAi && !isAiDrama(it));
  }, [items, filterAiDrama]);

  const visibleUpdates = useMemo(() => {
    if (!filterAiDrama) return newUpdates;
    return newUpdates.filter((it: any) => !it.isAi && !isAiDrama(it));
  }, [newUpdates, filterAiDrama]);

  // Non-overlapping partitioned shelves: every single card appears once across all top shelves
  const {
    spotlightItems,
    updatesShelf,
    fullSeasonsShelf,
    topTenItems,
    trendingShelf,
    hindiItems,
    romanceItems,
    browsePool,
  } = useMemo(() => {
    const used = new Set<string>();
    const take = (pool: ExploreItem[], max: number) => {
      const picked: ExploreItem[] = [];
      for (const it of pool) {
        if (picked.length >= max) break;
        if (used.has(it.key)) continue;
        used.add(it.key);
        picked.push(it);
      }
      return picked;
    };

    const playableItems = visibleItems.filter((it) => isVerifiedPlayable(it.id));
    // Prefer real artwork for headline shelves so fallback posters never dominate the feed
    const visualPlayable = playableItems.filter(hasRealPoster);
    const orderedPlayable = visualPlayable.length >= 12 ? visualPlayable : playableItems;

    const spotPool = take(
      orderedPlayable.filter((it) => Boolean(it.backdrop || it.poster)),
      6
    );
    const updatesPool = take(
      visibleUpdates.filter(hasRealPoster).length > 0
        ? visibleUpdates.filter(hasRealPoster)
        : orderedPlayable,
      12
    );
    const fullSeasonsPool = take(
      orderedPlayable.filter((it) => (it.totalEpisodes || 0) >= 15 || it.id.startsWith('df_')),
      12
    );
    const trendingPool = take(orderedPlayable, 12);
    const topPool = take(orderedPlayable, 10);
    const hiPool = take(
      orderedPlayable.filter((it) => it.isHindi || it.genres.some((g) => /hindi/i.test(g))),
      12
    );
    const romPool = take(
      orderedPlayable.filter((it) =>
        it.genres.some((g) => /romance|revenge|billionaire|drama/i.test(g))
      ),
      12
    );
    const remaining = visibleItems.filter((it) => !used.has(it.key) && hasRealPoster(it));

    return {
      spotlightItems: spotPool.map((item) => ({ item, rel: 1, reason: 'Unlocked short' })),
      updatesShelf: updatesPool,
      fullSeasonsShelf: fullSeasonsPool,
      trendingShelf: trendingPool,
      topTenItems: topPool.map((item) => ({ item, rel: 1, reason: 'Top short' })),
      hindiItems: hiPool,
      romanceItems: romPool,
      browsePool: remaining.length >= colCount ? remaining : visibleItems,
    };
  }, [visibleItems, visibleUpdates, colCount]);

  const savedItems = useMemo(
    () => visibleItems.filter((it) => savedIds.has(it.id)),
    [visibleItems, savedIds]
  );

  const filteredGrid = useMemo(() => {
    let list = selectedGenres.length > 0 ? [...visibleItems] : [...browsePool];
    if (selectedGenres.length > 0) {
      list = list.filter((it) => {
        if (selectedGenres.includes('Hindi') && it.isHindi) return true;
        return selectedGenres.some((sg) =>
          it.genres.some((g) => g.toLowerCase().includes(sg.toLowerCase()))
        );
      });
    }
    if (sort === 'score') list.sort((a, b) => (b.score || 0) - (a.score || 0));
    else if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'newest') list.sort((a, b) => (b.year || 0) - (a.year || 0));

    const capped = list.slice(0, colCount * 4);
    if (capped.length <= colCount) return capped;
    const rem = capped.length % colCount;
    return rem === 0 ? capped : capped.slice(0, capped.length - rem);
  }, [visibleItems, browsePool, selectedGenres, sort, colCount]);

  return (
    <div className="exp-scope relative min-h-screen w-full text-white">
      <div className="exp-monet-wash pointer-events-none absolute inset-x-0 top-0 z-0 h-[560px]" />

      <main className="relative z-10 w-full space-y-12 px-3 pb-12 pt-2 sm:space-y-16 sm:px-5 sm:pt-3">
        {/* 1. Standard Hub Spotlight (special multi-alignment hero stays strictly on /home) */}
        {loading ? (
          <div className="exp-skeleton min-h-[290px] w-full rounded-[32px] sm:min-h-[360px] sm:rounded-[38px] lg:min-h-[410px]" />
        ) : (
          spotlightItems.length > 0 && (
            <StandardHeroSlider
              key={filterAiDrama ? 'shorts-hero-no-ai' : 'shorts-hero-all'}
              items={spotlightItems}
              actionLabel="Watch"
            />
          )
        )}

        {/* 2. Scoped Continue Watching Row (Shorts only) */}
        <HomeContinueRow scope="shorts" />

        {/* 3. Varied Micro-Drama Shelves */}
        {!loading && (
          <>
            {updatesShelf.length > 0 && (
              <HomeShelfRow
                title="New Updates"
                items={updatesShelf}
                href="/explore?realm=shorts&sort=newest"
                hrefLabel="See all"
                variant="poster"
              />
            )}

            {fullSeasonsShelf.length > 0 && (
              <HomeShelfRow
                title="Full Seasons"
                items={fullSeasonsShelf}
                href="/explore?realm=shorts"
                hrefLabel="See all"
                variant="wide"
              />
            )}

            <HomeShelfRow
              title="Trending Shorts"
              items={trendingShelf}
              href="/explore?realm=shorts"
              hrefLabel="See all"
              variant="shorts"
            />

            {topTenItems.length >= 3 && (
              <HomeTopTenRow items={topTenItems} title="Top 10" />
            )}

            {hindiItems.length > 0 && (
              <HomeShelfRow
                title="Hindi Shorts"
                items={hindiItems}
                href="/explore?realm=shorts&genres=Hindi"
                hrefLabel="See all"
                variant="centered"
              />
            )}

            {romanceItems.length > 0 && (
              <HomeShelfRow
                title="Romance & Drama"
                items={romanceItems}
                href="/explore?realm=shorts&genres=Romance"
                hrefLabel="See all"
                variant="editorial"
              />
            )}

            {savedItems.length > 0 && (
              <HomeShelfRow
                title="Saved"
                items={savedItems}
                variant="compact"
              />
            )}
          </>
        )}

        {/* 4. Clean Browse All Archive */}
        <section className="space-y-5" style={{ contain: 'layout style' }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="pb-0.5 text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
              Browse All
            </h2>

            <div className="flex items-center gap-2">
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
                    ? 'bg-[color:var(--exp-cream)] text-[color:var(--exp-cream-ink)]'
                    : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                )}
              >
                <KagemiIcon
                  name="sliders"
                  size={15}
                  active={selectedGenres.length > 0}
                  cutoutColor={selectedGenres.length > 0 ? 'var(--exp-cream)' : '#09090b'}
                />
                <span>
                  {selectedGenres.length === 0
                    ? 'Genres'
                    : `Genres (${selectedGenres.length})`}
                </span>
              </button>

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
                      : sort !== 'trending'
                        ? 'bg-white/12 text-[color:var(--exp-cream)]'
                        : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                  )}
                >
                  <KagemiIcon
                    name={SHORT_SORT_OPTIONS.find((o) => o.id === sort)?.icon || 'flame'}
                    size={15}
                  />
                  <span className="hidden sm:inline">
                    {SHORT_SORT_OPTIONS.find((o) => o.id === sort)?.label || 'Trending'}
                  </span>
                </button>

                <AnimatePresence>
                  {sortMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                      className="absolute right-0 top-full z-50 mt-2.5 w-48 rounded-[26px] p-2"
                      style={{
                        backgroundColor: 'rgba(20, 20, 25, 0.84)',
                        backdropFilter: 'blur(28px) saturate(1.5)',
                        WebkitBackdropFilter: 'blur(28px) saturate(1.5)',
                        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
                      }}
                    >
                      {SHORT_SORT_OPTIONS.map((opt) => {
                        const active = sort === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              playGummyTap();
                              setSort(opt.id);
                              setSortMenuOpen(false);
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
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6">
              {Array.from({ length: colCount * 2 }).map((_, i) => (
                <div
                  key={i}
                  className="exp-skeleton aspect-[3/4] w-full rounded-[22px] sm:rounded-[26px]"
                />
              ))}
            </div>
          ) : filteredGrid.length === 0 ? (
            <div className="flex min-h-[26vh] flex-col items-center justify-center gap-3 rounded-[30px] bg-white/[0.025] px-6 py-12 text-center">
              <p className="text-[16px] font-medium text-zinc-300">
                No shorts matched those filters.
              </p>
              <button
                type="button"
                onClick={() => setSelectedGenres([])}
                className="exp-press exp-accent-pill h-10 rounded-full px-5 text-[13.5px] font-semibold"
              >
                Clear genres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6">
              {filteredGrid.map((it) => (
                <ExploreCard key={it.key} item={it} />
              ))}
            </div>
          )}

          {!loading && filteredGrid.length > 0 && (
            <div className="flex justify-center pt-4">
              <Link
                href="/explore?realm=shorts"
                onClick={() => playGummyTap()}
                className="exp-press exp-accent-pill inline-flex h-11 items-center gap-2 rounded-full px-7 text-[14px] font-semibold"
              >
                <span>Explore more Shorts</span>
                <KagemiIcon name="arrow-right" size={16} />
              </Link>
            </div>
          )}
        </section>
      </main>

      <Footer />

      {/* Centered Frosted Genres Modal */}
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
                  className="relative z-10 flex w-full max-w-[460px] max-h-full flex-col overflow-hidden rounded-[32px] p-6"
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

                  <div className="flex flex-wrap gap-2 py-1">
                    {SHORT_GENRES.map((g) => {
                      const active = selectedGenres.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            playGummyTap();
                            setSelectedGenres((prev) =>
                              prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]
                            );
                          }}
                          className={cn(
                            'exp-press rounded-full px-4 py-2 text-[13.5px] font-medium transition-colors',
                            active
                              ? 'bg-[color:var(--exp-cream)] text-[color:var(--exp-cream-ink)]'
                              : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                          )}
                        >
                          {g}
                        </button>
                      );
                    })}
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
                      className="exp-press exp-accent-pill h-10 rounded-full px-7 text-[14px] font-semibold"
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

export default function ShortsPage() {
  return (
    <Suspense fallback={<div className="exp-scope min-h-screen w-full bg-[#09090b]" />}>
      <ShortsContent />
    </Suspense>
  );
}
