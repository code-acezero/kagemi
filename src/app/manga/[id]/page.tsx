'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import Footer from '@/components/Anime/Footer';
import AdsterraNativeBanner from '@/components/Ads/AdsterraNativeBanner';
import ExploreCard from '@/components/Explore/ExploreCard';
import KagemiRatingWidget from '@/components/UIx/KagemiRatingWidget';
import { ExploreItem } from '@/lib/exploreEngine';
import KagemiIcon, { KagemiIconName } from '@/components/UIx/KagemiIcons';
import { ReadingItem, ReadingChapter } from '@/lib/manga';
import { getLanguageMeta } from '@/lib/translator';
import { cn } from '@/lib/utils';
import { useUserData } from '@/context/UserDataContext';
import { playTapSound } from '@/lib/audioManager';
import { MangaDetailsSkeleton } from '@/components/UIx/SkeletonLoaders';
import {
  extractMonetSeed,
  buildMonetPalette,
  MonetPalette,
  fallbackSeedFromString,
} from '@/lib/monetTheme';

function cleanSynopsis(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim();
}

const READLIST_STATUSES: Array<{ id: string; label: string; icon: KagemiIconName }> = [
  { id: 'reading', label: 'Reading', icon: 'manga' },
  { id: 'plan_to_read', label: 'Planned', icon: 'bookmark' },
  { id: 'completed', label: 'Completed', icon: 'status-completed' },
  { id: 'on_hold', label: 'On Hold', icon: 'status-paused' },
  { id: 'dropped', label: 'Dropped', icon: 'status-dropped' },
];

