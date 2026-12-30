'use client';

import React, { useRef, useState, useEffect, useCallback, useLayoutEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion, useMotionValue, useSpring, useReducedMotion } from 'framer-motion';
import { playGummyTap } from '@/lib/audioManager';
import { useSettings } from '@/hooks/useSettings';
import { cn } from '@/lib/utils';
import KagemiIcon, { KagemiIconName } from '@/components/UIx/KagemiIcons';

type DockId = 'schedule' | 'manga' | 'anime' | 'home' | 'cinema' | 'shorts' | 'social';

export interface DockItem {
  id: DockId;
  icon: KagemiIconName;
  label: string;
  path: string;
}

function DockLabel({
  label,
  active,
  displayFont,
}: {
  label: string;
  active: boolean;
  displayFont: React.CSSProperties;
}) {
  const innerRef = useRef<HTMLSpanElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    setMeasuredWidth(el.scrollWidth);
  }, [label]);

  return (
    <span
      aria-hidden={!active}
      className="inline-flex items-center overflow-hidden pointer-events-none shrink-0"
      style={{
        width: active ? measuredWidth : 0,
        marginLeft: active ? 10 : 0,
        opacity: active ? 1 : 0,
        transition:
          'width 340ms cubic-bezier(0.22, 1, 0.36, 1), margin-left 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
      }}
    >
      <span
        ref={innerRef}
        style={displayFont}
        className="inline-flex items-center text-[15.5px] font-semibold tracking-tight whitespace-nowrap leading-none translate-y-[0.5px]"
      >
        {label}
      </span>
    </span>
  );
}

export const DOCK_ITEMS: DockItem[] = [
  { id: 'schedule', icon: 'schedule', label: 'Schedule', path: '/schedule' },
  { id: 'manga', icon: 'manga', label: 'Mangvels', path: '/manga' },
  { id: 'anime', icon: 'anime', label: 'Anime', path: '/anime' },
  { id: 'home', icon: 'home', label: 'Home', path: '/home' },
  { id: 'cinema', icon: 'cinema', label: 'Flixverse', path: '/cinema' },
  { id: 'shorts', icon: 'shorts', label: 'Shorts', path: '/shorts' },
  { id: 'social', icon: 'social', label: 'Otakuverse', path: '/social' },
];

export function matchDockIndex(pathname: string): number {
  const homeIdx = DOCK_ITEMS.findIndex(item => item.id === 'home');
  if (!pathname || pathname === '/' || pathname === '/home') return homeIdx;
  if (pathname.startsWith('/explore') || pathname.startsWith('/search')) return -1;
  const idx = DOCK_ITEMS.findIndex(item => {
    if (item.id === 'anime') {
      return (
        pathname.startsWith('/anime') ||
        pathname.startsWith('/watch') ||
        pathname.startsWith('/donghua') ||
        pathname.startsWith('/hindi')
      );
    }
    if (item.id === 'cinema') {
      return (
        pathname.startsWith('/cinema') ||
        pathname.startsWith('/drama') ||
        pathname.startsWith('/movies') ||
        pathname.startsWith('/stream')
      );
    }
    if (item.id === 'shorts') return pathname.startsWith('/shorts');
    if (item.id === 'manga') return pathname.startsWith('/manga') || pathname.startsWith('/novel');
    if (item.id === 'social') return pathname.startsWith('/social') || pathname.startsWith('/messages');
    return pathname === item.path || pathname.startsWith(item.path);
  });
  return idx === -1 ? homeIdx : idx;
}

interface LiquidDockProps {
  variant: 'desktop' | 'mobile';
}

/**
 * iOS 26 Liquid Glass Bottom Dock with custom puffed rounded icons and
 * true horizontal drag-glide lens physics (velocity stretch + rubber settle).
 */
