'use client';

import React, { useRef, useState, useEffect } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { cn } from '@/lib/utils';
import { playTapSound } from '@/lib/audioManager';

export interface ReaderChapterRef {
  id: string;
  chapter: string;
  title?: string;
}

export function ReaderSpinner({
  label = 'Loading chapter...',
  light = false,
}: {
  label?: string;
  light?: boolean;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-36 text-center font-sans">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <svg
          viewBox="0 0 64 64"
          className="h-16 w-16 animate-spin"
          style={{ animationDuration: '1s' }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="readerRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#c8102e" />
              <stop offset="55%" stopColor="#db2777" />
              <stop offset="100%" stopColor="#9333ea" />
            </linearGradient>
          </defs>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="none"
            stroke={light ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.09)'}
            strokeWidth="4"
          />
          <path
            d="M32 6 A26 26 0 0 1 58 32"
            fill="none"
            stroke="url(#readerRingGrad)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
        <KagemiIcon
          name="manga"
          size={20}
          active
          className={cn('absolute', light ? 'text-[#1e293b]' : 'text-white')}
        />
      </div>
      <p className={cn('text-[14px] font-medium', light ? 'opacity-65' : 'text-white/55')}>
        {label}
      </p>
    </div>
  );
}

interface ReaderTopBarProps {
  backHref: string;
  seriesTitle: string;
  subtitle: string;
  currentChapterNum: string;
  chapters: ReaderChapterRef[];
  activeChapterId: string;
  onSelectChapter: (chap: ReaderChapterRef) => void;
  onPrevChapter?: () => void;
  onNextChapter?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  visible?: boolean;
  light?: boolean;
  surfaceClass?: string;
  rightSlot?: React.ReactNode;
}

export function ReaderTopBar({
  backHref,
  seriesTitle,
  subtitle,
  currentChapterNum,
  chapters,
  activeChapterId,
  onSelectChapter,
  onPrevChapter,
  onNextChapter,
  hasPrev = false,
  hasNext = false,
  visible = true,
  light = false,
  surfaceClass,
  rightSlot,
}: ReaderTopBarProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <header
      className={cn(
        'fixed top-0 inset-x-0 z-50 flex h-16 items-center justify-between gap-2 px-3 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.45)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] sm:px-5 font-sans',
        surfaceClass || (light ? 'bg-white/[0.92] text-[#1e293b]' : 'bg-[#09090b]/[0.92] text-white'),
        !visible && '-translate-y-full'
      )}
    >
      {/* Left: Back + Title Lockup */}
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <Link
          href={backHref}
          onClick={() => playTapSound()}
          aria-label="Back to series"
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors active:scale-95',
            light
              ? 'bg-black/[0.06] text-[#1e293b] hover:bg-black/[0.12]'
              : 'bg-white/[0.07] text-white hover:bg-white/[0.14]'
          )}
        >
          <KagemiIcon name="chevron-left" size={18} />
        </Link>

        <div className="flex min-w-0 flex-col justify-center">
          <Link
            href={backHref}
            className="truncate text-[14px] sm:text-[15px] font-semibold leading-tight hover:opacity-80 transition-opacity"
          >
            {seriesTitle}
          </Link>
          <span className="truncate text-[11.5px] leading-tight opacity-55">
            {subtitle}
          </span>
        </div>
      </div>

      {/* Center: Sleek Chapter Jumper Pill */}
      <div ref={menuRef} className="relative hidden md:flex items-center">
        <div
          className={cn(
            'flex items-center gap-0.5 rounded-full p-1',
            light ? 'bg-black/[0.06]' : 'bg-white/[0.07]'
          )}
        >
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => {
              playTapSound();
              onPrevChapter?.();
            }}
            aria-label="Previous chapter"
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/10 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
          >
            <KagemiIcon name="chevron-left" size={15} />
          </button>

          <button
            type="button"
            onClick={() => {
              playTapSound();
              setOpen((v) => !v);
            }}
            className="flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors hover:bg-white/10 cursor-pointer"
          >
            <span>Ch. {currentChapterNum}</span>
            <KagemiIcon
              name="chevron-down"
              size={13}
              className={cn('opacity-65 transition-transform duration-200', open && 'rotate-180')}
            />
          </button>

          <button
            type="button"
            disabled={!hasNext}
            onClick={() => {
              playTapSound();
              onNextChapter?.();
            }}
            aria-label="Next chapter"
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/10 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
          >
            <KagemiIcon name="chevron-right" size={15} />
          </button>
        </div>

        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
              className={cn(
                'absolute left-1/2 top-[calc(100%+8px)] z-50 w-60 -translate-x-1/2 overflow-hidden rounded-[24px] p-1.5 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.75)]',
                light ? 'bg-white/95 text-[#1e293b]' : 'bg-[#141419]/95 text-white'
              )}
            >
              <div className="max-h-72 overflow-y-auto custom-scrollbar space-y-0.5">
                {chapters.map((chap) => {
                  const isCurrent =
                    chap.id === activeChapterId || chap.chapter === currentChapterNum;
                  return (
                    <button
                      key={chap.id}
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setOpen(false);
                        onSelectChapter(chap);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-[16px] px-3.5 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer',
                        isCurrent
                          ? light
                            ? 'bg-[#09090b] text-white font-semibold'
                            : 'bg-white text-[#09090b] font-semibold'
                          : light
                            ? 'hover:bg-black/[0.06]'
                            : 'text-white/80 hover:bg-white/[0.08] hover:text-white'
                      )}
                    >
                      <span className="truncate">
                        Chapter {chap.chapter}
                        {chap.title && !chap.title.toLowerCase().startsWith('chapter')
                          ? ` · ${chap.title}`
                          : ''}
                      </span>
                      {isCurrent && <KagemiIcon name="check" size={14} strokeWidth={2.8} />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Right Slot */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">{rightSlot}</div>
    </header>
  );
}

interface ReaderChapterEndProps {
  chapterNum: string;
  chapterTitle?: string;
  seriesTitle: string;
  backHref: string;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  light?: boolean;
}

export function ReaderChapterEnd({
  chapterNum,
  chapterTitle,
  seriesTitle,
  backHref,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  light = false,
}: ReaderChapterEndProps) {
  return (
    <section
      aria-label="End of chapter navigation"
      className="relative mx-auto mt-16 mb-16 flex w-full max-w-2xl flex-col items-center px-4 text-center font-sans sm:mt-24 sm:mb-20"
    >
      {/* Whisper-soft crimson → purple ambient halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-44 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-[0.12] blur-[90px]"
        style={{
          background: 'radial-gradient(circle, #c8102e 0%, #9333ea 65%, transparent 100%)',
        }}
      />

      <span
        className={cn(
          'mb-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold',
          light ? 'bg-black/[0.06] text-[#1e293b]/70' : 'bg-white/[0.06] text-[#f3e6cc]'
        )}
      >
        <KagemiIcon name="check" size={13} strokeWidth={2.8} />
        <span>Chapter complete</span>
      </span>

      <h3 className="pb-0.5 text-[24px] sm:text-[30px] font-semibold leading-[1.12] tracking-tight">
        Finished Chapter {chapterNum}
      </h3>

      <p className="mt-2 max-w-md text-[13.5px] leading-relaxed opacity-55">
        {chapterTitle && !chapterTitle.toLowerCase().startsWith('chapter') ? (
          <>
            <span className="font-medium opacity-90">&ldquo;{chapterTitle}&rdquo;</span>
            <span className="mx-1.5">·</span>
          </>
        ) : null}
        Caught up with <span className="font-semibold opacity-90">{seriesTitle}</span>.
      </p>

      <div className="mt-7 flex w-full max-w-lg flex-col items-center justify-center gap-2.5 sm:flex-row">
        <button
          type="button"
          disabled={!hasPrev}
          onClick={() => {
            playTapSound();
            onPrev?.();
          }}
          className={cn(
            'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full px-5 text-[13.5px] font-semibold transition-all active:scale-95 disabled:opacity-25 disabled:pointer-events-none cursor-pointer sm:w-auto',
            light
              ? 'bg-black/[0.06] text-[#1e293b] hover:bg-black/[0.12]'
              : 'bg-white/[0.07] text-white/85 hover:bg-white/[0.14] hover:text-white'
          )}
        >
          <KagemiIcon name="chevron-left" size={15} />
          <span>Previous</span>
        </button>

        <Link
          href={backHref}
          onClick={() => playTapSound()}
          className={cn(
            'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full px-5 text-[13.5px] font-semibold transition-all active:scale-95 sm:w-auto',
            light
              ? 'bg-black/[0.06] text-[#1e293b] hover:bg-black/[0.12]'
              : 'bg-white/[0.07] text-white/85 hover:bg-white/[0.14] hover:text-white'
          )}
        >
          <KagemiIcon name="layers" size={15} />
          <span>All chapters</span>
        </Link>

        {hasNext ? (
          <button
            type="button"
            onClick={() => {
              playTapSound();
              onNext?.();
            }}
            className={cn(
              'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full px-6 text-[13.5px] font-semibold transition-transform active:scale-95 cursor-pointer sm:w-auto',
              light
                ? 'bg-[#09090b] text-white hover:bg-[#09090b]/90'
                : 'bg-white text-[#09090b] hover:bg-white/90'
            )}
          >
            <span>Next chapter</span>
            <KagemiIcon name="chevron-right" size={15} />
          </button>
        ) : (
          <span
            className={cn(
              'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full px-6 text-[13.5px] font-semibold sm:w-auto',
              light ? 'bg-black/[0.06] text-[#1e293b]/70' : 'bg-[#f3e6cc]/15 text-[#f3e6cc]'
            )}
          >
            <KagemiIcon name="badge-check" size={15} active />
            <span>Up to date</span>
          </span>
        )}
      </div>
    </section>
  );
}

interface ReaderBottomDockProps {
  label: string;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  visible?: boolean;
  light?: boolean;
  surfaceClass?: string;
}

export function ReaderBottomDock({
  label,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  visible = true,
  light = false,
  surfaceClass,
}: ReaderBottomDockProps) {
  return (
    <nav
      aria-label="Quick chapter navigation"
      className={cn(
        'fixed bottom-4 inset-x-3 z-40 mx-auto flex max-w-xs items-center justify-between rounded-full px-2 py-1.5 backdrop-blur-xl shadow-[0_16px_48px_rgba(0,0,0,0.78)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] font-sans',
        surfaceClass || (light ? 'bg-white/[0.94] text-[#1e293b]' : 'bg-[#111115]/[0.94] text-white'),
        !visible && 'translate-y-24'
      )}
    >
      <button
        type="button"
        disabled={!hasPrev}
        onClick={() => {
          playTapSound();
          onPrev?.();
        }}
        aria-label="Previous chapter"
        className={cn(
          'flex h-9 w-9 items-center justify-center rounded-full transition-colors active:scale-90 disabled:opacity-25 disabled:pointer-events-none cursor-pointer',
          light ? 'hover:bg-black/[0.08]' : 'hover:bg-white/[0.12]'
        )}
      >
        <KagemiIcon name="chevron-left" size={17} />
      </button>

      <span className="text-[12.5px] font-semibold opacity-80 tabular-nums">{label}</span>

      <button
        type="button"
        disabled={!hasNext}
        onClick={() => {
          playTapSound();
          onNext?.();
        }}
        aria-label="Next chapter"
        className={cn(
          'flex h-9 w-9 items-center justify-center rounded-full transition-colors active:scale-90 disabled:opacity-25 disabled:pointer-events-none cursor-pointer',
          light ? 'hover:bg-black/[0.08]' : 'hover:bg-white/[0.12]'
        )}
      >
        <KagemiIcon name="chevron-right" size={17} />
      </button>
    </nav>
  );
}
