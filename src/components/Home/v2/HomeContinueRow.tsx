'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { useUserData } from '@/context/UserDataContext';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { getWatchRoute } from '@/lib/utils';
import { isAiDrama, SHORTS_FILTER_AI_KEY } from '@/lib/shorts/aiFilter';
import { playGummyTap } from '@/lib/audioManager';
import { toast } from '@/lib/toast';

export type ContinueScope =
  | 'all'
  | 'anime'
  | 'hindi'
  | 'donghua'
  | 'flixverse'
  | 'drama'
  | 'movies'
  | 'shorts'
  | 'mangvels';

interface UnifiedContinueEntry {
  key: string;
  id: string;
  title: string;
  image: string;
  subtitle: string;
  percent: number;
  href: string;
  kind: 'watch' | 'read';
  realm: Exclude<ContinueScope, 'all' | 'anime' | 'flixverse'>;
  isHindi?: boolean;
  updatedMs: number;
}

function classifyWatchRealm(row: any): {
  realm: UnifiedContinueEntry['realm'];
  isHindi: boolean;
} {
  const rawType = String(row.type || row.media_type || '').toLowerCase();
  const rawId = String(row.anime_id || row.id || '').toLowerCase();
  const rawEp = String(row.episode_id || '').toLowerCase();
  const title = String(row.anime_title || row.title || '').toLowerCase();
  const isHindi =
    Boolean(row.is_hindi || row.isHindi) ||
    rawType.includes('hindi') ||
    rawEp.includes('audio=hi') ||
    rawEp.includes('hindi') ||
    title.includes('hindi dub');

  if (rawType.includes('short') || rawId.startsWith('short') || rawEp.includes('short')) {
    return { realm: 'shorts', isHindi };
  }
  if (rawType.includes('donghua') || rawId.startsWith('donghua') || rawEp.includes('donghua')) {
    return { realm: 'donghua', isHindi };
  }
  if (rawType.includes('drama') || rawId.startsWith('drama') || rawEp.includes('drama')) {
    return { realm: 'drama', isHindi };
  }
  if (
    rawType.includes('movie') ||
    rawType.includes('film') ||
    rawType.includes('cinema') ||
    rawType.includes('series') && (rawId.startsWith('tmdb') || rawEp.includes('tmdb'))
  ) {
    return { realm: 'movies', isHindi };
  }
  if (isHindi) {
    return { realm: 'hindi', isHindi: true };
  }
  return { realm: 'anime', isHindi: false } as any;
}

function matchesScope(entry: UnifiedContinueEntry, scope: ContinueScope): boolean {
  if (scope === 'all') return true;
  if (scope === 'mangvels') return entry.kind === 'read';
  if (entry.kind === 'read') return false;

  if (scope === 'anime') {
    return entry.realm === ('anime' as any) || entry.realm === 'donghua' || entry.realm === 'hindi';
  }
  if (scope === 'hindi') return Boolean(entry.isHindi || entry.realm === 'hindi');
  if (scope === 'donghua') return entry.realm === 'donghua';
  if (scope === 'flixverse') {
    return entry.realm === 'movies' || entry.realm === 'drama';
  }
  if (scope === 'drama') return entry.realm === 'drama';
  if (scope === 'movies') return entry.realm === 'movies';
  if (scope === 'shorts') return entry.realm === 'shorts';
  return true;
}