export default function LiquidDock({ variant }: LiquidDockProps) {
  const pathname = usePathname() || '/home';
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const { settings } = useSettings();
  const isLight = settings.themeMode === 'light';

  const trackRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const draggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const didDragRef = useRef(false);
  const lastXRef = useRef(0);
  const lastTimeRef = useRef(0);
  const resetStretchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const routeActiveIdx = matchDockIndex(pathname);
  const [optimisticIdx, setOptimisticIdx] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const activeIdx = optimisticIdx !== null ? optimisticIdx : routeActiveIdx;

  useEffect(() => {
    setOptimisticIdx(null);
  }, [pathname]);

  const rawX = useMotionValue(0);
  const rawW = useMotionValue(variant === 'desktop' ? 92 : 48);
  const rawScaleX = useMotionValue(1);
  const rawScaleY = useMotionValue(1);

  const springConfig = prefersReduced
    ? { stiffness: 1000, damping: 80, mass: 0.5 }
    : { stiffness: 340, damping: 42, mass: 0.9 };

  const lensX = useSpring(rawX, springConfig);
  const lensW = useSpring(rawW, springConfig);
  const lensScaleX = useSpring(rawScaleX, { stiffness: 520, damping: 24, mass: 0.5 });
  const lensScaleY = useSpring(rawScaleY, { stiffness: 520, damping: 24, mass: 0.5 });

  const [lensReady, setLensReady] = useState(false);

  const snapLensToIndex = useCallback((idx: number, instant = false) => {
    if (idx < 0) {
      setLensReady(false);
      return;
    }
    const track = trackRef.current;
    const el = itemRefs.current[idx];
    if (!track || !el) return;
    const tRect = track.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const targetX = eRect.left - tRect.left;
    const targetW = eRect.width;

    if (instant) {
      rawX.jump(targetX);
      rawW.jump(targetW);
      lensX.jump(targetX);
      lensW.jump(targetW);
    } else {
      rawX.set(targetX);
      rawW.set(targetW);
    }
    setLensReady(true);
  }, [rawX, rawW, lensX, lensW]);

  useLayoutEffect(() => {
    snapLensToIndex(activeIdx, !lensReady);
    const raf = requestAnimationFrame(() => snapLensToIndex(activeIdx, false));
    return () => cancelAnimationFrame(raf);
  }, [activeIdx, snapLensToIndex, lensReady]);

  useEffect(() => {
    const onResize = () => snapLensToIndex(activeIdx, true);
    window.addEventListener('resize', onResize);

    // Track smooth label collapse/expand width changes so the sliding lens stays locked to the pill
    const el = activeIdx >= 0 ? itemRefs.current[activeIdx] : null;
    const track = trackRef.current;
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && (el || track)) {
      ro = new ResizeObserver(() => {
        snapLensToIndex(activeIdx, false);
      });
      if (el) ro.observe(el);
      if (track) ro.observe(track);
    }

    return () => {
      window.removeEventListener('resize', onResize);
      if (ro) ro.disconnect();
    };
  }, [activeIdx, snapLensToIndex]);

  useEffect(() => {
    return () => {
      if (resetStretchTimerRef.current) clearTimeout(resetStretchTimerRef.current);
    };
  }, []);

  const findNearestIndex = (clientX: number): number => {
    let best = activeIdx;
    let bestDist = Infinity;
    for (let i = 0; i < DOCK_ITEMS.length; i++) {
      const el = itemRefs.current[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const center = r.left + r.width / 2;
      const d = Math.abs(clientX - center);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };

  const applyVelocityStretch = (dx: number, dt: number) => {
    if (prefersReduced || dt <= 0) return;
    const speed = Math.min(2.2, Math.abs(dx / dt));
    rawScaleX.set(1 + speed * 0.14);
    rawScaleY.set(1 - speed * 0.07);
    if (resetStretchTimerRef.current) clearTimeout(resetStretchTimerRef.current);
    resetStretchTimerRef.current = setTimeout(() => {
      rawScaleX.set(1);
      rawScaleY.set(1);
    }, 90);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    draggingRef.current = true;
    didDragRef.current = false;
    dragStartXRef.current = e.clientX;
    lastXRef.current = e.clientX;
    lastTimeRef.current = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const distFromStart = Math.abs(e.clientX - dragStartXRef.current);
    if (distFromStart > 6 && !didDragRef.current) {
      didDragRef.current = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }
    if (!didDragRef.current) return;

    const now = performance.now();
    applyVelocityStretch(e.clientX - lastXRef.current, now - lastTimeRef.current);
    lastXRef.current = e.clientX;
    lastTimeRef.current = now;

    const track = trackRef.current;
    if (!track) return;
    const tRect = track.getBoundingClientRect();
    const w = rawW.get();
    const clampedX = Math.max(0, Math.min(tRect.width - w, e.clientX - tRect.left - w / 2));
    rawX.set(clampedX);

    const nearest = findNearestIndex(e.clientX);
    if (nearest !== activeIdx) {
      setOptimisticIdx(nearest);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    rawScaleX.set(1);
    rawScaleY.set(1);

    if (didDragRef.current) {
      const targetIdx = findNearestIndex(e.clientX);
      const item = DOCK_ITEMS[targetIdx];
      setIsDragging(false);
      setOptimisticIdx(targetIdx);
      snapLensToIndex(targetIdx, false);
      if (item && !pathname.startsWith(item.path)) {
        playGummyTap();
        router.push(item.path);
      }
      setTimeout(() => {
        didDragRef.current = false;
      }, 60);
    } else {
      setIsDragging(false);
    }
  };

  const isDesktop = variant === 'desktop';
  const displayFont = {
    fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif',
  };
  const cutoutColor = isLight ? '#09090b' : '#ffffff';

  return (
    <div
      className={cn(
        'relative rounded-full select-none touch-none',
        isDesktop ? 'w-auto p-2' : 'w-full p-1.5'
      )}
      style={{
        backgroundColor: isLight
          ? 'rgba(248, 248, 250, 0.84)'
          : 'rgba(18, 18, 22, 0.82)',
        backdropFilter: 'blur(12px) saturate(1.2)',
        WebkitBackdropFilter: 'blur(12px) saturate(1.2)',
        boxShadow: isLight
          ? 'inset 0 1px 0 rgba(255,255,255,0.85), 0 14px 32px -10px rgba(0,0,0,0.16)'
          : 'inset 0 1px 0 rgba(255,255,255,0.14), 0 16px 36px -10px rgba(0,0,0,0.68)',
      }}
    >
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={cn(
          'relative flex items-center',
          isDesktop ? 'gap-1.5' : 'justify-between w-full'
        )}
      >
        {/* Sliding Liquid Glass Lens Indicator */}
        {lensReady && (
          <motion.div
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-0 rounded-full pointer-events-none z-0"
            style={{
              x: lensX,
              width: lensW,
              scaleX: lensScaleX,
              scaleY: lensScaleY,
              backgroundColor: isDragging
                ? isLight
                  ? 'rgba(18, 18, 22, 0.88)'
                  : 'rgba(255, 255, 255, 0.92)'
                : isLight
                  ? '#09090b'
                  : '#ffffff',
              boxShadow: isDragging
                ? '0 8px 24px -4px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.65)'
                : '0 4px 14px -4px rgba(0,0,0,0.32)',
              willChange: 'transform, width',
            }}
          />
        )}

        {DOCK_ITEMS.map((item, idx) => {
          const isActive = idx === activeIdx;

          return (
            <Link
              key={item.id}
              ref={el => {
                itemRefs.current[idx] = el;
              }}
              href={item.path}
              prefetch={true}
              aria-label={item.label}
              onPointerEnter={() => {
                try { router.prefetch(item.path); } catch {}
              }}
              onClick={e => {
                if (didDragRef.current) {
                  e.preventDefault();
                  return;
                }
                playGummyTap();
                if (idx !== activeIdx) {
                  setOptimisticIdx(idx);
                  snapLensToIndex(idx, false);
                }
              }}
              className={cn(
                'relative z-10 flex items-center justify-center rounded-full outline-none select-none ios-tap',
                isDesktop
                  ? cn('h-12 transition-[padding,color] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)]', isActive ? 'px-5' : 'px-4')
                  : cn('h-12 flex-1 sm:flex-initial transition-[padding,color] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)]', isActive ? 'sm:px-4' : 'sm:px-3.5'),
                isActive
                  ? isLight ? 'text-white' : 'text-[#09090b]'
                  : isLight
                    ? 'text-zinc-600 hover:text-zinc-950'
                    : 'text-zinc-300/85 hover:text-white'
              )}
              draggable={false}
            >
              <span className="inline-flex shrink-0 items-center justify-center">
                <KagemiIcon
                  name={item.icon}
                  active={isActive}
                  size={isDesktop ? 26 : 24}
                  strokeWidth={isDesktop ? 2.55 : undefined}
                  cutoutColor={cutoutColor}
                />
              </span>

              {isDesktop ? (
                <DockLabel
                  label={item.label}
                  active={isActive}
                  displayFont={displayFont}
                />
              ) : (
                <span className="hidden sm:inline-flex">
                  <DockLabel
                    label={item.label}
                    active={isActive}
                    displayFont={displayFont}
                  />
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
