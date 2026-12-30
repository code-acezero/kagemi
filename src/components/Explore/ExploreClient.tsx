'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ExploreCard from './ExploreCard';
import ExploreFilterBar from './ExploreFilterBar';
import ExploreImageSearch from './ExploreImageSearch';
import {
  EXPLORE_REALMS,
  ExploreItem,
  ExploreResponse,
  normalizeRealm,
  normalizeSort,
  rankExploreItems,
} from '@/lib/exploreEngine';
import {
  buildTasteQueryParams,
  getExploreTasteProfile,
} from '@/lib/exploreTaste';
import { playGummyTap } from '@/lib/audioManager';

function useGridColumns() {
  const [cols, setCols] = useState(5);
  useEffect(() => {
    const calc = () => {
      const w = window.innerWidth;
      if (w >= 1536) return 6; // 2xl
      if (w >= 1024) return 5; // lg / xl
      if (w >= 768) return 4; // md
      if (w >= 640) return 3; // sm
      return 2;
    };
    const update = () => setCols(calc());
    update();
    window.addEventListener('resize', update, { passive: true });
    return () => window.removeEventListener('resize', update);
  }, []);
  return cols;
}

function ExploreSkeletonGrid({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-10 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="exp-skeleton aspect-[3/4] w-full rounded-[22px] sm:rounded-[26px]" />
      ))}
    </div>
  );
}

