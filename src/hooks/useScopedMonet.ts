'use client';

import { useEffect, RefObject } from 'react';
import {
  extractMonetSeed,
  buildMonetPalette,
  applyMonetToElement,
  resetMonetOnElement,
} from '@/lib/monetTheme';

function isUsablePoster(url?: string | null): boolean {
  if (!url) return false;
  if (url.includes('no-poster')) return false;
  if (url.startsWith('/')) return false;
  return /^https?:\/\//i.test(url);
}

/**
 * Extracts a Monet palette strictly from the given poster/backdrop URL and applies
 * it as scoped CSS custom properties ONLY on `ref.current`.
 *
 * When no usable poster is present, resets the element so it cleanly falls back
 * to Kagemi's main default site accent.
 */
export function useScopedMonet(
  ref: RefObject<HTMLElement | null>,
  imageUrl?: string | null,
  id?: string,
  title?: string
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (!isUsablePoster(imageUrl)) {
      resetMonetOnElement(el);
      return;
    }

    let cancelled = false;
    extractMonetSeed(imageUrl!, id || imageUrl!, title || '')
      .then((seed) => {
        if (!cancelled && ref.current) {
          applyMonetToElement(ref.current, buildMonetPalette(seed));
        }
      })
      .catch(() => {
        if (!cancelled && ref.current) {
          resetMonetOnElement(ref.current);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [ref, imageUrl, id, title]);
}
