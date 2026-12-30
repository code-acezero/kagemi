'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { playGummyTap } from '@/lib/audioManager';

export interface HomeCommentEntry {
  id: string;
  content: string;
  created_at: string;
  episode_id: string;
  is_spoiler?: boolean;
  user_name: string;
  user_avatar?: string;
  user_level?: number;
  media_title?: string;
  media_type?: string;
  watch_url?: string;
}

function timeAgo(iso: string): string {
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(diffSec) || diffSec < 60) return 'just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function buildCommentHref(c: HomeCommentEntry): string {
  if (c.watch_url) return c.watch_url;
  const eid = String(c.episode_id || '');
  if (eid.startsWith('drama-movie-')) return `/movies-watch/${eid.replace('drama-movie-', '')}`;
  if (eid.startsWith('drama-')) return `/drama-watch/${eid.replace('drama-', '').replace(/-ep-\d+$/, '')}`;
  if (eid.startsWith('donghua-')) return `/donghua-watch/${eid.replace('donghua-', '').replace(/-ep-\d+$/, '')}`;
  return '/social';
}

export default function HomeCommunityVoices({
  comments,
}: {
  comments: HomeCommentEntry[];
}) {
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const scrollerRef = useRef<HTMLDivElement>(null);

  if (!comments.length) return null;

  const nudge = (dir: number) => {
    playGummyTap();
    scrollerRef.current?.scrollBy({ left: dir * 640, behavior: 'smooth' });
  };

  return (
    <section className="w-full space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="pb-0.5 text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
            Community
          </h2>
          <Link
            href="/social"
            onClick={() => playGummyTap()}
            className="text-[13.5px] font-medium text-zinc-500 transition-colors hover:text-[color:var(--exp-cream)]"
          >
            See all
          </Link>
        </div>

        <div className="hidden items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={() => nudge(-1)}
            aria-label="Scroll Community Voices left"
            className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
          >
            <KagemiIcon name="chevron-left" size={14} />
          </button>
          <button
            type="button"
            onClick={() => nudge(1)}
            aria-label="Scroll Community Voices right"
            className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
          >
            <KagemiIcon name="chevron-right" size={14} />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="exp-shelf-scroll -mx-3 flex gap-4 overflow-x-auto px-3 pb-1 sm:-mx-5 sm:gap-5 sm:px-5"
      >
        {comments.slice(0, 12).map((c) => {
          const isBlurred = Boolean(c.is_spoiler && !revealed.has(c.id));
          const href = buildCommentHref(c);
          return (
            <div
              key={c.id}
              className="flex w-[276px] shrink-0 flex-col justify-between gap-4 rounded-[26px] bg-white/[0.035] p-5 transition-colors hover:bg-white/[0.055] sm:w-[320px]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full bg-white/[0.08]">
                    {c.user_avatar ? (
                      <img
                        src={c.user_avatar}
                        alt={c.user_name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-[13px] font-semibold text-zinc-200">
                        {(c.user_name || 'K').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-white">
                      {c.user_name}
                    </p>
                    <p className="text-[11.5px] font-medium text-zinc-400">
                      {[c.user_level ? `Lv. ${c.user_level}` : '', timeAgo(c.created_at)]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>

                {c.media_type && (
                  <span className="shrink-0 rounded-full bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-medium text-zinc-300">
                    {c.media_type}
                  </span>
                )}
              </div>

              <div className="relative min-h-[54px]">
                <p
                  onClick={() => {
                    if (isBlurred) {
                      playGummyTap();
                      setRevealed((prev) => new Set(prev).add(c.id));
                    }
                  }}
                  className={
                    isBlurred
                      ? 'cursor-pointer select-none line-clamp-3 text-[13.5px] leading-relaxed text-zinc-200 blur-[6px] transition-[filter]'
                      : 'line-clamp-3 text-[13.5px] leading-relaxed text-zinc-200/90'
                  }
                >
                  {c.content}
                </p>
                {isBlurred && (
                  <button
                    type="button"
                    onClick={() => {
                      playGummyTap();
                      setRevealed((prev) => new Set(prev).add(c.id));
                    }}
                    className="absolute inset-0 flex items-center justify-center text-[12px] font-semibold text-[color:var(--exp-cream)]"
                  >
                    Spoiler · Tap to reveal
                  </button>
                )}
              </div>

              <Link
                href={href}
                onClick={() => playGummyTap()}
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-zinc-400 transition-colors hover:text-[color:var(--exp-cream)]"
              >
                <span className="truncate">{c.media_title || 'Jump to discussion'}</span>
                <KagemiIcon name="arrow-up-right" size={13} />
              </Link>
            </div>
          );
        })}
      </div>
    </section>
  );
}
