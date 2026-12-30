"use client";

import React, { useState, useEffect, useRef, useCallback, Suspense, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { omni, DramaSection, DramaCard, DramaHomeMeta } from '@/lib/omni';
import { getStreamUrl } from '@/lib/utils';
import { toast } from '@/lib/toast';
import Footer from '@/components/Anime/Footer';
import HomeContinueRow from '@/components/Home/v2/HomeContinueRow';
import MediaCard from '@/components/Cinema/MediaCard';
import FlixverseRecentUpdatesSection from '@/components/Cinema/FlixverseRecentUpdatesSection';
import { getCountryInfo } from '@/components/Drama/CountryBadge';
import {
  rankFeed,
  filterAlreadyShown,
  isInWatchlist,
  toggleWatchlist,
  subscribeWatchlist,
  recordTasteInteraction,
} from '@/lib/flixverseFeed';
import {
  buildMonetPalette,
  extractMonetSeed,
  applyMonetToElement,
  fallbackSeedFromString,
} from '@/lib/monetTheme';

// ── Clean Category List (Text-first, Material You Expressive Segmented Bar) ──

const CATEGORIES = [
  { id: 'all', label: 'Discover' },
  { id: 'movies', label: 'Movies' },
  { id: 'drama', label: 'Dramas' },
  { id: 'series', label: 'Series' },
  { id: 'hindi', label: 'Hindi' },
] as const;

type CategoryId = typeof CATEGORIES[number]['id'];

// Human, minimal row titles (no bloated buzzwords)
function cleanRowTitle(raw: string): string {
  const t = raw.toLowerCase();
  if (t.includes('hindi')) return 'Hindi Dubbed';
  if (t.includes('trending')) return 'Trending Now';
  if (t.includes('blockbuster') || (t.includes('movie') && !t.includes('bolly') && !t.includes('holly'))) return 'Popular Movies';
  if (t.includes('turkish')) return 'Turkish Series';
  if (t.includes('binge') || t.includes('web series')) return 'Web Series';
  if (t.includes('korean')) return 'K-Dramas';
  if (t.includes('chinese')) return 'C-Dramas';
  if (t.includes('japanese')) return 'J-Dramas';
  if (t.includes('bollywood')) return 'Bollywood';
  if (t.includes('hollywood')) return 'Hollywood';
  if (t.includes('masterpiece') || t.includes('critically')) return 'Critically Acclaimed';
  return raw;
}

// ── Material You Floating Spotlight Stage (Monet-Adaptive) ────────────────────

const SpotlightStage = ({
  items,
  onActiveChange,
}: {
  items: DramaCard[];
  onActiveChange: (item: DramaCard) => void;
}) => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [details, setDetails] = useState<Record<string, any>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const prefersReduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);

  // Smooth GPU scroll-linked liquid parallax glide on Spotlight backdrop
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end start'],
  });
  const bgY = useTransform(scrollYProgress, [0, 1], ['0%', prefersReduced ? '0%' : '14%']);
  const bgScale = useTransform(scrollYProgress, [0, 1], [1, prefersReduced ? 1 : 1.07]);

  useEffect(() => {
    setIndex(0);
  }, [items.length]);

  const current = items[index] || items[0];

  useEffect(() => {
    if (current) onActiveChange(current);
  }, [current, onActiveChange]);

  useEffect(() => {
    if (!items.length || paused) return;
    const id = setInterval(() => {
      setIndex(prev => (prev + 1) % items.length);
    }, 8500);
    return () => clearInterval(id);
  }, [items.length, paused]);

  useEffect(() => {
    if (!current) return;
    setSavedIds(prev => ({ ...prev, [current.id]: isInWatchlist(current.id) }));
    return subscribeWatchlist(() => {
      setSavedIds(prev => ({ ...prev, [current.id]: isInWatchlist(current.id) }));
    });
  }, [current]);

  // Only fetch detail when overview is genuinely missing (avoids unnecessary API waterfall)
  useEffect(() => {
    if (!current || current.overview || current.synopsis || details[current.id]) return;
    omni.drama
      .getDetail(current.id)
      .then(d => {
        if (d) setDetails(prev => ({ ...prev, [current.id]: d }));
      })
      .catch(() => {});
  }, [current, details]);

  // Preload next 2 spotlight backdrops for instant, flash-free glide
  useEffect(() => {
    if (items.length < 2) return;
    for (let step = 1; step <= 2; step++) {
      const next = items[(index + step) % items.length];
      const url = next?.backdrop || next?.image;
      if (url) {
        const pre = new Image();
        pre.decoding = 'async';
        pre.src = url;
      }
    }
  }, [index, items]);

  if (!items.length || !current) return null;

  const detail = details[current.id];
  const saved = Boolean(savedIds[current.id]);
  const watchHref = getStreamUrl(
    current.id,
    current.title,
    current.isMovie ? 'movie' : (current.type || 'drama')
  );

  const metaParts: string[] = [];
  metaParts.push(
    current.isMovie
      ? 'Movie'
      : getCountryInfo(current.country, current.type).shortName || 'Series'
  );
  if (current.year) metaParts.push(current.year);
  if (current.score && current.score !== 'N/A' && Number(current.score) > 0) metaParts.push(current.score);
  if (current.isHindi) metaParts.push('Hindi Dub');

  const synopsis =
    detail?.overview ||
    detail?.synopsis ||
    current.overview ||
    current.synopsis ||
    '';

  return (
    <section className="w-full px-2 sm:px-4 pt-3 sm:pt-4 relative">
      {/* Subtle Media-Adapted Halo Directly Behind Spotlight Stage */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-6 -top-8 -bottom-12 z-0 transition-all duration-700"
        style={{
          background:
            'radial-gradient(58% 68% at 62% 48%, var(--m3-ambient), transparent 72%), radial-gradient(48% 58% at 22% 62%, var(--m3-ambient-soft), transparent 70%)',
        }}
      />

      <div
        ref={stageRef}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        style={{
          minHeight: '390px',
          backgroundColor: 'var(--spot-surface, var(--m3-surface-container))',
        }}
        className="relative z-10 w-full h-96 sm:h-[420px] md:h-[470px] rounded-[28px] sm:rounded-[36px] overflow-hidden select-none m3-surface-transition"
      >
        {/* Backdrop Media Layer with Scroll-Linked Liquid Parallax */}
        <motion.div
          style={{ y: bgY, scale: bgScale, willChange: 'transform' }}
          className="absolute inset-0"
        >
        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65, ease: [0.32, 0.72, 0, 1] }}
            className="absolute inset-0"
          >
            <img
              src={current.backdrop || current.image}
              alt={current.title}
              fetchPriority="high"
              decoding="async"
              onError={(e) => {
                const img = e.currentTarget;
                if (current.image && img.src !== current.image) {
                  img.src = current.image;
                }
              }}
              className="w-full h-full object-cover object-center"
            />
            {/* Seamless Media-Tinted Tonal Scrim (no flat grey walls) */}
            <div
              className="absolute inset-0 transition-all duration-700"
              style={{
                background:
                  'linear-gradient(to top, var(--spot-surface, var(--m3-surface-container)) 2%, color-mix(in srgb, var(--spot-surface, var(--m3-surface-container)) 76%, transparent) 36%, transparent 78%)',
              }}
            />
            <div
              className="absolute inset-0 transition-all duration-700"
              style={{
                background:
                  'linear-gradient(to right, color-mix(in srgb, var(--spot-surface, var(--m3-surface-container)) 92%, transparent) 0%, color-mix(in srgb, var(--spot-surface, var(--m3-surface-container)) 48%, transparent) 44%, transparent 74%)',
              }}
            />
          </motion.div>
        </AnimatePresence>
        </motion.div>

        {/* Quiet Editorial Foreground */}
        <div className="absolute inset-0 z-20 p-6 sm:p-10 md:p-14 flex flex-col justify-end">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.42, ease: [0.32, 0.72, 0, 1] }}
              className="max-w-xl flex flex-col items-start gap-3 sm:gap-3.5"
            >
              {/* Single Quiet Metadata Line (Media-Adapted Accent) */}
              <p
                className="m3-body text-xs sm:text-[13px] font-semibold tracking-wide transition-colors duration-500"
                style={{ color: 'var(--spot-accent, var(--m3-primary))' }}
              >
                {metaParts.join(' · ')}
              </p>

              {/* Rounded Puffed Display Title (generous line-height + bottom pad prevents Fredoka descender clipping) */}
              <h1
                className="m3-display text-3xl sm:text-5xl md:text-[54px] font-bold leading-[1.2] pb-1.5 line-clamp-2"
                style={{ color: 'var(--m3-on-surface)' }}
              >
                {current.title}
              </h1>

              {/* Calm 2-Line Synopsis */}
              {synopsis && (
                <p
                  className="m3-body text-sm sm:text-[15px] leading-[1.65] pb-1 line-clamp-2 max-w-lg"
                  style={{ color: 'var(--m3-on-surface-variant)' }}
                >
                  {synopsis}
                </p>
              )}

              {/* Borderless Material You Pill Actions */}
              <div className="flex items-center gap-3 pt-1.5">
                <Link
                  href={watchHref}
                  onClick={() => recordTasteInteraction(current)}
                  className="m3-press h-12 px-7 rounded-full inline-flex items-center justify-center gap-2 m3-display text-[15px] font-semibold whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--m3-primary)',
                    color: 'var(--m3-on-primary)',
                  }}
                >
                  <KagemiIcon name="play" size={18} active />
                  <span>Play</span>
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    const next = toggleWatchlist(current);
                    setSavedIds(prev => ({ ...prev, [current.id]: next }));
                    if (next) toast.success('Saved to watchlist');
                    else toast.info('Removed from watchlist');
                  }}
                  className="m3-press h-12 px-6 rounded-full inline-flex items-center justify-center gap-2 m3-display text-[15px] font-semibold whitespace-nowrap backdrop-blur-md"
                  style={{
                    backgroundColor: 'var(--spot-container, var(--m3-primary-container))',
                    color: 'var(--spot-on-container, var(--m3-on-primary-container))',
                  }}
                >
                  <KagemiIcon name={saved ? 'check' : 'plus'} size={18} />
                  <span>{saved ? 'Saved' : 'Watchlist'}</span>
                </button>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Subtle Bottom-Right Slide Stepper */}
          <div className="absolute bottom-6 right-6 sm:bottom-10 sm:right-10 flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1.5">
              {items.slice(0, 6).map((slide, i) => {
                const active = index === i;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-label={`Spotlight ${i + 1}`}
                    className="m3-press h-1.5 rounded-full cursor-pointer"
                    style={{
                      width: active ? '26px' : '8px',
                      backgroundColor: active ? 'var(--spot-accent, #ffffff)' : 'rgba(255,255,255,0.28)',
                    }}
                  />
                );
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIndex(prev => (prev - 1 + items.length) % items.length)}
                aria-label="Previous spotlight"
                className="m3-press w-9 h-9 rounded-full inline-flex items-center justify-center"
                style={{
                  backgroundColor: 'rgba(0,0,0,0.28)',
                  color: 'var(--m3-on-surface)',
                }}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                onClick={() => setIndex(prev => (prev + 1) % items.length)}
                aria-label="Next spotlight"
                className="m3-press w-9 h-9 rounded-full inline-flex items-center justify-center"
                style={{
                  backgroundColor: 'rgba(0,0,0,0.28)',
                  color: 'var(--m3-on-surface)',
                }}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// ── Top 10 Ranked Strip (Rounded Puffed Numerals + Borderless Posters) ────────

const TopTenShelf = ({ items }: { items: DramaCard[] }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (dir: -1 | 1) => {
    scrollRef.current?.scrollBy({ left: dir * 560, behavior: 'smooth' });
  };

  if (!items.length) return null;

  return (
    <section className="w-full px-2 sm:px-4 ios-scroll-glide">
      <div className="flex items-end justify-between mb-5 md:mb-6">
        <h2
          className="m3-display text-2xl sm:text-3xl font-bold leading-tight"
          style={{ color: 'var(--m3-on-surface)' }}
        >
          Top 10
        </h2>
        <div className="hidden sm:flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label="Scroll left"
            className="m3-press w-9 h-9 rounded-full inline-flex items-center justify-center"
            style={{
              backgroundColor: 'var(--m3-surface-container)',
              color: 'var(--m3-on-surface)',
            }}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label="Scroll right"
            className="m3-press w-9 h-9 rounded-full inline-flex items-center justify-center"
            style={{
              backgroundColor: 'var(--m3-surface-container)',
              color: 'var(--m3-on-surface)',
            }}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="m3-scroll flex gap-6 sm:gap-8 overflow-x-auto pt-3 pb-5 -mt-3 px-2 -mx-2 snap-x snap-mandatory"
      >
        {items.slice(0, 10).map((item, idx) => (
          <div key={item.id} className="snap-start shrink-0 flex items-end gap-0">
            <span
              aria-hidden="true"
              style={{
                fontSize: '108px',
                lineHeight: 0.78,
                color: 'var(--m3-primary-container)',
                marginBottom: '42px',
              }}
              className="m3-display font-bold select-none pointer-events-none -mr-4 z-0"
            >
              {idx + 1}
            </span>
            <div className="w-36 sm:w-40 md:w-44 shrink-0 relative z-10">
              <MediaCard item={item} priority={idx < 4} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

// ── Minimal Editorial Carousel Row ────────────────────────────────────────────

const MediaShelf = ({ section }: { section: DramaSection }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (dir: -1 | 1) => {
    scrollRef.current?.scrollBy({ left: dir * 600, behavior: 'smooth' });
  };

  if (!section.items?.length) return null;

  const isMovieSection = /movie|hollywood|bollywood/i.test(section.title);
  const targetLib = isMovieSection ? 'movies' : 'drama';
  const exploreHref = section.query
    ? `/explore?library=${targetLib}&keyword=${encodeURIComponent(section.query)}`
    : `/explore?library=${targetLib}`;

  return (
    <section
      className="w-full px-2 sm:px-4 ios-scroll-glide"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '1px 380px' }}
    >
      <div className="flex items-end justify-between mb-5 md:mb-6 gap-4">
        <Link href={exploreHref} className="group inline-flex items-baseline gap-2 min-w-0">
          <h2
            className="m3-display text-2xl sm:text-[26px] font-bold leading-tight truncate group-hover:opacity-85 transition-opacity"
            style={{ color: 'var(--m3-on-surface)' }}
          >
            {cleanRowTitle(section.title)}
          </h2>
          <ChevronRight
            size={18}
            className="shrink-0 opacity-60 group-hover:translate-x-0.5 transition-transform self-center"
            style={{ color: 'var(--m3-on-surface-variant)' }}
          />
        </Link>

        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label="Scroll left"
            className="m3-press w-9 h-9 rounded-full inline-flex items-center justify-center"
            style={{
              backgroundColor: 'var(--m3-surface-container)',
              color: 'var(--m3-on-surface)',
            }}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label="Scroll right"
            className="m3-press w-9 h-9 rounded-full inline-flex items-center justify-center"
            style={{
              backgroundColor: 'var(--m3-surface-container)',
              color: 'var(--m3-on-surface)',
            }}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="m3-scroll flex gap-4 sm:gap-5 md:gap-6 overflow-x-auto pt-3 pb-5 -mt-3 px-2 -mx-2 snap-x snap-mandatory"
      >
        {section.items.map(item => (
          <div key={item.id} className="snap-start shrink-0 w-36 sm:w-44 md:w-48">
            <MediaCard item={item} />
          </div>
        ))}
      </div>
    </section>
  );
};

// ── Minimal Tonal Skeleton (Instant First Paint, Zero Layout Jump) ───────────

const CinemaSkeleton = () => (
  <div className="w-full px-2 sm:px-4 pt-3 sm:pt-4 pb-20 flex flex-col gap-10">
    <div
      style={{ minHeight: '390px' }}
      className="m3-skeleton w-full h-96 sm:h-[420px] md:h-[470px] rounded-[28px] sm:rounded-[36px]"
    />
    <div className="flex gap-2.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="m3-skeleton h-10 w-24 rounded-full" />
      ))}
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2.5">
          <div className="m3-skeleton aspect-[2/3] w-full rounded-[24px]" />
          <div className="m3-skeleton h-4 w-3/4 rounded-full" />
        </div>
      ))}
    </div>
  </div>
);

