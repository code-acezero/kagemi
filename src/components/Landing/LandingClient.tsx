"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Capacitor } from '@capacitor/core';

import { supabase } from '@/lib/supabase';
import { AnimeService, UserAPI, UniversalAnimeBase } from '@/lib/api';
import { CURATED_ENGLISH_DRAMAS, CURATED_HINDI_DRAMAS } from '@/lib/shorts/curated';
import AuthModal from '@/components/Auth/AuthModal';
import KagemiIcon, { type KagemiIconName } from '@/components/UIx/KagemiIcons';
import { formatAnimeTitle, slugifyTitle } from '@/lib/utils';

const SEARCH_SUGGESTIONS = [
  'Search anime, movies, or manga...',
  'Try "Solo Leveling"...',
  'Try "Harry Potter in Hindi"...',
  'Try "Squid Game"...',
  'Try "Demon Slayer"...',
  'Try "Frieren"...',
  'Try "Omniscient Reader"...',
];

const HERO_BG_IMAGES = [
  '/images/index/bg-1.jpg',
  '/images/index/bg-2.jpg',
  '/images/index/bg-3.jpg',
  '/images/index/bg-4.jpg',
  '/images/index/bg-5.jpg',
];

const REALM_CARDS: Array<{
  title: string;
  desc: string;
  href: string;
  icon: KagemiIconName;
}> = [
  {
    title: 'Anime',
    desc: 'Sub, EN Dub & Hindi simulcasts.',
    href: '/home',
    icon: 'anime',
  },
  {
    title: 'Cinema',
    desc: 'Movies, K-Dramas & series.',
    href: '/cinema',
    icon: 'cinema',
  },
  {
    title: 'Shorts',
    desc: 'Vertical 1-minute dramas.',
    href: '/shorts',
    icon: 'shorts',
  },
  {
    title: 'Mangvels',
    desc: 'Manga, manhwa & novels.',
    href: '/manga',
    icon: 'manga',
  },
];

const FEATURES: Array<{ title: string; desc: string; icon: KagemiIconName }> = [
  {
    title: 'Fastest stream first',
    desc: 'Direct HLS and MP4 ranked automatically by latency.',
    icon: 'bolt',
  },
  {
    title: 'JP, EN & Hindi audio',
    desc: 'Instant audio switching with matched captions.',
    icon: 'globe',
  },
  {
    title: 'Seamless cloud sync',
    desc: 'Resume episodes, lists, and AniList anywhere.',
    icon: 'bookmark',
  },
  {
    title: 'Built for any screen',
    desc: 'Smooth 60fps glide on phone, tablet, or desktop.',
    icon: 'smartphone',
  },
  {
    title: 'Watch parties',
    desc: 'Private rooms with synced playback and live chat.',
    icon: 'watch-party',
  },
  {
    title: 'Guest-ready & private',
    desc: 'Press play right away. No cards or paywalls.',
    icon: 'shield',
  },
];

const FALLBACK_POSTS = [
  {
    id: '1',
    content:
      'Direct HLS playback on Kagemi starts almost instantly. Switching between Sub, EN Dub, and Hindi takes one tap.',
    created_at: new Date(Date.now() - 3600000).toISOString(),
    likes_count: 154,
    comments_count: 32,
    profiles: { username: 'ShadowMonarch', avatar_url: '/images/index/bg-1.jpg', role: 'Admin' },
  },
  {
    id: '2',
    content:
      'Vertical shorts with English and Hindi audio are dangerously easy to binge late at night.',
    created_at: new Date(Date.now() - 7200000).toISOString(),
    likes_count: 118,
    comments_count: 24,
    profiles: { username: 'Valkyrie', avatar_url: '/images/index/bg-2.jpg', role: 'Member' },
  },
  {
    id: '3',
    content:
      'The rounded Anime caption font with middle lift is so easy on the eyes during long episodes.',
    created_at: new Date(Date.now() - 14400000).toISOString(),
    likes_count: 89,
    comments_count: 19,
    profiles: { username: 'KitsuneSage', avatar_url: '/images/index/bg-3.jpg', role: 'Moderator' },
  },
  {
    id: '4',
    content:
      'Synced my entire AniList watchlist in seconds. Picking up on my phone right where I paused on desktop.',
    created_at: new Date(Date.now() - 21600000).toISOString(),
    likes_count: 142,
    comments_count: 27,
    profiles: { username: 'AuraKnight', avatar_url: '/images/index/bg-4.jpg', role: 'Member' },
  },
];

