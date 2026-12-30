'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import type { ScoredCandidate } from '@/lib/homeAlgorithm';
import { recordExploreInteraction } from '@/lib/exploreTaste';
import { playGummyTap } from '@/lib/audioManager';
import { useScopedMonet } from '@/hooks/useScopedMonet';

const REALM_LABELS: Record<string, string> = {
  anime: 'Anime',
  cinema: 'Cinema',
  drama: 'Drama',
  donghua: 'Donghua',
  manga: 'Manga',
  hindi: 'Hindi Dub',
  shorts: 'Short',
};

function cleanTitle(raw: string): string {
  return (raw || '')
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?|Dual\s*Audio)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function HomeTopTenRow({
  items,
  title = 'Top 10 Across Kagemi',
  headerAction,
}: {
  items: ScoredCandidate[];
  title?: string;
  headerAction?: React.ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const lead = items[0]?.item;
  useScopedMonet(sectionRef, lead?.poster || lead?.backdrop, lead?.id, lead?.title);
  if (!items.length) return null;

  const nudge = (dir: number) => {
    playGummyTap();
    scrollerRef.current?.scrollBy({ left: dir * 680, behavior: 'smooth' });
  };

  return (
    <section ref={sectionRef} className="w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="pb-0.5 text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
          {title}
        </h2>

        <div className="flex items-center gap-2.5">
          {headerAction}
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => nudge(-1)}
              aria-label="Scroll Top 10 left"
              className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
            >
              <KagemiIcon name="chevron-left" size={14} />
            </button>
            <button
              type="button"
              onClick={() => nudge(1)}
              aria-label="Scroll Top 10 right"
              className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
            >
              <KagemiIcon name="chevron-right" size={14} />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="exp-shelf-scroll -mx-3 flex gap-6 overflow-x-auto overflow-y-hidden px-3 py-5 sm:-mx-5 sm:gap-8 sm:px-5"
      >
        {items.slice(0, 10).map((entry, idx) => {
          const it = entry.item;
          const rank = idx + 1;
          const titleText = cleanTitle(it.title);

          return (
            <Link
              key={it.key}
              href={it.href}
              onClick={() => {
                playGummyTap();
                recordExploreInteraction(it);
              }}
              className="exp-press group relative flex shrink-0 items-end select-none"
              style={{ perspective: '750px' }}
            >
              {/* Rank numeral floats in front at rest, smoothly swipes out behind card on hover */}
              <span
                aria-hidden="true"
                className="pointer-events-none relative z-20 -mr-5 pb-1 text-[98px] font-bold leading-[0.82] tracking-[-0.06em] tabular-nums transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-x-6 group-hover:scale-90 group-hover:opacity-0 sm:-mr-7 sm:text-[128px]"
                style={{
                  color: rank <= 3
                    ? 'rgba(243, 230, 204, 0.88)'
                    : 'rgba(255, 255, 255, 0.72)',
                  textShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
                }}
              >
                {rank}
              </span>

              {/* Card stays tucked behind the number cleanly — zero z-index pop or corner flash */}
              <div
                className="exp-card-wrap relative z-10 aspect-[3/4] w-[146px] overflow-hidden rounded-[30px] bg-[#121216] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:w-[170px] sm:rounded-[34px] [transform:rotateY(-30deg)_translateZ(0)] group-hover:[transform:rotateY(0deg)_translateZ(0)_scale(1.03)]"
                style={{
                  transformOrigin: 'left center',
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  isolation: 'isolate',
                  boxShadow: '12px 16px 32px -12px rgba(0, 0, 0, 0.72)',
                }}
              >
                <img
                  src={it.poster}
                  alt={titleText}
                  loading="lazy"
                  decoding="async"
                  className="exp-card-img absolute inset-0 h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.045]"
                />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%]"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(10,10,13,0) 0%, rgba(10,10,13,0.68) 65%, rgba(10,10,13,0.96) 100%)',
                  }}
                />
                <div className="absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-1">
                  <span className="inline-flex h-5 items-center rounded-full bg-black/52 px-2 text-[10px] font-semibold text-zinc-100">
                    {REALM_LABELS[it.realm] || it.realm}
                  </span>
                </div>
                <div className="relative z-10 flex h-full flex-col justify-end p-3 text-center">
                  <h3 className="line-clamp-2 text-[13.5px] font-semibold leading-[1.2] text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
                    {titleText}
                  </h3>
                  {it.score && it.score > 0 ? (
                    <span className="mt-1 text-[11px] font-medium tabular-nums text-zinc-300/85">
                      {it.score.toFixed(1)}{it.year ? ` · ${it.year}` : ''}
                    </span>
                  ) : null}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
