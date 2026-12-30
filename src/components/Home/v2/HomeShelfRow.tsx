'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import ExploreCard from '@/components/Explore/ExploreCard';
import KagemiIcon, { KagemiIconName } from '@/components/UIx/KagemiIcons';
import type { ExploreItem } from '@/lib/exploreEngine';
import { recordExploreInteraction } from '@/lib/exploreTaste';
import { playGummyTap } from '@/lib/audioManager';
import { useScopedMonet } from '@/hooks/useScopedMonet';

export type HomeShelfVariant =
  | 'poster'
  | 'wide'
  | 'editorial'
  | 'tall'
  | 'shorts'
  | 'compact'
  | 'centered'
  | 'right';

interface HomeShelfRowProps {
  title: string;
  subtitle?: string;
  icon?: KagemiIconName;
  items: ExploreItem[];
  href?: string;
  hrefLabel?: string;
  onShuffle?: () => void;
  compactShorts?: boolean;
  variant?: HomeShelfVariant;
}

function cleanTitle(raw: string): string {
  return (raw || '')
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?|Dual\s*Audio)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function WideCinemaCard({ item }: { item: ExploreItem }) {
  const title = cleanTitle(item.title);
  const meta = [
    item.year ? String(item.year) : '',
    item.score && item.score > 0 ? item.score.toFixed(1) : '',
    item.ageRating || '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={item.href}
      onClick={() => {
        playGummyTap();
        recordExploreInteraction(item);
      }}
      className="exp-press group relative block w-[270px] shrink-0 overflow-hidden rounded-[24px] bg-[#121216] sm:w-[320px] sm:rounded-[28px] lg:w-[356px]"
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden">
        <img
          src={item.backdrop || item.poster}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.045]"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,11,0.06) 0%, rgba(9,9,11,0.28) 46%, rgba(9,9,11,0.92) 96%)',
          }}
        />
        <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[15.5px] font-semibold leading-snug text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
              {title}
            </h3>
            {meta && (
              <p className="mt-0.5 truncate text-[12px] font-medium text-zinc-300/80">
                {meta}
              </p>
            )}
          </div>
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white opacity-90 transition-all duration-200 group-hover:scale-105 group-hover:bg-[color:var(--exp-cream)] group-hover:text-[color:var(--exp-cream-ink)]"
          >
            <KagemiIcon
              name={item.realm === 'manga' ? 'manga' : 'play'}
              size={15}
              active
              cutoutColor="#141419"
              className={item.realm === 'manga' ? '' : 'translate-x-[0.5px]'}
            />
          </span>
        </div>
      </div>
    </Link>
  );
}

function EditorialSplitCard({ item }: { item: ExploreItem }) {
  const title = cleanTitle(item.title);
  const meta = [
    item.year ? String(item.year) : '',
    item.score && item.score > 0 ? item.score.toFixed(1) : '',
    item.genres?.slice(0, 2).join(', ') || '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={item.href}
      onClick={() => {
        playGummyTap();
        recordExploreInteraction(item);
      }}
      className="exp-press group flex w-[320px] shrink-0 items-stretch gap-4 rounded-[26px] bg-white/[0.035] p-3 transition-colors hover:bg-white/[0.06] sm:w-[372px] sm:rounded-[28px] sm:p-3.5"
    >
      <div className="relative aspect-[3/4] w-[96px] shrink-0 overflow-hidden rounded-[18px] bg-[#14141a] sm:w-[112px] sm:rounded-[20px]">
        <img
          src={item.poster}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.05]"
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between py-1 pr-1">
        <div className="space-y-1.5">
          <h3 className="line-clamp-2 text-[16px] font-semibold leading-[1.2] text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
            {title}
          </h3>
          {meta && (
            <p className="truncate text-[12px] font-medium text-zinc-400">
              {meta}
            </p>
          )}
          {item.overview && (
            <p className="line-clamp-2 text-[12.5px] leading-relaxed text-zinc-400/90">
              {item.overview}
            </p>
          )}
        </div>

        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-zinc-300 transition-colors group-hover:text-[color:var(--exp-cream)]">
          <span>{item.realm === 'manga' ? 'Read' : 'Watch'}</span>
          <KagemiIcon name="arrow-right" size={13} />
        </span>
      </div>
    </Link>
  );
}

