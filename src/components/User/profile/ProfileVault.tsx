'use client';

import React, { useState, useMemo, useEffect, useCallback, memo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import KagemiCoin from '@/components/UIx/KagemiCoin';
import FantasyFrame from '@/components/User/FantasyFrame';
import UserTitleBadge, { resolveRankMonetAccent } from '@/components/ui/UserTitleBadge';
import { ALL_ATELIER_STORE_FRAMES, ATELIER_CATEGORIES } from '@/lib/atelierFrames';
import { getAvailableTitles, getEquippedTitle } from '@/lib/userTitles';
import { getDisplayName } from '@/lib/identity';
import { formatCompactNumber, ProfileRecord } from '@/lib/profileAlgorithm';
import { cn } from '@/lib/utils';

interface ProfileVaultProps {
  profile: ProfileRecord;
  purchasedFrames: string[];
  buyingFrameId: string | null;
  readOnly?: boolean;
  onFrameAction: (frame: { id: string; name: string; price: number }) => void;
  onEquipTitle: (title: string) => void;
  onToggleVisibility: (field: 'show_title' | 'show_level', nextVal: boolean) => void;
}

const PAGE_SIZE = 12;

interface FrameTileProps {
  frame: any;
  avatarUrl: string;
  owned: boolean;
  equipped: boolean;
  buying: boolean;
  readOnly?: boolean;
  onPreview: (frame: any) => void;
  onAction: (frame: { id: string; name: string; price: number }) => void;
}

const FrameTile = memo(function FrameTile({
  frame,
  avatarUrl,
  owned,
  equipped,
  buying,
  readOnly = false,
  onPreview,
  onAction,
}: FrameTileProps) {
  return (
    <div
      style={{
        contentVisibility: 'auto',
        containIntrinsicSize: '214px',
        contain: 'layout style',
      }}
      className={cn(
        'group flex flex-col items-center gap-3 rounded-[26px] p-4 sm:p-5 text-center transition-colors duration-150',
        equipped
          ? 'bg-white/[0.085]'
          : 'bg-white/[0.03] hover:bg-white/[0.065]'
      )}
    >
      {/* Clickable preview area — frozen unless hovered for butter-smooth low-end FPS */}
      <button
        type="button"
        onClick={() => onPreview(frame)}
        aria-label={`Preview ${frame.name}`}
        className="flex h-[98px] w-full flex-col items-center justify-center overflow-visible rounded-[18px] outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-[#b91c1c]/60"
      >
        <div className="flex h-[92px] w-[92px] items-center justify-center overflow-visible transition-transform duration-200 group-hover:scale-[1.06]">
          <FantasyFrame
            frameId={frame.id}
            avatarUrl={avatarUrl}
            size={80}
            previewMode
          />
        </div>
      </button>

      <button
        type="button"
        onClick={() => onPreview(frame)}
        className="min-w-0 w-full space-y-0.5 text-center cursor-pointer"
      >
        <p className="truncate text-[13.5px] font-semibold leading-tight text-white group-hover:text-[#f3e6cc] transition-colors">
          {frame.name}
        </p>
        <p className="text-[11.5px] text-white/40">
          {frame.rarity || `Tier ${frame.tier || 1}`}
        </p>
      </button>

      {readOnly ? (
        equipped ? (
          <span className="flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-white text-[12px] font-semibold text-[#09090b]">
            <KagemiIcon name="check" size={12} strokeWidth={2.8} />
            <span>Equipped</span>
          </span>
        ) : (
          <span className="flex h-8 w-full items-center justify-center rounded-full bg-white/[0.06] text-[12px] font-medium text-white/55">
            Owned
          </span>
        )
      ) : (
        <button
          type="button"
          disabled={buying}
          onClick={(e) => {
            e.stopPropagation();
            onAction(frame);
          }}
          className={cn(
            'flex h-8 w-full items-center justify-center gap-1.5 rounded-full text-[12px] font-semibold transition-transform active:scale-[0.97] cursor-pointer disabled:opacity-50',
            equipped
              ? 'bg-white text-[#09090b]'
              : owned
                ? 'bg-white/[0.1] text-white hover:bg-white/[0.18]'
                : 'bg-[#f3e6cc] text-[#161412] hover:brightness-105'
          )}
        >
          {buying ? (
            <span>Unlocking...</span>
          ) : equipped ? (
            <>
              <KagemiIcon name="check" size={12} strokeWidth={2.8} />
              <span>Equipped</span>
            </>
          ) : owned ? (
            <span>Equip</span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <KagemiCoin size={19} />
              <span>{frame.price}</span>
            </span>
          )}
        </button>
      )}
    </div>
  );
});

export default function ProfileVault({
  profile,
  purchasedFrames,
  buyingFrameId,
  readOnly = false,
  onFrameAction,
  onEquipTitle,
  onToggleVisibility,
}: ProfileVaultProps) {
  const [frameView, setFrameView] = useState<'owned' | 'store'>('owned');
  const [frameCategory, setFrameCategory] = useState<string>('all');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [frameSearch, setFrameSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [previewFrame, setPreviewFrame] = useState<any | null>(null);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Close collection dropdown on Escape
  useEffect(() => {
    if (!categoryMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCategoryMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [categoryMenuOpen]);

  const activeFrameView = readOnly ? 'owned' : frameView;

  const equippedTitle = getEquippedTitle(profile);
  const availableTitles = useMemo(() => getAvailableTitles(profile), [profile]);
  const displayName = getDisplayName(profile, 'Member');

  const ownedFramesList = useMemo(
    () =>
      ALL_ATELIER_STORE_FRAMES.filter(
        (f: any) => f.price <= 0 || purchasedFrames.includes(f.id)
      ),
    [purchasedFrames]
  );

  const filteredOwnedFrames = useMemo(() => {
    const q = frameSearch.trim().toLowerCase();
    return ownedFramesList.filter((f: any) => {
      if (frameCategory !== 'all' && f.category !== frameCategory) return false;
      if (!q) return true;
      return (
        String(f.name || '').toLowerCase().includes(q) ||
        String(f.rarity || f.tier || '').toLowerCase().includes(q)
      );
    });
  }, [ownedFramesList, frameCategory, frameSearch]);

  const storeFramesList = useMemo(() => {
    const q = frameSearch.trim().toLowerCase();
    return ALL_ATELIER_STORE_FRAMES.filter((f: any) => {
      const owned = f.price <= 0 || purchasedFrames.includes(f.id);
      if (owned) return false;
      if (frameCategory !== 'all' && f.category !== frameCategory) return false;
      if (!q) return true;
      return (
        String(f.name || '').toLowerCase().includes(q) ||
        String(f.rarity || f.tier || '').toLowerCase().includes(q)
      );
    });
  }, [frameCategory, frameSearch, purchasedFrames]);

  const displayedStoreFrames = useMemo(
    () => storeFramesList.slice(0, visibleCount),
    [storeFramesList, visibleCount]
  );

  const filteredFrames = activeFrameView === 'store' ? storeFramesList : filteredOwnedFrames;

  const ownedCount = ownedFramesList.length;

  const handleOpenPreview = useCallback((frame: any) => {
    setPreviewFrame(frame);
  }, []);

  const handleClosePreview = useCallback(() => {
    setPreviewFrame(null);
  }, []);

  const previewIndex = useMemo(() => {
    if (!previewFrame) return -1;
    return filteredFrames.findIndex((f: any) => f.id === previewFrame.id);
  }, [previewFrame, filteredFrames]);

  const goPrevPreview = useCallback(() => {
    if (previewIndex < 0 || filteredFrames.length <= 1) return;
    setSlideDir(-1);
    const nextIdx = (previewIndex - 1 + filteredFrames.length) % filteredFrames.length;
    setPreviewFrame(filteredFrames[nextIdx]);
  }, [previewIndex, filteredFrames]);

  const goNextPreview = useCallback(() => {
    if (previewIndex < 0 || filteredFrames.length <= 1) return;
    setSlideDir(1);
    const nextIdx = (previewIndex + 1) % filteredFrames.length;
    setPreviewFrame(filteredFrames[nextIdx]);
  }, [previewIndex, filteredFrames]);

  // Body scroll lock & keyboard navigation for bigger frame preview modal
  useEffect(() => {
    if (!previewFrame) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevDocOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClosePreview();
      else if (e.key === 'ArrowLeft') goPrevPreview();
      else if (e.key === 'ArrowRight') goNextPreview();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevDocOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [previewFrame, handleClosePreview, goPrevPreview, goNextPreview]);

  const currentEquippedFrame = useMemo(
    () => ALL_ATELIER_STORE_FRAMES.find((f: any) => f.id === profile.frame_id) || null,
    [profile.frame_id]
  );

  const previewOwned = previewFrame
    ? previewFrame.price <= 0 || purchasedFrames.includes(previewFrame.id)
    : false;
  const previewEquipped = previewFrame ? profile.frame_id === previewFrame.id : false;
  const previewCategoryName = previewFrame?.category
    ? (ATELIER_CATEGORIES as Record<string, { name: string }>)[previewFrame.category]?.name
    : undefined;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
      className="space-y-8 font-sans"
    >
      {/* ── 1. Compact Collection Summary (No duplicate Avatar/Name) ── */}
      <section className="flex flex-col gap-5 rounded-[30px] bg-white/[0.032] px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-6">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          {!readOnly && (
            <div className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-2 text-[22px] font-semibold leading-none text-[#f3e6cc] tabular-nums">
                <KagemiCoin size={24} />
                <span>{formatCompactNumber(profile.coins)}</span>
              </span>
              <span className="text-[12px] font-medium text-white/44">Balance</span>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-[22px] font-semibold leading-none text-white tabular-nums">
              {ownedCount}
              {!readOnly && (
                <span className="text-[14px] font-medium text-white/38">
                  {' '}/ {ALL_ATELIER_STORE_FRAMES.length}
                </span>
              )}
            </span>
            <span className="text-[12px] font-medium text-white/44">
              {readOnly ? 'Frames owned' : 'Frames unlocked'}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[22px] font-semibold leading-none text-white tabular-nums">
              {availableTitles.length}
            </span>
            <span className="text-[12px] font-medium text-white/44">
              {readOnly ? 'Titles earned' : 'Titles unlocked'}
            </span>
          </div>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-5 text-[13px]">
            <button
              type="button"
              onClick={() => onToggleVisibility('show_title', profile.show_title === false)}
              className="inline-flex items-center gap-2.5 text-white/80 cursor-pointer"
            >
              <span
                className={cn(
                  'relative h-5 w-9 rounded-full transition-colors',
                  profile.show_title !== false ? 'bg-[#b91c1c]' : 'bg-white/[0.15]'
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 h-4 w-4 rounded-full bg-[#09090b] transition-transform',
                    profile.show_title !== false ? 'left-[18px]' : 'left-0.5'
                  )}
                />
              </span>
              <span>Title</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleVisibility('show_level', profile.show_level === false)}
              className="inline-flex items-center gap-2.5 text-white/80 cursor-pointer"
            >
              <span
                className={cn(
                  'relative h-5 w-9 rounded-full transition-colors',
                  profile.show_level !== false ? 'bg-[#b91c1c]' : 'bg-white/[0.15]'
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 h-4 w-4 rounded-full bg-[#09090b] transition-transform',
                    profile.show_level !== false ? 'left-[18px]' : 'left-0.5'
                  )}
                />
              </span>
              <span>Level</span>
            </button>
          </div>
        )}
      </section>

      {/* ── 2. Profile Titles (Center-Aligned, Borderless Soft Tonal Cushions) ── */}
      <section className="rounded-[32px] bg-white/[0.025] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center justify-center gap-2 text-center">
          <KagemiIcon name="crown" size={40} active className="text-[#f3e6cc]" />
          <h3 className="text-[22px] sm:text-[25px] font-semibold leading-[1.15] text-white">
            Profile Titles
          </h3>
          <p className="text-[13px] leading-tight text-white/46">
            {availableTitles.length} unlocked · {readOnly ? 'Shown beside their name' : 'Displayed beside your name across Kagemi'}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-stretch justify-center gap-3.5 sm:gap-4">
          {availableTitles.map((t) => {
            const isActive = equippedTitle === t.title;
            const accent = resolveRankMonetAccent(t.title, {
              level: t.minLevel ?? 0,
              role: t.category === 'staff' ? 'admin' : undefined,
            });
            const metaLabel = isActive
              ? 'Equipped'
              : t.category === 'level' && t.minLevel
                ? `Lv. ${t.minLevel}`
                : t.category === 'staff'
                  ? 'Staff'
                  : t.category === 'former'
                    ? 'Honor'
                    : 'Special';

            return (
              <button
                key={t.id}
                type="button"
                disabled={readOnly}
                onClick={() => !readOnly && onEquipTitle(t.title)}
                style={isActive ? { backgroundColor: accent.bg } : undefined}
                className={cn(
                  'group relative inline-flex basis-[calc(50%-7px)] flex-1 max-w-[260px] min-w-[150px] sm:basis-[185px] flex-col items-center justify-center gap-1.5 rounded-[26px] px-5 py-5 text-center transition-all duration-200',
                  readOnly ? 'cursor-default' : 'active:scale-[0.96] cursor-pointer',
                  isActive
                    ? 'text-white'
                    : readOnly
                      ? 'bg-white/[0.04]'
                      : 'bg-white/[0.04] hover:bg-white/[0.085]'
                )}
              >
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-[15.5px] font-semibold leading-tight tracking-[0.01em]"
                  style={{ color: accent.text }}
                >
                  <span>
                    <span className="opacity-50">(</span>
                    <span>{t.title}</span>
                    <span className="opacity-50">)</span>
                  </span>
                  {isActive && (
                    <KagemiIcon name="check" size={14} strokeWidth={2.8} className="shrink-0" />
                  )}
                </span>

                <span
                  className={cn(
                    'text-[11.5px] font-medium leading-none',
                    isActive ? 'opacity-90' : 'text-white/40 group-hover:text-white/58'
                  )}
                  style={isActive ? { color: accent.text } : undefined}
                >
                  {metaLabel}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ── 3. Frames Section (Owned Gallery <-> Frame Store Switcher with Right Filters) ── */}
      <section className="space-y-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between px-1">
          <div className="flex shrink-0 items-center gap-3.5">
            <KagemiIcon
              name={activeFrameView === 'store' ? 'grid' : 'palette'}
              size={38}
              active
              className={cn(
                'shrink-0',
                activeFrameView === 'store' ? 'text-[#f3e6cc]' : 'text-white'
              )}
            />
            <div className="space-y-0.5">
              <h3 className="text-[22px] sm:text-[25px] font-semibold leading-[1.15] text-white">
                {activeFrameView === 'store'
                  ? 'Frame Store'
                  : readOnly
                    ? 'Owned Frames'
                    : 'Your Frames'}
              </h3>
              <p className="text-[13px] leading-tight text-white/46">
                {activeFrameView === 'store'
                  ? `${storeFramesList.length} frames available to unlock`
                  : `${filteredOwnedFrames.length} ${readOnly ? 'collected in their vault' : 'unlocked and ready to equip'}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 md:ml-auto md:flex-nowrap md:justify-end">
            {/* Custom Nholm UI Collection Dropdown (zero native <select> double arrows!) */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setCategoryMenuOpen((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={categoryMenuOpen}
                className={cn(
                  'flex h-11 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                  categoryMenuOpen || frameCategory !== 'all'
                    ? 'bg-white/[0.12] text-white'
                    : 'bg-white/[0.06] text-white/85 hover:bg-white/[0.11]'
                )}
              >
                <KagemiIcon name="layers" size={16} className="shrink-0 text-white/65" />
                <span>
                  {frameCategory === 'all'
                    ? 'All collections'
                    : (ATELIER_CATEGORIES as Record<string, { name: string }>)[frameCategory]?.name || 'Collection'}
                </span>
                <KagemiIcon
                  name="chevron-down"
                  size={15}
                  className={cn(
                    'shrink-0 text-white/55 transition-transform duration-200',
                    categoryMenuOpen ? 'rotate-180' : ''
                  )}
                />
              </button>

              <AnimatePresence>
                {categoryMenuOpen && (
                  <>
                    {/* Click-outside catcher */}
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setCategoryMenuOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                      role="listbox"
                      className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 overflow-hidden rounded-[24px] bg-[#141419]/95 p-1.5 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.7)]"
                    >
                      <div className="max-h-[300px] overflow-y-auto custom-scrollbar space-y-0.5">
                        <button
                          type="button"
                          role="option"
                          aria-selected={frameCategory === 'all'}
                          onClick={() => {
                            setFrameCategory('all');
                            setVisibleCount(PAGE_SIZE);
                            setCategoryMenuOpen(false);
                          }}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-[16px] px-3.5 py-2.5 text-left text-[13.5px] font-medium transition-colors cursor-pointer',
                            frameCategory === 'all'
                              ? 'bg-white text-[#09090b] font-semibold'
                              : 'text-white/80 hover:bg-white/[0.08] hover:text-white'
                          )}
                        >
                          <span>All collections</span>
                          {frameCategory === 'all' && (
                            <KagemiIcon name="check" size={14} strokeWidth={2.8} />
                          )}
                        </button>

                        {Object.entries(ATELIER_CATEGORIES).map(([key, cat]) => {
                          const isSelected = frameCategory === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setFrameCategory(key);
                                setVisibleCount(PAGE_SIZE);
                                setCategoryMenuOpen(false);
                              }}
                              className={cn(
                                'flex w-full items-center justify-between gap-2 rounded-[16px] px-3.5 py-2.5 text-left text-[13.5px] font-medium transition-colors cursor-pointer',
                                isSelected
                                  ? 'bg-white text-[#09090b] font-semibold'
                                  : 'text-white/80 hover:bg-white/[0.08] hover:text-white'
                              )}
                            >
                              <span className="truncate">{cat.name}</span>
                              {isSelected && (
                                <KagemiIcon name="check" size={14} strokeWidth={2.8} />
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

            {/* Search Input */}
            <div className="relative min-w-[160px] flex-1 md:w-52 md:flex-none">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/42">
                <KagemiIcon name="search" size={16} />
              </span>
              <input
                type="text"
                value={frameSearch}
                onChange={(e) => {
                  setFrameSearch(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder={activeFrameView === 'store' ? 'Search store...' : 'Search frames...'}
                className="h-11 w-full rounded-full bg-white/[0.06] pl-11 pr-4 text-[13.5px] text-white placeholder-white/40 outline-none transition-colors focus:bg-white/[0.11]"
              />
            </div>

            {/* Store / Your Frames Toggle Button (Owner Only) */}
            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  setFrameView((prev) => (prev === 'store' ? 'owned' : 'store'));
                  setVisibleCount(PAGE_SIZE);
                }}
                className={cn(
                  'flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-[13.5px] font-semibold whitespace-nowrap transition-all active:scale-95 cursor-pointer',
                  activeFrameView === 'store'
                    ? 'bg-white/[0.1] text-white hover:bg-white/[0.16]'
                    : 'bg-[#f3e6cc] text-[#161412] hover:brightness-105'
                )}
              >
                {activeFrameView === 'store' ? (
                  <>
                    <KagemiIcon name="chevron-left" size={16} />
                    <span>Your Frames</span>
                  </>
                ) : (
                  <>
                    <KagemiCoin size={19} />
                    <span>Store ({storeFramesList.length})</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {activeFrameView === 'owned' ? (
            <motion.div
              key="vault-owned-grid"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
            >
              {filteredOwnedFrames.length === 0 ? (
                <div className="rounded-[28px] bg-white/[0.025] py-16 text-center text-[14px] text-white/45">
                  {ownedFramesList.length === 0
                    ? readOnly
                      ? 'No frames collected yet.'
                      : 'You have not unlocked any frames yet.'
                    : 'No owned frames matched your filters.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                  {filteredOwnedFrames.map((frame: any) => (
                    <FrameTile
                      key={frame.id}
                      frame={frame}
                      avatarUrl={profile.avatar_url || ''}
                      owned
                      equipped={profile.frame_id === frame.id}
                      buying={buyingFrameId === frame.id}
                      readOnly={readOnly}
                      onPreview={handleOpenPreview}
                      onAction={onFrameAction}
                    />
                  ))}
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="vault-store-grid"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
              className="space-y-5"
            >
              {displayedStoreFrames.length === 0 ? (
                <div className="rounded-[28px] bg-white/[0.025] py-16 text-center text-[14px] text-white/45">
                  No store frames matched your filters.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                    {displayedStoreFrames.map((frame: any) => (
                      <FrameTile
                        key={frame.id}
                        frame={frame}
                        avatarUrl={profile.avatar_url || ''}
                        owned={false}
                        equipped={false}
                        buying={buyingFrameId === frame.id}
                        readOnly={false}
                        onPreview={handleOpenPreview}
                        onAction={onFrameAction}
                      />
                    ))}
                  </div>

                  {displayedStoreFrames.length < storeFramesList.length && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                        className="h-11 rounded-full bg-white/[0.07] px-7 text-[13.5px] font-semibold text-[#f3e6cc] transition-colors hover:bg-white/[0.14] cursor-pointer"
                      >
                        Load more ({storeFramesList.length - displayedStoreFrames.length} left)
                      </button>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* ── 4. Bigger Live Frame Preview Modal (Portaled above Navs & Scroll-Locked) ── */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {previewFrame && (
              <motion.div
                key="vault-frame-preview-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                onClick={handleClosePreview}
                className="fixed inset-0 z-[100010] flex items-center justify-center bg-black/74 p-4 backdrop-blur-xl overscroll-contain"
              >
                <motion.div
                  key="vault-frame-modal-card"
                  initial={{ opacity: 0, scale: 0.94, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 8 }}
                  transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative flex w-full max-w-[460px] flex-col rounded-[36px] bg-[#101015] p-6 sm:p-7 shadow-[0_32px_96px_rgba(0,0,0,0.78)]"
                >
                  {/* Top Bar: Centered Metadata + Close */}
                  <div className="relative flex min-h-[36px] items-center justify-center px-10">
                    <div className="flex min-w-0 items-center justify-center gap-2 text-center text-[12.5px] font-medium text-white/48">
                      <span className="truncate">
                        {[
                          previewFrame.rarity || `Tier ${previewFrame.tier || 1}`,
                          previewCategoryName,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {previewIndex >= 0 && filteredFrames.length > 1 && (
                        <span className="shrink-0 text-white/30 tabular-nums">
                          {previewIndex + 1} / {filteredFrames.length}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleClosePreview}
                      aria-label="Close preview"
                      className="absolute right-0 top-1/2 flex h-9 w-9 shrink-0 -translate-y-1/2 items-center justify-center rounded-full bg-white/[0.07] text-white/75 transition-colors hover:bg-white/[0.15] hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="close" size={16} />
                    </button>
                  </div>

                  {/* Center Showcase Stage: Arrows mathematically centered with large frame (NO level badge) */}
                  <div className="mt-4 flex items-center justify-between gap-2 sm:gap-4">
                    <button
                      type="button"
                      onClick={goPrevPreview}
                      disabled={filteredFrames.length <= 1}
                      aria-label="Previous frame"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/75 transition-all hover:bg-white/[0.14] hover:text-white active:scale-95 disabled:opacity-25 cursor-pointer"
                    >
                      <KagemiIcon name="chevron-left" size={18} />
                    </button>

                    <div className="relative flex h-[240px] w-[240px] shrink-0 items-center justify-center overflow-visible sm:h-[268px] sm:w-[268px]">
                      <AnimatePresence mode="wait" custom={slideDir} initial={false}>
                        <motion.div
                          key={previewFrame.id}
                          custom={slideDir}
                          initial={{ opacity: 0, x: slideDir * 32, scale: 0.92 }}
                          animate={{ opacity: 1, x: 0, scale: 1 }}
                          exit={{ opacity: 0, x: slideDir * -32, scale: 0.94 }}
                          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                          className="flex h-full w-full items-center justify-center overflow-visible"
                        >
                          <FantasyFrame
                            frameId={previewFrame.id}
                            avatarUrl={profile.avatar_url || ''}
                            showLevelTag={false}
                            size={240}
                            animate="always"
                          />
                        </motion.div>
                      </AnimatePresence>
                    </div>

                    <button
                      type="button"
                      onClick={goNextPreview}
                      disabled={filteredFrames.length <= 1}
                      aria-label="Next frame"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/75 transition-all hover:bg-white/[0.14] hover:text-white active:scale-95 disabled:opacity-25 cursor-pointer"
                    >
                      <KagemiIcon name="chevron-right" size={18} />
                    </button>
                  </div>

                  {/* Sliding Frame Metadata + Identity Caption */}
                  <div className="mt-4 min-h-[78px] overflow-hidden text-center">
                    <AnimatePresence mode="wait" custom={slideDir} initial={false}>
                      <motion.div
                        key={previewFrame.id}
                        custom={slideDir}
                        initial={{ opacity: 0, x: slideDir * 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: slideDir * -20 }}
                        transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
                        className="flex flex-col items-center gap-1.5"
                      >
                        <h3 className="text-[24px] font-semibold leading-[1.15] tracking-tight text-white">
                          {previewFrame.name}
                        </h3>
                        {previewFrame.description && (
                          <p className="max-w-xs text-[13.5px] leading-snug text-white/52">
                            {previewFrame.description}
                          </p>
                        )}
                        <p className="mt-0.5 inline-flex flex-wrap items-center justify-center gap-1.5 text-[12.5px] text-white/40">
                          <span>Previewing as</span>
                          <span className="font-semibold text-white/78">{displayName}</span>
                          {profile.show_title !== false && (
                            <UserTitleBadge
                              user={profile}
                              variant="bracket"
                              className="text-[12px]"
                            />
                          )}
                        </p>
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  {/* Full-width Primary Action Pill (Read-only status badge for public visitors) */}
                  {readOnly ? (
                    <div
                      className={cn(
                        'mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[14.5px] font-semibold',
                        previewEquipped
                          ? 'bg-white text-[#09090b]'
                          : 'bg-white/[0.07] text-white/75'
                      )}
                    >
                      {previewEquipped ? (
                        <>
                          <KagemiIcon name="check" size={16} strokeWidth={2.8} />
                          <span>Currently equipped</span>
                        </>
                      ) : (
                        <span>Owned by {displayName}</span>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={buyingFrameId === previewFrame.id}
                      onClick={() => onFrameAction(previewFrame)}
                      className={cn(
                        'mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[14.5px] font-semibold transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50',
                        previewEquipped
                          ? 'bg-white text-[#09090b]'
                          : previewOwned
                            ? 'bg-white/[0.12] text-white hover:bg-white/[0.2]'
                            : 'bg-[#f3e6cc] text-[#161412] hover:brightness-105'
                      )}
                    >
                      {buyingFrameId === previewFrame.id ? (
                        <span>Unlocking...</span>
                      ) : previewEquipped ? (
                        <>
                          <KagemiIcon name="check" size={16} strokeWidth={2.8} />
                          <span>Equipped</span>
                        </>
                      ) : previewOwned ? (
                        <span>Equip frame</span>
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          <KagemiCoin size={21} />
                          <span>Unlock for {previewFrame.price}</span>
                        </span>
                      )}
                    </button>
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </motion.div>
  );
}
