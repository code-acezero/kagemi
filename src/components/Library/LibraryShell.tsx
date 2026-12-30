'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence, useMotionValue, useSpring } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useUserData } from '@/context/UserDataContext';
import { cn, getWatchRoute } from '@/lib/utils';
import { playTapSound } from '@/lib/audioManager';
import { toast } from '@/lib/toast';
import KagemiIcon, { KagemiIconName } from '@/components/UIx/KagemiIcons';
import WatchlistCard from '@/components/Watchlist/WatchlistCard';
import ReadlistCard from '@/components/Watchlist/ReadlistCard';
import ContinueAnimeCard from '@/components/Anime/ContinueAnimeCard';
import ContinueReadingCard from '@/components/Watchlist/ContinueReadingCard';
import WatchlistSyncCockpit from '@/components/Watchlist/WatchlistSyncCockpit';
import Footer from '@/components/Anime/Footer';
import LibrarySkeleton from './LibrarySkeleton';

type LibraryMode = 'watchlist' | 'readlist';
type ViewMode = 'grid' | 'list';
type SortKey = 'updated_at' | 'title' | 'score' | 'progress';

const WATCH_STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'continue', label: 'Continue' },
  { id: 'watching', label: 'Watching' },
  { id: 'completed', label: 'Completed' },
  { id: 'plan_to_watch', label: 'Planned' },
  { id: 'on_hold', label: 'On Hold' },
  { id: 'dropped', label: 'Dropped' },
] as const;

const READ_STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'continue_reading', label: 'Continue' },
  { id: 'reading', label: 'Reading' },
  { id: 'completed', label: 'Completed' },
  { id: 'plan_to_read', label: 'Planned' },
  { id: 'on_hold', label: 'On Hold' },
  { id: 'dropped', label: 'Dropped' },
] as const;

const WATCH_FORMATS = [
  { id: 'all', label: 'All formats' },
  { id: 'anime', label: 'Anime' },
  { id: 'donghua', label: 'Donghua' },
  { id: 'movie', label: 'Movies' },
  { id: 'drama', label: 'Dramas' },
  { id: 'series', label: 'Series' },
  { id: 'hindi', label: 'Hindi Dub' },
];

const READ_FORMATS = [
  { id: 'all', label: 'All formats' },
  { id: 'manga', label: 'Manga' },
  { id: 'manhwa', label: 'Manhwa' },
  { id: 'manhua', label: 'Manhua' },
  { id: 'novel', label: 'Novels' },
];

const SORT_OPTIONS: Array<{ id: SortKey; label: string; icon: KagemiIconName }> = [
  { id: 'updated_at', label: 'Recently updated', icon: 'clock' },
  { id: 'title', label: 'Title A–Z', icon: 'sort-az' },
  { id: 'score', label: 'Top rated', icon: 'star' },
  { id: 'progress', label: 'Progress', icon: 'layers' },
];

function isFormatMatch(item: any, formatId: string, mode: LibraryMode): boolean {
  if (!formatId || formatId === 'all') return true;
  const mType = String(item.media_type || item.type || '').toLowerCase();
  const rawId = String(item.anime_id || item.manga_id || item.id || '').toLowerCase();
  const formatStr = String(item.format || '').toLowerCase();

  const isMovie = Boolean(
    item.isMovie ||
      mType === 'movie' ||
      mType === 'movies' ||
      mType === 'film' ||
      mType === 'cinema' ||
      formatStr === 'movie' ||
      rawId.startsWith('movie-')
  );
  const isDonghua = mType === 'donghua' || rawId.startsWith('donghua-');
  const isDrama =
    !isMovie &&
    (mType === 'drama' ||
      mType === 'kdrama' ||
      mType === 'cdrama' ||
      mType === 'jdrama' ||
      rawId.startsWith('drama-'));
  const isHindi = mType.includes('hindi') || rawId.startsWith('hindi-');
  const isSeries =
    !isMovie &&
    !isDrama &&
    (mType === 'series' ||
      mType === 'tv_show' ||
      mType === 'show' ||
      mType === 'tvseries' ||
      rawId.startsWith('series-') ||
      rawId.startsWith('tv-'));

  if (mode === 'watchlist') {
    if (formatId === 'movie') return isMovie;
    if (formatId === 'drama') return isDrama;
    if (formatId === 'series') return isSeries;
    if (formatId === 'donghua') return isDonghua;
    if (formatId === 'hindi') return isHindi;
    if (formatId === 'anime') {
      return !isMovie && !isDrama && !isDonghua && !isSeries && !isHindi;
    }
    return true;
  }

  if (formatId === 'manga') {
    return (
      mType === 'manga' ||
      (!mType && !mType.includes('novel') && mType !== 'manhwa' && mType !== 'manhua')
    );
  }
  if (formatId === 'manhwa') return mType === 'manhwa' || mType === 'webtoon';
  if (formatId === 'manhua') return mType === 'manhua';
  if (formatId === 'novel') {
    return mType.includes('novel') || mType === 'light_novel' || mType === 'web_novel';
  }
  return true;
}

