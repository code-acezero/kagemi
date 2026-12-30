'use client';

import React from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import type { ScoredCandidate } from '@/lib/homeAlgorithm';
import { recordExploreInteraction } from '@/lib/exploreTaste';
import { playGummyTap } from '@/lib/audioManager';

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

export default function HomeFeatureStage({
  items,
}: {
  items: ScoredCandidate[];
}) {
  if (items.length < 2) return null;

  const [primary, secondary] = items;
  const primaryTitle = cleanTitle(primary.item.title);
  const secondaryTitle = cleanTitle(secondary.item.title);

  return (
    <section className="w-full space-y-5" style={{ contain: 'layout style' }}>
      <h2 className="pb-0.5 text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
        Double Feature
      </h2>

      {/* Asymmetric Cinema-Magazine Split (7 / 5 on desktop) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Primary Lead Widescreen */}
        <Link
          href={primary.item.href}
          onClick={() => {
            playGummyTap();
            recordExploreInteraction(primary.item);
          }}
          className="exp-press group relative min-h-[280px] overflow-hidden rounded-[28px] bg-[#111115] sm:min-h-[340px] sm:rounded-[34px] lg:col-span-7 lg:min-h-[380px]"
        >
          <img
            src={primary.item.backdrop || primary.item.poster}
            alt={primaryTitle}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-[center_20%] transition-transform duration-700 ease-out group-hover:scale-[1.035]"
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(9,9,11,0.92) 0%, rgba(9,9,11,0.52) 48%, rgba(9,9,11,0.08) 100%)',
            }}
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(9,9,11,0.08) 0%, rgba(9,9,11,0.12) 42%, rgba(9,9,11,0.92) 100%)',
            }}
          />

          <div className="relative z-10 flex h-full flex-col justify-end gap-2.5 p-6 sm:p-8 lg:max-w-[78%]">
            <p className="text-[12.5px] font-medium text-zinc-300/85">
              {[
                REALM_LABELS[primary.item.realm] || primary.item.realm,
                primary.item.year ? String(primary.item.year) : '',
                primary.item.score && primary.item.score > 0
                  ? primary.item.score.toFixed(1)
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <h3 className="pb-0.5 text-[26px] font-semibold leading-[1.12] tracking-tight text-white transition-colors group-hover:text-[color:var(--exp-cream)] sm:text-[34px]">
              {primaryTitle}
            </h3>
            {primary.item.overview && (
              <p className="line-clamp-2 text-[14px] leading-relaxed text-zinc-300/80 sm:text-[14.5px]">
                {primary.item.overview}
              </p>
            )}
            <div className="pt-2">
              <span className="exp-accent-pill inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13.5px] font-semibold">
                <KagemiIcon
                  name={primary.item.realm === 'manga' ? 'manga' : 'play'}
                  size={15}
                  active
                  cutoutColor="var(--exp-cream)"
                />
                <span>{primary.item.realm === 'manga' ? 'Read now' : 'Watch now'}</span>
              </span>
            </div>
          </div>
        </Link>

        {/* Secondary High-Contrast Companion */}
        <Link
          href={secondary.item.href}
          onClick={() => {
            playGummyTap();
            recordExploreInteraction(secondary.item);
          }}
          className="exp-press group relative min-h-[260px] overflow-hidden rounded-[28px] bg-[#111115] sm:min-h-[320px] sm:rounded-[34px] lg:col-span-5 lg:min-h-[380px]"
        >
          <img
            src={secondary.item.backdrop || secondary.item.poster}
            alt={secondaryTitle}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(9,9,11,0.08) 0%, rgba(9,9,11,0.28) 46%, rgba(9,9,11,0.94) 96%)',
            }}
          />

          <div className="relative z-10 flex h-full items-end justify-between gap-4 p-6 sm:p-8">
            <div className="min-w-0 space-y-1.5">
              <p className="text-[12.5px] font-medium text-zinc-300/85">
                {[
                  REALM_LABELS[secondary.item.realm] || secondary.item.realm,
                  secondary.item.year ? String(secondary.item.year) : '',
                  secondary.item.score && secondary.item.score > 0
                    ? secondary.item.score.toFixed(1)
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <h3 className="line-clamp-2 pb-0.5 text-[24px] font-semibold leading-[1.14] tracking-tight text-white transition-colors group-hover:text-[color:var(--exp-cream)] sm:text-[28px]">
                {secondaryTitle}
              </h3>
            </div>

            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-all duration-200 group-hover:scale-105 group-hover:bg-[color:var(--exp-cream)] group-hover:text-[color:var(--exp-cream-ink)]">
              <KagemiIcon
                name={secondary.item.realm === 'manga' ? 'manga' : 'play'}
                size={20}
                active
                cutoutColor="#141419"
                className={secondary.item.realm === 'manga' ? '' : 'translate-x-[1px]'}
              />
            </span>
          </div>
        </Link>
      </div>
    </section>
  );
}
