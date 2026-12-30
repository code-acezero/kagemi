'use client';

import { useEffect } from 'react';

interface GlideState {
  current: number;
  target: number;
  raf: number | null;
  last: number;
}

/**
 * Global Heavy-Weighted iOS Inertia Scroll Glide (Nholm UI).
 *
 * Mounted once in `src/app/layout.tsx` so every page, section, inner panel,
 * drawer, modal, and horizontal shelf naturally adapts the same silky momentum:
 * - Main viewport (`window.scrollY`)
 * - All inner vertical scroll regions (`overflow-y: auto|scroll`)
 * - All horizontal carousels & shelves (`overflow-x: auto|scroll` via deltaX or Shift+wheel)
 *
 * Respects `prefers-reduced-motion: reduce`, native touch momentum, inputs/zoom,
 * and cancels immediately on scrollbar drag or keyboard navigation.
 */
export default function IosScrollGlide() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const DAMPING = 0.16; // Smooth weighted glide without severe fast-scroll lag/ghosting
    const STOP_THRESHOLD = 0.5;
    const WHEEL_MULTIPLIER = 1.05;
    const MAX_LAG = 620;

    const winState: GlideState = {
      current: window.scrollY,
      target: window.scrollY,
      raf: null,
      last: 0,
    };

    // Cache window max scroll so rAF never forces a synchronous layout reflow every frame
    let cachedWinMax = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight
    );
    const updateWinMax = () => {
      cachedWinMax = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      if (winState.target > cachedWinMax) winState.target = cachedWinMax;
      if (winState.current > cachedWinMax) winState.current = cachedWinMax;
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateWinMax);
      resizeObserver.observe(document.body);
    }
    window.addEventListener('resize', updateWinMax, { passive: true });

    const elYStates = new WeakMap<HTMLElement, GlideState>();
    const elXStates = new WeakMap<HTMLElement, GlideState>();
    const activeEls = new Set<HTMLElement>();

    const isNativeControl = (el: EventTarget | null): boolean => {
      let node = el as HTMLElement | null;
      while (node && node !== document.body && node !== document.documentElement) {
        const tag = node.tagName;
        if (
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          tag === 'INPUT' ||
          node.isContentEditable ||
          node.dataset?.noGlide === 'true'
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const getScrollableY = (el: EventTarget | null, deltaY: number): HTMLElement | null => {
      let node = el as HTMLElement | null;
      while (node && node !== document.body && node !== document.documentElement) {
        const tag = node.tagName;
        if (tag !== 'IMG' && tag !== 'SVG' && tag !== 'PATH' && tag !== 'SPAN') {
          if (node.scrollHeight > node.clientHeight + 2) {
            const ov = window.getComputedStyle(node).overflowY;
            if (ov === 'auto' || ov === 'scroll') {
              const atTop = node.scrollTop <= 0.5 && deltaY < 0;
              const atBottom =
                node.scrollTop + node.clientHeight >= node.scrollHeight - 1 && deltaY > 0;
              if (!atTop && !atBottom) return node;
            }
          }
        }
        node = node.parentElement;
      }
      return null;
    };

    const getScrollableX = (el: EventTarget | null, deltaX: number): HTMLElement | null => {
      let node = el as HTMLElement | null;
      while (node && node !== document.body && node !== document.documentElement) {
        const tag = node.tagName;
        if (tag !== 'IMG' && tag !== 'SVG' && tag !== 'PATH' && tag !== 'SPAN') {
          if (node.scrollWidth > node.clientWidth + 2) {
            const ov = window.getComputedStyle(node).overflowX;
            if (ov === 'auto' || ov === 'scroll') {
              const atLeft = node.scrollLeft <= 0.5 && deltaX < 0;
              const atRight =
                node.scrollLeft + node.clientWidth >= node.scrollWidth - 1 && deltaX > 0;
              if (!atLeft && !atRight) return node;
            }
          }
        }
        node = node.parentElement;
      }
      return null;
    };

    const normalizeDelta = (e: WheelEvent, value: number) =>
      e.deltaMode === 1
        ? value * 32
        : e.deltaMode === 2
          ? value * window.innerHeight
          : value;

    const runGlide = (
      state: GlideState,
      getMax: () => number,
      apply: (pos: number) => void,
      onDone?: () => void
    ) => {
      if (state.raf !== null) return;
      state.last = 0;

      const tick = (now: number) => {
        const dt = state.last ? Math.min(32, now - state.last) : 16.67;
        state.last = now;
        const alpha = 1 - Math.pow(1 - DAMPING, dt / 16.67);
        const max = getMax();
        if (state.target > max) state.target = max;
        const diff = state.target - state.current;

        if (Math.abs(diff) <= STOP_THRESHOLD) {
          state.current = state.target;
          apply(state.current);
          state.raf = null;
          state.last = 0;
          onDone?.();
          return;
        }

        state.current += diff * alpha;
        apply(state.current);
        state.raf = window.requestAnimationFrame(tick);
      };

      state.raf = window.requestAnimationFrame(tick);
    };

    const cancelAll = () => {
      if (winState.raf !== null) {
        window.cancelAnimationFrame(winState.raf);
        winState.raf = null;
      }
      winState.current = window.scrollY;
      winState.target = window.scrollY;

      activeEls.forEach(el => {
        const sy = elYStates.get(el);
        if (sy && sy.raf !== null) {
          window.cancelAnimationFrame(sy.raf);
          sy.raf = null;
          sy.current = el.scrollTop;
          sy.target = el.scrollTop;
        }
        const sx = elXStates.get(el);
        if (sx && sx.raf !== null) {
          window.cancelAnimationFrame(sx.raf);
          sx.raf = null;
          sx.current = el.scrollLeft;
          sx.target = el.scrollLeft;
        }
      });
      activeEls.clear();
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (isNativeControl(e.target)) return;

      // Skip custom zoom widgets (e.g. avatar cropper / video players)
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest?.('[data-wheel-zoom="true"], .cursor-grab, .cursor-grabbing')) return;

      // Horizontal glide (native deltaX or Shift + vertical wheel)
      const wantsHorizontal =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) || (e.shiftKey && e.deltaY !== 0);

      if (wantsHorizontal) {
        const rawX = normalizeDelta(e, e.deltaX !== 0 ? e.deltaX : e.deltaY);
        const horiz = getScrollableX(e.target, rawX);
        if (!horiz) return;

        e.preventDefault();
        let state = elXStates.get(horiz);
        if (!state) {
          state = { current: horiz.scrollLeft, target: horiz.scrollLeft, raf: null, last: 0 };
          elXStates.set(horiz, state);
        }
        if (state.raf === null) {
          state.current = horiz.scrollLeft;
          state.target = horiz.scrollLeft;
        }
        const max = Math.max(0, horiz.scrollWidth - horiz.clientWidth);
        state.target = Math.max(0, Math.min(max, state.target + rawX * WHEEL_MULTIPLIER));
        activeEls.add(horiz);
        runGlide(
          state,
          () => Math.max(0, horiz.scrollWidth - horiz.clientWidth),
          pos => { horiz.scrollLeft = pos; },
          () => { activeEls.delete(horiz); }
        );
        return;
      }

      // Vertical glide on inner scrollable panel (chains to window at top/bottom edge)
      const rawY = normalizeDelta(e, e.deltaY);
      const inner = getScrollableY(e.target, e.deltaY);
      if (inner) {
        e.preventDefault();
        let state = elYStates.get(inner);
        if (!state) {
          state = { current: inner.scrollTop, target: inner.scrollTop, raf: null, last: 0 };
          elYStates.set(inner, state);
        }
        if (state.raf === null) {
          state.current = inner.scrollTop;
          state.target = inner.scrollTop;
        }
        const max = Math.max(0, inner.scrollHeight - inner.clientHeight);
        state.target = Math.max(0, Math.min(max, state.target + rawY * WHEEL_MULTIPLIER));
        activeEls.add(inner);
        runGlide(
          state,
          () => Math.max(0, inner.scrollHeight - inner.clientHeight),
          pos => { inner.scrollTop = pos; },
          () => { activeEls.delete(inner); }
        );
        return;
      }

      // Vertical glide on main page viewport
      if (
        document.body.style.overflow === 'hidden' ||
        document.documentElement.style.overflow === 'hidden'
      ) {
        return;
      }

      e.preventDefault();
      if (winState.raf === null) {
        winState.current = window.scrollY;
        winState.target = window.scrollY;
        updateWinMax();
      }
      const desired = Math.max(0, Math.min(cachedWinMax, winState.target + rawY * WHEEL_MULTIPLIER));
      // Clamp maximum inertia lag so fast flicks stay crisp with zero tearing
      winState.target = Math.max(
        Math.max(0, winState.current - MAX_LAG),
        Math.min(Math.min(cachedWinMax, winState.current + MAX_LAG), desired)
      );
      runGlide(
        winState,
        () => cachedWinMax,
        pos => { window.scrollTo({ top: pos, behavior: 'instant' as ScrollBehavior }); }
      );
    };

    const onExternalScroll = () => {
      if (winState.raf === null) {
        winState.current = window.scrollY;
        winState.target = window.scrollY;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'PageUp' ||
        e.key === 'PageDown' ||
        e.key === 'Home' ||
        e.key === 'End' ||
        e.key === ' '
      ) {
        cancelAll();
      }
    };

    const resetWindowScroll = () => {
      if (winState.raf !== null) {
        window.cancelAnimationFrame(winState.raf);
        winState.raf = null;
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      winState.current = 0;
      winState.target = 0;
      updateWinMax();
    };

    // Capture phase ensures nested stopPropagation handlers never break global glide
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('scroll', onExternalScroll, { passive: true });
    window.addEventListener('pointerdown', cancelAll, { passive: true });
    window.addEventListener('keydown', onKeyDown, { passive: true });
    window.addEventListener('kagemi-reset-scroll', resetWindowScroll);

    return () => {
      window.removeEventListener('wheel', onWheel, { capture: true } as EventListenerOptions);
      window.removeEventListener('scroll', onExternalScroll);
      window.removeEventListener('pointerdown', cancelAll);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('kagemi-reset-scroll', resetWindowScroll);
      window.removeEventListener('resize', updateWinMax);
      if (resizeObserver) resizeObserver.disconnect();
      cancelAll();
    };
  }, []);

  return null;
}
