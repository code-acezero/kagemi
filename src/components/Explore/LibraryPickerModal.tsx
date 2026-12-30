'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { ExploreItem } from '@/lib/exploreEngine';
import {
  ExploreLibraryStatus,
  getExploreLibraryStatus,
  getLibraryStatusOptions,
  setExploreLibraryStatus,
} from '@/lib/exploreTaste';
import { playGummyTap } from '@/lib/audioManager';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

interface LibraryPickerModalProps {
  item: ExploreItem;
  open: boolean;
  onClose: () => void;
}

export default function LibraryPickerModal({ item, open, onClose }: LibraryPickerModalProps) {
  const [mounted, setMounted] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<ExploreLibraryStatus | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setCurrentStatus(getExploreLibraryStatus(item.key));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, item.key, onClose]);

  if (!mounted) return null;

  const isReader = item.realm === 'manga';
  const options = getLibraryStatusOptions(item.realm);
  const cleanTitle = (item.title || '')
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?|Dual\s*Audio)\)\s*/gi, ' ')
    .trim();

  const handleSelect = (status: ExploreLibraryStatus, label: string) => {
    playGummyTap();
    setExploreLibraryStatus(item, status);
    setCurrentStatus(status);
    toast.success(`Added to ${label}`);
    onClose();
  };

  const handleRemove = () => {
    playGummyTap();
    setExploreLibraryStatus(item, null);
    setCurrentStatus(null);
    toast.info('Removed from library');
    onClose();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          key="library-picker-portal"
          data-no-nav="true"
          className="fixed inset-0 z-[99990] flex items-center justify-center px-4 pb-[96px] pt-[76px]"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {/* Blurred page backdrop strictly below TopNav (100000) & LiquidDock (99999) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            onClick={onClose}
            className="fixed inset-0"
            style={{
              backgroundColor: 'rgba(6, 6, 9, 0.44)',
              backdropFilter: 'blur(18px) saturate(1.25)',
              WebkitBackdropFilter: 'blur(18px) saturate(1.25)',
            }}
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="relative z-10 w-full max-w-[380px] overflow-hidden rounded-[32px] p-5 sm:p-6"
            style={{
              backgroundColor: 'rgba(20, 20, 25, 0.78)',
              backdropFilter: 'blur(32px) saturate(1.6)',
              WebkitBackdropFilter: 'blur(32px) saturate(1.6)',
              boxShadow: '0 32px 84px rgba(0, 0, 0, 0.68)',
              fontFamily: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif',
            }}
          >
            {/* Header with mini poster preview */}
            <div className="mb-4 flex items-center gap-3.5">
              {item.poster && (
                <img
                  src={item.poster}
                  alt={cleanTitle}
                  className="h-14 w-11 shrink-0 rounded-2xl object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-zinc-400">
                  {isReader ? 'Read List' : 'Watchlist'}
                </p>
                <h3 className="line-clamp-1 text-[16px] font-semibold leading-snug text-white">
                  {cleanTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  onClose();
                }}
                aria-label="Close"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 transition-colors hover:bg-white/12 hover:text-white"
              >
                <KagemiIcon name="close" size={14} strokeWidth={2.6} />
              </button>
            </div>

            {/* Borderless status options */}
            <div className="space-y-1.5">
              {options.map((opt) => {
                const active = currentStatus === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelect(opt.id, opt.label)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-[14.5px] font-medium transition-all active:scale-[0.98]',
                      active
                        ? 'text-[var(--kagemi-accent-ink,#161412)]'
                        : 'bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1] hover:text-white'
                    )}
                    style={
                      active
                        ? { backgroundColor: 'var(--kagemi-accent, #f3e6cc)' }
                        : undefined
                    }
                  >
                    <KagemiIcon
                      name={opt.icon}
                      size={16}
                      active={active}
                      cutoutColor="var(--kagemi-accent, #f3e6cc)"
                    />
                    <span className="flex-1 text-left">{opt.label}</span>
                    {active && <KagemiIcon name="check" size={15} strokeWidth={3} />}
                  </button>
                );
              })}
            </div>

            {/* Remove action (only when already in library) */}
            {currentStatus && (
              <button
                type="button"
                onClick={handleRemove}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-white/[0.04] py-2.5 text-[13.5px] font-medium text-rose-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200 active:scale-[0.98]"
              >
                <KagemiIcon name="trash" size={15} />
                <span>Remove from library</span>
              </button>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
