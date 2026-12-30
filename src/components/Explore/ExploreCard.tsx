'use client';

import React, { memo, useEffect, useState } from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import LibraryPickerModal from '@/components/Explore/LibraryPickerModal';
import { ExploreItem } from '@/lib/exploreEngine';
import {
  isExploreSaved,
  recordExploreInteraction,
  subscribeExploreState,
} from '@/lib/exploreTaste';
import { playGummyTap } from '@/lib/audioManager';
import {
  extractMonetSeed,
  buildMonetPalette,
  applyMonetToElement,
  resetMonetOnElement,
} from '@/lib/monetTheme';
import { cn } from '@/lib/utils';

interface ExploreCardProps {
  item: ExploreItem;
  showRealmLabel?: boolean;
  priority?: boolean;
  className?: string;
}

function cleanCardTitle(raw: string): string {
  return (raw || '')
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?|Dual\s*Audio)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTypeLabel(raw?: string): string | null {
  if (!raw) return null;
  const f = raw.toUpperCase().trim().replace(/_/g, ' ');
  if (['TV', 'OVA', 'ONA'].includes(f)) return f;
  if (f === 'TV SHORT') return 'TV Short';
  if (f === 'MOVIE') return 'Movie';
  if (f === 'SPECIAL') return 'Special';
  if (f === 'SERIES') return 'Series';
  if (f === 'MANGA') return 'Manga';
  if (f === 'MANHWA') return 'Manhwa';
  if (f === 'MANHUA') return 'Manhua';
  if (f === 'WEBTOON') return 'Webtoon';
  if (f === 'COMIC') return 'Comic';
  if (f === 'SHORT') return 'Short';
  return f.charAt(0) + f.slice(1).toLowerCase();
}

