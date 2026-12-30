"use client";

import React, { memo, useState, useEffect } from 'react';
import Link from 'next/link';
import { Play, Plus, Check } from 'lucide-react';
import { DramaCard } from '@/lib/omni';
import { getStreamUrl } from '@/lib/utils';
import { toast } from '@/lib/toast';
import {
  isInWatchlist,
  toggleWatchlist,
  subscribeWatchlist,
  recordTasteInteraction,
} from '@/lib/flixverseFeed';

interface MediaCardProps {
  item: DramaCard;
  priority?: boolean;
}

const MediaCard = memo(({ item, priority = false }: MediaCardProps) => {
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSaved(isInWatchlist(item.id));
    return subscribeWatchlist(() => {
      setSaved(isInWatchlist(item.id));
    });
  }, [item.id]);

  const isHindi = Boolean(
    item.isHindi ||
    item.audio?.includes('Hindi') ||
    /hindi/i.test(item.title)
  );
  const isMovie = Boolean(
    item.isMovie ||
    item.category === 'movie' ||
    item.type === 'Movie'
  );
  const watchHref = getStreamUrl(
    item.id,
    item.title,
    isMovie ? 'movie' : (item.type || 'drama')
  );

  const handleSave = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = toggleWatchlist(item);
    setSaved(next);
    if (next) {
      recordTasteInteraction(item);
      toast.success('Saved to watchlist');
    } else {
      toast.info('Removed from watchlist');
    }
  };

  // Single quiet metadata line beneath artwork (no icons, no boxes)
  const metaParts: string[] = [];
  if (item.year) metaParts.push(item.year);
  if (item.score && item.score !== 'N/A' && Number(item.score) > 0) metaParts.push(item.score);
  if (isHindi) metaParts.push('Hindi');

  // Tiny ~2KB thumbnail for GPU ambient color bleed around the poster
  const glowSrc = item.image
    ? item.image.replace(/\/t\/p\/[^/]+\//, '/t/p/w92/')
    : '';

  return (
    <Link
      href={watchHref}
      onClick={() => recordTasteInteraction(item)}
      className="m3-card m3-press group relative block w-full select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--m3-primary)] rounded-[24px]"
    >
      {/* Poster wrapper (allows real-media ambient glow to bleed softly outside) */}
      <div className="relative w-full">
        {glowSrc && (
          <img
            src={glowSrc}
            alt=""
            aria-hidden="true"
            className="m3-poster-glow pointer-events-none absolute inset-0 h-full w-full"
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
          />
        )}

        {/* Pure Borderless Poster Container */}
        <div
          className="m3-poster-wrap relative z-10 aspect-[2/3] w-full overflow-hidden rounded-[22px] sm:rounded-[24px]"
          style={{ backgroundColor: 'var(--m3-surface-container)' }}
        >
          {item.image ? (
            <img
              src={item.image}
              alt={item.title}
              className="m3-poster-img w-full h-full object-cover"
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
            />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center"
              style={{ color: 'var(--m3-on-surface-variant)' }}
            >
              <Play size={26} />
            </div>
          )}

          {/* Quiet Hover-Only Watchlist Button (no borders, pure tonal fill) */}
          <button
            type="button"
            onClick={handleSave}
            data-saved={saved ? 'true' : 'false'}
            aria-label={saved ? `Remove ${item.title} from watchlist` : `Save ${item.title} to watchlist`}
            className="m3-save-btn m3-press absolute bottom-2.5 right-2.5 w-9 h-9 rounded-full flex items-center justify-center shadow-lg"
            style={{
              backgroundColor: saved ? 'var(--m3-primary)' : 'rgba(12, 12, 16, 0.72)',
              color: saved ? 'var(--m3-on-primary)' : '#ffffff',
            }}
          >
            {saved ? <Check size={16} strokeWidth={2.75} /> : <Plus size={16} strokeWidth={2.25} />}
          </button>
        </div>
      </div>

      {/* Clean, Spacious Typography Below Artwork */}
      <div className="relative z-10 pt-2.5 px-1 flex flex-col gap-0.5">
        <h3
          className="m3-display text-[13.5px] sm:text-[14.5px] font-semibold leading-snug line-clamp-1"
          style={{ color: 'var(--m3-on-surface)' }}
        >
          {item.title}
        </h3>
        {metaParts.length > 0 && (
          <p
            className="m3-body text-[12px] font-medium leading-tight line-clamp-1"
            style={{ color: 'var(--m3-on-surface-variant)' }}
          >
            {metaParts.join(' · ')}
          </p>
        )}
      </div>
    </Link>
  );
});

MediaCard.displayName = 'MediaCard';
export default MediaCard;