function TallBookCard({ item }: { item: ExploreItem }) {
  const title = cleanTitle(item.title);
  const sub = [
    item.format ? item.format.replace(/_/g, ' ') : '',
    item.year ? String(item.year) : '',
    item.score && item.score > 0 ? item.score.toFixed(1) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={item.href}
      onClick={() => {
        playGummyTap();
        recordExploreInteraction(item);
      }}
      className="exp-press group flex w-[156px] shrink-0 flex-col gap-2.5 sm:w-[178px] lg:w-[196px]"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[20px] bg-[#121216] sm:rounded-[24px]">
        <img
          src={item.poster}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.045]"
        />
      </div>
      <div className="space-y-0.5 px-1">
        <h3 className="line-clamp-1 text-[14px] font-semibold leading-snug text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
          {title}
        </h3>
        {sub && (
          <p className="truncate text-[12px] font-medium text-zinc-500">{sub}</p>
        )}
      </div>
    </Link>
  );
}

function ShortVerticalCard({ item }: { item: ExploreItem }) {
  const title = cleanTitle(item.title);
  return (
    <Link
      href={item.href}
      onClick={() => {
        playGummyTap();
        recordExploreInteraction(item);
      }}
      className="exp-press group relative block w-[144px] shrink-0 overflow-hidden rounded-[22px] bg-[#121216] sm:w-[164px] sm:rounded-[26px]"
    >
      <div className="relative aspect-[9/14] w-full overflow-hidden">
        <img
          src={item.poster}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.05]"
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[48%]"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,11,0) 0%, rgba(9,9,11,0.72) 64%, rgba(9,9,11,0.96) 100%)',
          }}
        />
        <div className="absolute inset-x-3 bottom-3 space-y-0.5">
          <h3 className="line-clamp-2 text-[13.5px] font-semibold leading-[1.2] text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
            {title}
          </h3>
        </div>
      </div>
    </Link>
  );
}

function CompactListCard({ item }: { item: ExploreItem }) {
  const title = cleanTitle(item.title);
  const sub = [
    item.year ? String(item.year) : '',
    item.score && item.score > 0 ? item.score.toFixed(1) : '',
    item.format ? item.format.replace(/_/g, ' ') : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={item.href}
      onClick={() => {
        playGummyTap();
        recordExploreInteraction(item);
      }}
      className="exp-press group flex w-[240px] shrink-0 items-center gap-3.5 rounded-[22px] bg-white/[0.035] p-2.5 pr-4 transition-colors hover:bg-white/[0.07] sm:w-[272px]"
    >
      <div className="relative h-[68px] w-[54px] shrink-0 overflow-hidden rounded-[14px] bg-[#14141a]">
        <img
          src={item.poster}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.06]"
        />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.2] text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
          {title}
        </h3>
        {sub && <p className="truncate text-[11.5px] font-medium text-zinc-400">{sub}</p>}
      </div>
    </Link>
  );
}

function CenteredPosterCard({ item }: { item: ExploreItem }) {
  const title = cleanTitle(item.title);
  const sub = [
    item.year ? String(item.year) : '',
    item.score && item.score > 0 ? item.score.toFixed(1) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={item.href}
      onClick={() => {
        playGummyTap();
        recordExploreInteraction(item);
      }}
      className="exp-press group flex w-[170px] shrink-0 flex-col items-center gap-3 text-center sm:w-[196px]"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[26px] bg-[#121216] sm:rounded-[30px]">
        <img
          src={item.poster}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.05]"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,11,0) 46%, rgba(9,9,11,0.88) 100%)',
          }}
        />
        <span className="absolute bottom-3 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-white/18 text-white transition-all duration-200 group-hover:scale-105 group-hover:bg-[color:var(--exp-cream)] group-hover:text-[color:var(--exp-cream-ink)]">
          <KagemiIcon
            name={item.realm === 'manga' ? 'manga' : 'play'}
            size={15}
            active
            cutoutColor="#141419"
            className={item.realm === 'manga' ? '' : 'translate-x-[0.5px]'}
          />
        </span>
      </div>
      <div className="w-full space-y-0.5 px-1">
        <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.2] text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
          {title}
        </h3>
        {sub && <p className="text-[11.5px] font-medium text-zinc-500">{sub}</p>}
      </div>
    </Link>
  );
}

