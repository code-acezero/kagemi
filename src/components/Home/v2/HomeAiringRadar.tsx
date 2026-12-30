'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { playGummyTap } from '@/lib/audioManager';
import { cn } from '@/lib/utils';

type AudioFilter = 'all' | 'sub' | 'dub' | 'hi';

export interface AiringEntry {
  id: string;
  title: string;
  name?: string;
  poster?: string;
  image?: string;
  episode?: number;
  score?: number;
  averageScore?: number;
  type?: string;
  airingAt?: number;
  isHindi?: boolean;
  isEnglish?: boolean;
  isDub?: boolean;
  isSub?: boolean;
  watchUrl?: string;
}

const AUDIO_TABS: { id: AudioFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'sub', label: 'Sub' },
  { id: 'dub', label: 'Eng Dub' },
  { id: 'hi', label: 'Hindi' },
];

function getDayHeading(offset: number): string {
  if (offset === 0) return 'Airing Today';
  if (offset === -1) return 'Aired Yesterday';
  if (offset === 1) return 'Airing Tomorrow';
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `Airing ${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`;
}

function cleanShowName(raw: string): string {
  return (raw || '')
    .replace(/\s*\((?:Hindi\s*Dub(?:bed)?|Eng(?:lish)?\s*Dub(?:bed)?|Dual\s*Audio|S\d+)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeScore(raw?: number): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return undefined;
  return raw > 10 ? Number((raw / 10).toFixed(1)) : Number(raw.toFixed(1));
}

function normalizeAiringList(list: AiringEntry[]): AiringEntry[] {
  const map = new Map<string, AiringEntry>();
  for (const raw of list || []) {
    if (!raw || !(raw.poster || raw.image)) continue;
    const baseName = cleanShowName(raw.name || raw.title || raw.id).toLowerCase();
    const isHi = Boolean(raw.isHindi);
    const isEn = Boolean(raw.isEnglish || raw.isDub);
    const key = `${baseName || raw.id}:${isHi ? 'hi' : isEn ? 'dub' : 'sub'}`;
    const prev = map.get(key);
    if (!prev || Number(raw.episode || 0) > Number(prev.episode || 0)) {
      map.set(key, {
        ...raw,
        isHindi: isHi,
        isEnglish: isEn,
        score: normalizeScore(raw.score ?? raw.averageScore),
      });
    }
  }
  return Array.from(map.values()).slice(0, 12);
}

function relativeTime(rawTs?: number): string {
  if (!rawTs || !Number.isFinite(rawTs)) return '';
  const tsSec = rawTs > 1e12 ? rawTs / 1000 : rawTs;
  const diffMin = Math.round((Date.now() / 1000 - tsSec) / 60);
  if (diffMin < -60) return `In ${Math.round(Math.abs(diffMin) / 60)}h`;
  if (diffMin < -1) return `In ${Math.abs(diffMin)}m`;
  if (diffMin <= 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export default function HomeAiringRadar({ initialItems = [] }: { initialItems?: AiringEntry[] }) {
  const normalizedInitial = useMemo(() => normalizeAiringList(initialItems), [initialItems]);
  const [filter, setFilter] = useState<AudioFilter>('all');
  const [dayOffset, setDayOffset] = useState<number>(0);
  const [items, setItems] = useState<AiringEntry[]>(normalizedInitial);
  const [loading, setLoading] = useState(normalizedInitial.length === 0);
  const cacheRef = useRef<Record<string, AiringEntry[]>>(
    normalizedInitial.length > 0 ? { '0:all': normalizedInitial } : {}
  );
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (normalizedInitial.length > 0 && !cacheRef.current['0:all']) {
      cacheRef.current['0:all'] = normalizedInitial;
      if (dayOffset === 0 && filter === 'all') {
        setItems(normalizedInitial);
        setLoading(false);
      }
    }
  }, [normalizedInitial, filter, dayOffset]);

  useEffect(() => {
    const cacheKey = `${dayOffset}:${filter}`;
    const cached = cacheRef.current[cacheKey];
    if (cached) {
      setItems(cached);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    fetch(
      `/api/anime/airing-today?page=1&perPage=18&releasedOnly=true&audio=${filter}&dayOffset=${dayOffset}`
    )
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        const clean = normalizeAiringList(Array.isArray(json?.results) ? json.results : []);
        cacheRef.current[cacheKey] = clean;
        setItems(clean);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filter, dayOffset]);

  const shiftDay = (delta: number) => {
    playGummyTap();
    setDayOffset((prev) => Math.max(-3, Math.min(3, prev + delta)));
    if (scrollerRef.current) scrollerRef.current.scrollLeft = 0;
  };

  if (!loading && items.length === 0 && filter === 'all' && dayOffset === 0) return null;

  return (
    <section className="w-full space-y-4" style={{ contain: 'layout style' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="pb-0.5 text-[24px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[28px]">
            {getDayHeading(dayOffset)}
          </h2>
          {dayOffset !== 0 ? (
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                setDayOffset(0);
              }}
              className="text-[13.5px] font-medium text-[color:var(--exp-cream)] transition-opacity hover:opacity-80"
            >
              Today
            </button>
          ) : (
            <Link
              href="/schedule"
              onClick={() => playGummyTap()}
              className="text-[13.5px] font-medium text-zinc-500 transition-colors hover:text-[color:var(--exp-cream)]"
            >
              Schedule
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full bg-white/[0.05] p-1">
            {AUDIO_TABS.map((t) => {
              const active = filter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    setFilter(t.id);
                  }}
                  className={cn(
                    'exp-press h-7 rounded-full px-3 text-[12px] font-semibold transition-colors whitespace-nowrap',
                    active
                      ? 'bg-[color:var(--exp-cream)] text-[color:var(--exp-cream-ink)]'
                      : 'text-zinc-400 hover:text-zinc-100'
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={dayOffset <= -3}
              onClick={() => shiftDay(-1)}
              aria-label="Previous day"
              title="Previous day"
              className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30"
            >
              <KagemiIcon name="chevron-left" size={14} />
            </button>
            <button
              type="button"
              disabled={dayOffset >= 3}
              onClick={() => shiftDay(1)}
              aria-label="Next day"
              title="Next day"
              className="exp-arrow-btn flex h-8 w-8 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-30"
            >
              <KagemiIcon name="chevron-right" size={14} />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex gap-4 overflow-hidden sm:gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="exp-skeleton aspect-[3/4] w-[164px] shrink-0 rounded-[22px] sm:w-[192px] sm:rounded-[26px]"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-36 items-center justify-center rounded-[26px] bg-white/[0.03] text-[14px] font-medium text-zinc-400">
          No episodes scheduled for this day.
        </div>
      ) : (
        <div
          ref={scrollerRef}
          className="exp-shelf-scroll -mx-3 flex gap-4 overflow-x-auto px-3 pb-1 sm:-mx-5 sm:gap-5 sm:px-5"
        >
          {items.map((entry, idx) => {
            const img = entry.poster || entry.image || '/images/no-poster.png';
            const titleText = cleanShowName(entry.name || entry.title);
            const href =
              entry.watchUrl ||
              `/watch/${entry.id}${entry.episode ? `?ep=${entry.episode}` : ''}`;
            const ago = relativeTime(entry.airingAt);

            return (
              <Link
                key={`${dayOffset}-${entry.id}-${entry.episode || idx}-${entry.isHindi ? 'hi' : entry.isEnglish ? 'dub' : 'sub'}`}
                href={href}
                onClick={() => playGummyTap()}
                className="exp-card exp-press group relative w-[164px] shrink-0 sm:w-[192px] lg:w-[214px]"
              >
                <div className="exp-card-wrap relative aspect-[3/4] w-full overflow-hidden rounded-[22px] bg-[#121216] sm:rounded-[26px]">
                  <img
                    src={img}
                    alt={titleText}
                    loading="lazy"
                    decoding="async"
                    className="exp-card-img absolute inset-0 h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.045]"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-16"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(9,9,11,0.52) 0%, rgba(9,9,11,0) 100%)',
                    }}
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%]"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(10,10,13,0) 0%, rgba(10,10,13,0.62) 60%, rgba(10,10,13,0.96) 100%)',
                    }}
                  />

                  <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
                    {entry.episode ? (
                      <span className="inline-flex h-6 items-center rounded-full bg-black/52 px-2.5 text-[10.5px] font-semibold text-white">
                        EP {entry.episode}
                      </span>
                    ) : (
                      <span />
                    )}

                    {entry.isHindi ? (
                      <span
                        className="inline-flex h-6 items-center gap-0.5 rounded-full bg-black/55 px-2 text-[11px] font-bold text-orange-400"
                        style={{ fontFamily: 'var(--font-m3-display), ui-rounded, sans-serif' }}
                      >
                        <span className="leading-none">H</span>
                        <KagemiIcon name="mic" size={11} strokeWidth={2.4} />
                      </span>
                    ) : entry.isEnglish ? (
                      <span className="inline-flex h-6 items-center gap-1 rounded-full bg-black/52 px-2 text-[10px] font-semibold text-zinc-100">
                        <KagemiIcon name="mic" size={11} strokeWidth={2.3} />
                        <span>DUB</span>
                      </span>
                    ) : (
                      <span className="inline-flex h-6 items-center gap-1 rounded-full bg-black/52 px-2 text-[10px] font-semibold text-zinc-100">
                        <KagemiIcon name="cc" size={12} strokeWidth={2.1} />
                        <span>SUB</span>
                      </span>
                    )}
                  </div>

                  <div className="relative z-10 flex h-full flex-col justify-end p-3.5 text-center">
                    <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.2] text-white transition-colors group-hover:text-[color:var(--exp-cream)]">
                      {titleText}
                    </h3>
                    <p className="mt-1 truncate text-[11.5px] font-medium text-zinc-300/80">
                      {[ago, entry.score ? entry.score.toFixed(1) : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