interface FrostedMenuProps {
  label: string;
  icon: KagemiIconName;
  options: Array<{ id: string; label: string; icon?: KagemiIconName }>;
  value: string;
  onChange: (next: string) => void;
}

function FrostedDropdown({
  label,
  icon,
  options,
  value,
  onChange,
  iconOnlyOnMobile = false,
  className = '',
  menuAlign = 'right',
}: FrostedMenuProps & {
  iconOnlyOnMobile?: boolean;
  className?: string;
  menuAlign?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const activeLabel = options.find((o) => o.id === value)?.label || label;

  return (
    <div className={cn('relative shrink-0', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={activeLabel}
        title={activeLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          'flex h-11 w-full items-center justify-center gap-2 rounded-full px-3.5 sm:px-4 text-[13.5px] font-medium whitespace-nowrap transition-colors cursor-pointer',
          open || (value !== '' && value !== options[0]?.id)
            ? 'bg-white/[0.12] text-white'
            : 'bg-white/[0.06] text-white/85 hover:bg-white/[0.11]'
        )}
      >
        <KagemiIcon
          name={icon}
          size={iconOnlyOnMobile ? 20 : 16}
          active={iconOnlyOnMobile}
          className="shrink-0 text-current opacity-85"
        />
        <span className={iconOnlyOnMobile ? 'hidden sm:inline' : ''}>{activeLabel}</span>
        <KagemiIcon
          name="chevron-down"
          size={15}
          className={cn(
            'shrink-0 text-white/55 transition-transform duration-200',
            iconOnlyOnMobile ? 'hidden sm:inline' : '',
            open ? 'rotate-180' : ''
          )}
        />
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
              role="listbox"
              className={cn(
                'absolute top-[calc(100%+8px)] z-50 w-52 overflow-hidden rounded-[24px] bg-[#141419]/95 p-1.5 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.72)]',
                menuAlign === 'left' ? 'left-0 sm:left-auto sm:right-0' : 'right-0'
              )}
            >
              <div className="max-h-[280px] overflow-y-auto custom-scrollbar space-y-0.5">
                {options.map((opt) => {
                  const selected = value === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChange(opt.id);
                        setOpen(false);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-[16px] px-3.5 py-2.5 text-left text-[13.5px] font-medium transition-colors cursor-pointer',
                        selected
                          ? 'bg-white text-[#09090b] font-semibold'
                          : 'text-white/80 hover:bg-white/[0.08] hover:text-white'
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {opt.icon && (
                          <KagemiIcon
                            name={opt.icon}
                            size={15}
                            className={selected ? 'text-[#09090b]' : 'text-white/55'}
                          />
                        )}
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {selected && <KagemiIcon name="check" size={14} strokeWidth={2.8} />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

interface GlidePillProps {
  trackRef: React.RefObject<HTMLDivElement | null>;
  activeKey: string;
  isMounted?: boolean;
  itemSelector?: string;
  onDragSelect?: (key: string) => void;
  onPreviewKey?: (key: string | null) => void;
}

const GLIDE_SPRING = { stiffness: 460, damping: 34, mass: 0.7 };

function useGlidePill({
  trackRef,
  activeKey,
  isMounted = true,
  itemSelector = '[data-glide-key]',
  onDragSelect,
  onPreviewKey,
}: GlidePillProps) {
  const rawX = useMotionValue(0);
  const rawW = useMotionValue(0);
  const x = useSpring(rawX, GLIDE_SPRING);
  const width = useSpring(rawW, GLIDE_SPRING);
  const [ready, setReady] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    moved: boolean;
    lastKey: string | null;
    dragOffset: number;
  }>({ active: false, pointerId: -1, startX: 0, moved: false, lastKey: null, dragOffset: 0 });
  const suppressClickRef = useRef(false);

  const getVisibleItems = useCallback(() => {
    const track = trackRef.current;
    if (!track) return [] as Array<{ key: string; left: number; width: number; center: number }>;
    const nodes = Array.from(track.querySelectorAll<HTMLElement>(itemSelector));
    const list: Array<{ key: string; left: number; width: number; center: number }> = [];
    for (const el of nodes) {
      // offsetParent is null for display:none elements (e.g. responsive hidden tabs)
      if (el.offsetParent === null || el.offsetWidth === 0) continue;
      const key = el.dataset.glideKey;
      if (!key) continue;
      const left = el.offsetLeft;
      const w = el.offsetWidth;
      list.push({ key, left, width: w, center: left + w / 2 });
    }
    return list;
  }, [trackRef, itemSelector]);

  const measureActive = useCallback(
    (instant = false) => {
      const items = getVisibleItems();
      const target = items.find((it) => it.key === activeKey) || items[0];
      if (!target) return;
      if (instant || !ready) {
        rawX.jump(target.left);
        rawW.jump(target.width);
        x.jump(target.left);
        width.jump(target.width);
        setReady(true);
      } else {
        rawX.set(target.left);
        rawW.set(target.width);
      }
    },
    [getVisibleItems, activeKey, ready, rawX, rawW, x, width]
  );

  useLayoutEffect(() => {
    if (!isMounted) return;
    measureActive(false);
  }, [activeKey, isMounted, measureActive]);

  useEffect(() => {
    if (!isMounted) return;
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (!dragStateRef.current.active) {
        measureActive(true);
      }
    });
    ro.observe(track);
    return () => ro.disconnect();
  }, [trackRef, isMounted, measureActive]);

  const findNearestItem = useCallback(
    (pointerLocalX: number) => {
      const items = getVisibleItems();
      if (items.length === 0) return null;
      let best = items[0];
      let bestDist = Math.abs(pointerLocalX - best.center);
      for (let i = 1; i < items.length; i++) {
        const d = Math.abs(pointerLocalX - items[i].center);
        if (d < bestDist) {
          best = items[i];
          bestDist = d;
        }
      }
      return best;
    },
    [getVisibleItems]
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const currX = x.get();
      const currW = width.get();
      const insidePill = localX >= currX - 6 && localX <= currX + currW + 6;
      dragStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        moved: false,
        lastKey: activeKey,
        dragOffset: insidePill ? localX - (currX + currW / 2) : 0,
      };
    },
    [trackRef, x, width, activeKey]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const state = dragStateRef.current;
      if (!state.active || state.pointerId !== e.pointerId) return;
      const track = trackRef.current;
      if (!track) return;
      const dx = Math.abs(e.clientX - state.startX);
      if (!state.moved && dx > 5) {
        state.moved = true;
        setIsDragging(true);
        try {
          track.setPointerCapture(e.pointerId);
        } catch {}
      }
      if (!state.moved) return;

      const items = getVisibleItems();
      if (items.length === 0) return;
      const rect = track.getBoundingClientRect();
      const localCenter = e.clientX - rect.left - state.dragOffset;
      const first = items[0];
      const last = items[items.length - 1];
      const clampedCenter = Math.max(first.center, Math.min(last.center, localCenter));

      // Continuously interpolate width between adjacent tab centers (zero jumps!)
      let targetWidth = first.width;
      if (clampedCenter >= last.center) {
        targetWidth = last.width;
      } else {
        for (let i = 0; i < items.length - 1; i++) {
          const a = items[i];
          const b = items[i + 1];
          if (clampedCenter >= a.center && clampedCenter <= b.center) {
            const span = b.center - a.center || 1;
            const t = (clampedCenter - a.center) / span;
            targetWidth = a.width + (b.width - a.width) * t;
            break;
          }
        }
      }

      const targetLeft = clampedCenter - targetWidth / 2;
      rawX.set(targetLeft);
      rawW.set(targetWidth);

      const nearest = findNearestItem(clampedCenter);
      if (nearest) {
        state.lastKey = nearest.key;
      }
    },
    [trackRef, getVisibleItems, findNearestItem, rawX, rawW]
  );

  const endDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const state = dragStateRef.current;
      if (!state.active || state.pointerId !== e.pointerId) return;
      const wasMoved = state.moved;
      const targetKey = state.lastKey;
      state.active = false;
      state.moved = false;
      setIsDragging(false);
      onPreviewKey?.(null);

      try {
        trackRef.current?.releasePointerCapture(e.pointerId);
      } catch {}

      if (wasMoved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
        if (targetKey && targetKey !== activeKey && onDragSelect) {
          onDragSelect(targetKey);
        } else {
          measureActive(false);
        }
      }
    },
    [trackRef, activeKey, onDragSelect, onPreviewKey, measureActive]
  );

  const shouldSuppressClick = useCallback(() => suppressClickRef.current, []);

  return {
    x,
    width,
    ready,
    isDragging,
    shouldSuppressClick,
    bindTrack: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
    },
  };
}

