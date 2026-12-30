'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

function getDestinationLabel(href: string): string {
  const path = href.split('?')[0].split('#')[0].toLowerCase();
  if (path === '/' || path === '/home') return 'Home';
  if (path.startsWith('/cinema') || path.startsWith('/movies')) return 'Flixverse';
  if (path.startsWith('/stream')) return 'Opening title';
  if (path.startsWith('/drama')) return 'Drama';
  if (path.startsWith('/manga')) return 'Mangvels';
  if (path.startsWith('/novel')) return 'Novels';
  if (path.startsWith('/shorts')) return 'Shorts';
  if (path.startsWith('/explore') || path.startsWith('/search')) return 'Explore';
  if (path.startsWith('/schedule')) return 'Schedule';
  if (path.startsWith('/social') || path.startsWith('/messages')) return 'Otakuverse';
  if (path.startsWith('/profile')) return 'Profile';
  if (path.startsWith('/library')) return 'Library';
  if (path.startsWith('/settings')) return 'Settings';
  if (path.startsWith('/watch')) return 'Opening episode';
  if (path.startsWith('/donghua')) return 'Donghua';
  if (path.startsWith('/hindi')) return 'Hindi Dub';
  if (path.startsWith('/anime')) return 'Anime';
  return 'Loading';
}

function emitIslandLoading(active: boolean, label?: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('kagemi-island-loading', { detail: { active, label } })
  );
}

/**
 * Headless navigation loading dispatcher.
 * Routes all route-switch loading indicators directly into TopNav's single
 * Dynamic Whisper Island (no separate floating loading pill).
 */
export default function NavigationLoader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const showDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (showDelayRef.current) {
      clearTimeout(showDelayRef.current);
      showDelayRef.current = null;
    }
    if (safetyRef.current) {
      clearTimeout(safetyRef.current);
      safetyRef.current = null;
    }
  };

  // Clear loading state on the Dynamic Island as soon as navigation completes
  useEffect(() => {
    clearTimers();
    emitIslandLoading(false);
  }, [pathname, searchParams]);

  // Global internal link interceptor with short grace delay (zero flash on instant routes)
  useEffect(() => {
    const startNav = (destLabel: string) => {
      clearTimers();
      showDelayRef.current = setTimeout(() => {
        emitIslandLoading(true, destLabel);
      }, 90);
      // Safety net so cancelled/aborted navigations never leave the island stuck
      safetyRef.current = setTimeout(() => {
        emitIslandLoading(false);
      }, 10000);
    };

    const handleAnchorClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const rawTarget = e.target as HTMLElement;
      // Ignore clicks on inner interactive controls (e.g. card "+" library buttons) nested inside links
      const innerControl = rawTarget?.closest('button:not([data-navigate]), input, select, textarea, [data-no-nav="true"]');
      const target = rawTarget?.closest('a, button[data-navigate]');
      if (!target) return;
      if (innerControl && target.contains(innerControl) && innerControl !== target) return;

      const href = target.getAttribute('href') || target.getAttribute('data-href');
      if (!href || !href.startsWith('/') || href.startsWith('//')) return;

      const currentUrl = window.location.pathname + window.location.search;
      if (href === currentUrl) return;
      if (target.getAttribute('target') === '_blank') return;

      startNav(getDestinationLabel(href));
    };

    const handleNavStart = (e: Event) => {
      const detail = (e as CustomEvent<{ label?: string; href?: string }>)?.detail;
      const nextLabel = detail?.label || (detail?.href ? getDestinationLabel(detail.href) : 'Loading');
      startNav(nextLabel);
    };

    window.addEventListener('click', handleAnchorClick, { capture: true });
    window.addEventListener('shadow-nav-start', handleNavStart);

    return () => {
      clearTimers();
      emitIslandLoading(false);
      window.removeEventListener('click', handleAnchorClick, { capture: true });
      window.removeEventListener('shadow-nav-start', handleNavStart);
    };
  }, []);

  return null;
}