export default function ExploreClient() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const urlKeyword = searchParams.get('keyword') || searchParams.get('q') || searchParams.get('search') || '';
  const urlRealm = normalizeRealm(searchParams.get('realm') || searchParams.get('library') || searchParams.get('target'));
  const urlGenresParam = searchParams.get('genres') || searchParams.get('genre') || '';
  const urlGenres = useMemo(
    () => urlGenresParam.split(',').map((g) => g.trim()).filter(Boolean),
    [urlGenresParam]
  );
  const urlFormat = searchParams.get('format') || searchParams.get('type') || '';
  const urlStatus = searchParams.get('status') || '';
  const urlSeason = (searchParams.get('season') || '').toUpperCase();
  const urlYear = searchParams.get('year') || '';
  const urlSort = normalizeSort(searchParams.get('sort'));

  const [searchInput, setSearchInput] = useState(urlKeyword);
  const [imageOpen, setImageOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [items, setItems] = useState<ExploreItem[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [visitSeed] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);

  useEffect(() => {
    setMounted(true);
    const onScroll = () => setShowTopBtn(window.scrollY > 240);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const colCount = useGridColumns();

  // Refs prevent stale closures & stuck infinite scroll when jumping straight to the bottom
  const abortRef = useRef<AbortController | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const pageRef = useRef(1);
  const loadingRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const hasNextRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Never leave an incomplete trailing row once we have at least one full row
  const visibleItems = useMemo(() => {
    if (items.length <= colCount) return items;
    const rem = items.length % colCount;
    return rem === 0 ? items : items.slice(0, items.length - rem);
  }, [items, colCount]);

  useEffect(() => {
    setSearchInput(urlKeyword);
  }, [urlKeyword]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/search') {
      const base = urlKeyword.trim() ? '/explore/search' : '/explore';
      const qs = searchParams.toString();
      router.replace(qs ? `${base}?${qs}` : base, { scroll: false });
    }
  }, [router, searchParams, urlKeyword]);

  const updateUrl = useCallback(
    (overrides: Record<string, string | null>, options?: { skipScroll?: boolean }) => {
      const params = new URLSearchParams();
      const next: Record<string, string> = {
        realm: urlRealm === 'all' ? '' : urlRealm,
        q: urlKeyword,
        genres: urlGenresParam,
        format: urlFormat,
        status: urlStatus,
        season: urlSeason,
        year: urlYear,
        sort: urlSort === 'smart' ? '' : urlSort,
      };

      for (const [k, v] of Object.entries(overrides)) {
        next[k] = v ?? '';
      }
      for (const [k, v] of Object.entries(next)) {
        if (v) params.set(k, v);
      }

      const base = next.q ? '/explore/search' : '/explore';
      const qs = params.toString();
      router.replace(qs ? `${base}?${qs}` : base, { scroll: false });

      if (!options?.skipScroll && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kagemi-reset-scroll'));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [router, urlFormat, urlGenresParam, urlKeyword, urlRealm, urlSeason, urlSort, urlStatus, urlYear]
  );

  // Live debounced search-as-you-type
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlKeyword.trim()) return;
    const timer = setTimeout(() => {
      updateUrl({ q: trimmed || null }, { skipScroll: true });
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput, urlKeyword, updateUrl]);

  const fetchPage = useCallback(
    (targetPage: number, append: boolean) => {
      if (append) {
        if (loadingRef.current || loadingMoreRef.current || !hasNextRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        abortRef.current?.abort();
        loadingRef.current = true;
        loadingMoreRef.current = false;
        setLoading(true);
        setLoadingMore(false);
      }

      const controller = new AbortController();
      if (!append) abortRef.current = controller;

      const qs = new URLSearchParams();
      qs.set('realm', urlRealm);
      qs.set('sort', urlSort);
      qs.set('page', String(targetPage));
      qs.set('seed', visitSeed);
      if (urlKeyword.trim()) qs.set('q', urlKeyword.trim());
      if (urlGenresParam) qs.set('genres', urlGenresParam);
      if (urlFormat) qs.set('format', urlFormat);
      if (urlStatus) qs.set('status', urlStatus);
      if (urlSeason) qs.set('season', urlSeason);
      if (urlYear) qs.set('year', urlYear);

      const taste = getExploreTasteProfile();
      const hints = buildTasteQueryParams(taste);
      if (hints.prefRealms) qs.set('prefRealms', hints.prefRealms);
      if (hints.prefGenres) qs.set('prefGenres', hints.prefGenres);

      fetch(`/api/explore?${qs.toString()}`, { signal: controller.signal })
        .then((res) => res.json())
        .then((json: ExploreResponse) => {
          if (controller.signal.aborted || !mountedRef.current) return;
          const clientTaste = getExploreTasteProfile();
          const fresh =
            urlSort === 'smart' && clientTaste.updatedAt > 0 && !visitSeed
              ? rankExploreItems(json.items || [], {
                  sort: urlSort,
                  realm: urlRealm,
                  query: urlKeyword,
                  hotSignals: json.hotSignals,
                  taste: clientTaste,
                })
              : json.items || [];

          let addedCount = fresh.length;
          setItems((prev) => {
            if (!append) return fresh;
            const seen = new Set(prev.map((x) => x.key));
            const uniqueNew = fresh.filter((x) => !seen.has(x.key));
            addedCount = uniqueNew.length;
            return uniqueNew.length > 0 ? [...prev, ...uniqueNew] : prev;
          });

          pageRef.current = targetPage;
          const canContinue = Boolean(json.hasNextPage) && (fresh.length > 0) && (!append || addedCount > 0 || targetPage < 8);
          hasNextRef.current = canContinue;
          setHasNextPage(canContinue);
        })
        .catch((err) => {
          if (err?.name !== 'AbortError' && !append && mountedRef.current) {
            setItems([]);
            hasNextRef.current = false;
            setHasNextPage(false);
          }
        })
        .finally(() => {
          if (controller.signal.aborted || !mountedRef.current) return;
          if (!append) {
            loadingRef.current = false;
            setLoading(false);
          } else {
            loadingMoreRef.current = false;
            setLoadingMore(false);
          }

          // Re-check bottom proximity right after paint so jumping straight to end never stalls!
          if (hasNextRef.current) {
            requestAnimationFrame(() => {
              if (!mountedRef.current || loadingRef.current || loadingMoreRef.current || !hasNextRef.current) return;
              const dist = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
              if (dist < 700) {
                fetchPage(pageRef.current + 1, true);
              }
            });
          }
        });
    },
    [urlFormat, urlGenresParam, urlKeyword, urlRealm, urlSeason, urlSort, urlStatus, urlYear, visitSeed]
  );

  // Reset & load page 1 whenever filters or query change
  useEffect(() => {
    pageRef.current = 1;
    hasNextRef.current = false;
    fetchPage(1, false);
    return () => abortRef.current?.abort();
  }, [fetchPage]);

  // Dual infinite scroll trigger: IntersectionObserver + scroll proximity check
  useEffect(() => {
    const checkBottom = () => {
      if (loadingRef.current || loadingMoreRef.current || !hasNextRef.current) return;
      const dist = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      if (dist < 760) {
        fetchPage(pageRef.current + 1, true);
      }
    };

    const el = sentinelRef.current;
    const io = el
      ? new IntersectionObserver(
          (entries) => {
            if (entries[0]?.isIntersecting) checkBottom();
          },
          { rootMargin: '600px 0px', threshold: 0 }
        )
      : null;

    if (io && el) io.observe(el);
    window.addEventListener('scroll', checkBottom, { passive: true });
    return () => {
      io?.disconnect();
      window.removeEventListener('scroll', checkBottom);
    };
  }, [fetchPage, hasNextPage, loading, loadingMore]);

  const activeRealmObj = useMemo(
    () => EXPLORE_REALMS.find((r) => r.id === urlRealm) || EXPLORE_REALMS[0],
    [urlRealm]
  );

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (urlRealm !== 'all') n++;
    if (urlKeyword.trim()) n++;
    if (urlGenres.length > 0) n += urlGenres.length;
    if (urlFormat) n++;
    if (urlStatus) n++;
    if (urlSeason) n++;
    if (urlYear) n++;
    if (urlSort !== 'smart') n++;
    return n;
  }, [urlFormat, urlGenres.length, urlKeyword, urlRealm, urlSeason, urlSort, urlStatus, urlYear]);

  const headline = urlKeyword.trim()
    ? `“${urlKeyword.trim()}”`
    : urlRealm === 'all'
      ? 'Explore'
      : activeRealmObj.label;

  const handleReset = () => {
    playGummyTap();
    setSearchInput('');
    router.replace('/explore', { scroll: false });
  };

  return (
    <div className="exp-scope min-h-screen w-full text-white">
      <main className="w-full space-y-6 px-3 pb-10 pt-2 sm:space-y-7 sm:px-5 sm:pt-3">
        {/* ─── ONE CLEAN HEADER ROW: Title + Search + Filters + Sort ─── */}
        <header className="space-y-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <h1 className="pb-1 text-[38px] font-semibold leading-[1.12] tracking-tight text-white sm:text-[44px]">
              {headline}
            </h1>

            <div className="flex w-full items-center gap-2.5 md:w-auto">
              <form
                data-explore-search="true"
                onSubmit={(e) => {
                  e.preventDefault();
                  playGummyTap();
                  updateUrl({ q: searchInput.trim() || null });
                }}
                className="flex h-11 flex-1 items-center gap-2 rounded-full bg-white/[0.06] px-2 transition-colors focus-within:bg-white/[0.11] md:w-[360px] md:flex-none"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center text-[#f3e6cc]/80">
                  <KagemiIcon name="search" size={16} />
                </span>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search titles..."
                  className="h-full flex-1 bg-transparent text-[14.5px] font-normal text-white placeholder-zinc-500 outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      playGummyTap();
                      setSearchInput('');
                      if (urlKeyword) updateUrl({ q: null });
                    }}
                    aria-label="Clear search"
                    className="exp-press flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <KagemiIcon name="close" size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    setImageOpen((p) => !p);
                  }}
                  title="Search by screenshot"
                  aria-label="Search by screenshot"
                  className="exp-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-[#f3e6cc]"
                >
                  <KagemiIcon name="camera" size={16} />
                </button>
              </form>

              <ExploreFilterBar
                realm={urlRealm}
                genres={urlGenres}
                format={urlFormat}
                status={urlStatus}
                season={urlSeason}
                year={urlYear}
                sort={urlSort}
                activeFilterCount={activeFilterCount}
                onRealmChange={(r) =>
                  updateUrl({
                    realm: r === 'all' ? null : r,
                    genres: null,
                    format: null,
                    status: null,
                    season: null,
                  })
                }
                onGenresChange={(g) => updateUrl({ genres: g.join(',') || null })}
                onFormatChange={(f) => updateUrl({ format: f || null })}
                onStatusChange={(s) => updateUrl({ status: s || null })}
                onSeasonChange={(s) => updateUrl({ season: s || null })}
                onYearChange={(y) => updateUrl({ year: y || null })}
                onSortChange={(s) => updateUrl({ sort: s === 'smart' ? null : s })}
                onReset={handleReset}
              />
            </div>
          </div>

          <AnimatePresence>
            {imageOpen && (
              <ExploreImageSearch
                onClose={() => setImageOpen(false)}
                onSelectTitle={(title) => {
                  setImageOpen(false);
                  setSearchInput(title);
                  updateUrl({ realm: 'anime', q: title });
                }}
              />
            )}
          </AnimatePresence>
        </header>

        {/* ─── FAST GALLERY GRID ─── */}
        <section>
          {loading ? (
            <ExploreSkeletonGrid count={colCount * 3} />
          ) : items.length === 0 ? (
            <div className="flex min-h-[45vh] flex-col items-center justify-center gap-4 rounded-[34px] bg-white/[0.025] px-6 py-16 text-center">
              <h3 className="text-[22px] font-semibold text-white">No matches found</h3>
              <p className="max-w-sm text-[14.5px] text-zinc-400">
                Try another search term or clear your active filters.
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="exp-press mt-2 h-11 rounded-full bg-[#f3e6cc] px-6 text-[14px] font-semibold text-[#161412] hover:bg-[#faf3e5]"
              >
                Reset
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-10 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-5 2xl:grid-cols-6">
              {visibleItems.map((item, idx) => (
                <ExploreCard
                  key={item.key}
                  item={item}
                  showRealmLabel={urlRealm === 'all'}
                  priority={idx < colCount}
                />
              ))}
            </div>
          )}
        </section>

        {/* ─── INFINITE SCROLL SENTINEL ─── */}
        {!loading && items.length > 0 && hasNextPage && (
          <div ref={sentinelRef} className="pt-2">
            {loadingMore && <ExploreSkeletonGrid count={colCount} />}
          </div>
        )}
      </main>

      {/* ─── FLOATING BACK-TO-TOP ARROW (Portaled to body, appears after scrolling > 240px) ─── */}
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
                className="exp-press fixed bottom-24 right-4 z-[99999] flex h-12 w-12 items-center justify-center rounded-full bg-[#f3e6cc] text-[#161412] hover:bg-[#faf3e5] sm:bottom-6 sm:right-6"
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
