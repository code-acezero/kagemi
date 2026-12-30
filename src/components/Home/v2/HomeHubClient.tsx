'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import Footer from '@/components/Anime/Footer';
import HomeSpotlight from './HomeSpotlight';
import HomeContinueRow from './HomeContinueRow';
import HomeTopTenRow from './HomeTopTenRow';
import HomeFeatureStage from './HomeFeatureStage';
import HomeAiringRadar from './HomeAiringRadar';
import HomeNewsDigest, { HomeNewsThread } from './HomeNewsDigest';
import HomeSocialPulse, { HomeSocialPost } from './HomeSocialPulse';
import type { HomeCommentEntry } from './HomeCommunityVoices';
import HomeShelfRow from './HomeShelfRow';
import {
  buildHomeSlate,
} from '@/lib/homeAlgorithm';
import {
  EMPTY_TASTE,
  ExploreItem,
  ExploreResponse,
  ExploreTasteProfile,
} from '@/lib/exploreEngine';
import {
  getExploreTasteProfile,
  subscribeExploreState,
} from '@/lib/exploreTaste';
import { useAuth } from '@/context/AuthContext';
import { useUserData } from '@/context/UserDataContext';
import { supabase } from '@/lib/supabase';
import { playGummyTap, sfx } from '@/lib/audioManager';

interface RawHomePools {
  all: ExploreItem[];
  anime: ExploreItem[];
  hindi: ExploreItem[];
  donghua: ExploreItem[];
  cinema: ExploreItem[];
  drama: ExploreItem[];
  manga: ExploreItem[];
  shorts: ExploreItem[];
  airing: any[];
  comments: HomeCommentEntry[];
  news: HomeNewsThread[];
  posts: HomeSocialPost[];
  fetchedAt: number;
}

const EMPTY_POOLS: RawHomePools = {
  all: [],
  anime: [],
  hindi: [],
  donghua: [],
  cinema: [],
  drama: [],
  manga: [],
  shorts: [],
  airing: [],
  comments: [],
  news: [],
  posts: [],
  fetchedAt: 0,
};

// Module-level warm cache + localStorage SWR snapshot for instant /home boot
let warmHomeCache: RawHomePools | null = null;
const HOME_CACHE_TTL_MS = 3 * 60 * 1000;
const HOME_STORAGE_KEY = 'kagemi_home_pools_v2';
const HOME_STORAGE_MAX_AGE_MS = 45 * 60 * 1000;

function readStoredHomePools(): RawHomePools | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(HOME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RawHomePools;
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null;
    if (Date.now() - parsed.fetchedAt > HOME_STORAGE_MAX_AGE_MS) return null;
    if (!Array.isArray(parsed.all) || parsed.all.length === 0) return null;
    return {
      ...EMPTY_POOLS,
      ...parsed,
    };
  } catch {
    return null;
  }
}

function writeStoredHomePools(next: RawHomePools) {
  if (typeof window === 'undefined') return;
  try {
    // Keep localStorage payload lean by trimming large lists
    const slim: RawHomePools = {
      all: next.all.slice(0, 24),
      anime: next.anime.slice(0, 18),
      hindi: next.hindi.slice(0, 16),
      donghua: next.donghua.slice(0, 16),
      cinema: next.cinema.slice(0, 18),
      drama: next.drama.slice(0, 16),
      manga: next.manga.slice(0, 16),
      shorts: next.shorts.slice(0, 16),
      airing: next.airing.slice(0, 12),
      comments: next.comments.slice(0, 10),
      news: next.news.slice(0, 8),
      posts: next.posts.slice(0, 6),
      fetchedAt: next.fetchedAt,
    };
    localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // Quota exceeded or private mode — silently skip
  }
}

function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