export default function LibraryShell() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const {
    watchlist,
    readlist,
    continueData,
    continueReadingData,
    loadingData,
    refreshData,
    updateLibraryStatus,
    updateLibraryProgress,
    removeFromLibrary,
    removeFromContinue,
    clearContinueData,
    updateReadlistStatus,
    updateReadlistProgress,
    removeFromReadlist,
    removeFromContinueReading,
  } = useUserData();

  const [mode, setMode] = useState<LibraryMode>('watchlist');
  const [activeTab, setActiveTab] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [sortOption, setSortOption] = useState<SortKey>('updated_at');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [initialReady, setInitialReady] = useState(false);
  const [modePreviewKey, setModePreviewKey] = useState<string | null>(null);
  const [statusPreviewKey, setStatusPreviewKey] = useState<string | null>(null);
  const modeTrackRef = useRef<HTMLDivElement | null>(null);
  const statusTrackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Mark initial hydration complete once — never flash full-page skeleton again on clicks/interactions
  useEffect(() => {
    if (!authLoading && !loadingData) {
      setInitialReady(true);
    }
  }, [authLoading, loadingData]);

  // Keep Library live-synced with watch/read tracking events (without focus-triggered reload loops)
  useEffect(() => {
    const syncTracking = () => {
      refreshData();
    };
    window.addEventListener('shadow-continue-updated', syncTracking);
    window.addEventListener('shadow-watchlist-updated', syncTracking);
    window.addEventListener('shadow-readlist-updated', syncTracking);
    return () => {
      window.removeEventListener('shadow-continue-updated', syncTracking);
      window.removeEventListener('shadow-watchlist-updated', syncTracking);
      window.removeEventListener('shadow-readlist-updated', syncTracking);
    };
  }, [refreshData]);

  // Restore saved state from URL query or sessionStorage on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlMode = searchParams.get('mode') as LibraryMode | null;
    const savedMode = sessionStorage.getItem('kagemi_library_mode') as LibraryMode | null;
    const nextMode: LibraryMode =
      urlMode === 'readlist' || (!urlMode && savedMode === 'readlist')
        ? 'readlist'
        : 'watchlist';

    const urlTab = searchParams.get('tab');
    const savedTab = sessionStorage.getItem(`kagemi_library_tab_${nextMode}`);
    const fallbackTab = !user
      ? nextMode === 'watchlist'
        ? 'continue'
        : 'continue_reading'
      : 'all';

    setMode(nextMode);
    setActiveTab(urlTab || savedTab || fallbackTab);
    setFormatFilter(searchParams.get('format') || 'all');
  }, [searchParams, user]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = 'My Library | Kagemi';
    }
  }, []);

  const syncUrl = useCallback(
    (nextMode: LibraryMode, nextTab: string, nextFormat: string) => {
      if (typeof window === 'undefined') return;
      sessionStorage.setItem('kagemi_library_mode', nextMode);
      sessionStorage.setItem(`kagemi_library_tab_${nextMode}`, nextTab);
      const url = new URL(window.location.href);
      url.searchParams.set('mode', nextMode);
      url.searchParams.set('tab', nextTab);
      if (nextFormat && nextFormat !== 'all') url.searchParams.set('format', nextFormat);
      else url.searchParams.delete('format');
      window.history.replaceState(null, '', url.toString());
    },
    []
  );

  const handleModeChange = (nextMode: LibraryMode) => {
    playTapSound();
    const nextTab = !user
      ? nextMode === 'watchlist'
        ? 'continue'
        : 'continue_reading'
      : 'all';
    setMode(nextMode);
    setActiveTab(nextTab);
    setFormatFilter('all');
    syncUrl(nextMode, nextTab, 'all');
  };

  const handleTabChange = (nextTab: string) => {
    playTapSound();
    setActiveTab(nextTab);
    syncUrl(mode, nextTab, formatFilter);
  };

  const handleFormatChange = (nextFormat: string) => {
    setFormatFilter(nextFormat);
    syncUrl(mode, activeTab, nextFormat);
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    if (mode === 'readlist') {
      await updateReadlistStatus(id, newStatus);
    } else {
      updateLibraryStatus(id, newStatus);
    }
    toast.success(`Moved to ${newStatus.replace(/_/g, ' ')}`);
  };

  const handleRemove = async (id: string, isContinue = false) => {
    if (isContinue) {
      if (mode === 'readlist') {
        await removeFromContinueReading(id);
      } else {
        if (user && supabase) {
          await supabase
            .from('user_continue_watching')
            .delete()
            .eq('user_id', user.id)
            .eq('anime_id', id);
        }
        removeFromContinue(id);
      }
      toast.success('Removed from history');
      return;
    }

    if (mode === 'readlist') {
      await removeFromReadlist(id);
    } else {
      removeFromLibrary(id);
    }
    toast.success('Removed from library');
  };

  const handleClearContinue = async () => {
    setClearModalOpen(false);
    if (mode === 'readlist') {
      for (const it of continueReadingData) {
        const id = it.manga_id || it.id;
        if (id) await removeFromContinueReading(id);
      }
    } else {
      if (user && supabase) {
        await supabase.from('user_continue_watching').delete().eq('user_id', user.id);
      }
      clearContinueData();
    }
    toast.success('Continue history cleared');
  };

  const isContinueTab =
    activeTab === 'continue' || activeTab === 'continue_reading';

  const statusTabs = mode === 'watchlist' ? WATCH_STATUS_TABS : READ_STATUS_TABS;
  const overflowTabs = statusTabs.slice(3);
  const activeOverflowTab = overflowTabs.find((t) => t.id === activeTab);

  const [isMobileViewport, setIsMobileViewport] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const effectiveStatusGlideKey =
    isMobileViewport && activeOverflowTab ? '__more__' : activeTab;

  const isTrackMounted = initialReady || (!authLoading && !loadingData);

  const modeGlide = useGlidePill({
    trackRef: modeTrackRef,
    activeKey: mode,
    isMounted: isTrackMounted,
    onPreviewKey: setModePreviewKey,
    onDragSelect: (key) => {
      if (key === 'watchlist' || key === 'readlist') {
        handleModeChange(key);
      }
    },
  });

  const statusGlide = useGlidePill({
    trackRef: statusTrackRef,
    activeKey: effectiveStatusGlideKey,
    isMounted: isTrackMounted,
    onPreviewKey: setStatusPreviewKey,
    onDragSelect: (key) => {
      if (key === '__more__') {
        setMobileMoreOpen(true);
      } else {
        handleTabChange(key);
      }
    },
  });

  const formatOptions = mode === 'watchlist' ? WATCH_FORMATS : READ_FORMATS;
  const sourceList = mode === 'watchlist' ? watchlist : readlist;
  const continueSource = mode === 'watchlist' ? continueData : continueReadingData;

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      all: sourceList.length,
      continue: continueData.length,
      continue_reading: continueReadingData.length,
    };
    for (const item of sourceList as any[]) {
      const s = String(item.status || '');
      if (s) map[s] = (map[s] || 0) + 1;
    }
    return map;
  }, [sourceList, continueData.length, continueReadingData.length]);

  const displayedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: any[] = isContinueTab ? continueSource : sourceList;

    const filtered = list.filter((item: any) => {
      if (!isContinueTab && activeTab !== 'all' && item.status !== activeTab) {
        return false;
      }
      if (!isFormatMatch(item, formatFilter, mode)) return false;
      if (!q) return true;
      const title = String(item.anime_title || item.title || '').toLowerCase();
      return title.includes(q);
    });

    if (isContinueTab) return filtered;

    return [...filtered].sort((a, b) => {
      if (sortOption === 'title') {
        const ta = String(a.anime_title || a.title || '');
        const tb = String(b.anime_title || b.title || '');
        return ta.localeCompare(tb);
      }
      if (sortOption === 'score') {
        return (Number(b.score) || 0) - (Number(a.score) || 0);
      }
      if (sortOption === 'progress') {
        return (
          (Number(b.progress || b.last_episode_number || b.chapters_read) || 0) -
          (Number(a.progress || a.last_episode_number || a.chapters_read) || 0)
        );
      }
      return (
        new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
      );
    });
  }, [
    isContinueTab,
    continueSource,
    sourceList,
    activeTab,
    formatFilter,
    mode,
    searchQuery,
    sortOption,
  ]);

  if (!initialReady && (authLoading || loadingData)) {
    return <LibrarySkeleton />;
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans safe-top overflow-x-clip">
      <div className="w-full flex-1 px-4 pb-28 pt-5 sm:px-6 md:px-8 space-y-8">
        {/* ── 1. Symmetrical Header Lockup (Sync right-aligned beside My Library on mobile) ── */}
        <header className="flex flex-wrap items-center justify-between gap-3 md:flex-nowrap">
          <div className="order-1 flex min-w-0 items-center gap-2.5 sm:gap-3">
            <KagemiIcon
              name="bookmark"
              size={40}
              active
              className="shrink-0 text-white"
            />
            <div className="flex min-w-0 flex-col justify-center">
              <h1 className="truncate pb-0.5 text-[22px] sm:text-[30px] font-semibold leading-[1.08] tracking-tight text-white">
                My Library
              </h1>
              <p className="mt-0.5 truncate text-[12px] sm:text-[12.5px] leading-none text-white/46">
                {mode === 'readlist'
                  ? `${readlist.length} saved · ${continueReadingData.length} in progress`
                  : `${watchlist.length} saved · ${continueData.length} in progress`}
              </p>
            </div>
          </div>

          {/* Liquid Glide Pill Mode Switcher — optical mix-blend lens for zero-jump 120fps drag */}
          <div
            ref={modeTrackRef}
            {...modeGlide.bindTrack}
            className="order-3 relative isolate flex w-full items-center gap-0.5 rounded-full bg-white/[0.05] p-1 select-none touch-pan-y md:order-2 md:ml-auto md:w-auto md:shrink-0"
          >
            {(
              [
                { id: 'watchlist', label: 'Watchlist', icon: 'tv' },
                { id: 'readlist', label: 'Readlist', icon: 'manga' },
              ] as const
            ).map((m) => {
              return (
                <button
                  key={m.id}
                  type="button"
                  data-glide-key={m.id}
                  onClick={() => {
                    if (modeGlide.shouldSuppressClick()) return;
                    handleModeChange(m.id);
                  }}
                  className="relative z-10 flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap text-white cursor-pointer md:flex-none sm:px-4"
                >
                  <KagemiIcon name={m.icon} size={14} active />
                  <span>{m.label}</span>
                </button>
              );
            })}
            {modeGlide.ready && (
              <motion.span
                aria-hidden="true"
                style={{ x: modeGlide.x, width: modeGlide.width }}
                animate={{
                  scale: modeGlide.isDragging ? 1.04 : 1,
                }}
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="pointer-events-none absolute top-1 bottom-1 left-0 z-20 rounded-full bg-white mix-blend-difference will-change-transform"
              />
            )}
          </div>

          {/* Sync Cockpit — right-aligned on the exact same row as My Library on mobile */}
          <div className="order-2 shrink-0 md:order-3">
            <WatchlistSyncCockpit
              onSyncComplete={refreshData}
              mediaType={mode === 'readlist' ? 'manga' : 'anime'}
            />
          </div>
        </header>

        {/* ── 2. Full-Width Centered Slim Puffed Text Status Dock with Optical 120fps Glide Lens ── */}
        <div
          ref={statusTrackRef}
          {...statusGlide.bindTrack}
          className="relative z-30 isolate flex w-full items-center gap-0.5 rounded-full bg-white/[0.045] p-1 select-none touch-pan-y sm:gap-1"
        >
          {statusTabs.map((tab, idx) => {
            const cnt = counts[tab.id] ?? 0;
            const isOverflowOnMobile = idx >= 3;

            return (
              <button
                key={tab.id}
                type="button"
                data-glide-key={tab.id}
                onClick={() => {
                  if (statusGlide.shouldSuppressClick()) return;
                  handleTabChange(tab.id);
                }}
                className={cn(
                  'relative z-10 h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-semibold whitespace-nowrap text-white cursor-pointer sm:h-10 sm:px-3.5 md:text-[14px]',
                  isOverflowOnMobile ? 'hidden md:flex' : 'flex'
                )}
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  <span className="truncate">{tab.label}</span>
                  {cnt > 0 && (
                    <span className="hidden text-[12px] font-semibold tabular-nums text-white/55 lg:inline">
                      {cnt}
                    </span>
                  )}
                </span>
              </button>
            );
          })}

          {statusGlide.ready && (
            <motion.span
              aria-hidden="true"
              style={{ x: statusGlide.x, width: statusGlide.width }}
              animate={{
                scale: statusGlide.isDragging ? 1.04 : 1,
              }}
              transition={{ type: 'spring', stiffness: 460, damping: 32 }}
              className="pointer-events-none absolute top-1 bottom-1 left-0 z-20 rounded-full bg-white mix-blend-difference will-change-transform"
            />
          )}

          {/* Mobile-only full-text "More ▾" trigger (shares the same optical gliding lens!) */}
          {(() => {
            const triggerLabel = activeOverflowTab ? activeOverflowTab.label : 'More';

            return (
              <div
                data-glide-key="__more__"
                className="relative z-10 md:hidden shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (statusGlide.shouldSuppressClick()) return;
                    setMobileMoreOpen((v) => !v);
                  }}
                  aria-haspopup="listbox"
                  aria-expanded={mobileMoreOpen}
                  className="flex h-9 items-center justify-center gap-1 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap text-white cursor-pointer sm:h-10 sm:px-4"
                >
                  <span>{triggerLabel}</span>
                  <KagemiIcon
                    name="chevron-down"
                    size={13}
                    className={cn(
                      'shrink-0 opacity-70 transition-transform duration-200',
                      mobileMoreOpen ? 'rotate-180' : ''
                    )}
                  />
                </button>

                <AnimatePresence>
                  {mobileMoreOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setMobileMoreOpen(false)}
                      />
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.97 }}
                        transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                        role="listbox"
                        className="absolute right-0 top-[calc(100%+8px)] z-[60] w-36 overflow-hidden rounded-[22px] bg-[#141419]/82 p-1.5 backdrop-blur-2xl saturate-150 shadow-[0_24px_64px_rgba(0,0,0,0.72)]"
                      >
                        <div className="space-y-0.5">
                          {overflowTabs.map((t) => {
                            const selected = activeTab === t.id;
                            const c = counts[t.id] ?? 0;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() => {
                                  handleTabChange(t.id);
                                  setMobileMoreOpen(false);
                                }}
                                className={cn(
                                  'flex w-full items-center justify-center gap-1.5 rounded-[14px] px-3 py-2.5 text-center text-[13.5px] font-medium transition-colors cursor-pointer',
                                  selected
                                    ? 'bg-white text-[#09090b] font-semibold'
                                    : 'text-white/80 hover:bg-white/[0.08] hover:text-white'
                                )}
                              >
                                <span className="truncate">{t.label}</span>
                                {c > 0 && (
                                  <span
                                    className={cn(
                                      'text-[11.5px] tabular-nums',
                                      selected ? 'text-[#09090b]/55' : 'text-white/38'
                                    )}
                                  >
                                    {c}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            );
          })()}
        </div>

        {/* ── 3. Symmetrical Utility Toolbar (2-Row Edge-to-Edge on Mobile, Single-Row Right-Aligned on Desktop) ── */}
        <div className="flex w-full flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex shrink-0 items-center justify-between gap-3 text-[13.5px] text-white/48 md:justify-start">
            <span>
              <strong className="font-semibold text-white/90 tabular-nums">
                {displayedItems.length}
              </strong>{' '}
              {displayedItems.length === 1 ? 'title' : 'titles'}
            </span>
            {isContinueTab && continueSource.length > 0 && (
              <button
                type="button"
                onClick={() => setClearModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[12px] font-semibold text-[#f87171] transition-colors hover:bg-white/[0.12] cursor-pointer"
              >
                <KagemiIcon name="trash" size={13} />
                <span>Clear history</span>
              </button>
            )}
          </div>

          <div className="flex w-full flex-col gap-2.5 md:ml-auto md:w-auto md:flex-row md:items-center md:justify-end">
            {/* Row 1 on mobile: exact 50/50 symmetrical dropdowns */}
            <div className={cn('grid w-full gap-2.5 md:flex md:w-auto md:items-center', isContinueTab ? 'grid-cols-1' : 'grid-cols-2')}>
              <FrostedDropdown
                label="All formats"
                icon="layers"
                options={formatOptions}
                value={formatFilter}
                onChange={handleFormatChange}
                menuAlign="left"
                className="min-w-0 w-full md:w-auto"
              />

              {!isContinueTab && (
                <FrostedDropdown
                  label="Sort"
                  icon="sliders"
                  options={SORT_OPTIONS}
                  value={sortOption}
                  onChange={(v) => setSortOption(v as SortKey)}
                  menuAlign="right"
                  className="min-w-0 w-full md:w-auto"
                />
              )}
            </div>

            {/* Row 2 on mobile: full-width search + flush-right view toggle (never clips) */}
            <div className="flex w-full min-w-0 items-center gap-2.5 md:w-auto">
              <div className="relative min-w-0 flex-1 md:w-52 md:flex-none">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/42">
                  <KagemiIcon name="search" size={16} />
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter titles..."
                  className="h-11 w-full rounded-full bg-white/[0.06] pl-11 pr-9 text-[13.5px] text-white placeholder-white/40 outline-none transition-colors focus:bg-white/[0.11]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear filter"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/45 hover:text-white cursor-pointer"
                  >
                    <KagemiIcon name="close" size={14} />
                  </button>
                )}
              </div>

              {!isContinueTab && (
                <div className="flex shrink-0 items-center gap-1 rounded-full bg-white/[0.05] p-1">
                  {(
                    [
                      { id: 'grid', icon: 'grid', label: 'Grid view' },
                      { id: 'list', icon: 'menu', label: 'List view' },
                    ] as const
                  ).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      aria-label={v.label}
                      onClick={() => setViewMode(v.id)}
                      className={cn(
                        'flex h-9 w-9 items-center justify-center rounded-full transition-colors cursor-pointer',
                        viewMode === v.id
                          ? 'bg-white/[0.14] text-white'
                          : 'text-white/50 hover:text-white'
                      )}
                    >
                      <KagemiIcon name={v.icon} size={16} active={viewMode === v.id} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── 3. Live Continue Watching / Reading Strip inside "All" tab ── */}
        {activeTab === 'all' && continueSource.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <KagemiIcon
                  name={mode === 'readlist' ? 'manga' : 'play'}
                  size={24}
                  active
                  className="text-[#f3e6cc]"
                />
                <h2 className="text-[19px] sm:text-[21px] font-semibold text-white">
                  {mode === 'readlist' ? 'Continue Reading' : 'Continue Watching'}
                </h2>
                <span className="text-[13px] font-medium text-white/40 tabular-nums">
                  {continueSource.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleTabChange(mode === 'readlist' ? 'continue_reading' : 'continue')
                }
                className="text-[13px] font-semibold text-white/60 transition-colors hover:text-white cursor-pointer"
              >
                View all
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {continueSource.slice(0, 6).map((item: any, idx: number) => {
                const key = item.id || item.anime_id || item.manga_id || idx;
                if (mode === 'readlist') {
                  return (
                    <div key={key} style={{ contentVisibility: 'auto' }}>
                      <ContinueReadingCard
                        item={item}
                        onRemove={(id) => handleRemove(id, true)}
                      />
                    </div>
                  );
                }
                return (
                  <div key={key} style={{ contentVisibility: 'auto' }}>
                    <ContinueAnimeCard
                      anime={item}
                      onClick={(id, epId, type) =>
                        router.push(getWatchRoute(id, epId, type, item.title))
                      }
                      onRemove={(id) => handleRemove(id, true)}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ── 4. Guest Sign-In Callout (soft tonal, zero wireframe border) ── */}
        {!user && !isContinueTab && (
          <div className="flex flex-col items-center justify-between gap-4 rounded-[28px] bg-white/[0.035] px-6 py-6 text-center sm:flex-row sm:px-7 sm:py-5 sm:text-left">
            <div className="flex flex-col items-center gap-2.5 sm:flex-row sm:gap-3.5">
              <KagemiIcon name="user" size={38} active className="shrink-0 text-[#f3e6cc]" />
              <div className="flex flex-col justify-center">
                <p className="text-[16px] font-semibold leading-[1.15] text-white">
                  Sync across all devices
                </p>
                <p className="mt-1 max-w-xs text-[13px] leading-snug text-white/46 sm:max-w-none">
                  Sign in to back up your watchlist, readlist, and watch history.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } })
                )
              }
              className="h-11 shrink-0 rounded-full bg-white px-7 text-[13.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
            >
              Sign In
            </button>
          </div>
        )}

        {/* ── 5. Content Grid / List ── */}
        <AnimatePresence mode="wait">
          {displayedItems.length === 0 ? (
            <motion.div
              key="library-empty"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center gap-3 rounded-[32px] bg-white/[0.025] py-24 text-center px-6"
            >
              <KagemiIcon
                name={mode === 'readlist' ? 'manga' : 'bookmark'}
                size={44}
                className="text-white/25"
              />
              <h2 className="text-[19px] font-semibold text-white/88">
                {searchQuery || formatFilter !== 'all'
                  ? 'No matching titles'
                  : isContinueTab
                    ? 'Nothing in progress yet'
                    : `Your ${mode === 'readlist' ? 'readlist' : 'watchlist'} is empty`}
              </h2>
              <p className="max-w-sm text-[13.5px] text-white/45">
                {searchQuery || formatFilter !== 'all'
                  ? 'Try clearing your filter or searching another title.'
                  : 'Discover anime, donghua, movies, dramas, and manga in Explore.'}
              </p>
              <Link
                href={mode === 'readlist' ? '/explore?realm=manga' : '/explore'}
                className="mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[13.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95"
              >
                <KagemiIcon name="explore" size={16} active />
                <span>Explore catalog</span>
              </Link>
            </motion.div>
          ) : (
            <motion.div
              key={`${mode}-${activeTab}-${viewMode}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
              className={
                viewMode === 'list' && !isContinueTab
                  ? 'flex flex-col gap-3'
                  : 'grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
              }
            >
              {displayedItems.map((item: any, idx: number) => {
                const key = item.id || item.anime_id || item.manga_id || idx;
                if (isContinueTab) {
                  if (mode === 'readlist') {
                    return (
                      <div key={key} style={{ contentVisibility: 'auto' }}>
                        <ContinueReadingCard
                          item={item}
                          onRemove={(id) => handleRemove(id, true)}
                        />
                      </div>
                    );
                  }
                  return (
                    <div key={key} style={{ contentVisibility: 'auto' }}>
                      <ContinueAnimeCard
                        anime={item}
                        onClick={(id, epId, type) =>
                          router.push(getWatchRoute(id, epId, type, item.title))
                        }
                        onRemove={(id) => handleRemove(id, true)}
                      />
                    </div>
                  );
                }

                if (mode === 'readlist') {
                  return (
                    <div key={key} style={{ contentVisibility: 'auto' }}>
                      <ReadlistCard
                        item={item}
                        viewMode={viewMode}
                        onStatusChange={handleStatusChange}
                        onRemove={(id) => handleRemove(id, false)}
                        onProgressUpdate={updateReadlistProgress}
                      />
                    </div>
                  );
                }

                return (
                  <div key={key} style={{ contentVisibility: 'auto' }}>
                    <WatchlistCard
                      item={item}
                      viewMode={viewMode}
                      onStatusChange={handleStatusChange}
                      onRemove={(id) => handleRemove(id, false)}
                      onProgressUpdate={updateLibraryProgress}
                    />
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Clear History Confirmation Modal (Portaled, Borderless Nholm UI) ── */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {clearModalOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setClearModalOpen(false)}
                className="fixed inset-0 z-[100010] flex items-center justify-center bg-black/72 p-4 backdrop-blur-xl"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 6 }}
                  transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-sm rounded-[32px] bg-[#111116] p-7 text-center shadow-[0_32px_90px_rgba(0,0,0,0.75)]"
                >
                  <KagemiIcon
                    name="trash"
                    size={38}
                    active
                    className="mx-auto mb-3 text-[#f87171]"
                  />
                  <h3 className="text-[20px] font-semibold text-white">
                    Clear continue history?
                  </h3>
                  <p className="mt-2 text-[13.5px] text-white/48">
                    This removes all items from your{' '}
                    {mode === 'readlist' ? 'continue reading' : 'continue watching'} list.
                  </p>
                  <div className="mt-6 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setClearModalOpen(false)}
                      className="h-11 flex-1 rounded-full bg-white/[0.08] text-[13.5px] font-semibold text-white hover:bg-white/[0.14] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleClearContinue}
                      className="h-11 flex-1 rounded-full bg-[#b91c1c] text-[13.5px] font-semibold text-white hover:bg-[#9b0b22] cursor-pointer"
                    >
                      Clear all
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      <Footer compact hideAds />
    </div>
  );
}
