"use client";

import React, { memo, useState, useEffect } from 'react';
import Link from 'next/link';
import { Play, Plus, Check, Star } from 'lucide-react';
import { DramaCard } from '@/lib/omni';
import { getStreamUrl } from '@/lib/utils';
import {
  isInWatchlist,
  toggleWatchlist,
  subscribeWatchlist,
  recordTasteInteraction,
} from '@/lib/flixverseFeed';
import CountryBadge from './CountryBadge';

function formatEpisode(ep?: string): string | null {
  if (!ep) return null;
  const clean = ep.trim();
  const lower = clean.toLowerCase();
  if (lower.includes('movie')) return 'MOVIE';
  if (lower.includes('dub')) return 'DUBBED';
  if (lower.startsWith('new') || lower.includes('new ep')) return 'NEW EP';
  if (lower.startsWith('ep')) return clean.toUpperCase();
  if (/^\d+$/.test(clean)) return `EP ${clean}`;
  return clean.toUpperCase();
}

const DCard = memo(({ item }: { item: DramaCard }) => {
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
    item.country?.includes('Hindi') ||
    /hindi/i.test(item.title)
  );
  const isMovie = Boolean(
    item.isMovie ||
    item.category === 'movie' ||
    item.type === 'Movie' ||
    item.episode?.toLowerCase().includes('movie')
  );
  const epValue = item.episode && !item.episode.toLowerCase().includes('movie') ? item.episode : undefined;
  const watchHref = getStreamUrl(item.id, item.title, isMovie ? 'movie' : (item.type || 'drama'), epValue);

  const isCountryHindi = Boolean(item.country && /hindi|india/i.test(item.country));
  const epTag = formatEpisode(item.episode);

  const handleWatchlistClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const nextSaved = toggleWatchlist(item);
    setSaved(nextSaved);
    if (nextSaved) {
      recordTasteInteraction(item);
    }
  };

  const rightBadgeLabel = isHindi && !isCountryHindi
    ? 'HINDI'
    : (epTag || (isMovie ? 'MOVIE' : 'SERIES'));

  return (
    <div className="group relative flex flex-col shrink-0 w-full transition-all duration-300 hover:z-50 hover:scale-[1.03] origin-center touch-manipulation select-none">
      <Link
        href={watchHref}
        onClick={() => recordTasteInteraction(item)}
        className="aspect-[2/3] w-full overflow-hidden rounded-[20px] sm:rounded-[22px] bg-[#0b1220] border border-white/[0.08] relative shadow-[0_10px_28px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,255,255,0.06)] group-hover:shadow-[0_20px_48px_rgba(0,0,0,0.92)] group-hover:border-white/25 transition-all duration-300 cursor-pointer block will-change-transform active:scale-[0.98]"
      >
        {/* Cover Poster Image */}
        {item.image ? (
          <img
            src={item.image}
            alt={item.title}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-zinc-600 bg-[#0e1628]">
            <Play size={24} />
          </div>
        )}

        {/* Top Badges Row */}
        <div className="absolute top-2 left-2 right-2 z-20 flex items-center justify-between pointer-events-none gap-1">
          <div className="flex items-center shrink-0">
            <CountryBadge country={item.country} type={item.type} />
          </div>

          <div className="flex items-center shrink-0 ml-auto">
            <div
              className={
                isHindi && !isCountryHindi
                  ? 'inline-flex items-center justify-center bg-black/65 backdrop-blur-md text-amber-300 border border-white/10 px-1.5 sm:px-2 py-0.5 h-3.5 sm:h-4.5 rounded-full font-bold text-[7px] sm:text-[8px] shadow-sm uppercase tracking-wider leading-none'
                  : epTag === 'NEW EP'
                    ? 'inline-flex items-center justify-center bg-cyan-500/20 backdrop-blur-md text-cyan-200 border border-cyan-400/30 px-1.5 sm:px-2 py-0.5 h-3.5 sm:h-4.5 rounded-full font-bold text-[7px] sm:text-[8px] shadow-sm uppercase tracking-wider leading-none'
                    : 'inline-flex items-center justify-center bg-black/65 backdrop-blur-md text-zinc-200 border border-white/10 px-1.5 sm:px-2 py-0.5 h-3.5 sm:h-4.5 rounded-full font-bold text-[7px] sm:text-[8px] shadow-sm uppercase tracking-wider leading-none'
              }
            >
              {rightBadgeLabel}
            </div>
          </div>
        </div>

        {/* Gradient Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#020617] via-[#020617]/50 to-transparent opacity-95 md:opacity-85 md:group-hover:opacity-95 transition-opacity duration-300 pointer-events-none z-10" />

        {/* Bottom Content Area */}
        <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-3 md:p-3.5 z-20 flex flex-col justify-end pointer-events-none">
          <div className="transform transition-transform duration-300 ease-out md:group-hover:-translate-y-0.5">
            <h3 className="text-xs sm:text-[13px] font-bold text-white line-clamp-2 leading-snug drop-shadow-md">
              {item.title}
            </h3>
          </div>

          {/* Lightweight Typographic Meta Row (No nested boxed pills) */}
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zinc-300/90 mt-1">
            {item.score && (
              <span className="inline-flex items-center gap-0.5 text-amber-300">
                <Star size={10} className="fill-amber-400 text-amber-400" />
                {item.score}
              </span>
            )}
            {item.score && item.year && <span className="text-zinc-600 select-none">·</span>}
            {item.year && <span className="text-zinc-300">{item.year}</span>}
            {item.isTrending && (
              <>
                <span className="text-zinc-600 select-none">·</span>
                <span className="text-cyan-300 uppercase tracking-wide text-[9px] font-bold">Hot</span>
              </>
            )}
          </div>

          {/* Hover Quick Actions (Desktop hover reveal, always visible on mobile) */}
          <div className="overflow-hidden max-h-12 opacity-100 md:max-h-0 md:opacity-0 md:group-hover:max-h-12 md:group-hover:opacity-100 transition-all duration-300 ease-out pt-2 pointer-events-auto">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="flex-1 flex items-center justify-center gap-1.5 h-7 px-3 rounded-full bg-white text-[#020617] hover:bg-cyan-300 font-black text-[10px] uppercase tracking-wider shadow-md transition-colors active:scale-95">
                <Play size={10} className="fill-current" />
                <span>Play</span>
              </div>
              <button
                type="button"
                onClick={handleWatchlistClick}
                aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
                title={saved ? 'Saved in Watchlist' : 'Add to Watchlist'}
                className={
                  saved
                    ? 'w-7 h-7 rounded-full bg-cyan-400 text-[#020617] border border-cyan-300 flex items-center justify-center transition-all active:scale-90 shrink-0'
                    : 'w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center transition-all active:scale-90 shrink-0'
                }
              >
                {saved ? <Check size={12} className="stroke-[3]" /> : <Plus size={12} />}
              </button>
            </div>
          </div>
        </div>
      </Link>
    </div>
  );
});

DCard.displayName = "DCard";
export default DCard;