function HomeSkeleton() {
  return (
    <div className="w-full space-y-10 px-3 pb-12 pt-2 sm:space-y-12 sm:px-5 sm:pt-3">
      <div className="exp-skeleton min-h-[340px] w-full rounded-[32px] sm:min-h-[420px] sm:rounded-[38px] lg:min-h-[480px]" />
      <div className="flex gap-2.5 overflow-hidden">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="exp-skeleton h-10 w-28 shrink-0 rounded-full" />
        ))}
      </div>
      <div className="space-y-4">
        <div className="exp-skeleton h-7 w-44 rounded-full" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="exp-skeleton min-h-[320px] rounded-[30px] lg:col-span-6" />
          <div className="grid grid-cols-2 gap-4 lg:col-span-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="exp-skeleton min-h-[152px] rounded-[24px]" />
            ))}
          </div>
        </div>
      </div>
      <div className="space-y-4">
        <div className="exp-skeleton h-7 w-48 rounded-full" />
        <div className="flex gap-4 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="exp-skeleton aspect-[3/4] w-[164px] shrink-0 rounded-[22px] sm:w-[192px] sm:rounded-[26px]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HomeHubClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const { continueData, continueReadingData } = useUserData();

  const [pools, setPools] = useState<RawHomePools>(() => warmHomeCache || EMPTY_POOLS);
  const [loading, setLoading] = useState<boolean>(
    () => !warmHomeCache || warmHomeCache.fetchedAt === 0
  );
  const [seed, setSeed] = useState<string>(() => `v-${Math.floor(Math.random() * 100000)}`);
  const [taste, setTaste] = useState<ExploreTasteProfile>(EMPTY_TASTE);
  const [mounted, setMounted] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    setMounted(true);

    // Stop any landing portal BGM smoothly once home mounts
    if (typeof window !== 'undefined') {
      sfx.stopAll(1500);
      if ((window as any).stopShadowBGM) (window as any).stopShadowBGM();
    }

    // Load real cross-realm taste signals immediately
    setTaste(getExploreTasteProfile());
    const unsubTaste = subscribeExploreState(() => setTaste(getExploreTasteProfile()));

    const onScroll = () => setShowTopBtn(window.scrollY > 320);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      mountedRef.current = false;
      unsubTaste();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // Preserve AniList OAuth callback exchange
  useEffect(() => {
    const code = searchParams?.get('code');
    if (!code) return;

    const exchangeToken = async () => {
      try {
        const res = await fetch('/api/auth/anilist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, currentUserId: user?.id }),
        });
        const data = await res.json();
        if (data.access_token) {
          localStorage.setItem('anilist_token', data.access_token);
          if (data.viewer?.name) localStorage.setItem('anilist_username', data.viewer.name);
          if (data.magic_token && !user) {
            try {
              await supabase.auth.verifyOtp({ token_hash: data.magic_token, type: 'magiclink' });
            } catch {}
          }
          window.dispatchEvent(
            new CustomEvent('shadow-whisper', {
              detail: {
                id: Date.now(),
                type: 'success',
                title: 'AniList Connected',
                message: `Welcome, ${data.viewer?.name || 'Operative'}! AniList sync online.`,
              },
            })
          );
          const returnUrl = localStorage.getItem('anilist_auth_redirect') || '/home';
          localStorage.removeItem('anilist_auth_redirect');
          router.replace(returnUrl !== '/home' ? returnUrl : '/home');
        }
      } catch (err) {
        console.error('AniList exchange failed', err);
      }
    };
    exchangeToken();
  }, [searchParams, router, user]);

  // Hydrate instant SWR snapshot from localStorage if module cache is cold
  useEffect(() => {
    if (warmHomeCache && warmHomeCache.all.length > 0) return;
    const stored = readStoredHomePools();
    if (stored) {
      warmHomeCache = stored;
      setPools(stored);
      setLoading(false);
    }
  }, []);

  // Progressive 3-wave data boot: paint above-the-fold ASAP, stream realms & community independently
  useEffect(() => {
    const freshEnough =
      warmHomeCache && Date.now() - warmHomeCache.fetchedAt < HOME_CACHE_TTL_MS;
    if (freshEnough) {
      setPools(warmHomeCache!);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const currentSnapshot: RawHomePools = {
      ...(warmHomeCache || EMPTY_POOLS),
    };

    const mergePool = <K extends keyof RawHomePools>(key: K, value: RawHomePools[K]) => {
      if (cancelled || !mountedRef.current) return;
      currentSnapshot[key] = value;
      currentSnapshot.fetchedAt = Date.now();
      warmHomeCache = { ...currentSnapshot };
      setPools((prev) => {
        const next = { ...prev, [key]: value, fetchedAt: currentSnapshot.fetchedAt };
        return next;
      });
    };

    const safeExplore = (qs: string, timeoutMs = 6000) =>
      fetchWithTimeout(`/api/explore?${qs}`, timeoutMs)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: ExploreResponse | null) => (Array.isArray(j?.items) ? j!.items : []))
        .catch(() => [] as ExploreItem[]);

    let revealed = currentSnapshot.all.length > 0 || currentSnapshot.anime.length > 0;
    const revealIfReady = () => {
      if (cancelled || !mountedRef.current || revealed) return;
      if (currentSnapshot.all.length > 0 || currentSnapshot.anime.length > 0 || currentSnapshot.cinema.length > 0) {
        revealed = true;
        setLoading(false);
      }
    };

    // Wave 1: Critical above-the-fold realms (allow cold Vercel lambdas time to complete)
    const wave1 = [
      safeExplore('realm=all&sort=trending&page=1', 12000).then((items) => {
        if (items.length) mergePool('all', items);
        revealIfReady();
      }),
      safeExplore('realm=anime&status=ongoing&sort=trending&page=1', 12000).then((items) => {
        if (items.length) mergePool('anime', items);
        revealIfReady();
      }),
      safeExplore('realm=cinema&sort=trending&page=1', 12000).then((items) => {
        if (items.length) mergePool('cinema', items);
        revealIfReady();
      }),
    ];

    // Safety unblocker so slow networks never hang indefinitely on skeleton
    const unblocker = setTimeout(() => {
      if (!cancelled && mountedRef.current) setLoading(false);
    }, 5500);

    // Wave 2: Remaining realms stream independently into place as each resolves
    const wave2 = [
      safeExplore('realm=hindi&page=1', 14000).then((items) => {
        if (items.length) mergePool('hindi', items);
      }),
      safeExplore('realm=donghua&sort=trending&page=1', 14000).then((items) => {
        if (items.length) mergePool('donghua', items);
      }),
      safeExplore('realm=drama&sort=trending&page=1', 14000).then((items) => {
        if (items.length) mergePool('drama', items);
      }),
      safeExplore('realm=manga&sort=trending&page=1', 14000).then((items) => {
        if (items.length) mergePool('manga', items);
      }),
      safeExplore('realm=shorts&page=1', 14000).then((items) => {
        if (items.length) mergePool('shorts', items);
      }),
      fetchWithTimeout('/api/anime/airing-today?page=1&perPage=14&releasedOnly=true&audio=all', 14000)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (Array.isArray(j?.results) ? j.results : []))
        .catch(() => [])
        .then((items) => {
          if (items.length) mergePool('airing', items);
        }),
    ];

    // Wave 3: Below-the-fold community & news (deferred slightly so hero paints at full speed)
    let wave3Timer: ReturnType<typeof setTimeout> | null = null;
    wave3Timer = setTimeout(() => {
      if (cancelled || !mountedRef.current) return;
      Promise.allSettled([
        fetchWithTimeout('/api/comments/global?limit=12', 12000)
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => (Array.isArray(j?.comments) ? j.comments : []))
          .catch(() => [])
          .then((items) => {
            if (items.length) mergePool('comments', items);
          }),
        fetchWithTimeout('/api/social/news', 12000)
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => (Array.isArray(j?.threads) ? j.threads : []))
          .catch(() => [])
          .then((items) => {
            if (items.length) mergePool('news', items);
          }),
        supabase
          .from('social_posts')
          .select('id, content, image_url, created_at, user:profiles(username, avatar_url, level)')
          .order('created_at', { ascending: false })
          .limit(8)
          .then((res: any) => (Array.isArray(res?.data) ? (res.data as any[]) : []))
          .catch(() => [] as any[])
          .then((items: any[]) => {
            if (items.length) mergePool('posts', items);
          }),
      ]);
    }, 220);

    Promise.allSettled([...wave1, ...wave2]).then(() => {
      clearTimeout(unblocker);
      if (cancelled || !mountedRef.current) return;
      setLoading(false);
      writeStoredHomePools(currentSnapshot);
    });

    return () => {
      cancelled = true;
      clearTimeout(unblocker);
      if (wave3Timer) clearTimeout(wave3Timer);
    };
  }, []);

  // Build keys of actively watched/read items so discovery gently deprioritizes duplicates
  const activeHistoryKeys = useMemo(() => {
    const s = new Set<string>();
    (continueData || []).forEach((r: any) => {
      const id = String(r.anime_id || r.id || '');
      if (id) {
        s.add(`anime:${id}`);
        s.add(`donghua:${id}`);
        s.add(`hindi:${id}`);
      }
    });
    (continueReadingData || []).forEach((r: any) => {
      const id = String(r.manga_id || r.id || '');
      if (id) s.add(`manga:${id}`);
    });
    return s;
  }, [continueData, continueReadingData]);

  // Run the multi-objective MMR + Bandit recommendation slate live (<2ms)
  const slate = useMemo(
    () =>
      buildHomeSlate({
        pools,
        taste,
        moodId: 'all',
        seed,
        excludeKeys: activeHistoryKeys,
      }),
    [pools, taste, seed, activeHistoryKeys]
  );

  const handleShuffle = useCallback(() => {
    setSeed(`v-${Date.now()}-${Math.floor(Math.random() * 10000)}`);
  }, []);

  if (loading) {
    return (
      <div className="exp-scope relative min-h-screen w-full text-white">
        <div className="exp-monet-wash pointer-events-none fixed inset-x-0 top-0 z-0 h-[600px]" />
        <main className="relative z-10 w-full">
          <HomeSkeleton />
        </main>
      </div>
    );
  }

  return (
    <div className="exp-scope relative min-h-screen w-full text-white">
      {/* Live Monet Ambient Wash scoped above the fold (absolute, not fixed) */}
      <div className="exp-monet-wash pointer-events-none absolute inset-x-0 top-0 z-0 h-[560px]" />

      <main className="relative z-10 w-full space-y-10 px-3.5 pb-28 pt-2 sm:space-y-14 sm:px-5 sm:pb-24 sm:pt-3 md:pb-20">
        {/* 1. Clean Cinematic Spotlight (live Monet accent, zero top-bar clutter) */}
        <HomeSpotlight items={slate.spotlight} />

        {/* 2. Continue Watching & Reading (hidden cleanly when empty) */}
        <HomeContinueRow />

        {/* 3. Top 10 Ranked Rail */}
        <HomeTopTenRow items={slate.topTen} title="Top 10" />

        {/* 4. Silently Personalized MMR + Bandit Rail */}
        <HomeShelfRow
          title="For You"
          items={slate.forYou.slice(0, 10).map((s) => s.item)}
          onShuffle={handleShuffle}
          href="/explore"
          hrefLabel="Explore"
          variant="compact"
        />

        {/* 5. Asymmetric Double Feature Widescreen Stage */}
        <HomeFeatureStage items={slate.doubleFeature} />

        {/* 6. Live Airing Today Broadcast Radar */}
        <HomeAiringRadar initialItems={pools.airing.slice(0, 10)} />

        {/* 7. Varied Card Layouts Across Every Realm */}
        <HomeShelfRow
          title="Anime"
          items={slate.shelves.anime.slice(0, 10)}
          href="/anime"
          hrefLabel="See all"
          variant="poster"
        />

        <HomeShelfRow
          title="Hindi Dub"
          items={slate.shelves.hindi.slice(0, 10)}
          href="/hindi"
          hrefLabel="See all"
          variant="wide"
        />

        <HomeShelfRow
          title="Donghua"
          items={slate.shelves.donghua.slice(0, 10)}
          href="/donghua"
          hrefLabel="See all"
          variant="centered"
        />

        <HomeShelfRow
          title="Movies & Series"
          items={slate.shelves.cinema.slice(0, 10)}
          href="/cinema"
          hrefLabel="See all"
          variant="right"
        />

        <HomeShelfRow
          title="Dramas"
          items={slate.shelves.drama.slice(0, 10)}
          href="/explore?realm=drama"
          hrefLabel="See all"
          variant="editorial"
        />

        {/* 8. Underrated Hidden Gems */}
        <HomeShelfRow
          title="Hidden Gems"
          items={slate.hiddenGems.slice(0, 10).map((s) => s.item)}
          href="/explore?sort=score"
          hrefLabel="See all"
          variant="compact"
        />

        <HomeShelfRow
          title="Manga"
          items={slate.shelves.manga.slice(0, 10)}
          href="/manga"
          hrefLabel="See all"
          variant="tall"
        />

        <HomeShelfRow
          title="Shorts"
          items={slate.shelves.shorts.slice(0, 10)}
          href="/shorts"
          hrefLabel="See all"
          variant="shorts"
        />

        {/* 9. Live News & Discussions Editorial Digest */}
        <HomeNewsDigest threads={pools.news} />

        {/* 10. Unified Otakuverse: Community Posts + Live Comments */}
        <HomeSocialPulse posts={pools.posts} comments={pools.comments} />
      </main>

      <Footer />

      {/* Floating Back-to-Top Arrow */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {showTopBtn && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.88, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.88, y: 8 }}
                transition={{ duration: 0.22, ease: 'easeInOut' }}
                onClick={() => {
                  playGummyTap();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-label="Scroll to top"
                title="Back to top"
                className="exp-press exp-accent-pill fixed bottom-24 right-4 z-[99999] flex h-12 w-12 items-center justify-center rounded-full sm:bottom-6 sm:right-6"
                style={{ boxShadow: '0 14px 36px rgba(0, 0, 0, 0.58)' }}
              >
                <KagemiIcon name="chevron-up" size={22} strokeWidth={3} />
              </motion.button>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