function RightAlignedCard({ item }: { item: ExploreItem }) {
  const title = cleanTitle(item.title);
  const sub = [
    item.year ? String(item.year) : '',
    item.score && item.score > 0 ? item.score.toFixed(1) : '',
    item.format ? item.format.replace(/_/g, ' ') : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={item.href}
      onClick={() => {
        playGummyTap();
        recordExploreInteraction(item);
      }}
      className="exp-press group relative block w-[276px] shrink-0 overflow-hidden rounded-[26px] bg-[#121216] sm:w-[330px] sm:rounded-[30px]"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden">
        <img
          src={item.backdrop || item.poster}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-left transition-transform duration-500 ease-out group-hover:scale-[1.045]"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(270deg, rgba(9,9,11,0.94) 0%, rgba(9,9,11,0.68) 44%, rgba(9,9,11,0.06) 100%)',
          }}
        />
        <div className="absolute inset-y-0 right-0 flex max-w-[66%] flex-col items-end justify-end p-4 text-right sm:p-5">
          {sub && (
            <p className="truncate text-[11.5px] font-medium text-zinc-300/80">{sub}</p>
          )}
          <h3 className="mt-0.5 line-clamp-2 text-[16px] font-semibold leading-[1.18] text-white transition-colors group-hover:text-[color:var(--exp-cream)] sm:text-[18px]">
            {title}
          </h3>
        </div>
      </div>
    </Link>
  );
}

export default function HomeShelfRow({
  title,
  items,
  href,
  hrefLabel = 'See all',
  onShuffle,
  compactShorts = false,
  variant,
}: HomeShelfRowProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const lead = items[0];
  useScopedMonet(sectionRef, lead?.poster || lead?.backdrop, lead?.id, lead?.title);

  if (!items.length) return null;

  const resolvedVariant: HomeShelfVariant = variant || (compactShorts ? 'shorts' : 'poster');

  const nudge = (dir: number) => {
    playGummyTap();
    scrollerRef.current?.scrollBy({ left: dir * 680, behavior: 'smooth' });
  };

  return (
    <section ref={sectionRef} className="w-full space-y-4" style={{ contain: 'layout style' }}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:items-baseline sm:gap-3">
          <h2 className="truncate pb-0.5 text-[21px] font-bold leading-[1.18] tracking-tight text-white sm:text-[26px] lg:text-[28px]">
            {title}
          </h2>
          {href && (
            <Link
              href={href}
              onClick={() => playGummyTap()}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[12px] font-semibold text-zinc-300 transition-colors hover:bg-white/[0.12] hover:text-white sm:bg-transparent sm:px-0 sm:py-0 sm:text-[13.5px] sm:font-medium sm:text-zinc-500 sm:hover:bg-transparent sm:hover:text-[color:var(--exp-cream)]"
            >
              <span>{hrefLabel}</span>
              <KagemiIcon name="chevron-right" size={12} className="sm:hidden" />
            </Link>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onShuffle && (
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                onShuffle();
              }}
              aria-label={`Shuffle ${title}`}
              title="Refresh"
              className="exp-press flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 hover:bg-white/14 hover:text-white"
            >
              <KagemiIcon name="refresh" size={14} strokeWidth={2.4} />
            </button>
          )}
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => nudge(-1)}
              aria-label={`Scroll ${title} left`}
              className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
            >
              <KagemiIcon name="chevron-left" size={14} />
            </button>
            <button
              type="button"
              onClick={() => nudge(1)}
              aria-label={`Scroll ${title} right`}
              className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
            >
              <KagemiIcon name="chevron-right" size={14} />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="exp-shelf-scroll -mx-3.5 flex snap-x snap-mandatory gap-3.5 overflow-x-auto overflow-y-hidden px-3.5 pb-1 scroll-px-3.5 sm:-mx-5 sm:gap-5 sm:px-5 sm:scroll-px-5"
      >
        {items.map((it) => {
          if (resolvedVariant === 'wide') return <WideCinemaCard key={it.key} item={it} />;
          if (resolvedVariant === 'editorial') return <EditorialSplitCard key={it.key} item={it} />;
          if (resolvedVariant === 'tall') return <TallBookCard key={it.key} item={it} />;
          if (resolvedVariant === 'shorts') return <ShortVerticalCard key={it.key} item={it} />;
          if (resolvedVariant === 'compact') return <CompactListCard key={it.key} item={it} />;
          if (resolvedVariant === 'centered') return <CenteredPosterCard key={it.key} item={it} />;
          if (resolvedVariant === 'right') return <RightAlignedCard key={it.key} item={it} />;
          return (
            <div
              key={it.key}
              className="w-[164px] shrink-0 sm:w-[192px] lg:w-[214px]"
            >
              <ExploreCard item={it} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