export default function MangaDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;

  const { readlist, addToReadlist, updateReadlistStatus, removeFromReadlist } = useUserData();

  const [item, setItem] = useState<ReadingItem | null>(null);
  const [chapters, setChapters] = useState<ReadingChapter[]>([]);
  const [chaptersCache, setChaptersCache] = useState<Record<string, ReadingChapter[]>>({});
  const [selectedLang, setSelectedLang] = useState<string>('en');
  const [searchChapter, setSearchChapter] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [loading, setLoading] = useState(true);
  const [loadingChapters, setLoadingChapters] = useState(true);

  const [showReadlistMenu, setShowReadlistMenu] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const [monet, setMonet] = useState<MonetPalette | null>(null);
  const [relatedItems, setRelatedItems] = useState<ExploreItem[]>([]);

  const readlistMenuRef = useRef<HTMLDivElement>(null);
  const langMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (readlistMenuRef.current && !readlistMenuRef.current.contains(target)) {
        setShowReadlistMenu(false);
      }
      if (langMenuRef.current && !langMenuRef.current.contains(target)) {
        setShowLangMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowReadlistMenu(false);
        setShowLangMenu(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const currentReadlistItem = useMemo(
    () => readlist.find((r) => (r.anime_id || r.id) === id),
    [readlist, id]
  );

  const isBookmarked = Boolean(currentReadlistItem);
  const currentStatus = currentReadlistItem?.status || 'reading';
  const isNovel = item?.isNovel || item?.type === 'light_novel' || item?.type === 'web_novel';

  const handleSetReadlistStatus = async (newStatus: string) => {
    playTapSound();
    if (!item) return;
    if (!isBookmarked) {
      await addToReadlist({
        id,
        title: item.title,
        image: item.cover,
        poster: item.cover,
        status: newStatus,
        media_type: item.type || (isNovel ? 'light_novel' : 'manga'),
        progress: 0,
        total_chapters: chapters.length || 0,
      });
    } else {
      await updateReadlistStatus(id, newStatus);
    }
    setShowReadlistMenu(false);
  };

  const handleRemoveFromReadlist = async () => {
    playTapSound();
    await removeFromReadlist(id);
    setShowReadlistMenu(false);
  };

  useEffect(() => {
    if (!id) return;
    let isSubscribed = true;

    async function loadDetails() {
      setLoading(true);
      try {
        const res = await fetch(`/api/manga/details?id=${encodeURIComponent(id)}`);
        if (res.ok) {
          const json = await res.json();
          if (isSubscribed && json.data) {
            setItem(json.data);
            if (typeof document !== 'undefined') {
              document.title = `${json.data.title} | Kagemi`;
            }
          }
        }
      } catch (err) {
        console.error('Failed to load details:', err);
      } finally {
        if (isSubscribed) setLoading(false);
      }
    }

    loadDetails();
    return () => {
      isSubscribed = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let isSubscribed = true;

    async function loadChapters() {
      const cacheKey = `${selectedLang}_${sortOrder}`;
      if (chaptersCache[cacheKey]) {
        setChapters(chaptersCache[cacheKey]);
        return;
      }

      setLoadingChapters(true);
      try {
        const langParam = selectedLang ? `&lang=${encodeURIComponent(selectedLang)}` : '';
        const res = await fetch(
          `/api/manga/chapters?id=${encodeURIComponent(id)}&order=${sortOrder}${langParam}`
        );
        if (res.ok) {
          const json = await res.json();
          if (isSubscribed && json.data) {
            setChapters(json.data);
            setChaptersCache((prev) => ({ ...prev, [cacheKey]: json.data }));
          }
        }
      } catch (err) {
        console.error('Failed to load chapters:', err);
      } finally {
        if (isSubscribed) setLoadingChapters(false);
      }
    }

    loadChapters();
    return () => {
      isSubscribed = false;
    };
  }, [id, sortOrder, selectedLang, chaptersCache]);

  const loadedLanguages = useMemo(() => {
    if (isNovel) return ['en', 'hi', 'bn', 'es', 'fr', 'ja'];

    const set = new Set<string>();
    if (item?.availableLanguages && Array.isArray(item.availableLanguages)) {
      item.availableLanguages.forEach((l) => {
        if (l) set.add(l.toLowerCase());
      });
    }
    for (const c of chapters) {
      if (c.language) set.add(c.language.toLowerCase());
    }
    set.add('en');

    return Array.from(set).sort((a, b) => {
      if (a === 'en') return -1;
      if (b === 'en') return 1;
      if (a === 'hi') return -1;
      if (b === 'hi') return 1;
      if (a === 'bn') return -1;
      if (b === 'bn') return 1;
      return a.localeCompare(b);
    });
  }, [chapters, isNovel, item?.availableLanguages]);

  useEffect(() => {
    if (loadedLanguages.length > 0 && !loadedLanguages.includes(selectedLang)) {
      setSelectedLang(loadedLanguages.includes('en') ? 'en' : loadedLanguages[0]);
    }
  }, [loadedLanguages, selectedLang]);

  const languageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of chapters) {
      const l = (c.language || 'en').toLowerCase();
      counts[l] = (counts[l] || 0) + 1;
    }
    if (item?.availableLanguages) {
      item.availableLanguages.forEach((l) => {
        const key = l.toLowerCase();
        if (!counts[key]) counts[key] = counts[selectedLang] || chapters.length || 1;
      });
    }
    return counts;
  }, [chapters, item?.availableLanguages, selectedLang]);

  const filteredChapters = useMemo(() => {
    let list = isNovel
      ? chapters
      : chapters.filter(
          (c) =>
            (c.language || 'en').toLowerCase() === selectedLang.toLowerCase() ||
            chapters.every(
              (ch) => (ch.language || 'en').toLowerCase() === selectedLang.toLowerCase()
            )
        );

    if (searchChapter.trim()) {
      const q = searchChapter.toLowerCase().trim();
      list = list.filter(
        (c) => c.chapter.includes(q) || (c.title && c.title.toLowerCase().includes(q))
      );
    }
    return list;
  }, [chapters, selectedLang, searchChapter, isNovel]);

  useEffect(() => {
    if (!item) return;
    let active = true;
    const immediate = buildMonetPalette(fallbackSeedFromString(item.title || item.id));
    setMonet(immediate);

    if (item.cover) {
      extractMonetSeed(item.cover, item.id, item.title)
        .then((seed) => {
          if (active) setMonet(buildMonetPalette(seed));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [item?.id, item?.cover, item?.title]);

  // Fetch Related & Suggested manga/novels for discovery below chapters
  useEffect(() => {
    if (!id) return;
    let active = true;
    const currentGenres = new Set(
      (item?.genres || []).map((g) => g.toLowerCase().trim())
    );

    async function loadRelated() {
      try {
        const res = await fetch('/api/manga/unified?limit=30');
        if (!res.ok) return;
        const json = await res.json();
        const rawList: any[] = Array.isArray(json.items)
          ? json.items
          : Array.isArray(json.data)
            ? json.data
            : [];

        const scored = rawList
          .filter((r) => r && String(r.id) !== String(id) && (r.cover || r.poster || r.image))
          .map((r) => {
            const genres: string[] = Array.isArray(r.genres) ? r.genres : [];
            const overlap = genres.reduce(
              (acc, g) => acc + (currentGenres.has(String(g).toLowerCase().trim()) ? 1 : 0),
              0
            );
            const rawScore = Number(r.score || r.rating || 0);
            const normalizedScore = rawScore > 10 ? rawScore / 10 : rawScore;
            return { raw: r, rank: overlap * 10 + normalizedScore };
          })
          .sort((a, b) => b.rank - a.rank)
          .slice(0, 12);

        const mapped: ExploreItem[] = scored.map(({ raw }) => {
          const rid = String(raw.id);
          const poster = String(raw.cover || raw.poster || raw.image || '/images/no-poster.png');
          const safePoster = poster.includes('mangadex.org')
            ? `/api/proxy?url=${encodeURIComponent(poster)}&referer=https://mangadex.org/`
            : poster;
          const scoreNum = Number(raw.score || raw.rating || 0);
          return {
            id: rid,
            key: `manga:${rid}`,
            realm: 'manga',
            title: String(raw.title || 'Untitled'),
            poster: safePoster,
            href: `/manga/${rid}`,
            format: raw.type || raw.format || 'MANGA',
            status: raw.status || undefined,
            year: raw.year ? Number(raw.year) : undefined,
            score: scoreNum > 10 ? scoreNum / 10 : scoreNum > 0 ? scoreNum : undefined,
            genres: Array.isArray(raw.genres) ? raw.genres.map(String) : [],
          };
        });

        if (active) setRelatedItems(mapped);
      } catch {}
    }

    loadRelated();
    return () => {
      active = false;
    };
  }, [id, item?.genres?.join(',')]);

  if (loading) {
    return <MangaDetailsSkeleton />;
  }

  if (!item) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[#09090b] px-4 text-center text-white font-sans">
        <KagemiIcon name="manga" size={48} className="mb-3 text-white/25" />
        <h2 className="pb-0.5 text-[24px] font-semibold text-white">Title not found</h2>
        <p className="mt-1 text-[14px] text-white/45">
          This manga or novel is unavailable right now.
        </p>
        <Link
          href="/explore?library=manga"
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[14px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95"
        >
          <KagemiIcon name="explore" size={16} active />
          <span>Browse Manga</span>
        </Link>
      </div>
    );
  }

  const firstChapter = filteredChapters[0] || chapters[0];
  const activeLangMeta = getLanguageMeta(selectedLang);
  const currentStatusConfig = READLIST_STATUSES.find((s) => s.id === currentStatus);
  const readHref = (chapId: string) =>
    isNovel
      ? `/novel/read/${item.id}/${chapId}?lang=${selectedLang}`
      : `/manga/read/${item.id}/${chapId}?lang=${selectedLang}`;

  const pagePalette = monet || buildMonetPalette(fallbackSeedFromString(item.title || item.id));
  const cleanDescription = cleanSynopsis(item.description);

  return (
    <div
      className="relative flex min-h-screen w-full flex-col text-white font-sans safe-top overflow-x-clip transition-colors duration-700"
      style={{ backgroundColor: pagePalette.surface }}
    >
      {/* Full-Page Poster-Adapted Monet Atmosphere */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-700"
        style={{
          background: `radial-gradient(ellipse 85% 58% at 18% 8%, ${pagePalette.ambientGlow} 0%, transparent 62%), radial-gradient(ellipse 75% 55% at 88% 35%, ${pagePalette.ambientGlowSoft} 0%, transparent 68%), radial-gradient(ellipse 80% 60% at 50% 100%, ${pagePalette.ambientGlowSoft} 0%, transparent 72%)`,
        }}
      />
      {item.cover && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[520px] overflow-hidden opacity-[0.16]"
        >
          <img
            src={item.cover}
            alt=""
            className="h-full w-full scale-110 object-cover object-top blur-[72px] saturate-150"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(180deg, transparent 0%, ${pagePalette.surface} 100%)`,
            }}
          />
        </div>
      )}

      <div className="relative z-10 w-full flex-1 px-3 pb-28 pt-1.5 sm:px-5 sm:pt-2 space-y-5">
        {/* Top Bar: Back + Library shortcut */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              playTapSound();
              router.back();
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.08] px-4 text-[13.5px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/[0.15] active:scale-95 cursor-pointer"
          >
            <KagemiIcon name="chevron-left" size={16} />
            <span>Back</span>
          </button>

          <Link
            href="/library?mode=readlist"
            onClick={() => playTapSound()}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-white/[0.08] px-4 text-[13px] font-medium text-white/85 backdrop-blur-md transition-colors hover:bg-white/[0.15] hover:text-white"
          >
            <KagemiIcon name="bookmark" size={15} active={isBookmarked} />
            <span>Readlist</span>
          </Link>
        </div>

        {/* Symmetrical Editorial Hero (cover height = top-to-bottom text stack) */}
        <section
          className="flex flex-col items-center gap-6 rounded-[32px] p-5 backdrop-blur-xl sm:p-7 md:flex-row md:items-stretch md:gap-8"
          style={{
            backgroundColor: `color-mix(in srgb, ${pagePalette.surfaceLow} 68%, transparent)`,
          }}
        >
          <div className="relative aspect-[2/3] w-48 shrink-0 overflow-hidden rounded-[22px] bg-black/40 shadow-[0_24px_64px_rgba(0,0,0,0.68)] sm:w-52 md:w-56">
            <Image
              src={item.cover}
              alt={item.title}
              fill
              className="object-cover"
              unoptimized
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col items-center justify-between gap-5 text-center md:self-stretch md:items-stretch md:text-left">
            {/* Top Stack: Meta + Title + Genres */}
            <div className="flex flex-col items-center md:items-start">
              <div className="mb-2 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[13px] font-medium text-white/65 md:justify-start">
                <span
                  className="font-semibold capitalize"
                  style={{ color: pagePalette.primary }}
                >
                  {item.type.replace(/_/g, ' ')}
                </span>
                {item.status && <span className="capitalize">· {item.status}</span>}
                {item.score && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#f3e6cc] tabular-nums">
                    ·
                    <KagemiIcon name="star" size={13} active className="text-[#f3e6cc]" />
                    <span>{item.score}</span>
                  </span>
                )}
              </div>

              <h1 className="pb-1 text-[26px] sm:text-[34px] md:text-[40px] font-semibold leading-[1.1] tracking-tight text-white">
                {item.title}
              </h1>
              {item.romajiTitle && item.romajiTitle !== item.title && (
                <p className="mt-0.5 text-[14px] text-white/50">{item.romajiTitle}</p>
              )}

              {item.genres && item.genres.length > 0 && (
                <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 md:justify-start">
                  {item.genres.slice(0, 6).map((g) => (
                    <Link
                      key={g}
                      href={`/explore?library=manga&genre=${encodeURIComponent(g.toLowerCase())}`}
                      onClick={() => playTapSound()}
                      className="rounded-full bg-white/[0.08] px-3.5 py-1.5 text-[12.5px] font-medium text-white/82 transition-colors hover:bg-white hover:text-[#09090b]"
                    >
                      {g}
                    </Link>
                  ))}
                </div>
              )}

              {cleanDescription && (
                <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-white/70 line-clamp-4 md:line-clamp-5">
                  {cleanDescription}
                </p>
              )}
            </div>

            {/* Bottom Row (aligned symmetrically with cover bottom edge) */}
            <div className="flex flex-wrap items-center justify-center gap-3 md:justify-between">
              <div className="flex flex-wrap items-center justify-center gap-2.5 md:justify-start">
                {firstChapter && (
                  <Link
                    href={readHref(firstChapter.id)}
                    onClick={() => playTapSound()}
                    className="inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14px] font-semibold transition-transform hover:opacity-92 active:scale-95"
                    style={{
                      backgroundColor: pagePalette.primary,
                      color: pagePalette.onPrimary,
                    }}
                  >
                    <KagemiIcon name="manga" size={17} active />
                    <span>Read chapter {firstChapter.chapter}</span>
                  </Link>
                )}

                {/* Readlist Status Dropdown */}
                <div ref={readlistMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      setShowReadlistMenu((v) => !v);
                    }}
                    className={cn(
                      'inline-flex h-11 items-center gap-2 rounded-full px-5 text-[14px] font-semibold transition-colors active:scale-95 cursor-pointer',
                      isBookmarked
                        ? 'bg-[#f3e6cc]/[0.16] text-[#f3e6cc] hover:bg-[#f3e6cc]/[0.24]'
                        : 'bg-white/[0.09] text-white hover:bg-white/[0.16]'
                    )}
                  >
                    <KagemiIcon name="bookmark" size={16} active={isBookmarked} />
                    <span>
                      {isBookmarked ? currentStatusConfig?.label || 'Saved' : 'Add to readlist'}
                    </span>
                    <KagemiIcon
                      name="chevron-down"
                      size={14}
                      className={cn('opacity-70 transition-transform duration-200', showReadlistMenu && 'rotate-180')}
                    />
                  </button>

                  <AnimatePresence>
                    {showReadlistMenu && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.97 }}
                        transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                        className="absolute left-0 top-[calc(100%+8px)] z-50 w-52 overflow-hidden rounded-[24px] bg-[#141419]/[0.96] p-1.5 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
                      >
                        <div className="space-y-0.5">
                          {READLIST_STATUSES.map((statusItem) => {
                            const isCurrent = isBookmarked && currentStatus === statusItem.id;
                            return (
                              <button
                                key={statusItem.id}
                                type="button"
                                onClick={() => handleSetReadlistStatus(statusItem.id)}
                                className={cn(
                                  'flex w-full items-center justify-between gap-2 rounded-[16px] px-3.5 py-2.5 text-left text-[13.5px] font-medium transition-colors cursor-pointer',
                                  isCurrent
                                    ? 'bg-white text-[#09090b] font-semibold'
                                    : 'text-white/82 hover:bg-white/[0.08] hover:text-white'
                                )}
                              >
                                <span className="flex items-center gap-2.5">
                                  <KagemiIcon name={statusItem.icon} size={15} active={isCurrent} />
                                  <span>{statusItem.label}</span>
                                </span>
                                {isCurrent && <KagemiIcon name="check" size={14} strokeWidth={2.8} />}
                              </button>
                            );
                          })}

                          {isBookmarked && (
                            <button
                              type="button"
                              onClick={handleRemoveFromReadlist}
                              className="mt-1 flex w-full items-center gap-2.5 rounded-[16px] px-3.5 py-2.5 text-left text-[13.5px] font-medium text-[#f87171] transition-colors hover:bg-[#b91c1c]/15 cursor-pointer"
                            >
                              <KagemiIcon name="trash" size={15} />
                              <span>Remove from list</span>
                            </button>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Unified 1-10 Community Rating Widget */}
                <KagemiRatingWidget
                  mediaType={isNovel ? 'novel' : 'manga'}
                  mediaId={item.id}
                  title={item.title}
                  poster={item.cover}
                  externalScore={item.score}
                />
              </div>

              {/* Quiet right-aligned summary filling the hero row symmetrically */}
              <div className="hidden items-center gap-5 text-[13px] text-white/55 lg:flex">
                <div className="text-right">
                  <span className="block text-[15px] font-semibold text-white/90 tabular-nums">
                    {filteredChapters.length}
                  </span>
                  <span className="text-[11.5px] text-white/45">Chapters</span>
                </div>
                <div className="text-right">
                  <span className="block text-[15px] font-semibold uppercase text-white/90">
                    {selectedLang}
                  </span>
                  <span className="text-[11.5px] text-white/45">Language</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Chapters Section (Monet-tinted tonal surface) */}
        <section
          className="rounded-[32px] p-5 backdrop-blur-xl sm:p-7"
          style={{
            backgroundColor: `color-mix(in srgb, ${pagePalette.surfaceLow} 62%, transparent)`,
          }}
        >
          <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2.5">
              <KagemiIcon name="layers" size={24} active className="shrink-0 text-white/85" />
              <h2 className="text-[20px] sm:text-[22px] font-semibold leading-none text-white">
                Chapters
              </h2>
              <span className="text-[20px] sm:text-[22px] font-semibold leading-none text-white/45 tabular-nums">
                {filteredChapters.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 md:ml-auto md:flex-nowrap">
              {/* Language Selector */}
              <div ref={langMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setShowLangMenu((v) => !v);
                  }}
                  className={cn(
                    'flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer',
                    showLangMenu || selectedLang !== 'en'
                      ? 'bg-white/[0.14] text-white'
                      : 'bg-white/[0.06] text-white/85 hover:bg-white/[0.11]'
                  )}
                >
                  <span className="text-[14px] leading-none">{activeLangMeta?.flag || '🌐'}</span>
                  <span>
                    {activeLangMeta?.native || activeLangMeta?.label || selectedLang.toUpperCase()}
                  </span>
                  <KagemiIcon
                    name="chevron-down"
                    size={13}
                    className={cn('opacity-65 transition-transform duration-200', showLangMenu && 'rotate-180')}
                  />
                </button>

                <AnimatePresence>
                  {showLangMenu && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                      className="absolute right-0 top-[calc(100%+8px)] z-50 w-64 overflow-hidden rounded-[24px] bg-[#141419]/95 p-2 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
                    >
                      <div className="relative mb-2">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40">
                          <KagemiIcon name="search" size={14} />
                        </span>
                        <input
                          type="text"
                          value={langSearch}
                          onChange={(e) => setLangSearch(e.target.value)}
                          placeholder="Search language..."
                          className="h-9 w-full rounded-full bg-white/[0.07] pl-9 pr-3 text-[13px] text-white placeholder-white/40 outline-none focus:bg-white/[0.12]"
                        />
                      </div>

                      <div className="max-h-60 overflow-y-auto custom-scrollbar space-y-0.5">
                        {loadedLanguages
                          .filter((code) => {
                            if (!langSearch.trim()) return true;
                            const meta = getLanguageMeta(code);
                            const q = langSearch.toLowerCase().trim();
                            return (
                              code.toLowerCase().includes(q) ||
                              meta.label.toLowerCase().includes(q) ||
                              meta.native.toLowerCase().includes(q)
                            );
                          })
                          .map((code) => {
                            const meta = getLanguageMeta(code);
                            const count = languageCounts[code] || 0;
                            const isSelected = selectedLang.toLowerCase() === code.toLowerCase();
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => {
                                  playTapSound();
                                  setSelectedLang(code);
                                  setShowLangMenu(false);
                                }}
                                className={cn(
                                  'flex w-full items-center justify-between gap-2 rounded-[16px] px-3 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer',
                                  isSelected
                                    ? 'bg-white text-[#09090b] font-semibold'
                                    : 'text-white/82 hover:bg-white/[0.08] hover:text-white'
                                )}
                              >
                                <span className="flex items-center gap-2 truncate">
                                  <span>{meta.flag || '🌐'}</span>
                                  <span className="truncate">{meta.native || meta.label}</span>
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0 text-[11.5px] opacity-65 tabular-nums">
                                  <span>{count > 0 ? `${count}` : code.toUpperCase()}</span>
                                  {isSelected && <KagemiIcon name="check" size={13} strokeWidth={2.8} />}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Sort Toggle */}
              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
                }}
                className="flex h-10 items-center gap-1.5 rounded-full bg-white/[0.06] px-4 text-[13px] font-semibold text-white/85 whitespace-nowrap transition-colors hover:bg-white/[0.11] hover:text-white cursor-pointer"
              >
                <KagemiIcon name="sort-az" size={14} />
                <span>{sortOrder === 'asc' ? 'Oldest first' : 'Newest first'}</span>
              </button>

              {/* Chapter Search */}
              <div className="relative flex-1 min-w-[140px] md:w-44 md:flex-none">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40">
                  <KagemiIcon name="search" size={15} />
                </span>
                <input
                  type="text"
                  value={searchChapter}
                  onChange={(e) => setSearchChapter(e.target.value)}
                  placeholder="Find chapter..."
                  className="h-10 w-full rounded-full bg-white/[0.06] pl-10 pr-3 text-[13px] text-white placeholder-white/40 outline-none focus:bg-white/[0.11]"
                />
              </div>
            </div>
          </div>

          {/* Chapters Grid */}
          {loadingChapters ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {[...Array(9)].map((_, i) => (
                <div key={i} className="h-[60px] rounded-[20px] bg-white/[0.04]" />
              ))}
            </div>
          ) : filteredChapters.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <KagemiIcon name="manga" size={36} className="text-white/22" />
              <p className="text-[15px] font-semibold text-white/70">No chapters found</p>
              <p className="text-[13px] text-white/42">
                Try switching language or clearing your search.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredChapters.map((chap) => (
                <Link
                  key={chap.id}
                  href={readHref(chap.id)}
                  onClick={() => playTapSound()}
                  className="group flex items-center justify-between gap-3 rounded-[20px] bg-white/[0.035] px-4 py-3.5 transition-colors hover:bg-white/[0.085]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14.5px] font-semibold text-white">
                        Chapter {chap.chapter}
                      </span>
                      {chap.title && !chap.title.toLowerCase().startsWith('chapter') && (
                        <span className="truncate text-[13px] text-white/48">
                          {chap.title}
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 block truncate text-[12px] text-white/38">
                      {chap.scanlationGroup || 'Archive'}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase text-white/40">
                      {chap.language}
                    </span>
                    <KagemiIcon
                      name="chevron-right"
                      size={15}
                      className="text-white/35 transition-transform group-hover:translate-x-0.5 group-hover:text-white"
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Sponsored Native Strip (non-intrusive, dismissible, Monet-adaptive) */}
        <AdsterraNativeBanner location="general" />

        {/* Related & Suggested Titles */}
        {relatedItems.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3 px-1">
              <div className="flex items-center gap-2.5">
                <KagemiIcon name="manga" size={22} active className="text-white/85" />
                <h2 className="text-[20px] sm:text-[22px] font-semibold text-white">
                  You might also like
                </h2>
              </div>
              <Link
                href="/explore?library=manga"
                onClick={() => playTapSound()}
                className="text-[13px] font-semibold text-white/58 transition-colors hover:text-white"
              >
                View all
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {relatedItems.map((rel) => (
                <ExploreCard key={rel.key} item={rel} />
              ))}
            </div>
          </section>
        )}
      </div>

      <Footer compact hideAds />
    </div>
  );
}
