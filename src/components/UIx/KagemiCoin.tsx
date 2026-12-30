'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface KagemiCoinProps {
  size?: number;
  className?: string;
  alt?: string;
}

/**
 * High-end Kagemi currency medallion (brushed champagne gold, obsidian core, mint rim).
 * Transparent PNG asset generated via Nano Banana at `/images/kagemi-coin.png`.
 */
export function KagemiCoin({ size = 18, className, alt = 'Kagemi Coin' }: KagemiCoinProps) {
  return (
    <img
      src="/images/kagemi-coin.png"
      alt={alt}
      width={size}
      height={size}
      draggable={false}
      decoding="async"
      style={{ width: size, height: size }}
      className={cn(
        'inline-block shrink-0 select-none object-contain align-middle pointer-events-none',
        className
      )}
    />
  );
}

export default KagemiCoin;