export default function LandingClient() {
  const router = useRouter();
  const [landingQuery, setLandingQuery] = useState('');
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [showAuth, setShowAuth] = useState(false);
  const [authView, setAuthView] = useState<'SIGN_IN' | 'SIGN_UP'>('SIGN_IN');
  const [navHidden, setNavHidden] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [ctaActive, setCtaActive] = useState<'enter' | 'kageplay'>('enter');
  const [ctaHovering, setCtaHovering] = useState(false);
  const [suggestionIdx, setSuggestionIdx] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);
  const [heroPhase, setHeroPhase] = useState<'center' | 'expand' | 'split'>('center');
  const [heroHovering, setHeroHovering] = useState(false);
  const heroTrackRef = useRef<HTMLDivElement>(null);
  const heroLeftBtnRef = useRef<HTMLAnchorElement>(null);
  const heroMidBtnRef = useRef<HTMLButtonElement>(null);
  const heroRightBtnRef = useRef<HTMLAnchorElement>(null);
  const [heroRects, setHeroRects] = useState<{
    trackW: number;
    left: { x: number; w: number };
    mid: { x: number; w: number };
    right: { x: number; w: number };
  } | null>(null);
  const [bgImage, setBgImage] = useState<string>(HERO_BG_IMAGES[0]);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [trending, setTrending] = useState<UniversalAnimeBase[]>([]);
  const [socialPosts, setSocialPosts] = useState<any[]>([]);

  const isEmbedded =
    typeof window !== 'undefined' &&
    (window.self !== window.top ||
      new URLSearchParams(window.location.search).get('embed') === '1');

  const featuredShorts = useMemo(
    () => [
      ...CURATED_ENGLISH_DRAMAS.slice(0, 2),
      ...CURATED_HINDI_DRAMAS.slice(0, 2),
    ],
    []
  );

  useEffect(() => {
    const measure = () => {
      const track = heroTrackRef.current;
      const l = heroLeftBtnRef.current;
      const m = heroMidBtnRef.current;
      const r = heroRightBtnRef.current;
      if (!track || !l || !m || !r) return;
      if (m.offsetWidth === 0) return;
      setHeroRects({
        trackW: track.offsetWidth,
        left: { x: l.offsetLeft, w: l.offsetWidth },
        mid: { x: m.offsetLeft, w: m.offsetWidth },
        right: { x: r.offsetLeft, w: r.offsetWidth },
      });
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && heroTrackRef.current) ro.observe(heroTrackRef.current);
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [installPrompt, isCheckingAuth]);

  useEffect(() => {
    if (heroHovering) {
      setHeroPhase('center');
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    // Sequence: center -> expand (all 3) -> center -> split (left & right) -> center -> repeat
    const seq: Array<{ phase: 'center' | 'expand' | 'split'; ms: number }> = [
      { phase: 'expand', ms: 2600 },
      { phase: 'center', ms: 2200 },
      { phase: 'split', ms: 2800 },
      { phase: 'center', ms: 2400 },
    ];
    let idx = 0;
    let timeoutId: ReturnType<typeof setTimeout>;
    const step = () => {
      const current = seq[idx % seq.length];
      setHeroPhase(current.phase);
      idx++;
      timeoutId = setTimeout(step, current.ms);
    };
    timeoutId = setTimeout(step, 2200);
    return () => clearTimeout(timeoutId);
  }, [heroHovering]);

  useEffect(() => {
    if (landingQuery || searchFocused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = setInterval(() => {
      setSuggestionIdx((prev) => (prev + 1) % SEARCH_SUGGESTIONS.length);
    }, 2800);
    return () => clearInterval(timer);
  }, [landingQuery, searchFocused]);

  useEffect(() => {
    if (ctaHovering) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = setInterval(() => {
      setCtaActive((prev) => (prev === 'enter' ? 'kageplay' : 'enter'));
    }, 2400);
    return () => clearInterval(timer);
  }, [ctaHovering]);

  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y <= 64) {
        setNavHidden(false);
      } else if (y > lastY + 4) {
        setNavHidden(true);
      } else if (y < lastY - 4) {
        setNavHidden(false);
      }
      lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setBgImage(HERO_BG_IMAGES[Math.floor(Math.random() * HERO_BG_IMAGES.length)]);

    const pwaHandler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', pwaHandler);

    const init = async () => {
      const isAndroidAPK =
        typeof window !== 'undefined' &&
        (Capacitor.isNativePlatform() ||
          /wv|Android.*Version\/[0-9.]+/i.test(navigator.userAgent || '') ||
          (window.matchMedia('(display-mode: standalone)').matches &&
            /Android/i.test(navigator.userAgent || '')) ||
          typeof (window as any).AndroidInterface !== 'undefined' ||
          document.referrer.includes('android-app://'));
      const isNativeContainer =
        isAndroidAPK ||
        (typeof window !== 'undefined' &&
          window.matchMedia('(display-mode: standalone)').matches);
      const hasSeenPortal =
        typeof window !== 'undefined' &&
        localStorage.getItem('shadow_apk_intro_completed') === 'true';

      if (!isEmbedded) {
        if (isNativeContainer && hasSeenPortal) {
          router.replace('/home');
          return;
        }
        try {
          const user = await UserAPI.getCurrentUser();
          if (user) {
            localStorage.setItem('shadow_auth_hint', 'true');
            router.replace('/home');
            return;
          }
          localStorage.removeItem('shadow_auth_hint');
        } catch {
          // Allow guest landing page cleanly
        } finally {
          setIsCheckingAuth(false);
        }
      } else {
        setIsCheckingAuth(false);
      }

      const [trendingRes, postsRes] = await Promise.allSettled([
        AnimeService.getTopAiring(1),
        supabase
          .from('social_posts')
          .select(
            'id, content, created_at, profiles:user_id(username, avatar_url, role), social_likes(count), social_comments(count)'
          )
          .order('created_at', { ascending: false })
          .limit(4),
      ]);

      if (trendingRes.status === 'fulfilled' && trendingRes.value?.length) {
        setTrending(trendingRes.value.slice(0, 12));
      }

      if (
        postsRes.status === 'fulfilled' &&
        postsRes.value.data &&
        postsRes.value.data.length > 0
      ) {
        setSocialPosts(postsRes.value.data);
      } else {
        setSocialPosts(FALLBACK_POSTS);
      }
    };

    init();
    return () => {
      window.removeEventListener('beforeinstallprompt', pwaHandler);
    };
  }, [router, isEmbedded]);

  const initializeAudio = useCallback(() => {
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (AC) {
        const ctx = new AC();
        ctx.resume();
      }
    } catch {}
    localStorage.setItem('shadow_audio_permitted', 'true');
    localStorage.setItem('guild_audio_permit', 'true');
  }, []);

  const handleEnterApp = useCallback(() => {
    initializeAudio();
    router.push('/home');
  }, [initializeAudio, router]);

  const handleInstallClick = useCallback(async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') setInstallPrompt(null);
  }, [installPrompt]);

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://kagemi.site';
  const shareText = 'Stream anime, cinema, shorts, and manga on Kagemi.';

  const handleCopyShareLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  }, [shareUrl]);

  const handleNativeShare = useCallback(async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Kagemi', text: shareText, url: shareUrl });
      } else {
        handleCopyShareLink();
      }
    } catch {}
  }, [shareUrl, handleCopyShareLink]);

  if (isCheckingAuth) {
    return <div className="min-h-screen w-full bg-[#09090b]" />;
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#09090b] font-sans text-white antialiased">
      {/* ── Moving Frosted Deep Red & Royal Purple Ambient Light (GPU transform-only) ── */}
      <style>{`
        @keyframes kagemi-orb-red {
          0%, 100% { transform: translate3d(-10%, -6%, 0) scale(1); }
          50% { transform: translate3d(18%, 12%, 0) scale(1.14); }
        }
        @keyframes kagemi-orb-purple {
          0%, 100% { transform: translate3d(14%, -2%, 0) scale(1.06); }
          50% { transform: translate3d(-16%, 16%, 0) scale(0.96); }
        }
        @keyframes kagemi-orb-crimson-low {
          0%, 100% { transform: translate3d(6%, 8%, 0) scale(1); }
          50% { transform: translate3d(-14%, -10%, 0) scale(1.12); }
        }
        @media (prefers-reduced-motion: reduce) {
          .kagemi-ambient-orb { animation: none !important; }
          .kagemi-jelly-word:hover { animation: none !important; }
        }
        @keyframes kagemi-word-jelly {
          0% { transform: scale3d(1, 1, 1) rotate(0deg); }
          22% { transform: scale3d(1.1, 0.86, 1) rotate(-1.5deg); }
          44% { transform: scale3d(0.93, 1.1, 1) rotate(1.2deg); }
          66% { transform: scale3d(1.04, 0.96, 1) rotate(-0.6deg); }
          84% { transform: scale3d(0.99, 1.02, 1) rotate(0.2deg); }
          100% { transform: scale3d(1, 1, 1) rotate(0deg); }
        }
        .kagemi-jelly-word {
          display: inline-block;
          transform-origin: center bottom;
          cursor: default;
          transition: color 220ms ease;
        }
        .kagemi-jelly-word:hover {
          animation: kagemi-word-jelly 620ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
        }
      `}</style>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="kagemi-ambient-orb absolute -left-[12%] -top-[18%] h-[68vh] w-[62vw] rounded-full opacity-[0.42] blur-[90px] transform-gpu will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(200,16,46,0.72) 0%, rgba(127,29,29,0.34) 42%, transparent 72%)',
            animation: 'kagemi-orb-red 16s ease-in-out infinite',
          }}
        />
        <div
          className="kagemi-ambient-orb absolute -right-[10%] -top-[8%] h-[72vh] w-[64vw] rounded-full opacity-[0.4] blur-[96px] transform-gpu will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(124,58,237,0.68) 0%, rgba(88,28,135,0.34) 44%, transparent 74%)',
            animation: 'kagemi-orb-purple 19s ease-in-out infinite',
          }}
        />
        <div
          className="kagemi-ambient-orb absolute bottom-[-22%] left-[18%] h-[58vh] w-[60vw] rounded-full opacity-[0.22] blur-[100px] transform-gpu will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(155,11,34,0.62) 0%, rgba(109,40,217,0.38) 46%, transparent 74%)',
            animation: 'kagemi-orb-crimson-low 22s ease-in-out infinite',
          }}
        />
        {/* Subtle frosted diffuser veil so the light blends silky smooth */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(255,255,255,0.035) 0%, rgba(9,9,11,0.22) 60%, rgba(9,9,11,0.65) 100%)',
          }}
        />
      </div>

      {/* ── Ultra-Minimal Top Bar: Title + Sign in / Sign up (hides on scroll down) ── */}
      <header
        className={`fixed inset-x-0 top-0 z-50 w-full px-3 pt-3 sm:px-5 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          navHidden ? '-translate-y-full opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="flex h-14 w-full items-center justify-between px-2 sm:px-3">
          <Link
            href="/home"
            className="text-[22px] font-bold leading-none tracking-tight text-white transition-opacity hover:opacity-80"
          >
            Kagemi
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                initializeAudio();
                setAuthView('SIGN_IN');
                setShowAuth(true);
              }}
              className="ios-tap h-10 rounded-full px-4 text-[14px] font-semibold text-white/80 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                initializeAudio();
                setAuthView('SIGN_UP');
                setShowAuth(true);
              }}
              className="ios-tap h-10 rounded-full bg-white px-5 text-[14px] font-bold text-[#09090b] transition-colors hover:bg-white/90 cursor-pointer"
            >
              Sign up
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 w-full space-y-24 pb-16 sm:space-y-32">
        {/* ── 1. Airy, Minimal Hero ── */}
        <section className="relative flex min-h-[92vh] w-full flex-col items-center justify-center px-3 pt-28 pb-16 text-center sm:px-5">
          {bgImage && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{
                maskImage: 'linear-gradient(to bottom, black 0%, black 42%, transparent 96%)',
                WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 42%, transparent 96%)',
              }}
            >
              <img
                src={bgImage}
                alt=""
                loading="eager"
                decoding="async"
                className="h-full w-full object-cover opacity-[0.14]"
              />
            </div>
          )}

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
            className="relative z-10 flex w-full max-w-3xl flex-col items-center"
          >
            <h1 className="pb-2 text-[48px] font-bold leading-[1.08] tracking-tight text-white sm:text-[68px] md:text-[82px]">
              <span className="inline-flex flex-wrap justify-center gap-x-[0.26em]">
                <span className="kagemi-jelly-word hover:text-[#f3e6cc]">Every</span>
                <span className="kagemi-jelly-word hover:text-[#f3e6cc]">story,</span>
              </span>
              <br />
              <span className="inline-flex flex-wrap justify-center gap-x-[0.26em] text-white/55">
                <span className="kagemi-jelly-word hover:text-white">one</span>
                <span className="kagemi-jelly-word hover:text-white">home.</span>
              </span>
            </h1>

            <p className="mt-5 max-w-lg text-[16px] font-medium leading-relaxed text-white/58 sm:text-[18px]">
              Anime, cinema, shorts, and manga — unified, instant, and free.
            </p>

            {/* Single Clean Search Pill with Animated Rotating Suggestions */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = landingQuery.trim();
                router.push(q ? `/explore?q=${encodeURIComponent(q)}` : '/explore');
              }}
              className="mt-10 flex h-14 w-full max-w-xl items-center gap-3 rounded-full bg-white/[0.08] pl-5 pr-2 transition-colors focus-within:bg-white/[0.13]"
            >
              <KagemiIcon name="search" size={21} className="shrink-0 text-white/55" />
              <div className="relative flex h-full w-full items-center overflow-hidden">
                {!landingQuery && !searchFocused && (
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={SEARCH_SUGGESTIONS[suggestionIdx]}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -12 }}
                      transition={{ duration: 0.34, ease: [0.32, 0.72, 0, 1] }}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 truncate text-left text-[15.5px] font-medium text-white/28 select-none"
                    >
                      {SEARCH_SUGGESTIONS[suggestionIdx]}
                    </motion.span>
                  </AnimatePresence>
                )}
                <input
                  type="text"
                  value={landingQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onChange={(e) => setLandingQuery(e.target.value)}
                  aria-label="Search anime, movies, or manga"
                  placeholder={searchFocused ? 'Search anime, movies, or manga...' : ''}
                  className="relative z-10 w-full bg-transparent text-[15.5px] font-medium text-white placeholder-white/28 outline-none"
                />
              </div>
              <button
                type="submit"
                className="ios-tap h-10 shrink-0 rounded-full bg-white px-5 text-[14px] font-bold text-[#09090b] transition-colors hover:bg-white/90 cursor-pointer"
              >
                Go
              </button>
            </form>

            {/* Compact Single Action Row: 2-sequence iOS Liquid Jelly Loop (Expand All → Shrink → Split Left/Right → Merge Center) */}
            {(() => {
              const isExpanded = heroPhase === 'expand';
              const isSplit = heroPhase === 'split';
              const sideActive = isExpanded || isSplit;
              const midActive = !isSplit;
              const springCfg = { type: 'spring' as const, stiffness: 175, damping: 16, mass: 1.05 };

              return (
                <div
                  ref={heroTrackRef}
                  onMouseEnter={() => setHeroHovering(true)}
                  onMouseLeave={() => setHeroHovering(false)}
                  className="relative mt-7 inline-flex flex-wrap items-center justify-center gap-1 rounded-full bg-white/[0.06] p-1.5"
                >
                  {/* Liquid Pill A (Left lobe: merges at mid, expands left, or splits to KagePlay) */}
                  <motion.span
                    aria-hidden="true"
                    initial={false}
                    animate={
                      !heroRects
                        ? undefined
                        : isExpanded
                          ? { left: 6, width: Math.max(0, heroRects.trackW - 12), scaleY: [1, 1.09, 0.96, 1] }
                          : isSplit
                            ? { left: heroRects.left.x, width: heroRects.left.w, scaleY: [1, 0.9, 1.08, 1] }
                            : { left: heroRects.mid.x, width: heroRects.mid.w, scaleY: [1, 0.92, 1.07, 1] }
                    }
                    transition={{
                      left: springCfg,
                      width: springCfg,
                      scaleY: { duration: 0.72, ease: [0.34, 1.56, 0.64, 1] },
                    }}
                    className="pointer-events-none absolute top-1.5 bottom-1.5 hidden rounded-full bg-white shadow-[0_10px_30px_rgba(255,255,255,0.16)] sm:block will-change-transform"
                  />

                  {/* Liquid Pill B (Right lobe: overlaps mid seamlessly, expands right, or splits to Explore) */}
                  <motion.span
                    aria-hidden="true"
                    initial={false}
                    animate={
                      !heroRects
                        ? undefined
                        : isExpanded
                          ? { left: 6, width: Math.max(0, heroRects.trackW - 12), scaleY: [1, 1.09, 0.96, 1] }
                          : isSplit
                            ? { left: heroRects.right.x, width: heroRects.right.w, scaleY: [1, 0.9, 1.08, 1] }
                            : { left: heroRects.mid.x, width: heroRects.mid.w, scaleY: [1, 0.92, 1.07, 1] }
                    }
                    transition={{
                      left: springCfg,
                      width: springCfg,
                      scaleY: { duration: 0.72, ease: [0.34, 1.56, 0.64, 1] },
                    }}
                    className="pointer-events-none absolute top-1.5 bottom-1.5 hidden rounded-full bg-white shadow-[0_10px_30px_rgba(255,255,255,0.16)] sm:block will-change-transform"
                  />

                  <Link
                    ref={heroLeftBtnRef}
                    href="/kageplay"
                    className={`relative z-10 ios-tap inline-flex h-12 items-center gap-2.5 rounded-full px-6 text-[15px] transition-colors duration-500 ${
                      sideActive
                        ? 'text-[#09090b] font-bold'
                        : 'text-white/75 font-semibold hover:text-white'
                    }`}
                  >
                    <motion.span
                      aria-hidden="true"
                      animate={
                        sideActive
                          ? { x: [0, -6, 2.5, 0], scaleX: [1, 1.16, 0.92, 1], scaleY: [1, 0.84, 1.1, 1], rotate: [0, -8, 3, 0] }
                          : { x: [0, 5, -1.5, 0], scaleX: [1, 0.9, 1.07, 1], scaleY: [1, 1.12, 0.94, 1], rotate: [0, 5, -2, 0] }
                      }
                      transition={{ duration: 0.72, delay: sideActive ? 0.14 : 0.05, ease: [0.34, 1.56, 0.64, 1] }}
                      className="inline-flex items-center will-change-transform"
                    >
                      <KagemiIcon name="gamepad" size={19} active />
                    </motion.span>
                    <motion.span
                      animate={
                        sideActive
                          ? { x: [0, -4, 1.5, 0], scaleX: [1, 1.1, 0.95, 1], scaleY: [1, 0.9, 1.07, 1] }
                          : { x: [0, 3.5, -1, 0], scaleX: [1, 0.93, 1.04, 1], scaleY: [1, 1.08, 0.96, 1] }
                      }
                      transition={{ duration: 0.68, delay: sideActive ? 0.16 : 0.06, ease: [0.34, 1.56, 0.64, 1] }}
                      className="inline-block will-change-transform"
                    >
                      KagePlay
                    </motion.span>
                  </Link>

                  <button
                    ref={heroMidBtnRef}
                    type="button"
                    onClick={handleEnterApp}
                    className={`relative z-10 ios-tap inline-flex h-12 items-center gap-2 rounded-full px-7 text-[15px] font-bold transition-colors duration-500 cursor-pointer ${
                      midActive
                        ? heroRects
                          ? 'bg-white text-[#09090b] sm:bg-transparent'
                          : 'bg-white text-[#09090b]'
                        : 'bg-transparent text-white/75 hover:text-white'
                    }`}
                  >
                    <motion.span
                      aria-hidden="true"
                      animate={
                        isExpanded
                          ? { scaleX: [1, 1.12, 0.94, 1], scaleY: [1, 0.88, 1.09, 1] }
                          : isSplit
                            ? { scaleX: [1, 1.16, 0.92, 1], scaleY: [1, 0.85, 1.08, 1] }
                            : { scaleX: [1, 0.88, 1.1, 1], scaleY: [1, 1.14, 0.93, 1] }
                      }
                      transition={{ duration: 0.68, delay: midActive ? 0.14 : 0.02, ease: [0.34, 1.56, 0.64, 1] }}
                      className="inline-flex items-center will-change-transform"
                    >
                      <KagemiIcon name="play" size={16} active />
                    </motion.span>
                    <motion.span
                      animate={
                        isExpanded
                          ? { scaleX: [1, 1.09, 0.96, 1], scaleY: [1, 0.91, 1.07, 1] }
                          : isSplit
                            ? { scaleX: [1, 1.11, 0.94, 1], scaleY: [1, 0.88, 1.06, 1] }
                            : { scaleX: [1, 0.92, 1.07, 1], scaleY: [1, 1.1, 0.95, 1] }
                      }
                      transition={{ duration: 0.68, delay: midActive ? 0.16 : 0.04, ease: [0.34, 1.56, 0.64, 1] }}
                      className="inline-block will-change-transform"
                    >
                      Start watching
                    </motion.span>
                  </button>

                  <Link
                    ref={heroRightBtnRef}
                    href="/explore"
                    className={`relative z-10 ios-tap inline-flex h-12 items-center gap-2 rounded-full px-5 text-[15px] transition-colors duration-500 ${
                      sideActive
                        ? 'text-[#09090b] font-bold'
                        : 'text-white/75 font-semibold hover:text-white'
                    }`}
                  >
                    <motion.span
                      aria-hidden="true"
                      animate={
                        sideActive
                          ? { x: [0, 5, -2, 0], scaleX: [1, 1.14, 0.93, 1], scaleY: [1, 0.86, 1.09, 1], rotate: [0, 8, -3, 0] }
                          : { x: [0, -4.5, 1.5, 0], scaleX: [1, 0.91, 1.06, 1], scaleY: [1, 1.11, 0.95, 1], rotate: [0, -6, 2, 0] }
                      }
                      transition={{ duration: 0.72, delay: sideActive ? 0.14 : 0.05, ease: [0.34, 1.56, 0.64, 1] }}
                      className="inline-flex items-center will-change-transform"
                    >
                      <KagemiIcon name="explore" size={17} />
                    </motion.span>
                    <motion.span
                      animate={
                        sideActive
                          ? { x: [0, 4, -1.5, 0], scaleX: [1, 1.1, 0.95, 1], scaleY: [1, 0.9, 1.07, 1] }
                          : { x: [0, -3.5, 1, 0], scaleX: [1, 0.93, 1.04, 1], scaleY: [1, 1.08, 0.96, 1] }
                      }
                      transition={{ duration: 0.68, delay: sideActive ? 0.16 : 0.06, ease: [0.34, 1.56, 0.64, 1] }}
                      className="inline-block will-change-transform"
                    >
                      Explore
                    </motion.span>
                  </Link>

                  {installPrompt && (
                    <button
                      type="button"
                      onClick={handleInstallClick}
                      className={`relative z-10 ios-tap inline-flex h-12 items-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-colors duration-500 cursor-pointer ${
                        isExpanded
                          ? 'text-[#09090b] font-bold'
                          : 'text-[#f3e6cc] hover:text-white'
                      }`}
                    >
                      <KagemiIcon name="download" size={17} />
                      <span>Install</span>
                    </button>
                  )}
                </div>
              );
            })()}
          </motion.div>
        </section>

        {/* ── 2. Realms (Compact, Spacious, Big Puffed Icons) ── */}
        <section className="perf-section w-full px-3 sm:px-5">
          <div className="mb-8 flex items-end justify-between gap-4">
            <h2 className="pb-1 text-[30px] font-bold leading-[1.12] tracking-tight text-white sm:text-[40px]">
              Realms
            </h2>
            <Link
              href="/explore"
              className="inline-flex shrink-0 items-center gap-1 text-[14px] font-semibold text-white/55 transition-colors hover:text-white"
            >
              <span>All</span>
              <KagemiIcon name="chevron-right" size={17} />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 sm:gap-5">
            {REALM_CARDS.map((card) => (
              <Link
                key={card.href}
                href={card.href}
                className="ios-tap group flex flex-col justify-between rounded-[28px] bg-[#121216] p-6 sm:p-8 transition-colors hover:bg-[#191920]"
              >
                <div className="mb-8 text-white/92 transition-transform duration-200 group-hover:scale-105 origin-left">
                  <KagemiIcon name={card.icon} size={38} active />
                </div>
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <h3 className="text-[22px] font-bold leading-[1.15] text-white sm:text-[24px]">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-[13.5px] font-medium text-white/50">
                      {card.desc}
                    </p>
                  </div>
                  <KagemiIcon
                    name="arrow-right"
                    size={18}
                    className="mb-1 shrink-0 text-white/35 transition-all group-hover:translate-x-1 group-hover:text-white"
                  />
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* ── 3. Trending Now (Airy Horizontal Shelf) ── */}
        {trending.length > 0 && (
          <section className="perf-section w-full px-3 sm:px-5">
            <div className="mb-8 flex items-end justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <KagemiIcon name="activity" size={32} active className="text-white/90" />
                <h2 className="pb-1 text-[30px] font-bold leading-[1.12] tracking-tight text-white sm:text-[40px]">
                  Trending
                </h2>
              </div>
              <Link
                href="/home"
                className="inline-flex shrink-0 items-center gap-1 text-[14px] font-semibold text-white/55 transition-colors hover:text-white"
              >
                <span>See all</span>
                <KagemiIcon name="chevron-right" size={17} />
              </Link>
            </div>

            <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar sm:gap-5">
              {trending.map((anime, idx) => {
                const titleStr = formatAnimeTitle(anime.title, anime.id);
                const slug = slugifyTitle(titleStr);
                const routeId =
                  slug && !String(anime.id).includes('-') ? `${anime.id}-${slug}` : anime.id;

                return (
                  <Link
                    key={anime.id || idx}
                    href={`/play/${routeId}`}
                    className="ios-tap group flex w-[160px] shrink-0 flex-col gap-3 sm:w-[196px] select-none"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[24px] bg-[#141419]">
                      <img
                        src={anime.poster}
                        alt={titleStr}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[12px] font-bold text-white tabular-nums">
                        {idx + 1}
                      </span>
                    </div>
                    <h3 className="line-clamp-1 px-0.5 text-[14.5px] font-semibold text-white/90 transition-colors group-hover:text-white">
                      {titleStr}
                    </h3>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* ── 4. Vertical Shorts (Clean, Unboxed Showcase) ── */}
        <section className="perf-section w-full px-3 sm:px-5">
          <div className="mb-8 flex items-end justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <KagemiIcon name="shorts" size={32} active className="text-white/90" />
              <h2 className="pb-1 text-[30px] font-bold leading-[1.12] tracking-tight text-white sm:text-[40px]">
                Shorts
              </h2>
            </div>
            <Link
              href="/shorts"
              className="inline-flex shrink-0 items-center gap-1 text-[14px] font-semibold text-white/55 transition-colors hover:text-white"
            >
              <span>Open feed</span>
              <KagemiIcon name="chevron-right" size={17} />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4 sm:gap-5">
            {featuredShorts.map((short) => (
              <Link
                key={short.id}
                href={`/shorts/watch?id=${encodeURIComponent(short.id)}&ep=1`}
                className="ios-tap group relative aspect-[9/16] overflow-hidden rounded-[26px] bg-[#141419]"
              >
                <img
                  src={short.cover}
                  alt={short.title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                <span className="absolute left-3.5 top-3.5 rounded-full bg-black/60 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#f3e6cc]">
                  {short.language}
                </span>
                <h3 className="absolute inset-x-4 bottom-4 line-clamp-2 text-[15px] font-bold leading-snug text-white">
                  {short.title}
                </h3>
              </Link>
            ))}
          </div>
        </section>

        {/* ── 5. Built for Speed (Clean, Calm, Lowered Alpha) ── */}
        <section className="perf-section w-full px-3 sm:px-5">
          <div className="mb-9 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="pb-1 text-[30px] font-bold leading-[1.12] tracking-tight text-white/92 sm:text-[40px]">
              Simple. Fast. Complete.
            </h2>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13.5px] font-semibold text-white/40 tabular-nums">
              <span>15,000+ Anime</span>
              <span>35,000+ Shorts</span>
              <span>1080p HD</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
            {FEATURES.map((feat) => (
              <div
                key={feat.title}
                className="flex flex-col gap-3 rounded-[26px] bg-white/[0.025] p-6 transition-colors hover:bg-white/[0.045]"
              >
                <div className="text-white/60">
                  <KagemiIcon name={feat.icon} size={28} active />
                </div>
                <div>
                  <h3 className="text-[17.5px] font-bold leading-[1.2] text-white/86">
                    {feat.title}
                  </h3>
                  <p className="mt-1.5 text-[13.5px] font-medium leading-relaxed text-white/40">
                    {feat.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── 6. Community (Minimal 2×2 Editorial Quotes) ── */}
        {socialPosts.length > 0 && (
          <section className="perf-section w-full px-3 sm:px-5">
            <div className="mb-8 flex items-end justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <KagemiIcon name="social" size={32} active className="text-white/90" />
                <h2 className="pb-1 text-[30px] font-bold leading-[1.12] tracking-tight text-white sm:text-[40px]">
                  Community
                </h2>
              </div>
              <Link
                href="/social"
                className="inline-flex shrink-0 items-center gap-1 text-[14px] font-semibold text-white/55 transition-colors hover:text-white"
              >
                <span>Join</span>
                <KagemiIcon name="chevron-right" size={17} />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 sm:gap-5">
              {socialPosts.map((post) => {
                const profile = Array.isArray(post.profiles) ? post.profiles[0] : post.profiles;
                const likes = post.social_likes?.[0]?.count ?? post.likes_count ?? 0;
                const comments = post.social_comments?.[0]?.count ?? post.comments_count ?? 0;

                return (
                  <article
                    key={post.id}
                    className="flex flex-col justify-between rounded-[28px] bg-[#121216] p-6 sm:p-7"
                  >
                    <p className="line-clamp-3 text-[15.5px] font-medium leading-relaxed text-white/82">
                      {post.content}
                    </p>
                    <div className="mt-6 flex items-center justify-between gap-4">
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={profile?.avatar_url || '/images/index/bg-1.jpg'}
                          alt={profile?.username || 'Member'}
                          loading="lazy"
                          decoding="async"
                          className="h-8 w-8 rounded-full bg-white/[0.06] object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/images/index/bg-1.jpg';
                          }}
                        />
                        <span className="truncate text-[14px] font-semibold text-white/88">
                          {profile?.username || 'Member'}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-4 text-[13px] font-semibold text-white/45 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <KagemiIcon name="heart" size={14} className="text-white/50" />
                          {likes}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <KagemiIcon name="message" size={14} className="text-white/50" />
                          {comments}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* ── 7. Closing CTA ── */}
        <section className="perf-section w-full px-3 sm:px-5">
          <div
            className="flex flex-col items-center justify-center rounded-[38px] bg-[#121216] px-6 py-16 text-center sm:py-20"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 56% 70% at 50% 0%, rgba(200,16,46,0.16), rgba(147,51,234,0.08) 46%, transparent 76%)',
            }}
          >
            <h2 className="pb-1.5 text-[36px] font-bold leading-[1.1] tracking-tight text-white sm:text-[52px]">
              Press play.
            </h2>
            <p className="mt-3 max-w-md text-[15.5px] font-medium text-white/55">
              Jump straight into the catalog — no subscription required.
            </p>
            <div
              onMouseEnter={() => setCtaHovering(true)}
              onMouseLeave={() => setCtaHovering(false)}
              className="mt-8 inline-flex items-center gap-1 rounded-full bg-white/[0.06] p-1.5"
            >
              <button
                type="button"
                onClick={handleEnterApp}
                onMouseEnter={() => setCtaActive('enter')}
                className="relative ios-tap inline-flex h-12 items-center gap-2 rounded-full px-7 text-[15px] font-bold cursor-pointer"
              >
                {ctaActive === 'enter' && (
                  <motion.span
                    layoutId="landing-cta-liquid-pill"
                    transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.9 }}
                    className="pointer-events-none absolute inset-0 rounded-full bg-white shadow-[0_8px_28px_rgba(255,255,255,0.22)]"
                  />
                )}
                <span
                  className={`relative z-10 inline-flex items-center gap-2 transition-colors duration-300 ${
                    ctaActive === 'enter' ? 'text-[#09090b]' : 'text-white/75 hover:text-white'
                  }`}
                >
                  <span>Enter Kagemi</span>
                  <KagemiIcon name="arrow-right" size={15} />
                </span>
              </button>

              <Link
                href="/kageplay"
                onMouseEnter={() => setCtaActive('kageplay')}
                className="relative ios-tap inline-flex h-12 items-center gap-2 rounded-full px-6 text-[15px] font-bold"
              >
                {ctaActive === 'kageplay' && (
                  <motion.span
                    layoutId="landing-cta-liquid-pill"
                    transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.9 }}
                    className="pointer-events-none absolute inset-0 rounded-full bg-white shadow-[0_8px_28px_rgba(255,255,255,0.22)]"
                  />
                )}
                <span
                  className={`relative z-10 inline-flex items-center gap-2 transition-colors duration-300 ${
                    ctaActive === 'kageplay' ? 'text-[#09090b]' : 'text-white/75 hover:text-white'
                  }`}
                >
                  <KagemiIcon name="gamepad" size={18} active />
                  <span>KagePlay</span>
                </span>
              </Link>
            </div>
          </div>
        </section>

        {/* ── 8. Minimal Nholm Share Strip (Ads Removed) ── */}
        <section className="perf-section w-full px-3 sm:px-5">
          <div className="flex flex-col items-center justify-between gap-6 rounded-[30px] bg-white/[0.025] px-6 py-8 sm:flex-row sm:px-9 sm:py-9">
            <div className="text-center sm:text-left">
              <h2 className="text-[22px] font-bold leading-[1.15] tracking-tight text-white sm:text-[26px]">
                Share Kagemi
              </h2>
              <p className="mt-1 text-[14px] font-medium text-white/45">
                Bring your friends along — zero cost, instant play.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="ios-tap inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[14px] font-bold text-[#09090b] transition-colors hover:bg-white/90 cursor-pointer"
              >
                <KagemiIcon
                  name={copiedLink ? 'check' : 'send'}
                  size={15}
                  active={copiedLink}
                  className="text-[#09090b]"
                />
                <span>{copiedLink ? 'Copied' : 'Copy link'}</span>
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-tap inline-flex h-11 items-center rounded-full bg-white/[0.06] px-4 text-[13.5px] font-semibold text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white"
              >
                WhatsApp
              </a>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-tap inline-flex h-11 items-center rounded-full bg-white/[0.06] px-4 text-[13.5px] font-semibold text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white"
              >
                Telegram
              </a>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-tap inline-flex h-11 items-center rounded-full bg-white/[0.06] px-4 text-[13.5px] font-semibold text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white"
              >
                X
              </a>
              <button
                type="button"
                onClick={handleNativeShare}
                className="ios-tap inline-flex h-11 items-center rounded-full px-3.5 text-[13.5px] font-semibold text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer"
              >
                More
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* ── Landing-Only Bold Minimal Footer (No Logo) ── */}
      <footer className="relative z-10 mt-10 w-full border-t border-white/[0.07] px-3 pt-14 pb-10 sm:px-5 sm:pt-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Left: Bold Brand Statement */}
          <div className="md:col-span-5">
            <h2 className="pb-1 text-[42px] font-bold leading-[1.02] tracking-tight text-white sm:text-[54px]">
              Kagemi
            </h2>
            <p className="mt-3 max-w-sm text-[15px] font-medium leading-relaxed text-white/45">
              Anime, cinema, vertical shorts, and manga — all under one roof.
            </p>
          </div>

          {/* Right: Bolder Link Columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div className="flex flex-col gap-3">
              <span className="text-[12.5px] font-bold text-white/38">Watch</span>
              <Link href="/home" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Anime
              </Link>
              <Link href="/cinema" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Cinema
              </Link>
              <Link href="/shorts" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Shorts
              </Link>
              <Link href="/manga" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Mangvels
              </Link>
              <Link href="/kageplay" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                KagePlay
              </Link>
            </div>

            <div className="flex flex-col gap-3">
              <span className="text-[12.5px] font-bold text-white/38">Explore</span>
              <Link href="/explore" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Catalog
              </Link>
              <Link href="/schedule" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Schedule
              </Link>
              <Link href="/rooms" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Watch Parties
              </Link>
              <Link href="/library" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Library
              </Link>
            </div>

            <div className="flex flex-col gap-3">
              <span className="text-[12.5px] font-bold text-white/38">Community</span>
              <Link href="/social" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                OtakuVerse
              </Link>
              <a
                href="https://discord.gg/kagemi"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[16px] font-bold text-white/82 transition-colors hover:text-white"
              >
                Discord
              </a>
              <a
                href="https://github.com/code-acezero/shadow-garden"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[16px] font-bold text-white/82 transition-colors hover:text-white"
              >
                GitHub
              </a>
              <Link href="/settings" className="text-[16px] font-bold text-white/82 transition-colors hover:text-white">
                Settings
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/[0.06] pt-6 sm:flex-row sm:items-center">
          <p className="text-[13px] font-medium text-white/35">
            © 2026 Kagemi. No files are stored on our servers.
          </p>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="ios-tap inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-4 py-2 text-[13px] font-bold text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
          >
            <KagemiIcon name="chevron-up" size={14} />
            <span>Back to top</span>
          </button>
        </div>
      </footer>

      <AuthModal
        isOpen={showAuth}
        onClose={() => setShowAuth(false)}
        onAuthSuccess={handleEnterApp}
        initialView={authView}
      />
    </div>
  );
}
