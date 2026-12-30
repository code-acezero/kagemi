'use client';

import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ShadowLogo from '@/components/UIx/ShadowLogo';
import Notifications from '@/components/Anime/Notifications';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { getDisplayName } from '@/lib/identity';
import UserTitleBadge from '@/components/ui/UserTitleBadge';
import MascotPerch from '@/components/Mascot/MascotPerch';
import { getActivePetMeta, PetVoiceMeta } from '@/lib/petVoiceConfig';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/context/AuthContext';
import { useTravellerProfile } from '@/hooks/useTravellerProfile';
import { useSettings } from '@/hooks/useSettings';
import { getEquippedTitle, getTitleDefinition } from '@/lib/userTitles';
import { playGummyTap } from '@/lib/audioManager';
import { playVoice, getVoiceSettings, restoreTravellerVoice } from '@/lib/voice';
import { omni } from '@/lib/omni';
import { AnimeService } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

type SearchScope = 'all' | 'social' | 'movies' | 'drama' | 'anime' | 'manga' | 'shorts';

const BASE_SCOPES: { id: SearchScope; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'social', label: 'Social' },
  { id: 'anime', label: 'Anime' },
  { id: 'movies', label: 'Movies' },
  { id: 'drama', label: 'Dramas' },
  { id: 'manga', label: 'Manga' },
  { id: 'shorts', label: 'Shorts' },
];

type ContextCategory = 'anime' | 'cinema' | 'manga' | 'shorts' | 'social';

function getContextCategory(pathname: string): ContextCategory {
  if (pathname.startsWith('/social') || pathname.startsWith('/profile') || pathname.startsWith('/messages')) {
    return 'social';
  }
  if (
    pathname.startsWith('/cinema') ||
    pathname.startsWith('/movies') ||
    pathname.startsWith('/drama') ||
    pathname.startsWith('/stream')
  ) return 'cinema';
  if (pathname.startsWith('/manga') || pathname.startsWith('/novel')) return 'manga';
  if (pathname.startsWith('/shorts')) return 'shorts';
  return 'anime';
}

interface QuickResult {
  id: string;
  title: string;
  subtitle: string;
  category: ContextCategory;
  tag: string;
  image?: string;
  href: string;
}

interface IslandMessage {
  id: string | number;
  speaker: string;
  text: string;
  kind: 'success' | 'error' | 'warning' | 'system' | 'pet' | 'telepathy';
  link?: string;
}

function getSectionLabel(pathname: string): string {
  if (!pathname || pathname === '/home' || pathname === '/') return 'Home';
  if (pathname.startsWith('/anime')) return 'Anime';
  if (pathname.startsWith('/hindi')) return 'Hindi Dub';
  if (
    pathname.startsWith('/cinema') ||
    pathname.startsWith('/movies') ||
    pathname.startsWith('/drama') ||
    pathname.startsWith('/stream')
  ) return 'Flixverse';
  if (pathname.startsWith('/manga') || pathname.startsWith('/novel')) return 'Mangvels';
  if (pathname.startsWith('/donghua')) return 'Donghua';
  if (pathname.startsWith('/shorts')) return 'Shorts';
  if (pathname.startsWith('/explore') || pathname.startsWith('/search')) return 'Explore';
  if (pathname.startsWith('/schedule')) return 'Schedule';
  if (pathname.startsWith('/social') || pathname.startsWith('/messages')) return 'Otakuverse';
  if (pathname.startsWith('/library')) return 'Library';
  if (pathname.startsWith('/profile')) return 'Profile';
  if (pathname.startsWith('/avatar')) return 'Avatar';
  if (pathname.startsWith('/settings')) return 'Settings';
  if (pathname.startsWith('/ai/imagesearch')) return 'Visual Scanner';
  if (pathname.startsWith('/ai')) return 'AI Studio';
  if (pathname.startsWith('/watch') || pathname.startsWith('/play')) return 'Watch';
  return 'Home';
}

const IOS_SPRING = { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.8 };