export default function HomeContinueRow({
  scope = 'all',
  title = 'Continue',
}: {
  scope?: ContinueScope;
  title?: string;
}) {
  const { user } = useAuth();
  const { continueData, continueReadingData, removeFromContinue, loadingData } = useUserData();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [filterAi, setFilterAi] = useState(false);

  useEffect(() => {
    const sync = () => {
      try {
        setFilterAi(localStorage.getItem(SHORTS_FILTER_AI_KEY) === '1');
      } catch {}
    };
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('kagemi-shorts-filter-ai-changed', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('kagemi-shorts-filter-ai-changed', sync);
    };
  }, []);

  const items = useMemo<UnifiedContinueEntry[]>(() => {
    const watches: UnifiedContinueEntry[] = (continueData || []).map((row: any) => {
      const id = String(row.anime_id || row.id || '');
      const ep = Number(row.episode_number || 1);
      const total = Number(row.total_episodes || 0);
      const progressSec = Number(row.progress || 0);
      const durSec = Number(row.duration || 0);
      let pct = 0;
      if (durSec > 0 && progressSec > 0) {
        pct = Math.min(100, Math.max(4, Math.round((progressSec / durSec) * 100)));
      } else if (total > 0 && ep > 0) {
        pct = Math.min(100, Math.max(6, Math.round((ep / total) * 100)));
      } else {
        pct = 28;
      }

      const rawType = String(row.type || row.media_type || '');
      const href = getWatchRoute(id, row.episode_id, rawType);
      const title = String(row.anime_title || row.title || 'Untitled').trim();
      const image = String(row.episode_image || row.poster || row.image || '/images/no-poster.png');
      const updatedMs = row.last_updated ? new Date(row.last_updated).getTime() : 0;
      const { realm, isHindi } = classifyWatchRealm(row);

      return {
        key: `w:${id}`,
        id,
        title,
        image,
        subtitle: total > 0 ? `EP ${ep} of ${total}` : `EP ${ep}`,
        percent: pct,
        href,
        kind: 'watch',
        realm,
        isHindi,
        updatedMs: Number.isFinite(updatedMs) ? updatedMs : 0,
      };
    });

    const reads: UnifiedContinueEntry[] = (continueReadingData || []).map((row: any) => {
      const id = String(row.manga_id || row.id || '');
      const ch = Number(row.chapter_number || 1);
      const totalCh = Number(row.total_chapters || 0);
      const pg = Number(row.page_progress || 0);
      const totalPg = Number(row.total_pages || 0);
      let pct = 25;
      if (totalPg > 0 && pg > 0) {
        pct = Math.min(100, Math.max(5, Math.round((pg / totalPg) * 100)));
      } else if (totalCh > 0 && ch > 0) {
        pct = Math.min(100, Math.max(6, Math.round((ch / totalCh) * 100)));
      }
      const updatedMs = row.last_read ? new Date(row.last_read).getTime() : 0;

      return {
        key: `r:${id}`,
        id,
        title: String(row.title || 'Untitled').trim(),
        image: String(row.cover_image || '/images/no-poster.png'),
        subtitle: totalCh > 0 ? `Ch. ${ch} of ${totalCh}` : `Ch. ${ch}`,
        percent: pct,
        href: `/manga/read/${encodeURIComponent(id)}/${encodeURIComponent(String(row.chapter_id || ch))}`,
        kind: 'read',
        realm: 'mangvels',
        updatedMs: Number.isFinite(updatedMs) ? updatedMs : 0,
      };
    });

    return [...watches, ...reads]
      .filter((x) => {
        if (!x.id || !x.title || !matchesScope(x, scope)) return false;
        if (filterAi && x.realm === 'shorts' && isAiDrama({ title: x.title })) return false;
        return true;
      })
      .sort((a, b) => b.updatedMs - a.updatedMs)
      .slice(0, 14);
  }, [continueData, continueReadingData, scope, filterAi]);

  const handleRemove = async (e: React.MouseEvent, entry: UnifiedContinueEntry) => {
    e.preventDefault();
    e.stopPropagation();
    playGummyTap();
    if (entry.kind === 'read') return;

    removeFromContinue(entry.id);
    if (user) {
      try {
        await supabase
          .from('user_continue_watching')
          .delete()
          .eq('user_id', user.id)
          .eq('anime_id', entry.id);
        toast.success('Removed from continue watching');
      } catch {
        toast.error('Could not remove item');
      }
    } else {
      try {
        const localData = JSON.parse(localStorage.getItem('shadow_continue_watching') || '{}');
        delete localData[entry.id];
        localStorage.setItem('shadow_continue_watching', JSON.stringify(localData));
        toast.success('Removed from continue watching');
      } catch {}
    }
  };

  if (loadingData || items.length === 0) return null;

  const nudge = (dir: number) => {
    playGummyTap();
    scrollerRef.current?.scrollBy({ left: dir * 640, behavior: 'smooth' });
  };

  return (
    <section className="w-full space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="pb-0.5 text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
            {title}
          </h2>
          <Link
            href="/library?tab=continue"
            onClick={() => playGummyTap()}
            className="text-[13.5px] font-medium text-zinc-500 transition-colors hover:text-[color:var(--exp-cream)]"
          >
            View all
          </Link>
        </div>

        <div className="hidden items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={() => nudge(-1)}
            aria-label="Scroll Continue left"
            className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full"
          >
            <KagemiIcon name="chevron-left" size={14} />
          </button>
          <button
            type="button"
            onClick={() => nudge(1)}
            aria-label="Scroll Continue right"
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
        {items.map((entry) => (
          <Link
            key={entry.key}
            href={entry.href}
            onClick={() => playGummyTap()}
            className="exp-press group relative w-[248px] shrink-0 overflow-hidden rounded-[22px] bg-[#121216] sm:w-[288px] sm:rounded-[26px]"
          >
            <div className="relative aspect-[16/9] w-full overflow-hidden">
              <img
                src={entry.image}
                alt={entry.title}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(9,9,11,0.14) 0%, rgba(9,9,11,0.28) 44%, rgba(9,9,11,0.92) 96%)',
                }}
              />

              {/* Remove button on hover */}
              {entry.kind === 'watch' && (
                <button
                  type="button"
                  data-no-nav="true"
                  onClick={(e) => handleRemove(e, entry)}
                  aria-label={`Remove ${entry.title}`}
                  className="exp-press absolute right-2.5 top-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-zinc-200 opacity-0 transition-opacity hover:bg-black/80 hover:text-white group-hover:opacity-100"
                >
                  <KagemiIcon name="close" size={13} strokeWidth={2.8} />
                </button>
              )}

              {/* Bottom text + progress bar */}
              <div className="absolute inset-x-3.5 bottom-3 z-10 space-y-2">
                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-zinc-300/85">
                      {entry.subtitle}
                    </p>
                    <h3 className="truncate text-[14.5px] font-semibold leading-snug text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
                      {entry.title}
                    </h3>
                  </div>

                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-105"
                    style={{
                      backgroundColor: 'var(--exp-cream)',
                      color: 'var(--exp-cream-ink)',
                    }}
                  >
                    <KagemiIcon
                      name={entry.kind === 'read' ? 'manga' : 'play'}
                      size={14}
                      active
                      cutoutColor="var(--exp-cream)"
                      className={entry.kind === 'read' ? '' : 'translate-x-[0.5px]'}
                    />
                  </span>
                </div>

                {/* Progress track */}
                <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/18">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${entry.percent}%`,
                      backgroundColor: 'var(--exp-cream)',
                    }}
                  />
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