const ExploreCard = memo(function ExploreCard({
  item,
  priority = false,
  className,
}: ExploreCardProps) {
  const [saved, setSaved] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [imgSrc, setImgSrc] = useState(item.poster || '/images/no-poster.png');

  useEffect(() => {
    setImgSrc(item.poster || '/images/no-poster.png');
  }, [item.poster]);

  useEffect(() => {
    setSaved(isExploreSaved(item.key));
    return subscribeExploreState(() => {
      setSaved(isExploreSaved(item.key));
    });
  }, [item.key]);

  const handleSave = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    playGummyTap();
    setPickerOpen(true);
  };

  const displayTitle = cleanCardTitle(item.title);
  const typeTag = formatTypeLabel(item.format);
  const isEpisodic =
    item.realm === 'anime' ||
    item.realm === 'donghua' ||
    item.realm === 'drama' ||
    item.realm === 'hindi' ||
    item.realm === 'shorts' ||
    (item.realm === 'cinema' && item.format === 'SERIES');

  const hasSub = Boolean(isEpisodic && item.subCount && item.subCount > 0);
  const hasDub = Boolean(isEpisodic && item.dubCount && item.dubCount > 0);
  const totalEp = isEpisodic ? (item.totalEpisodes || item.episodeCount) : undefined;
  const isMature = Boolean(
    item.ageRating && /^(R|R\+|18\+|17\+|NC-17|TV-MA)$/i.test(item.ageRating.trim())
  );

  const isReader = item.realm === 'manga';

  // Deduplicated quiet metadata: avoid repeating e.g. "12 EP · cc 12"
  const showTotal =
    Boolean(totalEp && totalEp > 0) &&
    totalEp !== item.subCount &&
    totalEp !== item.dubCount;

  const metaParts: string[] = [];
  if (item.year) metaParts.push(String(item.year));
  if (showTotal) metaParts.push(`${totalEp} EP`);
  if (item.score && item.score > 0) metaParts.push(item.score.toFixed(1));

  return (
    <Link
      href={item.href}
      onMouseEnter={(e) => {
        const el = e.currentTarget;
        const poster = item.poster || '';
        if (!poster || poster.includes('no-poster') || !/^https?:\/\//i.test(poster)) {
          resetMonetOnElement(el);
          return;
        }
        extractMonetSeed(poster, item.id, item.title)
          .then((seed) => applyMonetToElement(el, buildMonetPalette(seed)))
          .catch(() => resetMonetOnElement(el));
      }}
      onClick={() => {
        playGummyTap();
        recordExploreInteraction(item);
      }}
      className={cn(
        'exp-card exp-press group relative block w-full select-none rounded-[24px] outline-none focus-visible:opacity-90 sm:rounded-[26px]',
        className
      )}
    >
      <div className="exp-card-wrap relative aspect-[3/4] w-full overflow-hidden rounded-[22px] bg-[#121216] sm:rounded-[26px]">
        {/* Full-bleed poster with silky hover lift */}
        <img
          src={imgSrc}
          alt={displayTitle}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => {
            if (imgSrc !== '/images/no-poster.png') setImgSrc('/images/no-poster.png');
          }}
          className="exp-card-img absolute inset-0 h-full w-full object-cover object-top transition-[transform,filter] duration-500 ease-out group-hover:scale-[1.045] group-hover:brightness-[1.06]"
        />

        {/* Subtle top feather scrim */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-20"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,11,0.5) 0%, rgba(9,9,11,0.12) 55%, rgba(9,9,11,0) 100%)',
          }}
        />

        {/* Silky multi-stop feathered bottom scrim */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%]"
          style={{
            background:
              'linear-gradient(180deg, rgba(10,10,13,0) 0%, rgba(10,10,13,0.14) 30%, rgba(10,10,13,0.58) 60%, rgba(10,10,13,0.88) 84%, rgba(10,10,13,0.97) 100%)',
          }}
        />

        {/* Subtle frosted hover veil: blur activates only on hover so resting cards stay 0-cost */}
        <div className="exp-card-veil pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#09090b]/[0.2] opacity-0 transition-opacity duration-200 ease-out group-hover:opacity-100 group-hover:backdrop-blur-[4px] group-hover:backdrop-saturate-[1.2]">
          {/* Centered frosted glass Play / Read icon */}
          <span
            aria-hidden="true"
            className="exp-card-play flex h-12 w-12 scale-90 items-center justify-center rounded-full bg-[#141419]/[0.62] text-white shadow-[0_10px_28px_rgba(0,0,0,0.42)] transition-transform duration-200 ease-out group-hover:scale-100 group-hover:backdrop-blur-[14px] group-hover:backdrop-saturate-[1.4]"
          >
            <KagemiIcon
              name={isReader ? 'manga' : 'play'}
              size={22}
              active
              cutoutColor="#141419"
              className={isReader ? '' : 'translate-x-[1px]'}
            />
          </span>
        </div>

        {/* Top Row: Source format (left) & crisp Age tag / + Save swap (right, always sharp above veil) */}
        <div className="absolute inset-x-3 top-3 z-40 flex items-center justify-between gap-2">
          {typeTag ? (
            <span
              className="pointer-events-none inline-flex h-6 items-center rounded-full px-2.5 text-[10.5px] font-semibold tracking-[0.02em] text-zinc-100 backdrop-blur-md"
              style={{ backgroundColor: 'rgba(9, 9, 11, 0.48)' }}
            >
              {typeTag}
            </span>
          ) : (
            <span />
          )}

          {/* Top-right slot: Age tag at rest, swaps smoothly to + / cream ✓ on hover */}
          <div className="relative flex h-7 min-w-[28px] items-center justify-end">
            {item.ageRating && (
              <span
                className="pointer-events-none inline-flex h-6 items-center rounded-full px-2 text-[10.5px] font-semibold tracking-tight text-white transition-opacity duration-200 group-hover:opacity-0"
                style={{
                  backgroundColor: isMature
                    ? 'rgba(220, 38, 38, 0.88)'
                    : 'rgba(9, 9, 11, 0.48)',
                }}
              >
                {item.ageRating}
              </span>
            )}

            <button
              type="button"
              data-no-nav="true"
              onClick={handleSave}
              data-saved={saved ? 'true' : 'false'}
              aria-label={saved ? `Change library status for ${displayTitle}` : `Add ${displayTitle} to list`}
              title={saved ? 'Manage list' : 'Add to list'}
              className="exp-save-btn exp-press absolute right-0 top-0 flex h-7 w-7 items-center justify-center rounded-full"
              style={{
                backgroundColor: saved ? '#f3e6cc' : 'rgba(255, 255, 255, 0.92)',
                color: '#161412',
              }}
            >
              <KagemiIcon
                name={saved ? 'check' : 'plus'}
                size={15}
                strokeWidth={saved ? 3.2 : 3.0}
              />
            </button>
          </div>
        </div>

        {/* Bottom Feathered Editorial Block: stays crisp above frosted hover veil */}
        <div className="pointer-events-none relative z-40 flex h-full flex-col justify-end px-3.5 pb-3.5 sm:px-4 sm:pb-4">
          <div className="flex flex-col items-center gap-1.5 text-center">
            <h3 className="line-clamp-2 text-[14.5px] font-semibold leading-[1.2] tracking-tight text-white transition-colors duration-200 group-hover:text-[#f3e6cc] sm:text-[15.5px]">
              {displayTitle}
            </h3>

            {(metaParts.length > 0 || hasSub || hasDub) && (
              <div className="flex max-w-full flex-nowrap items-center justify-center gap-x-2 overflow-hidden whitespace-nowrap text-[11.5px] font-medium leading-none text-zinc-300/80">
                {metaParts.length > 0 && (
                  <span className="truncate">{metaParts.join(' · ')}</span>
                )}

                {hasSub && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-zinc-200/95">
                    <KagemiIcon name="cc" size={13} strokeWidth={2} />
                    <span>{item.subCount}</span>
                  </span>
                )}

                {hasDub && (
                  <span
                    className={
                      item.isHindi
                        ? 'inline-flex shrink-0 items-center gap-0.5 text-orange-400'
                        : 'inline-flex shrink-0 items-center gap-1 text-[#f3e6cc]'
                    }
                    style={
                      item.isHindi
                        ? { fontFamily: 'var(--font-m3-display), ui-rounded, sans-serif' }
                        : undefined
                    }
                  >
                    {item.isHindi && <span className="font-bold leading-none">H</span>}
                    <KagemiIcon name="mic" size={12.5} strokeWidth={item.isHindi ? 2.35 : 2.1} />
                    <span>{item.dubCount}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {pickerOpen && (
        <LibraryPickerModal
          item={item}
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </Link>
  );
});

export default ExploreCard;