function TopNavContent() {
  const pathname = usePathname() || '/home';
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const { settings } = useSettings();
  const isLight = settings.themeMode === 'light';

  const { profile, signOut } = useAuth();
  const travellerProfile = useTravellerProfile();
  const isAuthenticated = Boolean(profile?.id);
  const activeProfile = profile || null;
  const currentEquippedTitle = getEquippedTitle(activeProfile);
  const activeTitleDef = getTitleDefinition(currentEquippedTitle);

  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [results, setResults] = useState<QuickResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Pet & Dynamic / Whisper Island State
  const [activePet, setActivePet] = useState<PetVoiceMeta>(getActivePetMeta);
  const [islandMsg, setIslandMsg] = useState<IslandMessage | null>(null);
  const [navLoading, setNavLoading] = useState<{ active: boolean; label: string }>({
    active: false,
    label: 'Loading',
  });
  const msgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const msgQueueRef = useRef<Array<{ msg: IslandMessage; durationMs: number }>>([]);
  const activeMsgRef = useRef<IslandMessage | null>(null);

  const islandRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const closedAtRef = useRef<number>(0);

  const sectionLabel = getSectionLabel(pathname);
  const contextCategory = getContextCategory(pathname);
  const isExpanded = searchOpen || query.length > 0;
  const showingNavLoading = navLoading.active && !searchOpen && !query;
  const showingMessage = !showingNavLoading && Boolean(islandMsg) && !searchOpen && !query;
  const isExploreRoute = pathname.startsWith('/explore') || pathname.startsWith('/search');
  const [exploreSearchInView, setExploreSearchInView] = useState(true);
  const miniPetCapsule =
    isExploreRoute && exploreSearchInView && !isExpanded && !showingMessage && !showingNavLoading;

  // Order scope pills so the current page's realm sits right after "All"
  const orderedScopes = React.useMemo(() => {
    const priorityMap: Record<ContextCategory, SearchScope[]> = {
      social: ['all', 'social', 'anime', 'manga', 'movies', 'drama', 'shorts'],
      cinema: ['all', 'movies', 'drama', 'anime', 'manga', 'shorts', 'social'],
      manga: ['all', 'manga', 'anime', 'movies', 'drama', 'shorts', 'social'],
      shorts: ['all', 'shorts', 'drama', 'movies', 'anime', 'manga', 'social'],
      anime: ['all', 'anime', 'manga', 'movies', 'drama', 'shorts', 'social'],
    };
    return priorityMap[contextCategory].map(
      id => BASE_SCOPES.find(s => s.id === id)!
    );
  }, [contextCategory]);

  const closeSearch = useCallback((clearQuery = false) => {
    closedAtRef.current = Date.now();
    setSearchOpen(false);
    if (clearQuery) setQuery('');
    if (inputRef.current && document.activeElement === inputRef.current) {
      inputRef.current.blur();
    }
  }, []);

  // Hide TopNav page title while the page's own heading (h1) is visible in the viewport.
  // Reveal it smoothly once the heading scrolls out of view above the TopNav.
  const [showNavTitle, setShowNavTitle] = useState(false);

  // On Explore, collapse TopNav island to pet capsule while the page search bar is visible;
  // expand it back into a search bar once the inline search bar scrolls out of view.
  useEffect(() => {
    if (typeof window === 'undefined' || !isExploreRoute) {
      setExploreSearchInView(false);
      return;
    }

    let io: IntersectionObserver | null = null;
    let targetEl: Element | null = null;

    const bind = () => {
      const el = document.querySelector('[data-explore-search="true"]');
      if (!el) return;
      if (el === targetEl) return;
      if (io) io.disconnect();
      targetEl = el;

      const check = () => {
        const rect = el.getBoundingClientRect();
        setExploreSearchInView(rect.bottom > 64);
      };
      check();

      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          setExploreSearchInView(entry.isIntersecting || entry.boundingClientRect.bottom > 64);
        },
        { rootMargin: '-64px 0px 0px 0px', threshold: 0 }
      );
      io.observe(el);
    };

    bind();
    const timer = setTimeout(bind, 180);
    const mo = new MutationObserver(() => bind());
    mo.observe(document.body, { childList: true, subtree: true });

    const onScroll = () => {
      if (!targetEl) return;
      setExploreSearchInView(targetEl.getBoundingClientRect().bottom > 64);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      clearTimeout(timer);
      mo.disconnect();
      if (io) io.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [isExploreRoute, pathname]);

  useEffect(() => {
    if (typeof window === 'undefined' || sectionLabel === 'Home') {
      setShowNavTitle(false);
      return;
    }

    if (pathname.startsWith('/social')) {
      const syncSocialTitle = (evt?: Event) => {
        const custom = evt as CustomEvent<{ collapsed?: boolean }> | undefined;
        if (typeof custom?.detail?.collapsed === 'boolean') {
          setShowNavTitle(custom.detail.collapsed);
          return;
        }
        try {
          setShowNavTitle(localStorage.getItem('kagemi_social_sidebar_collapsed') === '1');
        } catch {
          setShowNavTitle(false);
        }
      };
      syncSocialTitle();
      window.addEventListener('kagemi-social-sidebar-changed', syncSocialTitle);
      return () => {
        window.removeEventListener('kagemi-social-sidebar-changed', syncSocialTitle);
      };
    }

    if (pathname.startsWith('/settings')) {
      const syncSettingsTitle = (evt?: Event) => {
        const custom = evt as CustomEvent<{ collapsed?: boolean }> | undefined;
        if (typeof custom?.detail?.collapsed === 'boolean') {
          setShowNavTitle(custom.detail.collapsed);
          return;
        }
        try {
          setShowNavTitle(localStorage.getItem('shadow_settings_sidebar_collapsed') === 'true');
        } catch {
          setShowNavTitle(false);
        }
      };
      syncSettingsTitle();
      window.addEventListener('kagemi-settings-sidebar-changed', syncSettingsTitle);
      return () => {
        window.removeEventListener('kagemi-settings-sidebar-changed', syncSettingsTitle);
      };
    }

    let io: IntersectionObserver | null = null;
    let currentTarget: Element | null = null;

    const findPageHeading = (): Element | null => {
      const headings = Array.from(document.querySelectorAll('main h1, .page-safe-area h1, h1'));
      for (const h of headings) {
        if (h.closest('header.fixed')) continue;
        // Ignore hero slider titles — they are media titles, not page-top headings
        if (h.closest('[aria-label="Featured spotlight"], [data-hero-spotlight="true"]')) continue;
        const rect = h.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return h;
      }
      return null;
    };

    const bindObserver = () => {
      const heading = findPageHeading();
      if (!heading) {
        // Page has no visible h1 on screen — show label in TopNav
        if (io) { io.disconnect(); io = null; currentTarget = null; }
        setShowNavTitle(true);
        return;
      }
      if (heading === currentTarget) return;
      if (io) io.disconnect();
      currentTarget = heading;

      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          // Show TopNav title only when heading has scrolled out of view above the nav bar
          setShowNavTitle(!entry.isIntersecting && entry.boundingClientRect.bottom <= 68);
        },
        {
          rootMargin: '-64px 0px 0px 0px',
          threshold: 0,
        }
      );
      io.observe(heading);
    };

    bindObserver();
    const timer = setTimeout(bindObserver, 220);
    const mo = new MutationObserver(() => bindObserver());
    mo.observe(document.body, { childList: true, subtree: true });

    const onScrollFallback = () => {
      if (!currentTarget) return;
      const rect = currentTarget.getBoundingClientRect();
      setShowNavTitle(rect.bottom <= 68);
    };
    window.addEventListener('scroll', onScrollFallback, { passive: true });

    return () => {
      clearTimeout(timer);
      mo.disconnect();
      if (io) io.disconnect();
      window.removeEventListener('scroll', onScrollFallback);
    };
  }, [pathname, sectionLabel]);

  // Listen to unified navigation loading events from headless NavigationLoader
  useEffect(() => {
    const onNavLoading = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean; label?: string }>)?.detail;
      setNavLoading({
        active: Boolean(detail?.active),
        label: detail?.label || 'Loading',
      });
    };
    window.addEventListener('kagemi-island-loading', onNavLoading);
    return () => window.removeEventListener('kagemi-island-loading', onNavLoading);
  }, []);

  // Frosted iOS backdrop only after scrolling
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 14);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close expanded search on outside pointerdown
  useEffect(() => {
    if (!searchOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (islandRef.current?.contains(target) || dropdownRef.current?.contains(target)) {
        return;
      }
      closeSearch();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [searchOpen, closeSearch]);

  // Keyboard shortcuts: '/' focuses search, Escape collapses immediately (capture phase)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (searchOpen || query)) {
        e.preventDefault();
        closeSearch(true);
      } else if (
        e.key === '/' &&
        !searchOpen &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName) &&
        !(e.target as HTMLElement)?.isContentEditable
      ) {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => inputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [searchOpen, query, closeSearch]);

  // Helper to show & queue messages cleanly in the Dynamic Whisper Island (never drop bursts!)
  const showIslandMessage = useCallback((msg: IslandMessage, durationMs = 5200) => {
    const cleanText = msg.text.trim();
    if (!cleanText) return;

    // Skip if identical message is already visible or waiting in queue
    if (
      activeMsgRef.current &&
      activeMsgRef.current.text === cleanText &&
      activeMsgRef.current.kind === msg.kind
    ) {
      return;
    }
    if (
      msgQueueRef.current.some(
        (q) => q.msg.text === cleanText && q.msg.kind === msg.kind
      )
    ) {
      return;
    }

    const advanceQueue = () => {
      const next = msgQueueRef.current.shift();
      if (!next) {
        activeMsgRef.current = null;
        setIslandMsg(null);
        msgTimerRef.current = null;
        return;
      }
      activeMsgRef.current = next.msg;
      setIslandMsg(next.msg);
      msgTimerRef.current = setTimeout(advanceQueue, next.durationMs);
    };

    // High-priority errors preempt gently; normal bursts queue up to 6 items
    if (activeMsgRef.current && msg.kind !== 'error') {
      if (msgQueueRef.current.length < 6) {
        msgQueueRef.current.push({ msg, durationMs });
      }
      return;
    }

    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    activeMsgRef.current = msg;
    setIslandMsg(msg);
    msgTimerRef.current = setTimeout(advanceQueue, durationMs);
  }, []);

  // Listen to ALL app toasts, whispers, pet messages & pet config changes
  useEffect(() => {
    const handleWhisper = (e: Event) => {
      const detail = (e as CustomEvent<any>)?.detail || {};
      const type = String(detail.type || 'system').toLowerCase();
      const title = String(detail.title || 'Notice');
      const rawMessage = String(detail.message || '');
      const link = detail.link ? String(detail.link) : undefined;

      if (type === 'warning' || type === 'guild_warning') {
        try {
          const audio = new Audio('/sfx/warning.mp3');
          audio.volume = 0.45;
          audio.play().catch(() => {});
        } catch {}
      }

      if (type === 'telepathy' || detail.isTelepathy) {
        showIslandMessage(
          {
            id: detail.id || Date.now(),
            speaker: detail.speaker || detail.character || (title !== 'Notice' ? title : 'Companion'),
            text: rawMessage,
            kind: 'telepathy',
            link,
          },
          8000
        );
        return;
      }

      const pet = getActivePetMeta();
      setActivePet(pet);
      const kind: IslandMessage['kind'] =
        type === 'success'
          ? 'success'
          : type === 'error'
            ? 'error'
            : type === 'warning' || type === 'guild_warning'
              ? 'warning'
              : 'system';

      // Clean, simple text without verbose pet roleplay or pet name
      const cleanText = (rawMessage || title || 'Done').trim();

      showIslandMessage(
        {
          id: detail.id || Date.now(),
          speaker: '',
          text: cleanText,
          kind,
          link,
        },
        detail.duration || 5000
      );
    };

    const handlePetSpeak = (e: Event) => {
      const detail = (e as CustomEvent<any>)?.detail || {};
      const pet = getActivePetMeta();
      setActivePet(pet);
      showIslandMessage(
        {
          id: detail.id || Date.now(),
          speaker: '',
          text: String(detail.text || '').trim(),
          kind: 'pet',
          link: detail.link || (detail.action === 'open_tasks' ? '/profile?tab=vault&sub=tasks' : undefined),
        },
        8000
      );
    };

    const handlePetConfigChange = () => {
      setActivePet(getActivePetMeta());
    };

    window.addEventListener('shadow-whisper', handleWhisper);
    window.addEventListener('shadow_pet_speak', handlePetSpeak);
    window.addEventListener('shadow_mascot_config_changed', handlePetConfigChange);
    window.addEventListener('storage', handlePetConfigChange);

    return () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
      window.removeEventListener('shadow-whisper', handleWhisper);
      window.removeEventListener('shadow_pet_speak', handlePetSpeak);
      window.removeEventListener('shadow_mascot_config_changed', handlePetConfigChange);
      window.removeEventListener('storage', handlePetConfigChange);
    };
  }, [showIslandMessage]);

  // Boop the pet -> instant quote inside the Dynamic Whisper Island
  const handleBoopSpeech = useCallback((text: string) => {
    const pet = getActivePetMeta();
    setActivePet(pet);
    setSearchOpen(false);
    inputRef.current?.blur();
    showIslandMessage(
      {
        id: Date.now(),
        speaker: pet.name,
        text,
        kind: 'pet',
      },
      6500
    );
  }, [showIslandMessage]);

  // Smart context-aware live omnisearch (current section results always appear on top!)
  useEffect(() => {
    const term = query.trim();
    if (!searchOpen || term.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const wantAll = scope === 'all';
        const wantSocial = wantAll || scope === 'social';
        const wantCinema = wantAll || scope === 'movies' || scope === 'drama';
        const wantAnime = wantAll || scope === 'anime';
        const wantManga = wantAll || scope === 'manga';
        const wantShorts = wantAll || scope === 'shorts';

        const [cinemaRes, animeRes, mangaRes, shortsRes, socialRes] = await Promise.allSettled([
          wantCinema ? omni.drama.search(term, 1) : Promise.resolve(null),
          wantAnime ? AnimeService.getSearchSuggestions(term) : Promise.resolve([]),
          wantManga
            ? import('@/lib/manga').then(m => m.mangaService.search({ query: term, limit: 4 }))
            : Promise.resolve(null),
          wantShorts
            ? fetch(`/api/shorts/search?q=${encodeURIComponent(term)}`).then(r => r.json())
            : Promise.resolve(null),
          wantSocial && supabase
            ? (async () => {
                const cleanTerm = term.replace(/^@/, '');
                const [usersRes, clansRes, postsRes] = await Promise.all([
                  supabase
                    .from('profiles')
                    .select('id, username, full_name, avatar_url, level')
                    .or(`username.ilike.%${cleanTerm}%,full_name.ilike.%${cleanTerm}%`)
                    .limit(3),
                  supabase
                    .from('clans')
                    .select('id, name, avatar_url, level')
                    .ilike('name', `%${cleanTerm}%`)
                    .limit(2),
                  supabase
                    .from('social_posts')
                    .select('id, content, images')
                    .ilike('content', `%${cleanTerm}%`)
                    .order('created_at', { ascending: false })
                    .limit(3),
                ]);
                return {
                  users: usersRes.data || [],
                  clans: clansRes.data || [],
                  posts: postsRes.data || [],
                };
              })()
            : Promise.resolve(null),
        ]);

        const cinemaItems: QuickResult[] = [];
        if (cinemaRes.status === 'fulfilled' && cinemaRes.value?.items) {
          for (const it of cinemaRes.value.items.slice(0, 6)) {
            if (scope === 'movies' && !it.isMovie) continue;
            if (scope === 'drama' && it.isMovie) continue;
            cinemaItems.push({
              id: `d-${it.id}`,
              title: it.title,
              subtitle: [it.isMovie ? 'Movie' : (it.type || 'Series'), it.year].filter(Boolean).join(' · '),
              category: 'cinema',
              tag: it.isMovie ? 'Movie' : 'Drama',
              image: it.image,
              href: `/stream/${it.id}${it.isMovie ? '?type=movie' : ''}`,
            });
          }
        }

        const animeItems: QuickResult[] = [];
        if (animeRes.status === 'fulfilled' && Array.isArray(animeRes.value)) {
          for (const it of animeRes.value.slice(0, 5)) {
            const id = it.id || it.slug;
            if (!id) continue;
            animeItems.push({
              id: `a-${id}`,
              title: it.title || it.name || 'Untitled',
              subtitle: ['Anime', it.year || it.type].filter(Boolean).join(' · '),
              category: 'anime',
              tag: 'Anime',
              image: it.image || it.poster,
              href: `/watch/${id}`,
            });
          }
        }

        const mangaItems: QuickResult[] = [];
        if (mangaRes.status === 'fulfilled' && mangaRes.value) {
          const mv = mangaRes.value as any;
          const rawList = Array.isArray(mv?.items)
            ? mv.items
            : Array.isArray(mv?.data)
              ? mv.data
              : Array.isArray(mv?.results)
                ? mv.results
                : Array.isArray(mv)
                  ? mv
                  : [];
          for (const it of rawList.slice(0, 5)) {
            const id = it.id || it.slug;
            if (!id) continue;
            mangaItems.push({
              id: `m-${id}`,
              title: it.title || it.name || 'Untitled',
              subtitle: [it.type || 'Manga', it.year].filter(Boolean).join(' · '),
              category: 'manga',
              tag: 'Manga',
              image: it.cover || it.image || it.poster,
              href: `/manga/${id}`,
            });
          }
        }

        const shortsItems: QuickResult[] = [];
        if (shortsRes.status === 'fulfilled' && Array.isArray(shortsRes.value?.items)) {
          for (const it of shortsRes.value.items.slice(0, 5)) {
            if (!it?.id) continue;
            shortsItems.push({
              id: `s-${it.id}`,
              title: it.title || 'Untitled',
              subtitle: it.totalEpisodes ? `Shorts · ${it.totalEpisodes} EPS` : 'Shorts',
              category: 'shorts',
              tag: 'Shorts',
              image: it.cover || it.banner,
              href: `/shorts/watch?id=${encodeURIComponent(it.id)}`,
            });
          }
        }

        const socialItems: QuickResult[] = [];
        if (socialRes.status === 'fulfilled' && socialRes.value) {
          for (const u of socialRes.value.users || []) {
            socialItems.push({
              id: `su-${u.id}`,
              title: u.full_name || u.username || 'Member',
              subtitle: `Member · Lv. ${u.level || 1}`,
              category: 'social',
              tag: 'People',
              image: u.avatar_url || undefined,
              href: `/profile/${u.username}`,
            });
          }
          for (const c of socialRes.value.clans || []) {
            socialItems.push({
              id: `sc-${c.id}`,
              title: c.name,
              subtitle: `Clan · Lv. ${c.level || 1}`,
              category: 'social',
              tag: 'Clan',
              image: c.avatar_url || undefined,
              href: `/social?tab=clans&clan=${encodeURIComponent(c.name)}`,
            });
          }
          for (const p of socialRes.value.posts || []) {
            const snippet = String(p.content || '')
              .replace(/<!--.*?-->/g, '')
              .trim()
              .slice(0, 72);
            if (!snippet) continue;
            socialItems.push({
              id: `sp-${p.id}`,
              title: snippet,
              subtitle: 'OtakuVerse post',
              category: 'social',
              tag: 'Post',
              image: Array.isArray(p.images) ? p.images[0] : undefined,
              href: `/social?post=${p.id}`,
            });
          }
        }

        let ordered: QuickResult[] = [];
        if (wantAll) {
          const buckets: Record<ContextCategory, QuickResult[]> = {
            social: socialItems.slice(0, 5),
            cinema: cinemaItems.slice(0, 4),
            anime: animeItems.slice(0, 4),
            manga: mangaItems.slice(0, 4),
            shorts: shortsItems.slice(0, 4),
          };
          const order: Record<ContextCategory, ContextCategory[]> = {
            social: ['social', 'anime', 'manga', 'cinema', 'shorts'],
            cinema: ['cinema', 'anime', 'manga', 'shorts', 'social'],
            anime: ['anime', 'manga', 'cinema', 'shorts', 'social'],
            manga: ['manga', 'anime', 'cinema', 'shorts', 'social'],
            shorts: ['shorts', 'cinema', 'anime', 'manga', 'social'],
          };
          for (const cat of order[contextCategory]) {
            ordered.push(...buckets[cat]);
          }
          ordered = ordered.slice(0, 7);
        } else {
          ordered = [...socialItems, ...cinemaItems, ...animeItems, ...mangaItems, ...shortsItems].slice(0, 6);
        }

        if (!cancelled) setResults(ordered);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, scope, searchOpen, contextCategory]);

  const handleSubmitSearch = useCallback((e?: React.FormEvent) => {
    e?.preventDefault();
    const term = query.trim();
    if (!term) return;
    playGummyTap();
    closeSearch(false);
    if (scope === 'social' || (scope === 'all' && contextCategory === 'social')) {
      router.push(`/social?q=${encodeURIComponent(term)}`);
      return;
    }
    const params = new URLSearchParams({ keyword: term });
    const targetLib = scope !== 'all' ? scope : (contextCategory === 'cinema' ? 'drama' : contextCategory);
    if (targetLib !== 'anime') params.set('library', targetLib);
    router.push(`/explore/search?${params.toString()}`);
  }, [query, scope, contextCategory, router, closeSearch]);

  const handleSignOut = () => {
    const role = profile?.role;
    const voiceKey: 'BYE_MASTER' | 'BYE_ADVENTURER' =
      role === 'admin' || role === 'moderator' ? 'BYE_MASTER' : 'BYE_ADVENTURER';
    playVoice(voiceKey, undefined, getVoiceSettings());
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('shadow_just_signed_out', 'true');
      sessionStorage.setItem('shadow_welcome_shown', 'true');
      sessionStorage.setItem('shadow_suppress_welcome', 'true');
    }
    restoreTravellerVoice();
    signOut().catch(() => {});
  };

  const displayFont = { fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' };
  const bodyFont = { fontFamily: 'var(--font-m3-body), var(--font-poppins), ui-rounded, sans-serif' };

  const kindColor =
    islandMsg?.kind === 'success'
      ? isLight ? 'text-teal-700' : 'text-teal-200'
      : islandMsg?.kind === 'error'
        ? isLight ? 'text-rose-700' : 'text-rose-200'
        : islandMsg?.kind === 'warning'
          ? isLight ? 'text-amber-700' : 'text-amber-200'
          : isLight ? 'text-zinc-900' : 'text-zinc-100';

  const islandBgStyle =
    islandMsg && showingMessage
      ? islandMsg.kind === 'success'
        ? isLight ? 'rgba(209, 250, 229, 0.78)' : 'rgba(10, 32, 23, 0.72)'
        : islandMsg.kind === 'error'
          ? isLight ? 'rgba(255, 228, 230, 0.78)' : 'rgba(38, 14, 18, 0.72)'
          : islandMsg.kind === 'warning'
            ? isLight ? 'rgba(254, 243, 199, 0.78)' : 'rgba(36, 26, 10, 0.72)'
            : isLight
              ? 'rgba(244, 244, 245, 0.76)'
              : 'rgba(24, 24, 30, 0.72)'
      : isLight
        ? isExpanded ? 'rgba(255, 255, 255, 0.72)' : 'rgba(0, 0, 0, 0.06)'
        : isExpanded
          ? 'rgba(28, 28, 34, 0.68)'
          : 'rgba(255, 255, 255, 0.09)';

  return (
    <>
    <header
      className={cn(
        'fixed top-0 inset-x-0 z-[100000] h-16 w-full px-3 sm:px-5 flex items-center justify-between sm:gap-4',
        isExpanded ? 'max-sm:gap-0' : 'max-sm:gap-2.5',
        !prefersReduced && 'max-sm:transition-[gap] max-sm:duration-[360ms] max-sm:ease-[cubic-bezier(0.32,0.72,0,1)]'
      )}
    >
      {/* ── Left: Mint-Morphing ShadowLogo + Rounded Puffed Brand ──────────── */}
      <Link
        href="/home"
        onClick={() => playGummyTap()}
        tabIndex={isExpanded ? -1 : undefined}
        className={cn(
          'flex items-center gap-2.5 sm:gap-3 shrink-0 select-none outline-none active:scale-[0.96] will-change-[transform,opacity,max-width]',
          !prefersReduced && 'transition-all duration-[360ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
          isExpanded
            ? 'max-sm:max-w-0 max-sm:opacity-0 max-sm:scale-90 max-sm:-translate-x-2 max-sm:overflow-hidden max-sm:pointer-events-none'
            : 'max-sm:max-w-[160px] max-sm:opacity-100 max-sm:scale-100 max-sm:translate-x-0'
        )}
      >
        <ShadowLogo size="w-9 h-9" bridgeToTitle />
        <div className="flex items-baseline gap-2 min-w-0">
          <span
            id="kagemi-brand-wordmark"
            style={displayFont}
            className={cn(
              'relative z-10 text-[21px] sm:text-[22px] font-semibold tracking-tight leading-none will-change-[filter,transform]',
              isLight ? 'text-[#09090b]' : 'text-white'
            )}
          >
            Kagemi
          </span>
          <AnimatePresence initial={false}>
            {sectionLabel !== 'Home' && showNavTitle && (
              <motion.span
                key={sectionLabel}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.28, ease: 'easeInOut' }}
                style={bodyFont}
                className={cn(
                  'hidden md:inline text-[14px] font-semibold leading-none tracking-tight whitespace-nowrap',
                  isLight ? 'text-zinc-500' : 'text-zinc-400'
                )}
              >
                {sectionLabel}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </Link>

      {/* ── Center: True Viewport-Centered Dynamic Whisper Island + Search Bar ── */}
      <div
        ref={islandRef}
        className={cn(
          'relative flex-1 flex items-center justify-center min-w-0',
          'sm:absolute sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:h-11 sm:z-[100001] sm:flex-none sm:pointer-events-none',
          'sm:w-[calc(100vw-300px)] md:w-[calc(100vw-460px)] xl:w-[calc(100vw-480px)]'
        )}
        style={{
          maxWidth: miniPetCapsule
            ? '120px'
            : showingNavLoading
              ? '260px'
              : isExpanded
                ? '560px'
                : showingMessage
                  ? '520px'
                  : '280px',
          transition: prefersReduced
            ? 'none'
            : 'max-width 380ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
      >
        <div
          onClick={() => {
            if (miniPetCapsule) {
              setSearchOpen(true);
              setTimeout(() => inputRef.current?.focus(), 40);
            }
          }}
          className={cn(
            'pointer-events-auto relative flex items-center h-11 rounded-full overflow-hidden w-full',
            miniPetCapsule
              ? 'px-3 justify-center cursor-pointer shadow-[0_10px_28px_-10px_rgba(0,0,0,0.72)]'
              : showingNavLoading
                ? 'gap-2 pl-1.5 pr-4 shadow-[0_14px_38px_-10px_rgba(0,0,0,0.8)]'
                : showingMessage
                  ? 'gap-1.5 sm:gap-2 pl-1.5 pr-2.5 sm:pr-3.5 shadow-[0_14px_38px_-10px_rgba(0,0,0,0.8)]'
                  : isExpanded
                    ? 'gap-1.5 sm:gap-2 pl-1.5 pr-2.5 sm:pr-3.5 shadow-[0_16px_42px_-12px_rgba(0,0,0,0.85)]'
                    : 'gap-1.5 sm:gap-2 pl-1.5 pr-2.5 sm:pr-3.5'
          )}
          style={{
            backgroundColor: islandBgStyle,
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            transition: prefersReduced
              ? 'none'
              : 'background-color 280ms cubic-bezier(0.32, 0.72, 0, 1), box-shadow 320ms cubic-bezier(0.32, 0.72, 0, 1), padding 320ms cubic-bezier(0.32, 0.72, 0, 1)',
          }}
        >
          {/* Embedded Interactive Pet Mascot (fixed square prevents stretch during horizontal island morph) */}
          <div
            onClick={(e) => {
              if (miniPetCapsule) e.stopPropagation();
            }}
            className="shrink-0 flex items-center justify-center w-8 h-8"
          >
            <MascotPerch
              embedded
              noMessages
              className="shrink-0"
              onBoopSpeech={handleBoopSpeech}
            />
          </div>

          {/* Dynamic Island Mode 0: Unified Route Transition Loader */}
          {showingNavLoading ? (
            <div
              role="status"
              aria-live="polite"
              className="flex-1 min-w-0 flex items-center gap-2 pr-1 overflow-hidden"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0 animate-spin"
                style={{ animationDuration: '0.85s' }}
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  fill="none"
                  stroke={isLight ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.16)'}
                  strokeWidth="2.5"
                />
                <path
                  d="M12 3 A9 9 0 0 1 21 12"
                  fill="none"
                  stroke="#14b8a6"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
              <span
                style={displayFont}
                className={cn(
                  'text-[13.5px] font-medium tracking-tight truncate',
                  isLight ? 'text-zinc-900' : 'text-zinc-100'
                )}
              >
                {navLoading.label}
              </span>
            </div>
          ) : showingMessage && islandMsg ? (
            <div className="flex-1 min-w-0 flex items-center gap-2 overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.div
                  key={islandMsg.id}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: 12 }}
                  animate={prefersReduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -12 }}
                  transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                  onClick={() => {
                    if (islandMsg.link) {
                      playGummyTap();
                      router.push(islandMsg.link);
                      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
                      activeMsgRef.current = null;
                      setIslandMsg(null);
                    }
                  }}
                  className={cn(
                    'flex-1 min-w-0 flex items-center overflow-hidden',
                    islandMsg.link && 'cursor-pointer'
                  )}
                >
                  <span
                    style={displayFont}
                    className={cn(
                      'text-[13.5px] font-medium tracking-tight truncate',
                      kindColor
                    )}
                    title={islandMsg.text}
                  >
                    {islandMsg.text}
                  </span>
                </motion.div>
              </AnimatePresence>

              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
                  const next = msgQueueRef.current.shift();
                  if (next) {
                    activeMsgRef.current = next.msg;
                    setIslandMsg(next.msg);
                    msgTimerRef.current = setTimeout(() => {
                      activeMsgRef.current = null;
                      setIslandMsg(null);
                    }, next.durationMs);
                  } else {
                    activeMsgRef.current = null;
                    setIslandMsg(null);
                  }
                }}
                aria-label="Dismiss notification"
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-zinc-400 hover:text-white hover:bg-white/[0.12] transition-colors"
              >
                <KagemiIcon name="close" size={14} strokeWidth={2.8} />
              </button>
            </div>
          ) : miniPetCapsule ? null : (
            /* Dynamic Island Mode B: Clean Expanding Search Input (No ⌘K, No Menu/Filter Icons) */
            <form
              onSubmit={handleSubmitSearch}
              className="flex-1 min-w-0 flex items-center gap-2 h-full"
            >
              <input
                ref={inputRef}
                type="text"
                value={query}
                onFocus={() => {
                  if (Date.now() - closedAtRef.current < 260) return;
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    closeSearch(true);
                  }
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (!searchOpen) setSearchOpen(true);
                }}
                placeholder="Search..."
                style={bodyFont}
                className={cn(
                  'flex-1 min-w-0 bg-transparent border-0 outline-none text-[14px] font-semibold h-full',
                  isLight
                    ? 'text-[#09090b] placeholder:text-zinc-500'
                    : 'text-white placeholder:text-zinc-400'
                )}
                autoComplete="off"
                spellCheck={false}
              />

              {isExpanded && (
                <Link
                  href="/ai/imagesearch"
                  onClick={() => {
                    playGummyTap();
                    closeSearch();
                  }}
                  aria-label="Search by image"
                  title="Search by image"
                  className={cn(
                    'w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors',
                    isLight
                      ? 'text-zinc-600 hover:text-[#09090b] hover:bg-black/[0.08]'
                      : 'text-zinc-300 hover:text-[#f3e6cc] hover:bg-white/[0.12]'
                  )}
                >
                  <KagemiIcon name="camera" size={17} strokeWidth={2.2} />
                </Link>
              )}

              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="w-6 h-6 rounded-full flex items-center justify-center bg-white/[0.12] hover:bg-white/[0.2] text-zinc-200 transition-colors shrink-0"
                >
                  <KagemiIcon name="close" size={14} strokeWidth={2.8} />
                </button>
              ) : isExpanded ? (
                <button
                  type="button"
                  onClick={() => closeSearch(true)}
                  aria-label="Close search"
                  className="w-6 h-6 rounded-full flex items-center justify-center bg-white/[0.1] hover:bg-white/[0.2] text-zinc-300 shrink-0 transition-colors"
                >
                  <KagemiIcon name="close" size={14} strokeWidth={2.8} />
                </button>
              ) : (
                <KagemiIcon
                  name="search"
                  size={17}
                  strokeWidth={2.3}
                  className={cn(
                    'shrink-0 pointer-events-none',
                    isLight ? 'text-zinc-500' : 'text-zinc-400'
                  )}
                />
              )}
            </form>
          )}
        </div>
      </div>

      {/* ── Right: Minimal Soft Tonal Actions (Bell · Alpha · Profile) ──────── */}
      <div
        className={cn(
          'flex items-center gap-1 sm:gap-2 shrink-0 will-change-[transform,opacity,max-width]',
          !prefersReduced && 'max-sm:transition-all max-sm:duration-[360ms] max-sm:ease-[cubic-bezier(0.32,0.72,0,1)]',
          isExpanded
            ? 'max-sm:max-w-0 max-sm:opacity-0 max-sm:scale-90 max-sm:translate-x-2 max-sm:overflow-hidden max-sm:pointer-events-none'
            : 'max-sm:max-w-[160px] max-sm:opacity-100 max-sm:scale-100 max-sm:translate-x-0'
        )}
      >
        <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0">
          <Notifications unboxed bellSize={19} />
        </div>

        <button
          type="button"
          onClick={() => {
            playGummyTap();
            window.dispatchEvent(new CustomEvent('shadow-toggle-alpha'));
          }}
          aria-label="Open Alpha AI"
          title="Alpha AI"
          className={cn(
            'w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-[0.92] outline-none shrink-0',
            isLight
              ? 'bg-black/[0.06] hover:bg-black/[0.12] text-[#09090b]'
              : 'bg-white/[0.09] hover:bg-white/[0.16] text-white'
          )}
        >
          <div className="w-8 h-8 rounded-full overflow-hidden relative flex items-center justify-center bg-[#27272e]">
            <span style={displayFont} className="text-[14px] font-semibold text-white select-none">
              α
            </span>
            <img
              src="/images/alpha/alpha-av.png"
              alt="Alpha"
              className="w-full h-full object-cover absolute inset-0"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          </div>
        </button>

        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              onClick={() => playGummyTap()}
              aria-label="Account Menu"
              className="w-10 h-10 rounded-full flex items-center justify-center active:scale-[0.92] transition-transform outline-none shrink-0 p-0"
            >
              <div className="w-9 h-9 rounded-full overflow-visible flex items-center justify-center">
                <ProfileAvatar
                  profile={activeProfile}
                  travellerAvatar={!isAuthenticated ? travellerProfile.avatar : undefined}
                  className="w-full h-full"
                  showLevel={false}
                  animate="always"
                />
              </div>
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="end"
            sideOffset={12}
            className="w-[216px] rounded-[26px] border-0 bg-[#111115]/92 p-2 text-white shadow-[0_24px_72px_rgba(0,0,0,0.88)] z-[100005]"
            style={{
              ...displayFont,
              backdropFilter: 'blur(28px) saturate(1.4)',
              WebkitBackdropFilter: 'blur(28px) saturate(1.4)',
            }}
          >
            {/* Clickable Identity Header */}
            <DropdownMenuItem asChild>
              <Link
                href="/profile"
                className="flex items-center gap-2.5 rounded-[18px] px-2.5 py-2 transition-colors hover:bg-white/[0.06] focus:bg-white/[0.06] cursor-pointer outline-none"
              >
                <div className="shrink-0 overflow-visible">
                  <ProfileAvatar profile={activeProfile} className="h-10 w-10 rounded-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <span
                    style={displayFont}
                    className="block truncate text-[16.5px] font-semibold leading-tight text-white"
                  >
                    {getDisplayName(activeProfile, 'Traveller')}
                  </span>
                  {isAuthenticated ? (
                    <UserTitleBadge user={activeProfile} variant="bracket" className="mt-0.5 text-[11.5px]" />
                  ) : (
                    <span className="mt-0.5 block truncate text-[12px] font-medium leading-tight text-white/48">
                      Guest account
                    </span>
                  )}
                </div>
                <KagemiIcon name="chevron-right" size={16} className="shrink-0 text-white/35" />
              </Link>
            </DropdownMenuItem>

            <DropdownMenuSeparator className="mx-2 my-1 bg-white/[0.06]" />

            {/* Clean Navigation Group */}
            <div className="space-y-0.5">
              <DropdownMenuItem asChild>
                <Link
                  href="/profile"
                  style={displayFont}
                  className="flex items-center gap-3 rounded-[16px] px-3 py-2 text-white/90 transition-colors hover:bg-white/[0.08] hover:text-white focus:bg-white/[0.08] focus:text-white cursor-pointer outline-none"
                >
                  <KagemiIcon name="user" size={20} active className="text-white/75" />
                  <span style={{ ...displayFont, fontSize: '15px' }} className="font-semibold leading-none">Profile</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  href="/library"
                  style={displayFont}
                  className="flex items-center gap-3 rounded-[16px] px-3 py-2 text-white/90 transition-colors hover:bg-white/[0.08] hover:text-white focus:bg-white/[0.08] focus:text-white cursor-pointer outline-none"
                >
                  <KagemiIcon name="bookmark" size={20} active className="text-white/75" />
                  <span style={{ ...displayFont, fontSize: '15px' }} className="font-semibold leading-none">Library</span>
                </Link>
              </DropdownMenuItem>
              {isAuthenticated && (
                <DropdownMenuItem asChild>
                  <Link
                    href="/avatar"
                    style={displayFont}
                    className="flex items-center gap-3 rounded-[16px] px-3 py-2 text-white/90 transition-colors hover:bg-white/[0.08] hover:text-white focus:bg-white/[0.08] focus:text-white cursor-pointer outline-none"
                  >
                    <KagemiIcon name="pet" size={20} active className="text-white/75" />
                    <span style={{ ...displayFont, fontSize: '15px' }} className="font-semibold leading-none">Avatar</span>
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <Link
                  href="/settings"
                  style={displayFont}
                  className="flex items-center gap-3 rounded-[16px] px-3 py-2 text-white/90 transition-colors hover:bg-white/[0.08] hover:text-white focus:bg-white/[0.08] focus:text-white cursor-pointer outline-none"
                >
                  <KagemiIcon name="settings" size={20} className="text-white/75" />
                  <span style={{ ...displayFont, fontSize: '15px' }} className="font-semibold leading-none">Settings</span>
                </Link>
              </DropdownMenuItem>
              {(profile?.role === 'admin' || profile?.role === 'moderator') && (
                <DropdownMenuItem asChild>
                  <Link
                    href="/master"
                    style={displayFont}
                    className="flex items-center gap-3 rounded-[16px] px-3 py-2 text-[#f3e6cc] transition-colors hover:bg-[#f3e6cc]/10 focus:bg-[#f3e6cc]/10 cursor-pointer outline-none"
                  >
                    <KagemiIcon name="shield" size={20} active className="text-[#f3e6cc]" />
                    <span style={{ ...displayFont, fontSize: '15px' }} className="font-semibold leading-none">Admin Panel</span>
                  </Link>
                </DropdownMenuItem>
              )}
            </div>

            <DropdownMenuSeparator className="mx-2 my-1.5 bg-white/[0.06]" />

            {isAuthenticated ? (
              <DropdownMenuItem
                onClick={(e) => {
                  e.preventDefault();
                  handleSignOut();
                }}
                style={displayFont}
                className="flex items-center gap-3 rounded-[16px] px-3 py-2 text-rose-400 transition-colors hover:bg-rose-500/12 hover:text-rose-300 focus:bg-rose-500/12 cursor-pointer outline-none"
              >
                <KagemiIcon name="log-out" size={20} active />
                <span style={{ ...displayFont, fontSize: '15px' }} className="font-semibold leading-none">Sign out</span>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                onClick={(e) => {
                  e.preventDefault();
                  window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
                }}
                style={displayFont}
                className="flex items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-[#09090b] transition-colors hover:bg-white/90 focus:bg-white/90 focus:text-[#09090b] data-[highlighted]:bg-white/90 data-[highlighted]:text-[#09090b] cursor-pointer outline-none"
              >
                <KagemiIcon name="log-in" size={19} active />
                <span style={{ ...displayFont, fontSize: '15.5px' }} className="font-semibold leading-none">Sign in</span>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>

    {/* Full-Page Blur Backdrop (portaled below BOTH Top Nav 100000 & Bottom Nav 99999) */}
    {typeof document !== 'undefined' && createPortal(
      <AnimatePresence>
        {searchOpen && (
          <motion.button
            key="search-blur-backdrop"
            type="button"
            aria-label="Close search"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
            onClick={() => closeSearch(false)}
            className="fixed inset-0 cursor-default border-0 p-0 w-full h-full"
            style={{
              zIndex: 99990,
              backgroundColor: isLight ? 'rgba(244, 244, 245, 0.42)' : 'rgba(6, 6, 9, 0.42)',
              backdropFilter: 'blur(20px) saturate(1.25)',
              WebkitBackdropFilter: 'blur(20px) saturate(1.25)',
            }}
          />
        )}
      </AnimatePresence>,
      document.body
    )}

    {/* Frosted Adaptive Search Suggestions Sheet */}
    <AnimatePresence>
      {searchOpen && (
        <motion.div
          key="search-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
          className="fixed top-[72px] inset-x-0 z-[100001] flex justify-center px-3 pointer-events-none"
          style={{ left: 0, right: 0 }}
        >
            <motion.div
              ref={dropdownRef}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.97 }}
              animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
              className="pointer-events-auto w-full sm:w-[min(340px,calc(100vw-300px))] md:w-[min(520px,calc(100vw-460px))] xl:w-[min(560px,calc(100vw-480px))] rounded-[28px] p-3.5 shadow-[0_28px_80px_rgba(0,0,0,0.55)]"
              style={{
                backgroundColor: isLight ? 'rgba(255, 255, 255, 0.62)' : 'rgba(24, 24, 30, 0.56)',
                backdropFilter: 'blur(34px) saturate(1.55)',
                WebkitBackdropFilter: 'blur(34px) saturate(1.55)',
              }}
            >
              {/* Centered Borderless Scope Pills + Warm Cream Explore Action */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 pb-1">
                {orderedScopes.map(s => {
                  const active = scope === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        playGummyTap();
                        setScope(s.id);
                      }}
                      style={displayFont}
                      className={cn(
                        'h-8 px-3.5 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ios-tap',
                        active
                          ? isLight ? 'bg-[#09090b] text-white' : 'bg-white text-[#09090b]'
                          : isLight
                            ? 'bg-black/[0.06] text-zinc-700 hover:bg-black/[0.12]'
                            : 'bg-white/[0.1] text-zinc-200 hover:bg-white/[0.18]'
                      )}
                    >
                      {s.label}
                    </button>
                  );
                })}
                <Link
                  href="/explore"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    playGummyTap();
                    closeSearch(false);
                  }}
                  style={displayFont}
                  className={cn(
                    'h-8 px-3.5 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center ios-tap',
                    isLight
                      ? 'bg-[#e8d5b5] text-[#1c1813] hover:bg-[#dec7a2]'
                      : 'bg-[#f3e6cc] text-[#161412] hover:bg-[#faf3e5]'
                  )}
                >
                  Explore
                </Link>
              </div>

              {/* Instant Live Results */}
              {query.trim().length >= 2 ? (
                <div className="mt-2.5 pt-2 space-y-1">
                  {searching && results.length === 0 ? (
                    <p style={displayFont} className="text-[13.5px] text-zinc-300/80 py-5 text-center font-medium">
                      Searching…
                    </p>
                  ) : results.length > 0 ? (
                    results.map(item => (
                      <Link
                        key={item.id}
                        href={item.href}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          playGummyTap();
                          closeSearch(true);
                        }}
                        className={cn(
                          'flex items-center gap-3 p-2 rounded-[20px] transition-colors group',
                          isLight ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.1]'
                        )}
                      >
                        <div className="w-10 h-14 rounded-[12px] overflow-hidden bg-white/[0.08] shrink-0">
                          {item.image && (
                            <img src={item.image} alt="" className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div style={displayFont} className={cn('text-[15px] font-semibold truncate leading-tight', isLight ? 'text-[#09090b]' : 'text-white')}>
                            {item.title}
                          </div>
                          {item.subtitle && (
                            <div style={bodyFont} className={cn('text-[12.5px] font-medium truncate mt-0.5', isLight ? 'text-zinc-600' : 'text-zinc-300/80')}>
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                        {scope === 'all' && item.category === contextCategory && (
                          <span
                            style={displayFont}
                            className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/[0.1] text-zinc-200 shrink-0"
                          >
                            {item.tag}
                          </span>
                        )}
                        <KagemiIcon name="arrow-up-right" size={17} className="text-zinc-400 group-hover:text-white shrink-0 mr-1 transition-colors" />
                      </Link>
                    ))
                  ) : (
                    <p style={displayFont} className="text-[13.5px] text-zinc-300/80 py-4 text-center font-medium">
                      No matches yet
                    </p>
                  )}

                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSubmitSearch()}
                    style={displayFont}
                    className={cn(
                      'mt-2 w-full h-10 rounded-full text-[13.5px] font-medium transition-colors',
                      isLight
                        ? 'bg-black/[0.07] hover:bg-black/[0.12] text-[#09090b]'
                        : 'bg-white/[0.12] hover:bg-white/[0.2] text-white'
                    )}
                  >
                    See all for “{query.trim()}”
                  </button>
                </div>
              ) : (
                <p
                  style={bodyFont}
                  className={cn(
                    'text-[13px] font-medium py-4 px-2 text-center',
                    isLight ? 'text-zinc-600' : 'text-zinc-300/75'
                  )}
                >
                  Search movies, dramas, anime or manga
                </p>
              )}
            </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </>
  );
}

export default function TopNav() {
  return <TopNavContent />;
}
