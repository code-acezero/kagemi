'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, type MotionStyle } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import {
  EXPLORE_REALMS,
  EXPLORE_SORT_OPTIONS,
  ExploreRealm,
  ExploreSort,
  FORMATS_BY_REALM,
  GENRES_BY_REALM,
  SEASONS,
  STATUS_OPTIONS,
  YEARS,
} from '@/lib/exploreEngine';
import { playGummyTap } from '@/lib/audioManager';
import { cn } from '@/lib/utils';

interface ExploreFilterBarProps {
  realm: ExploreRealm;
  genres: string[];
  format: string;
  status: string;
  season: string;
  year: string;
  sort: ExploreSort;
  activeFilterCount: number;
  onRealmChange: (r: ExploreRealm) => void;
  onGenresChange: (g: string[]) => void;
  onFormatChange: (f: string) => void;
  onStatusChange: (s: string) => void;
  onSeasonChange: (s: string) => void;
  onYearChange: (y: string) => void;
  onSortChange: (s: ExploreSort) => void;
  onReset: () => void;
}

const SHEET_STYLE: MotionStyle = {
  backgroundColor: 'rgba(20, 20, 25, 0.76)',
  backdropFilter: 'blur(32px) saturate(1.6)',
  WebkitBackdropFilter: 'blur(32px) saturate(1.6)',
  boxShadow: '0 32px 84px rgba(0, 0, 0, 0.65)',
};

