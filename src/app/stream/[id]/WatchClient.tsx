'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  omni,
  type DramaDetail,
  type DramaServer,
  type DramaStream,
  type DramaCard,
} from '@/lib/omni';
import { useUserData } from '@/context/UserDataContext';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/hooks/useSettings';
import { supabase } from '@/lib/supabase';
import { playTapSound } from '@/lib/audioManager';
import { toast } from '@/lib/toast';
import { cn, getSafeImageUrl } from '@/lib/utils';
import {
  extractMonetSeed,
  buildMonetPalette,
  MonetPalette,
  fallbackSeedFromString,
} from '@/lib/monetTheme';
import OmniPlayer, { OmniPlayerRef } from '@/components/Player/OmniPlayer';
import { KagemiPlayerLoader } from '@/components/Player/AscendingOmniPlayerLoader';
import CastDetailModal, { CastModalData } from '@/components/Watch/CastDetailModal';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import KagemiRatingWidget from '@/components/UIx/KagemiRatingWidget';
import AdsterraNativeBanner from '@/components/Ads/AdsterraNativeBanner';
import ShadowComments from '@/components/Comments/NholmCommentEngine';
import Footer from '@/components/Anime/Footer';

const CHUNK_SIZE = 50;

function readPlayedMap(slug: string): Record<string, number> {
  if (typeof window === 'undefined' || !slug) return {};
  try {
    const raw = localStorage.getItem(`kagemi_stream_progress_${slug}`);
    if (raw) return JSON.parse(raw) || {};
  } catch {}
  return {};
}

function writePlayedMap(slug: string, map: Record<string, number>) {
  if (typeof window === 'undefined' || !slug) return;
  try {
    localStorage.setItem(`kagemi_stream_progress_${slug}`, JSON.stringify(map));
  } catch {}
}

function cleanServerName(raw?: string, idx = 0): string {
  const s = (raw || `Server ${idx + 1}`)
    .replace(/^Hindi\s+Drama\s+HD/i, 'Hindi HD')
    .replace(/^MoviesBazar\s+/i, 'Mirror ')
    .replace(/\s*\((?:iframe|embed|hls|hindi|dub|sub|multi[^)]*)\)\s*/gi, '')
    .replace(/\s+Direct\b/gi, '')
    .trim();
  return s || `Server ${idx + 1}`;
}

