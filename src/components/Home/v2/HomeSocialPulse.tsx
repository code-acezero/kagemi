'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import type { HomeCommentEntry } from './HomeCommunityVoices';
import { playGummyTap } from '@/lib/audioManager';
import { getDisplayName } from '@/lib/identity';
import { rankTrendingPosts, stripPostMetadata } from '@/lib/socialAlgorithm';
import UserTitleBadge from '@/components/ui/UserTitleBadge';

export interface HomeSocialPost {
  id: string;
  content?: string;
  clean_content?: string;
  caption?: string;
  images?: string[];
  image_url?: string;
  media_url?: string;
  created_at?: string;
  likes_count?: number;
  comments_count?: number;
  user?: {
    id?: string;
    username?: string;
    full_name?: string;
    avatar_url?: string;
    role?: string;
    level?: number;
    admin_title?: string;
    title?: string;
  } | null;
}

function timeAgo(iso?: string): string {
  if (!iso) return '';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(diffSec) || diffSec < 60) return 'just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}

function commentHref(c: HomeCommentEntry): string {
  if (c.watch_url) return c.watch_url;
  const eid = String(c.episode_id || '');
  if (eid.startsWith('drama-movie-')) return `/movies-watch/${eid.replace('drama-movie-', '')}`;
  if (eid.startsWith('drama-')) return `/drama-watch/${eid.replace('drama-', '').replace(/-ep-\d+$/, '')}`;
  if (eid.startsWith('donghua-')) return `/donghua-watch/${eid.replace('donghua-', '').replace(/-ep-\d+$/, '')}`;
  return '/social';
}

export default function HomeSocialPulse({
  posts,
  comments,
}: {
  posts: HomeSocialPost[];
  comments: HomeCommentEntry[];
}) {
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [trendingPosts, setTrendingPosts] = useState<HomeSocialPost[]>(() =>
    rankTrendingPosts(posts || [], 10)
  );
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTrendingPosts(rankTrendingPosts(posts || [], 10));
  }, [posts]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/social/trending?limit=10')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.posts) && data.posts.length > 0) {
          setTrendingPosts(data.posts);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!trendingPosts.length && !comments.length) return null;

  const nudge = (dir: number) => {
    playGummyTap();
    scrollerRef.current?.scrollBy({ left: dir * 640, behavior: 'smooth' });
  };

  return (
    <section className="w-full space-y-6">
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
            Trending on OtakuVerse
          </Link>
        </div>

        {trendingPosts.length > 0 && (
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => nudge(-1)}
              aria-label="Scroll posts left"
              className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
            >
              <KagemiIcon name="chevron-left" size={14} />
            </button>
            <button
              type="button"
              onClick={() => nudge(1)}
              aria-label="Scroll posts right"
              className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
            >
              <KagemiIcon name="chevron-right" size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Real Trending OtakuVerse Posts */}
      {trendingPosts.length > 0 && (
        <div
          ref={scrollerRef}
          className="exp-shelf-scroll -mx-3 flex gap-4 overflow-x-auto px-3 pb-1 sm:-mx-5 sm:gap-5 sm:px-5"
        >
          {trendingPosts.slice(0, 10).map((post) => {
            const img = post.image_url || post.media_url || (Array.isArray(post.images) ? post.images[0] : undefined);
            const text = (post.clean_content || stripPostMetadata(post.content || post.caption || '')).trim();
            const author = getDisplayName(post.user, 'Member');
            return (
              <Link
                key={post.id}
                href={`/social?post=${post.id}`}
                onClick={() => playGummyTap()}
                className="exp-press group flex w-[264px] shrink-0 flex-col justify-between overflow-hidden rounded-[26px] bg-white/[0.035] transition-colors hover:bg-white/[0.055] sm:w-[300px]"
              >
                {img ? (
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#121216]">
                    <img
                      src={img}
                      alt={text.slice(0, 60) || author}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                  </div>
                ) : null}

                <div className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
                  {text && (
                    <p className="line-clamp-3 text-[14px] leading-relaxed text-zinc-200/90">
                      {text}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full bg-white/[0.08]">
                        {post.user?.avatar_url ? (
                          <img
                            src={post.user.avatar_url}
                            alt={author}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-zinc-200">
                            {author.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="flex min-w-0 flex-col">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="truncate text-[12.5px] font-semibold text-white/90">
                            {author}
                          </span>
                          <UserTitleBadge user={post.user} variant="bracket" className="text-[10.5px] shrink-0" />
                        </div>
                        {post.created_at && (
                          <span className="text-[11px] text-white/38">
                            {timeAgo(post.created_at)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5 text-[11.5px] font-medium text-white/50">
                      <span className="inline-flex items-center gap-1">
                        <KagemiIcon name="heart" size={13} className="text-white/45" />
                        {Number(post.likes_count || 0)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <KagemiIcon name="message" size={13} className="text-white/45" />
                        {Number(post.comments_count || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Clean Airy Live Comments Row */}
      {comments.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {comments.slice(0, 4).map((c) => {
            const isBlurred = Boolean(c.is_spoiler && !revealed.has(c.id));
            return (
              <div
                key={c.id}
                className="flex flex-col justify-between gap-3 rounded-[24px] bg-white/[0.03] p-5 transition-colors hover:bg-white/[0.05]"
              >
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-white/[0.08]">
                    {c.user_avatar ? (
                      <img
                        src={c.user_avatar}
                        alt={c.user_name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-[12px] font-semibold text-zinc-200">
                        {(c.user_name || 'K').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-white">
                      {c.user_name}
                    </p>
                    <p className="text-[11.5px] font-medium text-zinc-500">
                      {timeAgo(c.created_at)}
                    </p>
                  </div>
                </div>

                <div className="relative min-h-[44px]">
                  <p
                    onClick={() => {
                      if (isBlurred) {
                        playGummyTap();
                        setRevealed((prev) => new Set(prev).add(c.id));
                      }
                    }}
                    className={
                      isBlurred
                        ? 'cursor-pointer select-none line-clamp-2 text-[13.5px] leading-relaxed text-zinc-200 blur-[6px]'
                        : 'line-clamp-2 text-[13.5px] leading-relaxed text-zinc-300/90'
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
                      Tap to reveal
                    </button>
                  )}
                </div>

                <Link
                  href={commentHref(c)}
                  onClick={() => playGummyTap()}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-zinc-500 transition-colors hover:text-[color:var(--exp-cream)]"
                >
                  <span className="truncate">{c.media_title || 'View episode'}</span>
                  <KagemiIcon name="arrow-up-right" size={12} />
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
