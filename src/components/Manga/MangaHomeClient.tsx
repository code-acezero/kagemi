'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ExploreCard from '@/components/Explore/ExploreCard';
import StandardHeroSlider from '@/components/Home/v2/StandardHeroSlider';
import HomeContinueRow from '@/components/Home/v2/HomeContinueRow';
import HomeShelfRow from '@/components/Home/v2/HomeShelfRow';
import Footer from '@/components/Anime/Footer';
import { ExploreItem, ExploreResponse } from '@/lib/exploreEngine';
import { playGummyTap } from '@/lib/audioManager';
import { cn } from '@/lib/utils';

const MANGA_GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Horror',
  'Isekai',
  'Martial Arts',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
];

const MANGA_SORT_OPTIONS: {
  id: string;
  label: string;
  icon: 'flame' | 'star' | 'clock' | 'calendar' | 'sort-az';
}[] = [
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

interface MangaPools {
  trending: ExploreItem[];
  recent: ExploreItem[];
  webtoons: ExploreItem[];
  manga: ExploreItem[];
  manhwa: ExploreItem[];
  manhua: ExploreItem[];
  topRated: ExploreItem[];
  fetchedAt: number;
}

let warmMangaCache: MangaPools | null = null;
const CACHE_TTL_MS = 3 * 60 * 1000;

export default function MangaHomeClient() {
  const colCount = useGridColumns();
  const [pools, setPools] = useState<MangaPools>(
    () =>
      warmMangaCache || {
        trending: [],
        recent: [],
        webtoons: [],
        manga: [],
        manhwa: [],
        manhua: [],
        topRated: [],
        fetchedAt: 0,
      }
  );
  const [loading, setLoading] = useState(
    () => !warmMangaCache || warmMangaCache.fetchedAt === 0
  );

  // Browse All state
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [browseSort, setBrowseSort] = useState<string>('trending');
  const [genreModalOpen, setGenreModalOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [gridItems, setGridItems] = useState<ExploreItem[]>([]);
  const [gridLoading, setGridLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);

  const sortRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    setMounted(true);
    const onScroll = () => setShowTopBtn(window.scrollY > 300);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      mountedRef.current = false;
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // Load curated shelves in parallel
  useEffect(() => {
    if (warmMangaCache && Date.now() - warmMangaCache.fetchedAt < CACHE_TTL_MS) {
      setPools(warmMangaCache);
      setLoading(false);
      return;
    }

    let active = true;
    if (!warmMangaCache) setLoading(true);

    const safe = (qs: string) =>
      fetch(`/api/explore?${qs}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: ExploreResponse | null) => (Array.isArray(j?.items) ? j!.items : []))
        .catch(() => [] as ExploreItem[]);

    Promise.allSettled([
      safe('realm=manga&sort=trending&page=1'),
      safe('realm=manga&sort=newest&page=1'),
      safe('realm=manga&format=manga&sort=trending&page=1'),
      safe('realm=manga&format=manhwa&sort=trending&page=1'),
      safe('realm=manga&format=manhua&sort=trending&page=1'),
      safe('realm=manga&sort=score&page=1'),
      fetch('/api/manga/unified?limit=24')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (Array.isArray(j?.items) ? (j.items as ExploreItem[]) : []))
        .catch(() => [] as ExploreItem[]),
    ]).then(([tr, rec, mg, mw, mh, top, uni]) => {
      if (!active || !mountedRef.current) return;
      const next: MangaPools = {
        trending: tr.status === 'fulfilled' ? tr.value : [],
        recent: rec.status === 'fulfilled' ? rec.value : [],
        webtoons: uni.status === 'fulfilled' ? uni.value : [],
        manga: mg.status === 'fulfilled' ? mg.value : [],
        manhwa: mw.status === 'fulfilled' ? mw.value : [],
        manhua: mh.status === 'fulfilled' ? mh.value : [],
        topRated: top.status === 'fulfilled' ? top.value : [],
        fetchedAt: Date.now(),
      };
      warmMangaCache = next;
      setPools(next);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  // Close sort dropdown on outside click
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

  // Browse All fetcher (limited to 4 full rows)
  const fetchGrid = useCallback(() => {
    setGridLoading(true);
    const qs = new URLSearchParams({
      realm: 'manga',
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
  }, [browseSort, selectedGenres]);

  useEffect(() => {
    fetchGrid();
  }, [fetchGrid]);

  // Smart Hero Spotlight items (top trending with rich posters/backdrops)
  const spotlightItems = useMemo(() => {
    const source = pools.trending.length > 0 ? pools.trending : pools.topRated;
    return source
      .filter((it) => Boolean(it.poster || it.backdrop))
      .slice(0, 6)
      .map((item) => ({ item, rel: 1, reason: 'Trending read' }));
  }, [pools.trending, pools.topRated]);

  const visibleGridItems = useMemo(() => {
    const capped = gridItems.slice(0, colCount * 4);
    if (capped.length <= colCount) return capped;
    const rem = capped.length % colCount;
    return rem === 0 ? capped : capped.slice(0, capped.length - rem);
  }, [gridItems, colCount]);

  const exploreMoreHref = useMemo(() => {
    const qs = new URLSearchParams({ realm: 'manga' });
    if (selectedGenres.length > 0) qs.set('genres', selectedGenres.join(','));
    if (browseSort !== 'trending') qs.set('sort', browseSort);
    return `/explore?${qs.toString()}`;
  }, [browseSort, selectedGenres]);

  return (
    <div className="exp-scope relative min-h-screen w-full text-white">
      {/* Live Monet Ambient Wash scoped above the fold */}
      <div className="exp-monet-wash pointer-events-none absolute inset-x-0 top-0 z-0 h-[560px]" />

      <main className="relative z-10 w-full space-y-12 px-3 pb-12 pt-2 sm:space-y-16 sm:px-5 sm:pt-3">
        {/* 1. Low-Height Centered Mangvels Spotlight */}
        {loading ? (
          <div className="exp-skeleton min-h-[280px] w-full rounded-[30px] sm:min-h-[340px] sm:rounded-[34px] lg:min-h-[390px]" />
        ) : (
          spotlightItems.length > 0 && (
            <StandardHeroSlider
              items={spotlightItems}
              actionLabel="Read"
              align="center"
              compactHeight
            />
          )
        )}

        {/* 2. Scoped Continue Reading Row (Mangvels only) */}
        <HomeContinueRow scope="mangvels" title="Continue Reading" />

        {/* 3. Varied Card Layout Shelves */}
        {loading ? (
          <div className="space-y-12">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="space-y-4">
                <div className="exp-skeleton h-7 w-40 rounded-full" />
                <div className="flex gap-4 overflow-hidden">
                  {Array.from({ length: 6 }).map((__, j) => (
                    <div
                      key={j}
                      className="exp-skeleton aspect-[3/4] w-[164px] shrink-0 rounded-[22px] sm:w-[192px] sm:rounded-[26px]"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <HomeShelfRow
              title="Recently Updated"
              items={pools.recent.slice(0, 12)}
              href="/explore?realm=manga&sort=newest"
              hrefLabel="See all"
              variant="poster"
            />

            {pools.webtoons.length > 0 && (
              <HomeShelfRow
                title="Webtoons"
                items={pools.webtoons.slice(0, 12)}
                href="/explore?realm=manga&format=webtoon"
                hrefLabel="See all"
                variant="tall"
              />
            )}

            <HomeShelfRow
              title="Korean Manhwa"
              items={pools.manhwa.slice(0, 12)}
              href="/explore?realm=manga&format=manhwa"
              hrefLabel="See all"
              variant="centered"
            />

            <HomeShelfRow
              title="Japanese Manga"
              items={pools.manga.slice(0, 12)}
              href="/explore?realm=manga&format=manga"
              hrefLabel="See all"
              variant="tall"
            />

            <HomeShelfRow
              title="Chinese Manhua"
              items={pools.manhua.slice(0, 12)}
              href="/explore?realm=manga&format=manhua"
              hrefLabel="See all"
              variant="editorial"
            />

            <HomeShelfRow
              title="Top Rated"
              items={pools.topRated.slice(0, 12)}
              href="/explore?realm=manga&sort=score"
              hrefLabel="See all"
              variant="compact"
            />
          </>
        )}

        {/* 4. Clean Browse All Archive (Genres Modal + Sort Dropdown) */}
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
                      : browseSort !== 'trending'
                        ? 'bg-white/12 text-[color:var(--exp-cream)]'
                        : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                  )}
                >
                  <KagemiIcon
                    name={MANGA_SORT_OPTIONS.find((o) => o.id === browseSort)?.icon || 'flame'}
                    size={15}
                  />
                  <span className="hidden sm:inline">
                    {MANGA_SORT_OPTIONS.find((o) => o.id === browseSort)?.label || 'Trending'}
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
                      {MANGA_SORT_OPTIONS.map((opt) => {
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

          {gridLoading ? (
            <GridSkeleton count={colCount * 2} />
          ) : visibleGridItems.length === 0 ? (
            <div className="flex min-h-[26vh] flex-col items-center justify-center gap-3 rounded-[30px] bg-white/[0.025] px-6 py-12 text-center">
              <p className="text-[16px] font-medium text-zinc-300">
                No reads matched those genres.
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
                <span>Explore more Mangvels</span>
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
                      {MANGA_GENRES.map((g) => {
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