export default function ExploreFilterBar({
  realm,
  genres,
  format,
  status,
  season,
  year,
  sort,
  activeFilterCount,
  onRealmChange,
  onGenresChange,
  onFormatChange,
  onStatusChange,
  onSeasonChange,
  onYearChange,
  onSortChange,
  onReset,
}: ExploreFilterBarProps) {
  const [openMenu, setOpenMenu] = useState<'filters' | 'sort' | null>(null);
  const [genreSearch, setGenreSearch] = useState('');
  const [mounted, setMounted] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (barRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const genreList = useMemo(() => {
    const base = GENRES_BY_REALM[realm] || GENRES_BY_REALM.all;
    if (!genreSearch.trim()) return base;
    const q = genreSearch.toLowerCase();
    return base.filter((g) => g.toLowerCase().includes(q));
  }, [realm, genreSearch]);

  const formatList = FORMATS_BY_REALM[realm] || FORMATS_BY_REALM.all;
  const showStatus = ['all', 'anime', 'donghua', 'manga', 'hindi'].includes(realm);
  const showSeason = realm === 'anime' || realm === 'donghua';
  const showYear = ['anime', 'donghua', 'cinema', 'drama'].includes(realm);
  const activeSortObj = EXPLORE_SORT_OPTIONS.find((s) => s.id === sort) || EXPLORE_SORT_OPTIONS[0];
  const facetCount =
    (realm !== 'all' ? 1 : 0) +
    genres.length +
    (format ? 1 : 0) +
    (status ? 1 : 0) +
    (season ? 1 : 0) +
    (year ? 1 : 0);

  return (
    <div ref={barRef} className="relative flex shrink-0 items-center gap-2">
      {/* Filters Trigger */}
      <button
        type="button"
        onClick={() => {
          playGummyTap();
          setGenreSearch('');
          setOpenMenu((p) => (p === 'filters' ? null : 'filters'));
        }}
        className={cn(
          'exp-press inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors',
          facetCount > 0
            ? 'bg-[#f3e6cc] text-[#161412] hover:bg-[#faf3e5]'
            : openMenu === 'filters'
              ? 'bg-white/14 text-white'
              : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
        )}
      >
        <KagemiIcon
          name="sliders"
          size={16}
          active={facetCount > 0}
          cutoutColor={facetCount > 0 ? '#f3e6cc' : '#09090b'}
        />
        <span className="hidden sm:inline">
          {facetCount > 0 ? `Filters (${facetCount})` : 'Filters'}
        </span>
      </button>

      {/* Sort Trigger */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            playGummyTap();
            setOpenMenu((p) => (p === 'sort' ? null : 'sort'));
          }}
          className={cn(
            'exp-press inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors',
            openMenu === 'sort'
              ? 'bg-white/14 text-white'
              : sort !== 'smart'
                ? 'bg-[#f3e6cc]/16 text-[#f3e6cc]'
                : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
          )}
        >
          <KagemiIcon name={activeSortObj.icon} size={15} />
          <span className="hidden sm:inline">{activeSortObj.label}</span>
        </button>

        <AnimatePresence>
          {openMenu === 'sort' && (
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
              style={SHEET_STYLE}
              className="absolute right-0 top-full z-50 mt-3 w-56 rounded-[28px] p-2.5 backdrop-blur-2xl"
            >
              {EXPLORE_SORT_OPTIONS.map((opt) => {
                const active = sort === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      playGummyTap();
                      onSortChange(opt.id);
                      setOpenMenu(null);
                    }}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[14px] font-medium transition-colors',
                      active
                        ? 'bg-[#f3e6cc] text-[#161412]'
                        : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                    )}
                  >
                    <KagemiIcon
                      name={opt.icon}
                      size={16}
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

      {/* Centered Frosted Filters Sheet (exact Notifications panel bg + blurred page backdrop below nav bars) */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {openMenu === 'filters' && (
              <div
                key="explore-filters-portal"
                className="fixed inset-0 z-[99990] flex items-center justify-center px-4 pb-[96px] pt-[76px] sm:px-6 sm:pb-[104px] sm:pt-[80px]"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: 'easeInOut' }}
                  onClick={() => setOpenMenu(null)}
                  className="fixed inset-0"
                  style={{
                    backgroundColor: 'rgba(6, 6, 9, 0.42)',
                    backdropFilter: 'blur(18px) saturate(1.25)',
                    WebkitBackdropFilter: 'blur(18px) saturate(1.25)',
                  }}
                />
                <motion.div
                  ref={panelRef}
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.96 }}
                  transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                  style={SHEET_STYLE}
                  className="relative z-10 flex w-full max-w-[740px] max-h-full flex-col overflow-hidden rounded-[32px]"
                >
            {/* Header (pinned — never clips) */}
            <div className="flex shrink-0 items-center justify-between px-6 pb-3 pt-5 sm:px-7">
              <div className="flex items-center gap-3">
                <h3 className="text-[20px] font-semibold tracking-tight text-white">Filters</h3>
                {facetCount > 0 && (
                  <span className="rounded-full bg-[#f3e6cc]/14 px-2.5 py-0.5 text-[12px] font-medium text-[#f3e6cc]">
                    {facetCount} active
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  setOpenMenu(null);
                }}
                aria-label="Close filters"
                className="exp-press flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 hover:bg-white/12 hover:text-white"
              >
                <KagemiIcon name="close" size={15} />
              </button>
            </div>

            {/* Body: Spacious 2-Column Scrollable Region (fits cleanly between nav bars) */}
            <div className="exp-list-feather grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto px-6 py-2 sm:px-7 md:grid-cols-12 md:gap-7">
              {/* Left Column: Media + Format + Status + Season */}
              <div className="space-y-6 md:col-span-5">
                {/* Media Realm */}
                <div className="space-y-2.5">
                  <p className="text-[13px] font-medium text-zinc-400">Media</p>
                  <div className="grid grid-cols-2 gap-2">
                    {EXPLORE_REALMS.map((r) => {
                      const active = realm === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            playGummyTap();
                            onRealmChange(r.id);
                          }}
                          className={cn(
                            'exp-press flex h-10 items-center gap-2 rounded-2xl px-3.5 text-[13.5px] font-medium transition-colors',
                            active
                              ? 'bg-[#f3e6cc] text-[#161412]'
                              : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white'
                          )}
                        >
                          <KagemiIcon
                            name={r.icon}
                            size={15}
                            active={active}
                            cutoutColor="#f3e6cc"
                          />
                          <span className="truncate">{r.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Format / Region */}
                <div className="space-y-2.5">
                  <p className="text-[13px] font-medium text-zinc-400">
                    {realm === 'drama' ? 'Region' : 'Format'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {formatList.map((f) => {
                      const active = format.toLowerCase() === f.id.toLowerCase();
                      return (
                        <button
                          key={f.id || 'all'}
                          type="button"
                          onClick={() => {
                            playGummyTap();
                            onFormatChange(f.id);
                          }}
                          className={cn(
                            'exp-press rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors',
                            active
                              ? 'bg-[#f3e6cc] text-[#161412]'
                              : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white'
                          )}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Status */}
                {showStatus && (
                  <div className="space-y-2.5">
                    <p className="text-[13px] font-medium text-zinc-400">Status</p>
                    <div className="flex flex-wrap gap-1.5">
                      {STATUS_OPTIONS.map((opt) => {
                        const active = status === opt.id;
                        return (
                          <button
                            key={opt.id || 'any'}
                            type="button"
                            onClick={() => {
                              playGummyTap();
                              onStatusChange(opt.id);
                            }}
                            className={cn(
                              'exp-press rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors',
                              active
                                ? 'bg-[#f3e6cc] text-[#161412]'
                                : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white'
                            )}
                          >
                            {opt.id ? opt.label : 'Any'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Season */}
                {showSeason && (
                  <div className="space-y-2.5">
                    <p className="text-[13px] font-medium text-zinc-400">Season</p>
                    <div className="flex flex-wrap gap-1.5">
                      {SEASONS.map((s) => {
                        const active = season === s.id;
                        return (
                          <button
                            key={s.id || 'any'}
                            type="button"
                            onClick={() => {
                              playGummyTap();
                              onSeasonChange(s.id);
                            }}
                            className={cn(
                              'exp-press rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors',
                              active
                                ? 'bg-[#f3e6cc] text-[#161412]'
                                : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white'
                            )}
                          >
                            {s.id ? s.label : 'Any'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Genres + Year */}
              <div className="space-y-6 md:col-span-7">
                {/* Genres */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[13px] font-medium text-zinc-400">Genres</p>
                    {genres.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          playGummyTap();
                          onGenresChange([]);
                        }}
                        className="text-[12.5px] font-medium text-[#f3e6cc] hover:underline"
                      >
                        Clear ({genres.length})
                      </button>
                    )}
                  </div>

                  <div className="flex h-10 items-center gap-2 rounded-full bg-white/[0.05] px-3.5 focus-within:bg-white/[0.08]">
                    <KagemiIcon name="search" size={14} className="shrink-0 text-zinc-400" />
                    <input
                      type="text"
                      value={genreSearch}
                      onChange={(e) => setGenreSearch(e.target.value)}
                      placeholder="Filter genres..."
                      className="w-full bg-transparent text-[13.5px] text-white placeholder-zinc-500 outline-none"
                    />
                    {genreSearch && (
                      <button
                        type="button"
                        onClick={() => setGenreSearch('')}
                        aria-label="Clear genre filter"
                        className="text-zinc-400 hover:text-white"
                      >
                        <KagemiIcon name="close" size={13} />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {genreList.map((g) => {
                      const checked = genres.some((x) => x.toLowerCase() === g.toLowerCase());
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            playGummyTap();
                            const next = checked
                              ? genres.filter((x) => x.toLowerCase() !== g.toLowerCase())
                              : realm === 'drama' &&
                                  ['Korean', 'Chinese', 'Japanese', 'Thai', 'Turkish'].includes(g)
                                ? [g]
                                : [...genres, g];
                            onGenresChange(next);
                          }}
                          className={cn(
                            'exp-press rounded-full px-3.5 py-1.5 text-[13.5px] font-medium transition-colors',
                            checked
                              ? 'bg-[#f3e6cc] text-[#161412]'
                              : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white'
                          )}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Year */}
                {showYear && (
                  <div className="space-y-2.5">
                    <p className="text-[13px] font-medium text-zinc-400">Release Year</p>
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                      <button
                        type="button"
                        onClick={() => {
                          playGummyTap();
                          onYearChange('');
                        }}
                        className={cn(
                          'col-span-2 rounded-2xl py-2 text-[13px] font-medium transition-colors',
                          !year
                            ? 'bg-[#f3e6cc] text-[#161412]'
                            : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white'
                        )}
                      >
                        Any year
                      </button>
                      {YEARS.slice(0, 16).map((y) => {
                        const active = year === y;
                        return (
                          <button
                            key={y}
                            type="button"
                            onClick={() => {
                              playGummyTap();
                              onYearChange(y);
                            }}
                            className={cn(
                              'rounded-2xl py-2 text-[13px] font-medium transition-colors',
                              active
                                ? 'bg-[#f3e6cc] text-[#161412]'
                                : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white'
                            )}
                          >
                            {y}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer Actions (pinned — never clips) */}
            <div className="flex shrink-0 items-center justify-between gap-3 px-6 pb-5 pt-3 sm:px-7">
              <button
                type="button"
                disabled={activeFilterCount === 0}
                onClick={() => {
                  playGummyTap();
                  onReset();
                  setOpenMenu(null);
                }}
                className="exp-press h-10 rounded-full px-4 text-[13.5px] font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-white disabled:pointer-events-none disabled:opacity-35"
              >
                Reset all
              </button>

              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  setOpenMenu(null);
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
    </div>
  );
}