// ── Main Flixverse Page (Material You + Monet + iOS Motion) ──────────────────

function CinemaContent() {
  const searchParams = useSearchParams();
  const initialCategory = (searchParams.get('category') || 'all') as CategoryId;

  const [activeCategory, setActiveCategory] = useState<CategoryId>(
    CATEGORIES.some(c => c.id === initialCategory) ? initialCategory : 'all'
  );
  const [homeSections, setHomeSections] = useState<DramaSection[]>([]);
  const [feedMeta, setFeedMeta] = useState<DramaHomeMeta | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cat = searchParams.get('category') as CategoryId | null;
    if (cat && CATEGORIES.some(c => c.id === cat)) {
      setActiveCategory(cat);
    }
  }, [searchParams]);

  const handleSelectCategory = (id: CategoryId) => {
    setActiveCategory(id);
    window.history.replaceState(null, '', id === 'all' ? '/cinema' : `/cinema?category=${id}`);
  };

  const loadHome = useCallback(async (showSkeleton = false) => {
    const SWR_KEY = 'kagemi_cinema_home_v2';
    let hadCache = false;

    if (showSkeleton && typeof window !== 'undefined') {
      try {
        const cachedRaw = window.sessionStorage.getItem(SWR_KEY);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (parsed?.sections?.length && Date.now() - (parsed.ts || 0) < 300000) {
            setHomeSections(parsed.sections);
            setFeedMeta(parsed.meta);
            setLoading(false);
            hadCache = true;
          }
        }
      } catch {}
    }

    if (showSkeleton && !hadCache) setLoading(true);
    try {
      const home = await omni.drama.getHome();
      const secs = home?.sections || [];
      setHomeSections(secs);
      setFeedMeta(home?.meta);
      if (typeof window !== 'undefined' && secs.length) {
        try {
          window.sessionStorage.setItem(
            SWR_KEY,
            JSON.stringify({ sections: secs, meta: home?.meta, ts: Date.now() })
          );
        } catch {}
      }
    } finally {
      if (showSkeleton && !hadCache) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome(true);
  }, [loadHome]);

  // Pure Monochrome global chrome; adapt media color specifically around Spotlight & its scrim/accents.
  const handleSpotlightChange = useCallback((item: DramaCard) => {
    const el = rootRef.current;
    if (!el) return;

    const applySpotlightMediaTone = (rawH: number, rawS: number) => {
      const h = Math.round(((rawH % 360) + 360) % 360);
      const s = Math.min(72, Math.max(26, Math.round(rawS)));
      const surfSat = Math.min(36, Math.max(16, Math.round(s * 0.48)));
      const accentSat = Math.min(76, Math.max(40, Math.round(s * 0.88)));
      const contSat = Math.min(48, Math.max(24, Math.round(s * 0.62)));

      el.style.setProperty('--m3-ambient', `hsla(${h}, ${Math.round(s * 0.9)}%, 52%, 0.28)`);
      el.style.setProperty('--m3-ambient-soft', `hsla(${(h + 22) % 360}, ${Math.round(s * 0.72)}%, 44%, 0.14)`);
      el.style.setProperty('--spot-surface', `hsl(${h}, ${surfSat}%, 9.5%)`);
      el.style.setProperty('--spot-accent', `hsl(${h}, ${accentSat}%, 82%)`);
      el.style.setProperty('--spot-container', `hsla(${h}, ${contSat}%, 23%, 0.82)`);
      el.style.setProperty('--spot-on-container', `hsl(${h}, ${Math.min(70, accentSat)}%, 93%)`);
    };

    const quick = fallbackSeedFromString(item.title || item.id);
    applySpotlightMediaTone(quick.h, quick.s);
    applyMonetToElement(el, buildMonetPalette(quick));
    extractMonetSeed(item.backdrop || item.image, item.id, item.title).then(seed => {
      applySpotlightMediaTone(seed.h, seed.s);
      applyMonetToElement(el, buildMonetPalette(seed));
    });
  }, []);

  // Smart catalog pool
  const allUniquePool = useMemo(() => {
    const seen = new Set<string>();
    const pool: DramaCard[] = [];
    for (const s of homeSections) {
      for (const item of s.items || []) {
        if (item?.id && !seen.has(item.id)) {
          seen.add(item.id);
          pool.push(item);
        }
      }
    }
    return pool;
  }, [homeSections]);

  const categoryFilteredSections = useMemo(() => {
    if (activeCategory === 'all') return homeSections;
    return homeSections.filter(s => {
      const t = s.title.toLowerCase();
      if (activeCategory === 'movies') return /movie|hollywood|bollywood|blockbuster/i.test(t);
      if (activeCategory === 'drama') return /korean|chinese|japanese|turkish|k-drama|c-drama|j-drama|dizi|asian/i.test(t);
      if (activeCategory === 'series') return /series|show|season/i.test(t);
      if (activeCategory === 'hindi') return t.includes('hindi') || s.items.some(i => i.isHindi);
      return true;
    });
  }, [homeSections, activeCategory]);

  const heroItems = useMemo(() => {
    if (!allUniquePool.length) return [];
    let pool = allUniquePool;
    if (activeCategory === 'movies') pool = allUniquePool.filter(i => i.isMovie);
    else if (activeCategory === 'drama') pool = allUniquePool.filter(i => !i.isMovie && i.category === 'drama');
    else if (activeCategory === 'series') pool = allUniquePool.filter(i => !i.isMovie && i.category === 'series');
    else if (activeCategory === 'hindi') pool = allUniquePool.filter(i => i.isHindi);

    const withBackdrop = pool.filter(i => i.backdrop);
    return rankFeed(withBackdrop.length >= 4 ? withBackdrop : pool, 'smart', {
      diversify: activeCategory === 'all',
      limit: 6,
    });
  }, [allUniquePool, activeCategory]);

  const topTenItems = useMemo(() => {
    if (!allUniquePool.length) return [];
    let pool = allUniquePool;
    if (activeCategory === 'movies') pool = allUniquePool.filter(i => i.isMovie);
    else if (activeCategory === 'drama') pool = allUniquePool.filter(i => !i.isMovie && i.category === 'drama');
    else if (activeCategory === 'series') pool = allUniquePool.filter(i => !i.isMovie && i.category === 'series');
    else if (activeCategory === 'hindi') pool = allUniquePool.filter(i => i.isHindi);

    return rankFeed(pool, 'trending', { diversify: activeCategory === 'all', limit: 10 });
  }, [allUniquePool, activeCategory]);

  const discoverPool = useMemo(() => {
    const recentSec = homeSections.find(s => /recent|latest|update|airing/i.test(s.title));
    const combined = [...(recentSec?.items || []), ...allUniquePool.slice(0, 24)];
    const excludeHero = new Set(heroItems.slice(0, 1).map(i => i.id));
    return filterAlreadyShown(rankFeed(combined, 'smart', { diversify: true }), excludeHero, 24).slice(0, 24);
  }, [homeSections, allUniquePool, heroItems]);

  const curatedRows = useMemo(() => {
    const shown = new Set<string>(topTenItems.slice(0, 4).map(i => i.id));
    const rows: DramaSection[] = [];
    for (const s of categoryFilteredSections) {
      if (/recent|latest|update|airing/i.test(s.title)) continue;
      const mode = /masterpiece|top|acclaimed/i.test(s.title)
        ? 'top_rated'
        : /trending/i.test(s.title)
          ? 'trending'
          : 'smart';
      const ranked = rankFeed(s.items, mode, { diversify: false });
      const deduped = filterAlreadyShown(ranked, shown, Math.min(10, ranked.length));
      if (deduped.length) {
        deduped.slice(0, 5).forEach(it => shown.add(it.id));
        rows.push({ ...s, items: deduped });
      }
    }
    return rows;
  }, [categoryFilteredSections, topTenItems]);

  return (
    <div
      ref={rootRef}
      className="min-h-screen w-full overflow-x-hidden m3-surface-transition relative"
      style={{
        backgroundColor: 'var(--m3-surface)',
        color: 'var(--m3-on-surface)',
      }}
    >
      {/* Subtle Live Monet Ambient Wash behind Spotlight */}
      <div
        aria-hidden="true"
        className="m3-ambient-wash pointer-events-none absolute inset-x-0 top-0 h-[620px] z-0"
      />

      {loading ? (
        <CinemaSkeleton />
      ) : (
        <div className="relative z-10 flex flex-col gap-10 sm:gap-14 md:gap-16 pb-24">
          {/* Floating Rounded Spotlight Stage (Live Monet Source) */}
          {heroItems.length > 0 && (
            <SpotlightStage
              items={heroItems}
              onActiveChange={handleSpotlightChange}
            />
          )}

          {/* Scoped Continue Watching row (Flixverse / Drama / Movies & Series) */}
          <div className="w-full px-3 sm:px-5">
            <HomeContinueRow
              scope={
                activeCategory === 'drama'
                  ? 'drama'
                  : activeCategory === 'movies' || activeCategory === 'series'
                    ? 'movies'
                    : 'flixverse'
              }
            />
          </div>

          {/* Borderless M3 Expressive Segmented Category Bar */}
          <div className="w-full px-2 sm:px-4 -mt-3 sm:-mt-5">
            <nav
              aria-label="Flixverse categories"
              className="m3-scroll inline-flex max-w-full overflow-x-auto items-center gap-1 p-1.5 rounded-full"
              style={{ backgroundColor: 'var(--m3-surface-low)' }}
            >
              {CATEGORIES.map(cat => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    className="m3-press relative h-10 px-5 rounded-full m3-display text-[13.5px] sm:text-sm font-semibold whitespace-nowrap shrink-0"
                    style={{
                      color: active ? 'var(--m3-on-primary-container)' : 'var(--m3-on-surface-variant)',
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="m3-cat-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full -z-0"
                        style={{ backgroundColor: 'var(--m3-primary-container)' }}
                      />
                    )}
                    <span className="relative z-10">{cat.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Top 10 Ranked Shelf */}
          {topTenItems.length >= 5 && <TopTenShelf items={topTenItems} />}

          {/* Smart Live Feed Grid */}
          {activeCategory === 'all' && (
            <div className="w-full px-2 sm:px-4">
              <FlixverseRecentUpdatesSection
                initialData={discoverPool}
                meta={feedMeta}
                onRefreshHome={() => loadHome(false)}
              />
            </div>
          )}

          {/* Calm, Spacious Curated Carousels */}
          {curatedRows.map(section => (
            <MediaShelf key={`${activeCategory}-${section.title}`} section={section} />
          ))}

          <div className="pt-8">
            <Footer />
          </div>
        </div>
      )}
    </div>
  );
}

export default function CinemaPage() {
  return (
    <Suspense fallback={<CinemaSkeleton />}>
      <CinemaContent />
    </Suspense>
  );
}
