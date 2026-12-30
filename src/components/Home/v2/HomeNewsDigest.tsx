'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { playGummyTap } from '@/lib/audioManager';

export interface HomeNewsThread {
  id: number | string;
  title: string;
  body?: string;
  createdAt?: number;
  replyCount?: number;
  viewCount?: number;
  user?: {
    name?: string;
    avatar?: { large?: string };
  };
  categories?: { name?: string }[];
}

function stripHtml(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;/gi, "'")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatAgo(unixSec?: number): string {
  if (!unixSec) return '';
  const diffMin = Math.floor((Date.now() / 1000 - unixSec) / 60);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function HomeNewsDigest({
  threads,
}: {
  threads: HomeNewsThread[];
}) {
  const cleaned = useMemo(() => {
    return (threads || [])
      .filter((t) => t && t.title && t.title.trim().length > 4)
      .slice(0, 5)
      .map((t) => ({
        ...t,
        cleanTitle: t.title.replace(/^\[(?:Spoilers?|Discussion|News)\]\s*/i, '').trim(),
        excerpt: stripHtml(t.body).slice(0, 160),
        category: t.categories?.[0]?.name || 'Community',
      }));
  }, [threads]);

  if (cleaned.length === 0) return null;

  const lead = cleaned[0];
  const rest = cleaned.slice(1);

  return (
    <section className="w-full space-y-5">
      <div className="flex items-baseline gap-3">
        <h2 className="pb-0.5 text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
          News & Threads
        </h2>
        <Link
          href="/social"
          onClick={() => playGummyTap()}
          className="text-[13.5px] font-medium text-zinc-500 transition-colors hover:text-[color:var(--exp-cream)]"
        >
          See all
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Left Lead Story */}
        <a
          href={`https://anilist.co/forum/thread/${lead.id}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => playGummyTap()}
          className="exp-press group flex flex-col justify-between gap-6 rounded-[30px] bg-white/[0.035] p-6 transition-colors hover:bg-white/[0.055] sm:p-8 lg:col-span-5"
        >
          <div className="space-y-3">
            <p className="text-[12.5px] font-medium text-[color:var(--exp-cream)]">
              {lead.category}
            </p>
            <h3 className="text-[22px] font-semibold leading-[1.25] tracking-tight text-white transition-colors group-hover:text-[color:var(--exp-cream)] sm:text-[26px]">
              {lead.cleanTitle}
            </h3>
            {lead.excerpt && (
              <p className="line-clamp-3 text-[14.5px] leading-relaxed text-zinc-400">
                {lead.excerpt}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {lead.user?.avatar?.large && (
                <img
                  src={lead.user.avatar.large}
                  alt={lead.user?.name || ''}
                  loading="lazy"
                  className="h-7 w-7 shrink-0 rounded-full object-cover"
                />
              )}
              <span className="truncate text-[13px] font-medium text-zinc-300">
                {[lead.user?.name || 'Member', formatAgo(lead.createdAt)]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>

            <KagemiIcon
              name="arrow-up-right"
              size={16}
              className="shrink-0 text-zinc-400 transition-colors group-hover:text-[color:var(--exp-cream)]"
            />
          </div>
        </a>

        {/* Right Clean Typographic Headlines */}
        <div className="flex flex-col justify-between divide-y divide-white/[0.06] lg:col-span-7">
          {rest.map((item) => (
            <a
              key={item.id}
              href={`https://anilist.co/forum/thread/${item.id}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => playGummyTap()}
              className="group flex items-start justify-between gap-4 py-4 first:pt-1 last:pb-1"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-[12px] font-medium text-zinc-500">
                  {[
                    item.category,
                    formatAgo(item.createdAt),
                    typeof item.replyCount === 'number' && item.replyCount > 0
                      ? `${item.replyCount} replies`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <h3 className="line-clamp-2 text-[17px] font-semibold leading-snug text-zinc-100 transition-colors group-hover:text-[color:var(--exp-cream)] sm:text-[18px]">
                  {item.cleanTitle}
                </h3>
              </div>

              <KagemiIcon
                name="arrow-up-right"
                size={15}
                className="mt-2 shrink-0 text-zinc-500 transition-colors group-hover:text-[color:var(--exp-cream)]"
              />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