export default function FlixverseWatchClient() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const {
    watchlist,
    saveWatchProgress,
    addToLibrary,
    updateLibraryStatus,
    removeFromLibrary,
  } = useUserData();
  const { settings, updateSetting } = useSettings();

  const slug = decodeURIComponent(String(params?.id || ''));
  const urlType = searchParams?.get('type') || '';
  const urlEp = searchParams?.get('ep') || '';
  const urlSeason = Number(searchParams?.get('season') || 1) || 1;

  const [drama, setDrama] = useState<DramaDetail | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [activeSeason, setActiveSeason] = useState<number>(urlSeason);
  const [currentEpId, setCurrentEpId] = useState<string>('');
  const [audioMode, setAudioMode] = useState<'og' | 'multi'>('og');
  const [stream, setStream] = useState<DramaStream | null>(null);
  const [streamLoading, setStreamLoading] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [activeServerUrl, setActiveServerUrl] = useState<string>('');
  const [serverPings, setServerPings] = useState<Record<string, number | 'checking' | 'error'>>({});
  const [showServerMenu, setShowServerMenu] = useState(false);
  const [showSeasonMenu, setShowSeasonMenu] = useState(false);
  const [showListMenu, setShowListMenu] = useState(false);
  const [epView, setEpView] = useState<'grid' | 'list'>('grid');
  const [epSearch, setEpSearch] = useState('');
  const [epChunk, setEpChunk] = useState(0);
  const [episodeProgress, setEpisodeProgress] = useState<Record<string, number>>({});
  const [relatedExtra, setRelatedExtra] = useState<DramaCard[]>([]);
  const [selectedCast, setSelectedCast] = useState<CastModalData | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [creatingParty, setCreatingParty] = useState(false);
  const [showTrailerModal, setShowTrailerModal] = useState(false);

  const [monet, setMonet] = useState<MonetPalette>(() =>
    buildMonetPalette(fallbackSeedFromString(slug || 'kagemi'))
  );

  const playerRef = useRef<OmniPlayerRef>(null);
  const serverMenuRef = useRef<HTMLDivElement>(null);
  const seasonMenuRef = useRef<HTMLDivElement>(null);
  const listMenuRef = useRef<HTMLDivElement>(null);
  const lastPlaybackRef = useRef<{ seconds: number; duration: number }>({ seconds: 0, duration: 0 });
  const failedServersRef = useRef<Set<string>>(new Set());
  const userSelectedServerRef = useRef(false);

  const palette = monet;
  const isMovie = Boolean(
    urlType.toLowerCase() === 'movie' ||
      drama?.isMovie ||
      (drama?.type || '').toLowerCase() === 'movie'
  );

  // Close menus on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (serverMenuRef.current && !serverMenuRef.current.contains(target)) {
        setShowServerMenu(false);
      }
      if (seasonMenuRef.current && !seasonMenuRef.current.contains(target)) {
        setShowSeasonMenu(false);
      }
      if (listMenuRef.current && !listMenuRef.current.contains(target)) {
        setShowListMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowServerMenu(false);
        setShowSeasonMenu(false);
        setShowListMenu(false);
        setShowTrailerModal(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // Load saved episode progress map
  useEffect(() => {
    if (!slug) return;
    setEpisodeProgress(readPlayedMap(slug));
  }, [slug]);

  // Fetch unified FlixVerse details (movie / series / drama)
  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoadingInfo(true);
    setStreamError(null);

    (async () => {
      try {
        const data = await omni.drama.getDetail(slug, urlType || undefined, activeSeason);
        if (!active) return;

        if (data) {
          setDrama(data);
          const eps = data.episodes || [];
          if (eps.length > 0) {
            let target = eps[0].id;
            if (urlEp) {
              const pStr = String(urlEp).trim();
              const pNum = Number(pStr);
              const found = eps.find(
                (e) =>
                  String(e.id) === pStr ||
                  String(e.number) === pStr ||
                  (!isNaN(pNum) && Number(e.number) === pNum)
              );
              if (found) target = found.id;
            }
            setCurrentEpId(target);
          } else {
            setCurrentEpId(`${data.id}::1`);
          }

          // Backfill recommendations if missing
          if (!data.recommendations || data.recommendations.length < 8) {
            try {
              const extraRes = data.country
                ? await omni.drama.getByCountry(data.country, 1)
                : data.genres?.[0]
                  ? await omni.drama.getByGenre(data.genres[0], 1)
                  : await omni.drama.getHome();
              const rawItems: DramaCard[] =
                (extraRes as any)?.items ||
                (extraRes as any)?.sections?.[0]?.items ||
                [];
              if (active && rawItems.length > 0) {
                setRelatedExtra(rawItems.filter((it) => String(it.id) !== String(data.id)));
              }
            } catch {}
          }
        }
      } catch {
        if (active) setStreamError('Could not load title details.');
      } finally {
        if (active) setLoadingInfo(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [slug, urlType, activeSeason]);

  // Extract Monet palette from poster/backdrop
  useEffect(() => {
    if (!drama) return;
    let active = true;
    const fallback = buildMonetPalette(fallbackSeedFromString(drama.title || drama.id || slug));
    setMonet(fallback);
    const img = drama.poster || drama.image || drama.banner || drama.backdrop;
    if (img && !String(img).includes('no-poster')) {
      extractMonetSeed(img, String(drama.id || slug), drama.title || '')
        .then((seed) => {
          if (active) setMonet(buildMonetPalette(seed));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [drama, slug]);

  const episodes = drama?.episodes || [];
  const currentEp = useMemo(() => {
    if (!episodes.length) return null;
    return episodes.find((e) => e.id === currentEpId) || episodes[0];
  }, [episodes, currentEpId]);

  const currentEpIdx = useMemo(() => {
    if (!currentEp) return -1;
    return episodes.findIndex((e) => e.id === currentEp.id);
  }, [episodes, currentEp]);

  const prevEp = currentEpIdx > 0 ? episodes[currentEpIdx - 1] : null;
  const nextEp =
    currentEpIdx >= 0 && currentEpIdx < episodes.length - 1 ? episodes[currentEpIdx + 1] : null;

  // Fetch streams whenever episode, season, audio mode, or retry changes
  useEffect(() => {
    if (!drama) return;
    const epNum = currentEp?.number || 1;
    const epEmbedUrl = currentEp?.embedUrl || drama.embedUrl || '';

    let cancelled = false;
    failedServersRef.current.clear();
    userSelectedServerRef.current = false;
    setStreamLoading(true);
    setStreamError(null);
    setActiveServerUrl('');

    (async () => {
      try {
        const res = await omni.drama.getStream(
          epEmbedUrl,
          drama.id,
          activeSeason,
          epNum,
          isMovie,
          drama.title,
          audioMode,
          drama.imdbId
        );
        if (cancelled) return;
        setStream(res);
        const ogLen = res?.ogServers?.length || 0;
        const multiLen = res?.multiServers?.length || 0;
        if (audioMode === 'multi' && multiLen === 0 && ogLen > 0) {
          setAudioMode('og');
        }
        if (!res?.servers?.length && !ogLen && !multiLen && !res?.hlsUrl && !res?.iframeUrl) {
          setStreamError('No playable stream found for this title yet.');
        }
      } catch {
        if (!cancelled) setStreamError('Failed to load stream sources.');
      } finally {
        if (!cancelled) setStreamLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // Fetch unified ogServers + multiServers once per episode/season; audio switcher swaps instantaneously
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drama, currentEp?.id, currentEp?.number, activeSeason, isMovie, reloadKey]);

  const rawServers: DramaServer[] = useMemo(() => {
    if (!stream) return [];
    const list: DramaServer[] = [];
    const seen = new Set<string>();
    const push = (srv: DramaServer) => {
      if (!srv?.url || seen.has(srv.url)) return;
      seen.add(srv.url);
      list.push(srv);
    };
    const pool =
      audioMode === 'multi'
        ? stream.multiServers && stream.multiServers.length > 0
          ? stream.multiServers
          : stream.servers || []
        : stream.ogServers && stream.ogServers.length > 0
          ? stream.ogServers
          : stream.servers || [];
    pool.forEach(push);
    if (audioMode !== 'multi' && stream.hlsUrl) {
      push({ name: 'Direct HLS', url: stream.hlsUrl, type: 'hls' });
    }
    const rank = (s: DramaServer) => (s.type === 'hls' ? 0 : s.type === 'mp4' ? 1 : 2);
    return list.sort((a, b) => rank(a) - rank(b));
  }, [stream, audioMode]);

  // Strict tier-first ranking: working HLS -> working MP4 -> working Embed (lowest ping first in each tier), errors last
  const allServers: DramaServer[] = useMemo(() => {
    if (rawServers.length <= 1) return rawServers;
    const rank = (s: DramaServer) => (s.type === 'hls' ? 0 : s.type === 'mp4' ? 1 : 2);
    return [...rawServers].sort((a, b) => {
      const pa = serverPings[a.url];
      const pb = serverPings[b.url];
      const aErr = pa === 'error';
      const bErr = pb === 'error';
      if (aErr !== bErr) return aErr ? 1 : -1;

      const rDiff = rank(a) - rank(b);
      if (rDiff !== 0) return rDiff;

      const aNum = typeof pa === 'number';
      const bNum = typeof pb === 'number';
      if (aNum && bNum) return pa - pb;
      if (aNum) return -1;
      if (bNum) return 1;
      return 0;
    });
  }, [rawServers, serverPings]);

  const activeServerIdx = useMemo(() => {
    if (!allServers.length) return -1;
    const found = activeServerUrl
      ? allServers.findIndex((s) => s.url === activeServerUrl)
      : -1;
    if (found >= 0 && serverPings[allServers[found].url] !== 'error') return found;
    // Never stay stuck on a timed-out/broken server when a working one is available
    const firstWorking = allServers.findIndex((s) => serverPings[s.url] !== 'error');
    return firstWorking >= 0 ? firstWorking : (found >= 0 ? found : 0);
  }, [allServers, activeServerUrl, serverPings]);

  const activeServer: DramaServer | null = activeServerIdx >= 0 ? allServers[activeServerIdx] : null;
  const isEmbedStream = activeServer?.type === 'iframe';

  // Measure live ping for all servers & auto-select best (HLS first -> MP4 -> Embed, lowest ping within tier)
  const measureServerPings = useCallback(async (servers: DramaServer[], autoPick = false) => {
    if (!servers.length) return;
    const nextState: Record<string, number | 'checking' | 'error'> = {};
    servers.forEach((s) => {
      nextState[s.url] = 'checking';
    });
    setServerPings(nextState);

    const results: Array<{ url: string; type: DramaServer['type']; ms: number }> = [];
    await Promise.allSettled(
      servers.slice(0, 14).map(async (srv) => {
        const start = performance.now();
        try {
          if (srv.type === 'iframe') {
            await fetch(srv.url, {
              method: 'HEAD',
              mode: 'no-cors',
              signal: AbortSignal.timeout(4000),
            });
          } else {
            const target =
              srv.url.startsWith('/api/proxy') || !srv.url.startsWith('http')
                ? srv.url
                : `/api/proxy?url=${encodeURIComponent(srv.url)}`;
            const res = await fetch(target, {
              method: 'GET',
              headers: { Range: 'bytes=0-1' },
              signal: AbortSignal.timeout(4200),
            });
            if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status}`);
          }
          const ms = Math.max(24, Math.round(performance.now() - start));
          results.push({ url: srv.url, type: srv.type, ms });
          setServerPings((prev) => {
            const next = { ...prev, [srv.url]: ms };
            if (autoPick && !userSelectedServerRef.current) {
              setActiveServerUrl((curr) => (!curr || next[curr] === 'error' ? srv.url : curr));
            }
            return next;
          });
        } catch {
          setServerPings((prev) => {
            const next: Record<string, number | 'checking' | 'error'> = { ...prev, [srv.url]: 'error' };
            if (autoPick && !userSelectedServerRef.current) {
              const fallback = servers.find((c) => c.url !== srv.url && next[c.url] !== 'error');
              if (fallback) {
                setActiveServerUrl((curr) => (curr === srv.url ? fallback.url : curr));
              }
            }
            return next;
          });
        }
      })
    );
  }, []);

  useEffect(() => {
    if (!rawServers.length) return;
    measureServerPings(rawServers, true);
  }, [rawServers, measureServerPings]);

  // Dynamic Audio Labels adapted to origin language
  const audioLabels = useMemo(() => {
    const lang = (drama?.originalLanguage || '').toLowerCase();
    const country = (drama?.country || '').toLowerCase();
    const type = (drama?.type || '').toLowerCase();
    let og = 'Original';
    if (lang === 'ko' || country.includes('korea') || type.includes('k-drama')) og = 'Korean';
    else if (lang === 'ja' || country.includes('japan') || type.includes('j-drama')) og = 'Japanese';
    else if (lang === 'zh' || lang === 'cn' || country.includes('china') || country.includes('taiwan') || type.includes('c-drama'))
      og = 'Mandarin';
    else if (lang === 'th' || country.includes('thai')) og = 'Thai';
    else if (lang === 'tr' || country.includes('turk')) og = 'Turkish';
    else if (lang === 'hi' || drama?.isHindi || country.includes('india')) og = 'Hindi';
    else if (lang === 'en' || country.includes('usa') || country.includes('uk') || country.includes('hollywood'))
      og = 'English';
    const hasHindiMulti = (stream?.multiServers || []).some((s) => /hindi/i.test(s.name || ''));
    return { og, multi: hasHindiMulti ? 'Hindi / Dub' : 'Multi / Dub' };
  }, [drama, stream?.multiServers]);

  const hasMultiAudio = Boolean(
    stream?.hasMultiAudio || (stream?.multiServers && stream.multiServers.length > 0)
  );

  // Episode filtering & chunking
  const totalChunks = Math.ceil(episodes.length / CHUNK_SIZE);
  const filteredEpisodes = useMemo(() => {
    const q = epSearch.trim().toLowerCase();
    if (q) {
      return episodes.filter(
        (ep) =>
          String(ep.number).includes(q) || String(ep.title || '').toLowerCase().includes(q)
      );
    }
    const start = epChunk * CHUNK_SIZE;
    return episodes.slice(start, start + CHUNK_SIZE);
  }, [episodes, epSearch, epChunk]);

  const switchEpisode = useCallback(
    (epId: string, epNum?: number) => {
      playTapSound();
      setCurrentEpId(epId);
      const next = new URLSearchParams(searchParams?.toString() || '');
      if (epNum !== undefined) next.set('ep', String(epNum));
      if (activeSeason > 1) next.set('season', String(activeSeason));
      router.replace(`/stream/${encodeURIComponent(slug)}?${next.toString()}`, { scroll: false });
    },
    [router, searchParams, slug, activeSeason]
  );

  const persistProgressSnapshot = useCallback(
    (seconds: number, duration: number, completed = false) => {
      if (!drama) return;
      const epKey = String(currentEp?.number || 1);
      const safeDur = duration > 0 ? duration : isMovie ? 7200 : 2700;
      const pct = completed ? 100 : Math.min(99, Math.round((seconds / safeDur) * 100));
      setEpisodeProgress((prev) => {
        const next = { ...prev, [epKey]: Math.max(prev[epKey] || 0, pct) };
        writePlayedMap(slug, next);
        return next;
      });
      saveWatchProgress({
        anime_id: String(drama.id || slug),
        episode_id: `${drama.id || slug}::s${activeSeason}e${epKey}`,
        episode_number: Number(epKey) || 1,
        anime_title: drama.title,
        anime_image: drama.poster || drama.image || '',
        progress_seconds: Math.round(seconds),
        duration_seconds: Math.round(safeDur),
        is_completed: completed || pct >= 90,
        media_type: isMovie ? 'movie' : 'drama',
      } as any);
    },
    [drama, currentEp?.number, isMovie, slug, activeSeason, saveWatchProgress]
  );

  const handleShare = async () => {
    playTapSound();
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({ title: drama?.title || 'Watch on Kagemi', url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied to clipboard');
      }
    } catch {}
  };

  const handleCreateParty = async () => {
    if (!user || !supabase || !drama) {
      toast.info('Sign in to start a Watch Party');
      return;
    }
    setCreatingParty(true);
    playTapSound();
    try {
      const code = Math.random().toString(36).substring(2, 8).toUpperCase();
      const { data: room, error } = await supabase
        .from('watch_rooms')
        .insert({
          code,
          host_id: user.id,
          anime_id: String(drama.id || slug),
          anime_title: drama.title,
          anime_image: drama.poster || drama.image || '',
          episode_id: currentEp?.id || `${drama.id}::1`,
          episode_number: Number(currentEp?.number || 1),
          media_type: isMovie ? 'movie' : 'drama',
        })
        .select()
        .single();
      if (error || !room) throw error;
      await supabase.from('room_members').insert({
        room_id: room.id,
        user_id: user.id,
        role: 'host',
      });
      router.push(`/party/${room.code || code}`);
    } catch {
      toast.error('Could not create watch party');
    } finally {
      setCreatingParty(false);
    }
  };

  const savedItem = useMemo(() => {
    if (!drama) return null;
    const key = String(drama.id || slug);
    return (watchlist || []).find((w: any) => String(w.anime_id || w.id) === key) || null;
  }, [drama, slug, watchlist]);

  const handleWatchlistStatus = (status: string) => {
    if (!drama) return;
    playTapSound();
    if (savedItem) {
      updateLibraryStatus(String(drama.id || slug), status as any);
    } else {
      addToLibrary({
        id: String(drama.id || slug),
        title: drama.title,
        image: drama.poster || drama.image || '',
        type: isMovie ? 'movie' : 'drama',
        status: status as any,
        totalEpisodes: episodes.length || 1,
      } as any);
    }
    setShowListMenu(false);
    toast.success(`Saved to ${status.replace(/_/g, ' ')}`);
  };

  const mergedRecommendations = useMemo(() => {
    const out: DramaCard[] = [];
    const seen = new Set<string>();
    if (drama?.id) seen.add(String(drama.id));
    [...(drama?.recommendations || []), ...(drama?.related || []), ...relatedExtra].forEach(
      (item) => {
        if (!item?.id || seen.has(String(item.id))) return;
        seen.add(String(item.id));
        out.push(item);
      }
    );
    return out.slice(0, 24);
  }, [drama, relatedExtra]);

  const displayTitle = drama?.title || 'Loading...';
  const posterUrl = getSafeImageUrl(drama?.poster || drama?.image || '/images/no-poster.png');
  const castList = useMemo(() => {
    const chars = drama?.characters || [];
    if (chars.length > 0) return chars;
    return (drama?.cast || []).map((c: any, idx: number) => ({
      id: String(c?.id || idx),
      name: typeof c === 'string' ? c : c?.name || 'Unknown',
      character: typeof c === 'string' ? '' : c?.character || c?.role || '',
      profile: c?.profile || c?.image || null,
      profileLarge: c?.profileLarge || c?.profile || c?.image || null,
      role: c?.department || 'Cast',
    }));
  }, [drama]);

  const autoSkip = Boolean(settings.autoSkipOpEd ?? true);
  const autoSkipOutro = Boolean(settings.autoSkipOutro ?? true);
  const autoPlay = Boolean(settings.autoPlay ?? true);
  const autoNext = Boolean(settings.autoNext ?? true);
  const initialVolume = Math.max(0, Math.min(1, (settings.defaultVolume ?? 100) / 100));

  const realm = isMovie ? 'movies' : 'drama';

  return (
    <div
      className="min-h-screen w-full overflow-x-clip font-sans text-white transition-colors duration-700"
      style={{
        backgroundColor: palette.surfaceLow || '#09090b',
        backgroundImage: `radial-gradient(70% 55% at 18% 0%, ${palette.ambientGlow} 0%, transparent 72%), radial-gradient(55% 45% at 88% 12%, ${palette.ambientGlowSoft} 0%, transparent 70%)`,
      }}
    >
      <main className="w-full px-2 sm:px-4 md:px-6 pt-3 sm:pt-4 pb-16 space-y-5">
        {/* ── 0. Compact Header Bar (Back + Title + Episode + Library + Share) ── */}
        <header className="flex w-full items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                playTapSound();
                if (typeof window !== 'undefined' && window.history.length > 1) {
                  router.back();
                } else {
                  router.push('/cinema');
                }
              }}
              aria-label="Go back"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.08] px-3.5 text-[13px] font-semibold text-white/90 backdrop-blur-md transition-colors hover:bg-white/[0.15] cursor-pointer"
            >
              <KagemiIcon name="chevron-left" size={16} />
              <span className="hidden sm:inline">Back</span>
            </button>
            <div className="min-w-0">
              <p className="truncate text-[14.5px] sm:text-[16px] font-semibold leading-tight text-white">
                {displayTitle}
              </p>
              <p className="truncate text-[12px] leading-tight text-white/50">
                {isMovie
                  ? [drama?.year, drama?.runtime].filter(Boolean).join(' · ') || 'Movie'
                  : `Episode ${currentEp?.number || 1}${
                      currentEp?.title &&
                      currentEp.title.trim().toLowerCase() !== `episode ${currentEp.number}`.toLowerCase() &&
                      currentEp.title.trim().toLowerCase() !== `ep ${currentEp.number}`.toLowerCase()
                        ? ` · ${currentEp.title.trim()}`
                        : ''
                    }`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/library"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.08] px-3.5 text-[13px] font-medium text-white/85 backdrop-blur-md transition-colors hover:bg-white/[0.15]"
            >
              <KagemiIcon name="bookmark" size={15} active={Boolean(savedItem)} />
              <span className="hidden sm:inline">Library</span>
            </Link>
            <button
              type="button"
              onClick={handleShare}
              aria-label="Share"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white/85 backdrop-blur-md transition-colors hover:bg-white/[0.15] cursor-pointer"
            >
              <KagemiIcon name="send" size={15} />
            </button>
          </div>
        </header>

        {/* ── 1. Player + Unified Toolbox + Episodes Sidebar ── */}
        <div
          className={cn(
            'relative z-40 grid grid-cols-1 gap-4',
            !isMovie && 'lg:grid-cols-12'
          )}
        >
          {/* Player Column (relative z-40 keeps downward Server dropdown above Episodes aside on mobile & desktop) */}
          <div className={cn('relative z-40 flex flex-col gap-3 min-w-0', !isMovie && 'lg:col-span-8')}>
            <div className="relative aspect-video w-full overflow-hidden rounded-[28px] bg-black shadow-[0_28px_80px_rgba(0,0,0,0.72)]">
              {loadingInfo || streamLoading ? (
                <div className="absolute inset-0 z-[65] flex items-center justify-center bg-black/[0.82] backdrop-blur-xl">
                  <KagemiPlayerLoader text="Loading stream..." accentColor={palette.primary} />
                </div>
              ) : activeServer ? (
                <OmniPlayer
                  key={`${activeServer.url}-${reloadKey}`}
                  ref={playerRef}
                  url={activeServer.url}
                  episodeId={`${drama?.id || slug}::s${activeSeason}e${currentEp?.number || 1}`}
                  title={
                    isMovie
                      ? displayTitle
                      : `${displayTitle} · Ep ${currentEp?.number || 1}`
                  }
                  poster={getSafeImageUrl(drama?.backdrop || drama?.banner || posterUrl)}
                  isEmbed={isEmbedStream}
                  isM3U8={activeServer.type === 'hls'}
                  iframeUrl={isEmbedStream ? activeServer.url : null}
                  autoPlay={autoPlay}
                  autoSkip={autoSkip}
                  autoSkipOutro={autoSkipOutro}
                  initialVolume={initialVolume}
                  audioTrack={audioMode === 'multi' ? 'en' : 'jp'}
                  serverName={cleanServerName(activeServer.name, activeServerIdx)}
                  accentColor={palette.primary}
                  animeTitle={displayTitle}
                  currentEpisodeNumber={currentEp?.number || 1}
                  totalEpisodes={episodes.length || 1}
                  status={drama?.status || ''}
                  hasNext={Boolean(nextEp)}
                  onNext={() => nextEp && switchEpisode(nextEp.id, nextEp.number)}
                  onPause={() => {
                    const sec = playerRef.current?.getCurrentTime() || lastPlaybackRef.current.seconds || 0;
                    const dur = playerRef.current?.getDuration() || lastPlaybackRef.current.duration || 0;
                    if (sec > 3) persistProgressSnapshot(sec, dur, false);
                  }}
                  onSeek={(sec) => {
                    const dur = playerRef.current?.getDuration() || lastPlaybackRef.current.duration || 0;
                    lastPlaybackRef.current = { seconds: sec, duration: dur };
                    if (sec > 3) persistProgressSnapshot(sec, dur, false);
                  }}
                  onEnded={() => {
                    const dur = playerRef.current?.getDuration() || lastPlaybackRef.current.duration || 0;
                    persistProgressSnapshot(dur, dur, true);
                    if (autoNext && nextEp) switchEpisode(nextEp.id, nextEp.number);
                  }}
                  onError={() => {
                    failedServersRef.current.add(activeServer.url);
                    const baseKey = (raw: string) =>
                      String(raw || '')
                        .toLowerCase()
                        .replace(/\([^)]*\)/g, '')
                        .replace(/\b(hls|mp4|direct|backup|copy|embed)\b/g, '')
                        .replace(/\s+\d+$/, '')
                        .replace(/[^a-z0-9]/g, '');
                    const failedBase = baseKey(activeServer.name);
                    // Only auto-replace with a working copy of the SAME server
                    const sameServerCopy = allServers.find(
                      (s) =>
                        !failedServersRef.current.has(s.url) &&
                        baseKey(s.name) === failedBase
                    );
                    if (sameServerCopy) {
                      const nextIdx = allServers.indexOf(sameServerCopy);
                      setActiveServerUrl(sameServerCopy.url);
                      toast.info(`Switched to backup ${cleanServerName(sameServerCopy.name, nextIdx)}`);
                    } else {
                      toast.error(`${cleanServerName(activeServer.name, activeServerIdx)} failed — pick another server`);
                    }
                  }}
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-black/75 backdrop-blur-xl">
                  <div className="max-w-md space-y-3">
                    <h2 className="text-[20px] font-bold text-white">
                      {isMovie ? 'Stream unavailable' : `Episode ${currentEp?.number || 1} unavailable`}
                    </h2>
                    <p className="text-[13.5px] text-white/55">
                      {streamError || 'No playable mirror responded for this title yet.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setReloadKey((k) => k + 1)}
                        className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#09090b] hover:bg-white/90 active:scale-95 cursor-pointer"
                      >
                        <KagemiIcon name="refresh" size={14} />
                        <span>Retry</span>
                      </button>
                      {prevEp && (
                        <button
                          type="button"
                          onClick={() => switchEpisode(prevEp.id, prevEp.number)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.1] px-4 text-[13.5px] font-semibold text-white hover:bg-white/[0.18] cursor-pointer"
                        >
                          <KagemiIcon name="chevron-left" size={14} />
                          <span>Ep {prevEp.number}</span>
                        </button>
                      )}
                      {nextEp && (
                        <button
                          type="button"
                          onClick={() => switchEpisode(nextEp.id, nextEp.number)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.1] px-4 text-[13.5px] font-semibold text-white hover:bg-white/[0.18] cursor-pointer"
                        >
                          <span>Ep {nextEp.number}</span>
                          <KagemiIcon name="chevron-right" size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Unified Toolbox + Audio + Server Bar */}
            <div
              className="relative z-30 rounded-[24px] p-3 space-y-2.5 sm:rounded-[26px] sm:p-3.5 sm:space-y-3 sm:backdrop-blur-xl"
              style={{
                backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 72%, transparent)`,
              }}
            >
              {/* Row 1: Nav / Skip / Party / Share / Download */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {!isMovie && (
                    <>
                      <button
                        type="button"
                        disabled={!prevEp}
                        onClick={() => prevEp && switchEpisode(prevEp.id, prevEp.number)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[13px] font-semibold text-white/85 transition-colors hover:bg-white/[0.14] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <KagemiIcon name="chevron-left" size={14} />
                        <span>Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={!nextEp}
                        onClick={() => nextEp && switchEpisode(nextEp.id, nextEp.number)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[13px] font-semibold text-white/85 transition-colors hover:bg-white/[0.14] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <span>Next</span>
                        <KagemiIcon name="chevron-right" size={14} />
                      </button>
                    </>
                  )}

                  {/* Season Switcher */}
                  {!isMovie && drama?.seasons && drama.seasons.length > 1 && (
                    <div ref={seasonMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setShowSeasonMenu((v) => !v);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.09] px-3.5 text-[13px] font-semibold text-white hover:bg-white/[0.16] cursor-pointer"
                      >
                        <span>Season {activeSeason}</span>
                        <KagemiIcon name="chevron-down" size={14} />
                      </button>
                      <AnimatePresence>
                        {showSeasonMenu && (
                          <motion.div
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 4 }}
                            className="absolute left-0 top-full mt-2 z-50 w-44 rounded-[20px] bg-[#141419]/[0.96] p-1.5 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.82)]"
                          >
                            {drama.seasons.map((sn) => (
                              <button
                                key={sn.seasonNumber}
                                type="button"
                                onClick={() => {
                                  setActiveSeason(sn.seasonNumber);
                                  setShowSeasonMenu(false);
                                  setEpChunk(0);
                                }}
                                className={cn(
                                  'flex w-full items-center justify-between rounded-[14px] px-3 py-2 text-[13px] font-semibold transition-colors cursor-pointer',
                                  activeSeason === sn.seasonNumber
                                    ? 'bg-white text-[#09090b]'
                                    : 'text-white/80 hover:bg-white/[0.08]'
                                )}
                              >
                                <span>{sn.name || `Season ${sn.seasonNumber}`}</span>
                                {activeSeason === sn.seasonNumber && (
                                  <KagemiIcon name="check" size={13} active cutoutColor="#ffffff" />
                                )}
                              </button>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )}

                  {/* Auto-Skip toggle (grayed out on embed) */}
                  <button
                    type="button"
                    disabled={isEmbedStream}
                    onClick={() => {
                      playTapSound();
                      updateSetting('autoSkipOpEd', !autoSkip);
                    }}
                    title={
                      isEmbedStream
                        ? 'Auto-skip is unavailable on embed servers'
                        : 'Toggle auto-skip intro & outro'
                    }
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-colors',
                      isEmbedStream
                        ? 'bg-white/[0.04] text-white/30 cursor-not-allowed'
                        : autoSkip
                          ? 'bg-white/[0.14] text-[#f3e6cc] cursor-pointer'
                          : 'bg-white/[0.06] text-white/60 hover:text-white cursor-pointer'
                    )}
                  >
                    <KagemiIcon name="play" size={14} />
                    <span className="hidden sm:inline">Skip Intro / Outro</span>
                    <span className="sm:hidden">Skip</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={creatingParty}
                    onClick={handleCreateParty}
                    title="Watch Party"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[12.5px] font-semibold text-white/80 hover:bg-white/[0.14] hover:text-white cursor-pointer disabled:opacity-40"
                  >
                    <KagemiIcon name="user" size={14} />
                    <span className="hidden sm:inline">Party</span>
                  </button>
                  <Link
                    href={`/download/drama/${encodeURIComponent(slug)}?ep=${encodeURIComponent(String(currentEp?.number || 1))}`}
                    onClick={() => playTapSound()}
                    title="Download"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 sm:px-3.5 text-[12.5px] font-semibold text-white/75 hover:bg-white/[0.14] hover:text-white transition-colors"
                  >
                    <KagemiIcon name="download" size={15} />
                    <span className="hidden sm:inline">Download</span>
                  </Link>
                </div>
              </div>

              {/* Row 2: Auto-Shrinking Audio Switcher + Downward Server Dropdown */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  {hasMultiAudio ? (
                    <motion.div
                      layout
                      className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] p-1"
                    >
                      {([
                        { id: 'og', label: audioLabels.og },
                        { id: 'multi', label: audioLabels.multi },
                      ] as const).map((opt) => {
                        const active = audioMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              playTapSound();
                              userSelectedServerRef.current = false;
                              setAudioMode(opt.id);
                              setActiveServerUrl('');
                            }}
                            className={cn(
                              'h-8 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer',
                              active
                                ? 'bg-white text-[#09090b]'
                                : 'text-white/70 hover:text-white'
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </motion.div>
                  ) : (
                    <span className="inline-flex h-8 items-center rounded-full bg-white/[0.06] px-3 text-[12px] font-semibold text-white/80">
                      {audioLabels.og}
                    </span>
                  )}
                </div>

                {allServers.length > 0 && (
                  <div ref={serverMenuRef} className="relative flex items-center gap-2">
                    <span className="text-[12.5px] font-semibold text-white/48">Server</span>
                    <button
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setShowServerMenu((v) => !v);
                      }}
                      aria-haspopup="listbox"
                      aria-expanded={showServerMenu}
                      className="inline-flex h-9 items-center gap-2.5 rounded-full bg-white/[0.09] px-3.5 text-[13px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/[0.16] active:scale-[0.98] cursor-pointer"
                    >
                      <KagemiIcon
                        name={activeServer?.type === 'hls' ? 'bolt' : activeServer?.type === 'mp4' ? 'play' : 'globe'}
                        size={14}
                        active={activeServer?.type !== 'iframe'}
                        className="text-white/80"
                      />
                      <span className="max-w-[160px] truncate">
                        {cleanServerName(activeServer?.name, activeServerIdx)}
                      </span>
                      {(() => {
                        const ping = activeServer ? serverPings[activeServer.url] : undefined;
                        if (typeof ping === 'number') {
                          return (
                            <span
                              className={cn(
                                'text-[11.5px] font-semibold tabular-nums',
                                ping < 280 ? 'text-emerald-300/90' : ping < 700 ? 'text-[#f3e6cc]' : 'text-rose-300/90'
                              )}
                            >
                              {ping} ms
                            </span>
                          );
                        }
                        if (ping === 'checking') {
                          return <span className="text-[11px] text-white/40">...</span>;
                        }
                        if (ping === 'error') {
                          return <span className="text-[11px] text-rose-300/75">Timeout</span>;
                        }
                        return null;
                      })()}
                      <KagemiIcon name="chevron-down" size={14} className="text-white/55" />
                    </button>

                    <AnimatePresence>
                      {showServerMenu && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.98 }}
                          transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                          className="absolute right-0 top-full mt-2.5 z-[80] flex w-[272px] sm:w-[296px] max-h-[min(360px,55vh)] flex-col overflow-hidden rounded-[24px] bg-[#141419]/[0.96] p-2 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
                        >
                          <div className="shrink-0 flex items-center justify-between px-3 pb-2 pt-1.5">
                            <span className="text-[12px] font-semibold text-white/50">
                              Available Servers ({allServers.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                playTapSound();
                                measureServerPings(rawServers, false);
                              }}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                            >
                              <KagemiIcon name="refresh" size={12} />
                              <span>Ping</span>
                            </button>
                          </div>
                          <div className="flex min-h-0 flex-col gap-0.5 max-h-[264px] overflow-y-auto overscroll-contain custom-scrollbar pr-0.5">
                            {allServers.map((srv, idx) => {
                              const isSelected = idx === activeServerIdx;
                              const ping = serverPings[srv.url];
                              const pingLabel =
                                typeof ping === 'number'
                                  ? `${ping} ms`
                                  : ping === 'checking'
                                    ? '...'
                                    : ping === 'error'
                                      ? 'Timeout'
                                      : '';
                              const pingTone =
                                typeof ping === 'number'
                                  ? ping < 280
                                    ? 'text-emerald-300/90'
                                    : ping < 700
                                      ? 'text-[#f3e6cc]'
                                      : 'text-rose-300/90'
                                  : 'text-white/40';

                              return (
                                <button
                                  key={`${idx}:${srv.url}`}
                                  type="button"
                                  onClick={() => {
                                    playTapSound();
                                    userSelectedServerRef.current = true;
                                    setActiveServerUrl(srv.url);
                                    setShowServerMenu(false);
                                  }}
                                  className={cn(
                                    'flex h-11 w-full shrink-0 items-center justify-between gap-3 rounded-[16px] px-3 text-left transition-colors cursor-pointer',
                                    isSelected
                                      ? 'bg-white/[0.12] text-white'
                                      : 'text-white/80 hover:bg-white/[0.07] hover:text-white'
                                  )}
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <KagemiIcon
                                      name={srv.type === 'hls' ? 'bolt' : srv.type === 'mp4' ? 'play' : 'globe'}
                                      size={16}
                                      active={isSelected || srv.type !== 'iframe'}
                                      className={cn('shrink-0', isSelected ? 'text-white' : 'text-white/55')}
                                    />
                                    <span className="truncate text-[14px] font-semibold leading-none">
                                      {cleanServerName(srv.name, idx)}
                                    </span>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <span className={cn('text-[12.5px] font-semibold tabular-nums', pingTone)}>
                                      {pingLabel}
                                    </span>
                                    <span className="flex h-4 w-4 items-center justify-center">
                                      {isSelected && <KagemiIcon name="check" size={15} className="text-white" />}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Episodes Sidebar (Series & Dramas only — symmetrically matches Player + Toolbox height on desktop) */}
          {!isMovie && (
            <div className="relative z-10 lg:col-span-4">
              <aside
                className="flex max-h-[540px] flex-col rounded-[24px] p-3.5 sm:rounded-[28px] sm:p-4 sm:backdrop-blur-xl lg:absolute lg:inset-0 lg:max-h-none"
                style={{
                  backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 72%, transparent)`,
                }}
              >
              <div className="shrink-0 space-y-3 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KagemiIcon name="layers" size={20} active className="text-white/85" />
                    <h2 className="text-[18px] font-semibold leading-none text-white">Episodes</h2>
                    <span className="text-[18px] font-semibold leading-none text-white/45 tabular-nums">
                      {episodes.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 rounded-full bg-white/[0.06] p-0.5">
                    {(['grid', 'list'] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setEpView(v)}
                        aria-label={`${v} view`}
                        className={cn(
                          'flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer',
                          epView === v ? 'bg-white text-[#09090b]' : 'text-white/55 hover:text-white'
                        )}
                      >
                        <KagemiIcon name={v === 'grid' ? 'grid' : 'menu'} size={14} active={epView === v} />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40">
                    <KagemiIcon name="search" size={14} />
                  </span>
                  <input
                    value={epSearch}
                    onChange={(e) => setEpSearch(e.target.value)}
                    placeholder="Find episode..."
                    className="h-9 w-full rounded-full bg-white/[0.07] pl-9 pr-3 text-[13px] text-white placeholder-white/40 outline-none focus:bg-white/[0.12]"
                  />
                </div>

                {totalChunks > 1 && !epSearch.trim() && (
                  <div className="flex flex-wrap gap-1">
                    {Array.from({ length: totalChunks }, (_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setEpChunk(idx)}
                        className={cn(
                          'h-7 rounded-full px-2.5 text-[11.5px] font-semibold tabular-nums transition-colors cursor-pointer',
                          epChunk === idx ? 'bg-white text-[#09090b]' : 'bg-white/[0.06] text-white/55 hover:text-white'
                        )}
                      >
                        {idx * CHUNK_SIZE + 1}–{Math.min(episodes.length, (idx + 1) * CHUNK_SIZE)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div
                className="flex-1 overflow-y-auto custom-scrollbar pr-0.5"
                style={{
                  maskImage:
                    'linear-gradient(to bottom, transparent 0px, black 10px, black calc(100% - 14px), transparent 100%)',
                }}
              >
                {loadingInfo && episodes.length === 0 ? (
                  <div className="grid grid-cols-5 gap-2 py-2">
                    {[...Array(15)].map((_, i) => (
                      <div key={i} className="h-10 rounded-[14px] bg-white/[0.05]" />
                    ))}
                  </div>
                ) : filteredEpisodes.length === 0 ? (
                  <p className="py-12 text-center text-[13px] text-white/40">No episodes found</p>
                ) : epView === 'grid' ? (
                  <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-4 gap-2 py-2">
                    {filteredEpisodes.map((ep) => {
                      const isActive = currentEp?.id === ep.id;
                      const pct = Math.max(0, Math.min(100, episodeProgress[String(ep.number)] || 0));
                      const isWatched = pct >= 88;
                      const liquidPct = isWatched ? 100 : pct;
                      const bodyColor = isActive
                        ? `color-mix(in srgb, ${palette.primary} 46%, transparent)`
                        : 'rgba(255,255,255,0.12)';
                      return (
                        <button
                          key={ep.id}
                          type="button"
                          onClick={() => switchEpisode(ep.id, ep.number)}
                          style={{
                            backgroundColor: isActive
                              ? `color-mix(in srgb, ${palette.primary} 30%, rgba(255,255,255,0.09))`
                              : isWatched
                                ? `color-mix(in srgb, #f3e6cc 11%, rgba(255,255,255,0.03))`
                                : undefined,
                          }}
                          className={cn(
                            'relative flex h-11 items-center justify-center overflow-hidden rounded-[14px] text-[14px] font-semibold tabular-nums cursor-pointer transition-opacity duration-150',
                            isActive
                              ? 'text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]'
                              : isWatched
                                ? 'text-white/50 hover:text-white/80'
                                : 'bg-white/[0.04] text-white/78 hover:bg-white/[0.1]'
                          )}
                        >
                          {liquidPct > 0 && !isWatched && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-0 transition-[height] duration-700"
                              style={{ height: `${liquidPct}%`, backgroundColor: bodyColor }}
                            />
                          )}
                          <span className="relative z-10 flex items-center gap-1">
                            <span>{ep.number}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-1 py-2">
                    {filteredEpisodes.map((ep) => {
                      const isActive = currentEp?.id === ep.id;
                      const pct = Math.max(0, Math.min(100, episodeProgress[String(ep.number)] || 0));
                      const isWatched = pct >= 88;
                      const liquidPct = isWatched ? 100 : pct;
                      const bodyColor = isActive
                        ? `color-mix(in srgb, ${palette.primary} 42%, transparent)`
                        : 'rgba(255,255,255,0.1)';
                      return (
                        <button
                          key={ep.id}
                          type="button"
                          onClick={() => switchEpisode(ep.id, ep.number)}
                          style={{
                            backgroundColor: isActive
                              ? `color-mix(in srgb, ${palette.primary} 30%, rgba(255,255,255,0.09))`
                              : isWatched
                                ? `color-mix(in srgb, #f3e6cc 11%, rgba(255,255,255,0.03))`
                                : undefined,
                          }}
                          className={cn(
                            'relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-[16px] px-3 py-2.5 text-left cursor-pointer transition-opacity duration-150',
                            isActive
                              ? 'text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]'
                              : isWatched
                                ? 'text-white/50 hover:text-white/80'
                                : 'bg-white/[0.04] text-white/80 hover:bg-white/[0.1]'
                          )}
                        >
                          {liquidPct > 0 && !isWatched && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-0 transition-[height] duration-700"
                              style={{ height: `${liquidPct}%`, backgroundColor: bodyColor }}
                            />
                          )}
                          <span className="relative z-10 flex min-w-0 items-center gap-3">
                            <span className="text-[13px] font-semibold tabular-nums">{ep.number}</span>
                            <span className="truncate text-[13px] opacity-85">
                              {ep.title || `Episode ${ep.number}`}
                            </span>
                          </span>
                          <span className="relative z-10 shrink-0 text-[11.5px] font-semibold tabular-nums">
                            {!isWatched && pct > 0 ? (
                              <span className="text-white/75">{pct}%</span>
                            ) : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              </aside>
            </div>
          )}
        </div>

        {/* ── 2. Symmetrical Info & 5-Level Rating Card ── */}
        {drama && (
          <section
            className="relative z-30 flex flex-col gap-5 rounded-[26px] p-4 sm:gap-6 sm:rounded-[32px] sm:p-7 sm:backdrop-blur-xl"
            style={{
              backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 68%, transparent)`,
            }}
          >
            <div className="flex flex-col items-center gap-6 md:flex-row md:items-stretch md:gap-7">
              <div className="relative aspect-[2/3] w-36 shrink-0 overflow-hidden rounded-[20px] bg-black/40 shadow-[0_20px_56px_rgba(0,0,0,0.65)] sm:w-44">
                <img
                  src={posterUrl}
                  alt={displayTitle}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="flex w-full min-w-0 flex-1 flex-col items-center justify-between gap-4 text-center md:items-start md:text-left">
                <div className="flex w-full flex-col items-center md:items-start">
                  <div className="mb-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] font-semibold md:justify-start">
                    <span style={{ color: palette.primary }}>HD</span>
                    {!isMovie && episodes.length > 0 && (
                      <span className="text-white/55 tabular-nums">{episodes.length} ep</span>
                    )}
                    {isMovie && drama.runtime && (
                      <span className="text-white/55 tabular-nums">{drama.runtime}</span>
                    )}
                  </div>

                  <div className="flex w-full flex-col items-center gap-2 md:items-start lg:flex-row lg:items-center lg:justify-between lg:gap-4">
                    <h1 className="pb-0.5 text-[24px] sm:text-[30px] font-semibold leading-[1.12] tracking-tight text-white">
                      {displayTitle}
                    </h1>
                    <div className="hidden lg:ml-auto lg:flex lg:shrink-0">
                      <KagemiRatingWidget
                        mediaType={isMovie ? 'movie' : 'drama'}
                        mediaId={String(drama.id || slug)}
                        title={displayTitle}
                        poster={posterUrl}
                        externalScore={drama.rating}
                      />
                    </div>
                  </div>

                  {drama.tagline && (
                    <p className="mt-1 text-[13.5px] font-medium text-white/50">{drama.tagline}</p>
                  )}

                  {Array.isArray(drama.genres) && drama.genres.length > 0 && (
                    <div className="mt-3 flex flex-wrap justify-center gap-1.5 md:justify-start">
                      {drama.genres.slice(0, 6).map((g) => (
                        <Link
                          key={g}
                          href={`/explore?realm=${realm}&genre=${encodeURIComponent(g.toLowerCase())}`}
                          className="rounded-full bg-white/[0.07] px-3 py-1 text-[12px] font-medium text-white/80 transition-colors hover:bg-white hover:text-[#09090b]"
                        >
                          {g}
                        </Link>
                      ))}
                    </div>
                  )}

                  {(drama.synopsis || drama.overview) && (
                    <p className="mt-3.5 max-w-3xl text-[14px] leading-relaxed text-white/68 line-clamp-3 md:line-clamp-4">
                      {drama.synopsis || drama.overview}
                    </p>
                  )}
                </div>

                <div className="flex w-full flex-wrap items-center justify-center gap-3 md:justify-start">
                  {/* Watchlist Dropdown */}
                  <div ref={listMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setShowListMenu((v) => !v);
                      }}
                      className={cn(
                        'inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13.5px] font-semibold transition-colors cursor-pointer',
                        savedItem
                          ? 'bg-[#f3e6cc]/[0.16] text-[#f3e6cc]'
                          : 'bg-white text-[#09090b] hover:bg-white/90'
                      )}
                    >
                      <KagemiIcon name="bookmark" size={15} active={Boolean(savedItem)} />
                      <span>
                        {savedItem
                          ? String(savedItem.status || 'saved').replace(/_/g, ' ')
                          : 'Add to watchlist'}
                      </span>
                    </button>

                    <AnimatePresence>
                      {showListMenu && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.97 }}
                          className="absolute left-0 top-[calc(100%+8px)] z-50 w-48 overflow-hidden rounded-[22px] bg-[#141419]/[0.96] p-1.5 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.82)]"
                        >
                          {[
                            { id: 'watching', label: 'Watching' },
                            { id: 'plan_to_watch', label: 'Planned' },
                            { id: 'completed', label: 'Completed' },
                            { id: 'on_hold', label: 'On Hold' },
                            { id: 'dropped', label: 'Dropped' },
                          ].map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => handleWatchlistStatus(st.id)}
                              className={cn(
                                'flex w-full items-center justify-between rounded-[14px] px-3 py-2 text-[13px] font-medium transition-colors cursor-pointer',
                                savedItem?.status === st.id
                                  ? 'bg-white text-[#09090b] font-semibold'
                                  : 'text-white/82 hover:bg-white/[0.08]'
                              )}
                            >
                              <span>{st.label}</span>
                              {savedItem?.status === st.id && <KagemiIcon name="check" size={13} />}
                            </button>
                          ))}
                          {savedItem && (
                            <button
                              type="button"
                              onClick={() => {
                                removeFromLibrary(String(drama.id || slug));
                                setShowListMenu(false);
                                toast.success('Removed from watchlist');
                              }}
                              className="mt-1 flex w-full items-center gap-2 rounded-[14px] px-3 py-2 text-[13px] font-medium text-[#f87171] hover:bg-[#b91c1c]/15 cursor-pointer"
                            >
                              <KagemiIcon name="trash" size={14} />
                              <span>Remove</span>
                            </button>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {drama.trailer?.embedUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setShowTrailerModal(true);
                      }}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-white/[0.08] px-4 text-[13.5px] font-semibold text-white/90 transition-colors hover:bg-white/[0.16] hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="play" size={14} active />
                      <span>Trailer</span>
                    </button>
                  )}

                  <div className="flex w-full justify-center md:w-auto md:ml-auto lg:hidden">
                    <KagemiRatingWidget
                      mediaType={isMovie ? 'movie' : 'drama'}
                      mediaId={String(drama.id || slug)}
                      title={displayTitle}
                      poster={posterUrl}
                      externalScore={drama.rating}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Secondary Expanded Clickable Metadata Grid */}
            <dl className="grid w-full grid-cols-2 gap-x-6 gap-y-4 border-t border-white/[0.06] pt-5 sm:grid-cols-4">
              {drama.status && (
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-white/40">Status</dt>
                  <dd className="mt-0.5 text-[14px] font-semibold">
                    <Link
                      href={`/explore?realm=${realm}&status=${encodeURIComponent(drama.status.toLowerCase())}`}
                      className="text-white/75 hover:text-[#f3e6cc] hover:underline underline-offset-4"
                    >
                      {drama.status}
                    </Link>
                  </dd>
                </div>
              )}

              {(drama.releaseDate || drama.year) && (
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-white/40">Release Date</dt>
                  <dd className="mt-0.5 text-[14px] font-semibold tabular-nums">
                    <Link
                      href={`/explore?realm=${realm}&year=${encodeURIComponent(String(drama.year || drama.releaseDate?.slice(0, 4) || ''))}`}
                      className="text-white/75 hover:text-[#f3e6cc] hover:underline underline-offset-4"
                    >
                      {drama.releaseDate || drama.year}
                    </Link>
                  </dd>
                </div>
              )}

              {drama.type && (
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-white/40">Type</dt>
                  <dd className="mt-0.5 text-[14px] font-semibold">
                    <Link
                      href={`/explore?realm=${realm}&type=${encodeURIComponent(drama.type.toLowerCase())}`}
                      className="text-white/75 hover:text-[#f3e6cc] hover:underline underline-offset-4"
                    >
                      {drama.type}
                    </Link>
                  </dd>
                </div>
              )}

              {drama.country && (
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-white/40">Country</dt>
                  <dd className="mt-0.5 text-[14px] font-semibold">
                    <Link
                      href={`/explore?realm=${realm}&q=${encodeURIComponent(drama.country)}`}
                      className="text-white/75 hover:text-[#f3e6cc] hover:underline underline-offset-4"
                    >
                      {drama.country}
                    </Link>
                  </dd>
                </div>
              )}

              {drama.rating && (
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-white/40">Score</dt>
                  <dd className="mt-0.5 text-[14px] font-semibold tabular-nums">
                    <Link
                      href={`/explore?realm=${realm}&sort=score`}
                      className="text-white/75 hover:text-[#f3e6cc] hover:underline underline-offset-4"
                    >
                      {drama.rating}
                    </Link>
                  </dd>
                </div>
              )}

              <div className="min-w-0">
                <dt className="text-[11.5px] font-semibold text-white/40">Audio</dt>
                <dd className="mt-0.5 text-[14px] font-semibold text-white/75">
                  {hasMultiAudio ? `${audioLabels.og}, ${audioLabels.multi}` : audioLabels.og}
                </dd>
              </div>

              {drama.director && (
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-white/40">Director</dt>
                  <dd className="mt-0.5 text-[14px] font-semibold">
                    <Link
                      href={`/explore?realm=${realm}&q=${encodeURIComponent(drama.director)}`}
                      className="text-white/75 hover:text-[#f3e6cc] hover:underline underline-offset-4"
                    >
                      {drama.director}
                    </Link>
                  </dd>
                </div>
              )}

              {Array.isArray(drama.studios) && drama.studios.length > 0 && (
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-white/40">Studios</dt>
                  <dd className="mt-0.5 text-[14px] font-semibold">
                    {drama.studios.slice(0, 3).map((s, idx) => (
                      <React.Fragment key={s.name}>
                        {idx > 0 && <span className="text-white/40">, </span>}
                        <Link
                          href={`/explore?realm=${realm}&q=${encodeURIComponent(s.name)}`}
                          className="text-white/75 hover:text-[#f3e6cc] hover:underline underline-offset-4"
                        >
                          {s.name}
                        </Link>
                      </React.Fragment>
                    ))}
                  </dd>
                </div>
              )}

              {Array.isArray(drama.producers) && drama.producers.length > 0 && (
                <div className="min-w-0 col-span-2 sm:col-span-2">
                  <dt className="text-[11.5px] font-semibold text-white/40">Producers</dt>
                  <dd className="mt-0.5 text-[14px] font-semibold">
                    {drama.producers.slice(0, 5).map((name, idx) => (
                      <React.Fragment key={name}>
                        {idx > 0 && <span className="text-white/40">, </span>}
                        <Link
                          href={`/explore?realm=${realm}&q=${encodeURIComponent(name)}`}
                          className="text-white/75 hover:text-[#f3e6cc] hover:underline underline-offset-4"
                        >
                          {name}
                        </Link>
                      </React.Fragment>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {/* Native Ad Slot */}
        <AdsterraNativeBanner />

        {/* ── 3. Cast & Crew ── */}
        {castList.length > 0 && (
          <section className="perf-section space-y-4">
            <div className="flex items-center gap-2">
              <KagemiIcon name="user" size={20} active className="text-white/85" />
              <h2 className="text-[20px] font-semibold text-white">Cast & Crew</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {castList.slice(0, 12).map((c) => {
                const avatar = getSafeImageUrl(c.profile || c.profileLarge || '/images/no-poster.png');
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setSelectedCast({
                        id: c.id,
                        name: c.name,
                        role: c.character || c.role || 'Cast',
                        image: c.profileLarge || c.profile || undefined,
                        type: 'person',
                      } as any)
                    }
                    className="flex items-center gap-3.5 rounded-[22px] p-2.5 text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 62%, transparent)`,
                    }}
                  >
                    <img
                      src={avatar}
                      alt={c.name}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/images/no-poster.png';
                      }}
                      className="h-14 w-12 shrink-0 rounded-[14px] object-cover bg-white/[0.06]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px] font-semibold text-white">{c.name}</p>
                      <p className="truncate text-[12.5px] font-medium text-white/50">
                        {c.character || c.role || 'Cast'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* ── 4. You Might Also Like (Horizontal Scroll Rail) ── */}
        {mergedRecommendations.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KagemiIcon name="play" size={20} active className="text-white/85" />
                <h2 className="text-[20px] font-semibold text-white">You might also like</h2>
              </div>
              <Link
                href={`/explore?realm=${realm}`}
                className="text-[13px] font-semibold text-white/55 hover:text-white transition-colors"
              >
                Explore all
              </Link>
            </div>

            <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory custom-scrollbar">
              {mergedRecommendations.map((item) => {
                const img = getSafeImageUrl(item.poster || item.image || '/images/no-poster.png');
                const href = `/stream/${encodeURIComponent(String(item.slug || item.id))}${
                  item.isMovie || String(item.type || '').toLowerCase() === 'movie'
                    ? '?type=movie'
                    : ''
                }`;
                return (
                  <Link
                    key={item.id}
                    href={href}
                    className="group relative w-[156px] sm:w-[176px] shrink-0 snap-start overflow-hidden rounded-[22px] bg-[#141418] aspect-[2/3]"
                  >
                    <img
                      src={img}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/images/no-poster.png';
                      }}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                    <div className="absolute left-2.5 top-2.5 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur-md">
                      {item.type || (item.isMovie ? 'Movie' : 'Drama')}
                    </div>
                    <p className="absolute inset-x-3 bottom-3 line-clamp-2 text-[13.5px] font-semibold leading-snug text-white">
                      {item.title}
                    </p>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* ── 5. Comments ── */}
        {drama && (
          <section className="perf-section pt-2">
            <ShadowComments
              episodeId={
                isMovie
                  ? `stream_${drama.id || slug}_movie`
                  : `stream_${drama.id || slug}_s${activeSeason}_ep${currentEp?.number || 1}`
              }
            />
          </section>
        )}
      </main>

      <Footer />

      <CastDetailModal
        isOpen={Boolean(selectedCast)}
        onClose={() => setSelectedCast(null)}
        data={selectedCast}
      />

      <AnimatePresence>
        {showTrailerModal && drama?.trailer?.embedUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowTrailerModal(false)}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xl"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl overflow-hidden rounded-[28px] bg-[#121217]/[0.96] p-3 shadow-[0_32px_96px_rgba(0,0,0,0.88)]"
            >
              <div className="mb-2.5 flex items-center justify-between gap-3 px-2 pt-1">
                <h3 className="truncate text-[15px] font-semibold text-white">
                  {drama.trailer.name || `${displayTitle} Official Trailer`}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowTrailerModal(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/75 transition-colors hover:bg-white/[0.18] hover:text-white cursor-pointer"
                  aria-label="Close trailer"
                >
                  <KagemiIcon name="close" size={14} />
                </button>
              </div>
              <div className="relative aspect-video w-full overflow-hidden rounded-[20px] bg-black">
                <iframe
                  src={drama.trailer.embedUrl}
                  title={drama.trailer.name || `${displayTitle} Trailer`}
                  className="h-full w-full border-0"
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
