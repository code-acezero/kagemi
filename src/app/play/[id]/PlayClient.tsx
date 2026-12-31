'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { AnimeService } from '@/lib/api';
import { useUserData } from '@/context/UserDataContext';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/hooks/useSettings';
import { supabase } from '@/lib/supabase';
import {
  mergeContinueWatchingRecord,
  readLocalEpisodeProgressMap,
  readLocalEpisodeSeconds,
  readLocalResumeEntry,
} from '@/lib/syncEngine';
import { playTapSound } from '@/lib/audioManager';
import { toast } from '@/lib/toast';
import { cn, getSafeImageUrl, getWatchRoute } from '@/lib/utils';
import {
  extractMonetSeed,
  buildMonetPalette,
  MonetPalette,
  fallbackSeedFromString,
} from '@/lib/monetTheme';
import type { StreamServer, AudioTrackOption } from '@/lib/extractors/streamExtractor';
import OmniPlayer, { OmniPlayerRef } from '@/components/Player/OmniPlayer';
import { KagemiPlayerLoader } from '@/components/Player/AscendingOmniPlayerLoader';
import CastDetailModal, { CastModalData } from '@/components/Watch/CastDetailModal';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import KagemiRatingWidget from '@/components/UIx/KagemiRatingWidget';
import AdsterraNativeBanner from '@/components/Ads/AdsterraNativeBanner';
import ShadowComments from '@/components/Comments/NholmCommentEngine';
import ExploreCard from '@/components/Explore/ExploreCard';
import type { ExploreItem } from '@/lib/exploreEngine';
import Footer from '@/components/Anime/Footer';

interface EpisodeItem {
  id: string;
  number: string | number;
  title?: string;
}

const CHUNK_SIZE = 50;
const PREF_AUDIO_KEY = 'kagemi_preferred_audio';
const PREF_SERVER_KEY = 'kagemi_preferred_server';

function readStoredPref(key: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return (localStorage.getItem(key) || '').trim();
  } catch {
    return '';
  }
}

function writeStoredPref(key: string, value: string): void {
  if (typeof window === 'undefined' || !value) return;
  try {
    localStorage.setItem(key, value);
  } catch {}
}

/**
 * Matches the user's preferred server across live omni-source providers
 * (including legacy Settings aliases: hd-1, hd-2, mirror-1, mirror-2).
 */
function pickPreferredServer(
  list: StreamServer[],
  preferred?: string | null
): StreamServer | null {
  if (!list.length) return null;
  const raw = String(preferred || '').trim().toLowerCase();
  if (!raw) return list[0];

  const exact = list.find(
    (s) =>
      s.serverName.toLowerCase() === raw ||
      s.serverId.toLowerCase() === raw
  );
  if (exact) return exact;

  const aliasMap: Record<string, string[]> = {
    'hd-1': ['megacloud', 'vidcloud'],
    'hd-2': ['megaplay', 'vidstream'],
    'mirror-1': ['zoko'],
    'mirror-2': ['mirror', 'vidsrc', 'rumble'],
  };
  const needles = aliasMap[raw] || [raw.replace(/\s*\(.*?\)\s*/g, '').trim()];
  for (const needle of needles) {
    if (!needle) continue;
    const match = list.find(
      (s) =>
        s.serverName.toLowerCase().includes(needle) ||
        s.serverId.toLowerCase().includes(needle)
    );
    if (match) return match;
  }
  return list[0];
}

function cleanText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function PlayClient({ initialMedia }: { initialMedia: any }) {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const { settings, updateSetting, isLoaded: settingsLoaded } = useSettings();
  const {
    watchlist,
    continueData,
    addToLibrary,
    updateLibraryStatus,
    removeFromLibrary,
    saveWatchProgress,
  } = useUserData();

  const rawId = String(params?.id || '');
  const queryEp = searchParams.get('ep');
  const queryAudio = searchParams.get('audio') || '';
  const querySource = searchParams.get('source') || '';
  const startTimeParam = Number(searchParams.get('t') || 0) || 0;

  const [media, setMedia] = useState<any>(initialMedia || null);
  const [loadingMedia, setLoadingMedia] = useState(!initialMedia);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>(
    Array.isArray(initialMedia?.episodes) ? initialMedia.episodes : []
  );
  const [activeEpNum, setActiveEpNum] = useState<string>(queryEp || '1');
  const [resumeSeconds, setResumeSeconds] = useState<number>(startTimeParam);
  const [epSearch, setEpSearch] = useState('');
  const [epView, setEpView] = useState<'grid' | 'list'>('grid');
  const [epChunk, setEpChunk] = useState(0);

  // Omni-Source Stream State (audio/server synced with useSettings + localStorage)
  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>([]);
  const [serversByAudio, setServersByAudio] = useState<Record<string, StreamServer[]>>({});
  const [activeAudio, setActiveAudio] = useState<string>(queryAudio || '');
  const [activeServerId, setActiveServerId] = useState<string>('');
  const [streamLoading, setStreamLoading] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [lightsOff, setLightsOff] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Live Player Settings (Single Source of Truth from SettingsProvider)
  const autoNext = settings.autoNext ?? true;
  const autoPlay = settings.autoPlay ?? true;
  const autoSkip = settings.autoSkip ?? settings.autoSkipOpEd ?? true;
  const autoSkipOutro = settings.autoSkipOutro ?? autoSkip;
  const resumeEnabled = settings.resumePlayback ?? true;
  const initialVolume = Math.max(
    0,
    Math.min(1, typeof settings.defaultVolume === 'number' ? settings.defaultVolume / 100 : 1)
  );

  // Monet & UI State
  const [monet, setMonet] = useState<MonetPalette | null>(null);
  const [related, setRelated] = useState<ExploreItem[]>([]);
  const [showListMenu, setShowListMenu] = useState(false);
  const [showServerMenu, setShowServerMenu] = useState(false);
  const [serverPings, setServerPings] = useState<
    Record<string, number | 'checking' | 'error'>
  >({});
  const [episodeProgress, setEpisodeProgress] = useState<Record<string, number>>({});
  const [charPage, setCharPage] = useState(0);
  const [selectedCast, setSelectedCast] = useState<CastModalData | null>(null);
  const listMenuRef = useRef<HTMLDivElement>(null);
  const serverMenuRef = useRef<HTMLDivElement>(null);
  const relatedScrollRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<OmniPlayerRef | null>(null);
  const lastSaveRef = useRef<number>(0);
  const lastLocalProgressRef = useRef<number>(0);
  const lastPlaybackRef = useRef<{ seconds: number; duration: number }>({
    seconds: 0,
    duration: 1440,
  });
  const failedServersRef = useRef<Set<string>>(new Set());
  const userPickedServerRef = useRef(false);
  const didAutoRestoreEpRef = useRef(false);
  const preferredAudioRef = useRef<string>(queryAudio || '');
  const preferredServerRef = useRef<string>('');

  const isDonghua =
    querySource === 'donghua' ||
    Boolean(media?.isDonghua) ||
    String(media?.countryOfOrigin || '').toUpperCase() === 'CN' ||
    String(media?.type || '').toLowerCase() === 'donghua';

  // Fetch full anime/donghua metadata + episodes client-side if SSR missed anything
  useEffect(() => {
    if (!rawId) return;
    let active = true;

    async function load() {
      if (!media) setLoadingMedia(true);
      try {
        if (querySource === 'donghua') {
          const res = await fetch(`/api/donghua/info/${encodeURIComponent(rawId)}`);
          if (res.ok) {
            const json = await res.json();
            if (active && json.data?.detail) {
              setMedia({
                id: rawId,
                title: json.data.detail.title,
                description: json.data.detail.synopsis || '',
                poster: json.data.detail.image || '/images/no-poster.png',
                countryOfOrigin: 'CN',
                type: 'Donghua',
                genres: json.data.detail.genres || [],
                isDonghua: true,
              });
              if (Array.isArray(json.data.episodes) && json.data.episodes.length > 0) {
                setEpisodes(json.data.episodes);
              }
            }
          }
        } else {
          const info = await AnimeService.getAnimeInfo(rawId);
          if (active && info) {
            setMedia(info);
            if (Array.isArray(info.episodes) && info.episodes.length > 0) {
              setEpisodes(info.episodes);
            } else {
              const epsRes = await AnimeService.getEpisodes(String(info.id || rawId)).catch(() => null);
              if (active && Array.isArray(epsRes) && epsRes.length > 0) {
                setEpisodes(epsRes as any);
              }
            }
          }
        }
      } catch {}
      finally {
        if (active) setLoadingMedia(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [rawId, querySource]);

  // Extract poster-adapted Monet palette
  useEffect(() => {
    if (!media) return;
    let active = true;
    const fallback = buildMonetPalette(fallbackSeedFromString(media.title || rawId));
    setMonet(fallback);
    const poster = media.poster || media.image;
    if (poster && !String(poster).includes('no-poster')) {
      extractMonetSeed(poster, String(media.id || rawId), media.title || '')
        .then((seed) => {
          if (active) setMonet(buildMonetPalette(seed));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [media?.id, media?.poster, media?.image, media?.title, rawId]);

  // Canonical series ID used consistently across localStorage & Supabase
  const seriesId = String(media?.id || rawId).trim();

  // Keep preference refs synced with Settings + localStorage (no stale closure resets)
  useEffect(() => {
    const storedAudio = queryAudio || readStoredPref(PREF_AUDIO_KEY) || settings.audio || settings.defaultAudio || '';
    const storedServer = readStoredPref(PREF_SERVER_KEY) || settings.server || settings.defaultServer || '';
    if (storedAudio && !preferredAudioRef.current) preferredAudioRef.current = storedAudio;
    if (storedServer && !preferredServerRef.current) preferredServerRef.current = storedServer;
    if (settingsLoaded) {
      if (!queryAudio && !readStoredPref(PREF_AUDIO_KEY) && (settings.audio || settings.defaultAudio)) {
        preferredAudioRef.current = settings.audio || settings.defaultAudio || '';
      }
      if (!readStoredPref(PREF_SERVER_KEY) && (settings.server || settings.defaultServer)) {
        preferredServerRef.current = settings.server || settings.defaultServer || '';
      }
      if (typeof settings.dimMode === 'boolean') setLightsOff(settings.dimMode);
    }
  }, [queryAudio, settingsLoaded, settings.audio, settings.defaultAudio, settings.server, settings.defaultServer, settings.dimMode]);

  // Restore last watched episode automatically when revisiting /play/[id] without ?ep=
  useEffect(() => {
    if (didAutoRestoreEpRef.current || !seriesId) return;
    if (queryEp) {
      didAutoRestoreEpRef.current = true;
      setActiveEpNum(queryEp);
      return;
    }
    const localResume = readLocalResumeEntry(seriesId) || readLocalResumeEntry(rawId);
    const dbResume = continueData.find(
      (c: any) => String(c.anime_id || c.id) === seriesId || String(c.anime_id || c.id) === rawId
    );
    const merged = mergeContinueWatchingRecord(localResume, dbResume);
    if (merged) {
      didAutoRestoreEpRef.current = true;
      const savedEp = Number(merged.episode_number || merged.episodeNumber || merged.episode || 1);
      if (savedEp > 0) {
        const hasNext =
          episodes.length > 0 && episodes.some((e) => Number(e.number) === savedEp + 1);
        const targetEp = merged.is_completed && hasNext ? savedEp + 1 : savedEp;
        setActiveEpNum(String(targetEp));
      }
      if (merged.last_server && !preferredServerRef.current) {
        preferredServerRef.current = String(merged.last_server);
      }
      if (merged.last_audio && !queryAudio && !preferredAudioRef.current) {
        preferredAudioRef.current = String(merged.last_audio);
      }
    } else if (episodes.length > 0) {
      didAutoRestoreEpRef.current = true;
      setActiveEpNum(String(episodes[0].number || 1));
    }
  }, [queryEp, seriesId, rawId, continueData, episodes, queryAudio]);

  // Compute resume timestamp (seconds) whenever active episode or resumePlayback changes
  useEffect(() => {
    if (startTimeParam > 0) {
      setResumeSeconds(startTimeParam);
      lastPlaybackRef.current = { seconds: startTimeParam, duration: 1440 };
      return;
    }
    if (!resumeEnabled) {
      setResumeSeconds(0);
      lastPlaybackRef.current = { seconds: 0, duration: 1440 };
      return;
    }
    const localSec =
      readLocalEpisodeSeconds(seriesId, activeEpNum) ||
      readLocalEpisodeSeconds(rawId, activeEpNum);
    if (localSec > 3) {
      setResumeSeconds(localSec);
      lastPlaybackRef.current = { seconds: localSec, duration: 1440 };
      return;
    }
    const dbMatch = continueData.find(
      (c: any) =>
        (String(c.anime_id || c.id) === seriesId || String(c.anime_id || c.id) === rawId) &&
        String(c.episode || c.episode_number || '') === String(activeEpNum) &&
        !c.is_completed
    );
    const dbSec = Number(dbMatch?.progressSeconds || 0);
    setResumeSeconds(dbSec > 3 ? dbSec : 0);
    lastPlaybackRef.current = {
      seconds: dbSec > 3 ? dbSec : 0,
      duration: Number(dbMatch?.duration || 1440),
    };
  }, [seriesId, rawId, activeEpNum, startTimeParam, resumeEnabled, continueData]);

  // Also hydrate remote per-episode progress & exact timestamp from Supabase for cross-device consistency
  useEffect(() => {
    if (!user || !supabase || !seriesId) return;
    let active = true;
    (supabase.from('user_continue_watching') as any)
      .select('episode_id, episode_number, progress, duration, is_completed, last_server, last_updated')
      .eq('user_id', user.id)
      .eq('anime_id', seriesId)
      .then(({ data }: any) => {
        if (!active || !Array.isArray(data) || data.length === 0) return;
        const pctUpdates: Record<string, number> = {};
        for (const row of data) {
          const epKey = String(row.episode_number || '');
          if (!epKey) continue;
          const dur = Number(row.duration || 1440);
          const sec = Number(row.progress || 0);
          const pct = row.is_completed ? 100 : Math.min(100, Math.round((sec / dur) * 100));
          pctUpdates[epKey] = pct;

          if (
            resumeEnabled &&
            !startTimeParam &&
            epKey === String(activeEpNum) &&
            !row.is_completed &&
            sec > 3 &&
            sec / dur < 0.94
          ) {
            const localSec = readLocalEpisodeSeconds(seriesId, activeEpNum);
            if (sec > localSec + 3) {
              setResumeSeconds(sec);
              lastPlaybackRef.current = { seconds: sec, duration: dur };
            }
          }
          if (row.last_server && !preferredServerRef.current) {
            preferredServerRef.current = String(row.last_server);
          }
        }
        if (Object.keys(pctUpdates).length > 0) {
          setEpisodeProgress((prev) => {
            const merged = { ...prev };
            for (const [k, v] of Object.entries(pctUpdates)) {
              merged[k] = Math.max(merged[k] || 0, v);
            }
            return merged;
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, seriesId, activeEpNum, resumeEnabled, startTimeParam]);

  // Omni-Source Stream Fetch (Sub + EN Dub + HI Dub + Donghua HD/4K HLS + Embeds)
  useEffect(() => {
    if (!media?.title && !media?.idMal) return;
    let active = true;
    const controller = new AbortController();
    failedServersRef.current.clear();

    async function loadStreams() {
      setStreamLoading(true);
      setStreamError(null);

      try {
        const wantedAudio =
          queryAudio ||
          preferredAudioRef.current ||
          readStoredPref(PREF_AUDIO_KEY) ||
          settings.audio ||
          settings.defaultAudio ||
          '';

        const sp = new URLSearchParams();
        if (media?.idMal || media?.malId) sp.set('malId', String(media.idMal || media.malId));
        if (media?.title) sp.set('title', String(media.title));
        sp.set('ep', String(activeEpNum || 1));
        sp.set('country', isDonghua ? 'CN' : String(media?.countryOfOrigin || 'JP'));
        if (wantedAudio) sp.set('audio', wantedAudio);

        const res = await fetch(`/api/anime/stream?${sp.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Stream resolver unavailable');
        const json = await res.json();
        const data = json?.data;
        if (!active || !data) return;

        const tracks: AudioTrackOption[] = data.audioTracks || [];
        const srvMap: Record<string, StreamServer[]> = data.servers || {};
        setAudioTracks(tracks);
        setServersByAudio(srvMap);

        // Consistently restore preferred audio track when playable
        let chosenAudio = wantedAudio || data.activeAudio || tracks[0]?.id || 'jp';
        if (chosenAudio === 'sub') chosenAudio = tracks[0]?.id || 'jp';
        if (!srvMap[chosenAudio]?.length) {
          const firstPlayable = tracks.find((t) => (srvMap[t.id] || []).length > 0);
          chosenAudio = firstPlayable?.id || chosenAudio;
        }
        setActiveAudio(chosenAudio);

        // Consistently restore preferred server (exact name/id, or legacy hd-1/hd-2 alias)
        const list = srvMap[chosenAudio] || [];
        const wantedServer =
          preferredServerRef.current ||
          readStoredPref(PREF_SERVER_KEY) ||
          settings.server ||
          settings.defaultServer ||
          '';
        const picked = pickPreferredServer(list, wantedServer);
        if (picked) {
          setActiveServerId(picked.serverId);
        } else {
          setActiveServerId('');
          setStreamError('No playable stream found for this episode yet.');
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        if (active) setStreamError(err?.message || 'Could not load streams.');
      } finally {
        if (active) setStreamLoading(false);
      }
    }

    loadStreams();
    return () => {
      active = false;
      controller.abort();
    };
  }, [media?.title, media?.idMal, media?.malId, media?.countryOfOrigin, activeEpNum, isDonghua, queryAudio]);

  // Fetch Related Suggestions (24+ titles to pair with recommendations in horizontal rail)
  useEffect(() => {
    if (!media?.title) return;
    let active = true;
    const baseQuery = String(media.genres?.[0] || media.title.split(' ')[0] || 'action');
    fetch(`/api/explore?realm=${isDonghua ? 'donghua' : 'anime'}&q=${encodeURIComponent(baseQuery)}&limit=28`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.items)) return;
        const filtered = json.items
          .filter((it: ExploreItem) => String(it.id) !== String(media.id || rawId))
          .slice(0, 24);
        setRelated(filtered);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [media?.id, media?.title, isDonghua, rawId]);

  useEffect(() => {
    if (!showListMenu && !showServerMenu) return;
    const onDown = (e: MouseEvent) => {
      if (showListMenu && listMenuRef.current && !listMenuRef.current.contains(e.target as Node)) {
        setShowListMenu(false);
      }
      if (
        showServerMenu &&
        serverMenuRef.current &&
        !serverMenuRef.current.contains(e.target as Node)
      ) {
        setShowServerMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowListMenu(false);
        setShowServerMenu(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showListMenu, showServerMenu]);

  const currentServers = serversByAudio[activeAudio] || [];
  // Strict tier-first ranking: working m3u8 -> working mp4 -> working embed (lowest ping first in each tier), errors last
  const rankedServers = useMemo(() => {
    if (currentServers.length <= 1) return currentServers;
    const rank = (s: StreamServer) => (s.type === 'm3u8' ? 0 : s.type === 'mp4' ? 1 : 2);
    return [...currentServers].sort((a, b) => {
      const pa = serverPings[a.serverId];
      const pb = serverPings[b.serverId];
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
  }, [currentServers, serverPings]);

  const activeServer = useMemo(() => {
    const picked = rankedServers.find((s) => s.serverId === activeServerId);
    if (picked && serverPings[picked.serverId] !== 'error') return picked;
    // Never stay stuck on a timed-out/broken server if a working server is available
    const firstWorking = rankedServers.find((s) => serverPings[s.serverId] !== 'error');
    return firstWorking || picked || rankedServers[0] || null;
  }, [rankedServers, activeServerId, serverPings]);

  const measureServerPings = useCallback(async (servers: StreamServer[], autoPickBest = false) => {
    if (!servers.length) return;
    setServerPings((prev) => {
      const next = { ...prev };
      for (const s of servers) next[s.serverId] = 'checking';
      return next;
    });

    const results: Array<{ serverId: string; type: StreamServer['type']; ms: number }> = [];
    await Promise.allSettled(
      servers.map(async (srv) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4500);
        const start = performance.now();
        try {
          if (srv.type === 'embed') {
            await fetch(srv.url, {
              method: 'HEAD',
              mode: 'no-cors',
              signal: controller.signal,
            });
          } else {
            const target =
              srv.url.startsWith('/api/proxy') || !srv.url.startsWith('http')
                ? srv.url
                : `/api/proxy?url=${encodeURIComponent(srv.url)}${srv.referer ? `&referer=${encodeURIComponent(srv.referer)}` : ''}`;
            const res = await fetch(target, {
              method: 'GET',
              headers: { Range: 'bytes=0-1' },
              signal: controller.signal,
            });
            if (!res.ok) throw new Error('Bad status');
          }
          const ms = Math.max(12, Math.round(performance.now() - start));
          results.push({ serverId: srv.serverId, type: srv.type, ms });
          setServerPings((prev) => {
            const next = { ...prev, [srv.serverId]: ms };
            // Start immediately on first working server, and replace if currently stuck on a failed one
            if (autoPickBest && !userPickedServerRef.current) {
              setActiveServerId((curr) => (!curr || next[curr] === 'error' ? srv.serverId : curr));
            }
            return next;
          });
        } catch {
          setServerPings((prev) => {
            const next: Record<string, number | 'checking' | 'error'> = { ...prev, [srv.serverId]: 'error' };
            if (autoPickBest && !userPickedServerRef.current) {
              const fallback = servers.find((c) => c.serverId !== srv.serverId && next[c.serverId] !== 'error');
              if (fallback) {
                setActiveServerId((curr) => (curr === srv.serverId ? fallback.serverId : curr));
              }
            }
            return next;
          });
        } finally {
          clearTimeout(timeout);
        }
      })
    );
  }, []);

  useEffect(() => {
    if (currentServers.length === 0) return;
    measureServerPings(currentServers, true);
  }, [activeAudio, activeEpNum, currentServers.length, measureServerPings]);

  const epIndex = episodes.findIndex((e) => String(e.number) === String(activeEpNum));
  const currentEpisodeObj = epIndex >= 0 ? episodes[epIndex] : null;
  const prevEp = epIndex > 0 ? episodes[epIndex - 1] : null;
  const nextEp =
    epIndex >= 0 && epIndex < episodes.length - 1 ? episodes[epIndex + 1] : null;

  // Unified progress persistence helper (local + outbox + Supabase + Home/Library)
  const persistProgressSnapshot = useCallback(
    (seconds: number, duration: number, completed = false) => {
      if (!media?.id && !rawId) return;
      const safeDur = duration > 0 ? duration : lastPlaybackRef.current.duration || 1440;
      const safeSec = Math.max(0, seconds);
      if (!completed && safeSec < 2) return;

      const pct = completed ? 100 : Math.min(100, Math.round((safeSec / safeDur) * 100));
      setEpisodeProgress((prev) => {
        const key = String(activeEpNum);
        const prevVal = prev[key] || 0;
        const nextVal = prevVal >= 88 && pct < 88 ? prevVal : pct;
        if (Math.abs(nextVal - prevVal) < 1) return prev;
        return { ...prev, [key]: nextVal };
      });

      const currentEpId = String(currentEpisodeObj?.id || `${seriesId}::${activeEpNum}`);
      saveWatchProgress({
        anime_id: seriesId,
        title: media?.title || 'Anime',
        poster: media?.poster || media?.image || '',
        episode_id: currentEpId,
        episode_number: Number(activeEpNum) || 1,
        progress_seconds: safeSec,
        duration_seconds: safeDur,
        total_episodes: episodes.length || media?.totalEpisodes || 1,
        type: isDonghua ? 'Donghua' : media?.type || 'TV',
        media_type: isDonghua ? 'donghua' : 'anime',
        last_server: activeServer?.serverName || preferredServerRef.current || null,
        last_audio: activeAudio || preferredAudioRef.current || null,
        is_completed: completed || pct >= 88,
      });
    },
    [
      media,
      rawId,
      seriesId,
      activeEpNum,
      currentEpisodeObj?.id,
      episodes.length,
      isDonghua,
      activeServer?.serverName,
      activeAudio,
      saveWatchProgress,
    ]
  );

  // Switch episode while flushing current episode timestamp first
  const switchEpisode = useCallback(
    (epNumber: string | number) => {
      playTapSound();
      const liveSec = playerRef.current?.getCurrentTime() || lastPlaybackRef.current.seconds || 0;
      const liveDur = playerRef.current?.getDuration() || lastPlaybackRef.current.duration || 1440;
      if (liveSec > 3) {
        persistProgressSnapshot(liveSec, liveDur, false);
      }
      const nextNum = String(epNumber);
      userPickedServerRef.current = false;
      setActiveEpNum(nextNum);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('ep', nextNum);
        url.searchParams.delete('t');
        window.history.replaceState(null, '', url.toString());
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [persistProgressSnapshot]
  );

  // Hydrate per-episode progress pills from localStorage on mount/series change
  useEffect(() => {
    if (typeof window === 'undefined' || !seriesId) return;
    const saved = {
      ...readLocalEpisodeProgressMap(rawId),
      ...readLocalEpisodeProgressMap(seriesId),
    };
    if (Object.keys(saved).length > 0) {
      setEpisodeProgress((prev) => ({ ...saved, ...prev }));
    }
  }, [seriesId, rawId]);

  // Flush playback position immediately on reload, tab hide, or unmount
  useEffect(() => {
    const flushNow = () => {
      const liveSec = playerRef.current?.getCurrentTime() || lastPlaybackRef.current.seconds || 0;
      const liveDur = playerRef.current?.getDuration() || lastPlaybackRef.current.duration || 1440;
      if (liveSec > 3) {
        persistProgressSnapshot(liveSec, liveDur, false);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      flushNow();
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [persistProgressSnapshot]);

  // Sync Continue Watching progress (fast local + outbox coalescing)
  const handleProgress = useCallback(
    (state: { playedSeconds: number; duration?: number }) => {
      const now = Date.now();
      const dur = state.duration && state.duration > 0 ? state.duration : lastPlaybackRef.current.duration || 1440;
      const sec = Math.max(0, state.playedSeconds || 0);
      lastPlaybackRef.current = { seconds: sec, duration: dur };

      if (sec > 2 && now - lastLocalProgressRef.current >= 1200) {
        lastLocalProgressRef.current = now;
        persistProgressSnapshot(sec, dur, false);
      }
    },
    [persistProgressSnapshot]
  );

  // Persist user's explicit audio & server choices consistently everywhere
  const handleSelectAudio = useCallback(
    (trackId: string) => {
      playTapSound();
      preferredAudioRef.current = trackId;
      writeStoredPref(PREF_AUDIO_KEY, trackId);
      userPickedServerRef.current = false;
      setActiveAudio(trackId);
      updateSetting('audio', trackId);
      updateSetting('defaultAudio', trackId as any);

      const candidates = serversByAudio[trackId] || [];
      const picked = pickPreferredServer(
        candidates,
        preferredServerRef.current || readStoredPref(PREF_SERVER_KEY) || settings.server
      );
      if (picked) {
        setActiveServerId(picked.serverId);
      }
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('audio', trackId);
        window.history.replaceState(null, '', url.toString());
      }
    },
    [serversByAudio, settings.server, updateSetting]
  );

  const handleSelectServer = useCallback(
    (srv: StreamServer) => {
      playTapSound();
      userPickedServerRef.current = true;
      preferredServerRef.current = srv.serverName;
      writeStoredPref(PREF_SERVER_KEY, srv.serverName);
      setActiveServerId(srv.serverId);
      updateSetting('server', srv.serverName);
      setShowServerMenu(false);
    },
    [updateSetting]
  );

  // Forward OmniPlayer settings changes (volume, speed, quality) to global SettingsProvider
  const handlePlayerSettingsChange = useCallback(
    (key: string, value: any) => {
      if (key === 'volume' && typeof value === 'number') {
        updateSetting('defaultVolume', Math.round(Math.max(0, Math.min(1, value)) * 100));
      } else if (key === 'autoPlay') {
        updateSetting('autoPlay', Boolean(value));
      } else if (key === 'autoNext') {
        updateSetting('autoNext', Boolean(value));
      } else if (key === 'autoSkip') {
        updateSetting('autoSkip', Boolean(value));
        updateSetting('autoSkipOpEd', Boolean(value));
      } else if (key === 'autoSkipOutro') {
        updateSetting('autoSkipOutro', Boolean(value));
      } else if (key === 'quality' && typeof value === 'number') {
        const qMap: Record<number, '1080p' | '720p' | '480p' | 'Auto'> = {
          [-1]: 'Auto',
        };
        if (qMap[value]) updateSetting('defaultQuality', qMap[value]);
      }
    },
    [updateSetting]
  );

  // Watchlist Integration
  const savedItem = useMemo(
    () => watchlist.find((w: any) => String(w.anime_id || w.id) === String(media?.id || rawId)),
    [watchlist, media?.id, rawId]
  );

  const handleWatchlistStatus = async (status: string) => {
    playTapSound();
    if (!media) return;
    if (!savedItem) {
      addToLibrary({
        id: String(media.id || rawId),
        title: media.title || 'Anime',
        image: media.poster || media.image || '',
        status,
        media_type: isDonghua ? 'donghua' : 'anime',
        total_episodes: episodes.length || 0,
      });
    } else {
      updateLibraryStatus(String(media.id || rawId), status);
    }
    toast.success(`Saved to ${status.replace(/_/g, ' ')}`);
    setShowListMenu(false);
  };

  // Filtered & Chunked Episodes
  const totalChunks = Math.max(1, Math.ceil(episodes.length / CHUNK_SIZE));
  const filteredEpisodes = useMemo(() => {
    const q = epSearch.trim().toLowerCase();
    if (q) {
      return episodes.filter(
        (e) =>
          String(e.number).toLowerCase().includes(q) ||
          String(e.title || '').toLowerCase().includes(q)
      );
    }
    const start = epChunk * CHUNK_SIZE;
    return episodes.slice(start, start + CHUNK_SIZE);
  }, [episodes, epSearch, epChunk]);

  const palette = monet || buildMonetPalette(fallbackSeedFromString(media?.title || rawId));
  const posterUrl = getSafeImageUrl(media?.poster || media?.image || '/images/no-poster.png');
  const displayTitle = media?.title || 'Loading...';
  const synopsis = cleanText(media?.description);
  const year = media?.year || (media?.releaseDate ? String(media.releaseDate).match(/\d{4}/)?.[0] : '');

  return (
    <div
      className="relative flex min-h-screen w-full flex-col text-white font-sans safe-top overflow-x-clip transition-colors duration-700"
      style={{ backgroundColor: palette.surface }}
    >
      {/* Full-Page Poster-Adapted Monet Atmosphere */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-700"
        style={{
          background: `radial-gradient(ellipse 90% 62% at 18% 6%, ${palette.ambientGlow} 0%, transparent 62%), radial-gradient(ellipse 80% 58% at 88% 36%, ${palette.ambientGlowSoft} 0%, transparent 68%), radial-gradient(ellipse 85% 60% at 50% 100%, ${palette.ambientGlowSoft} 0%, transparent 72%)`,
        }}
      />
      {posterUrl && !posterUrl.includes('no-poster') && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[560px] overflow-hidden opacity-[0.18]"
        >
          <img
            src={posterUrl}
            alt=""
            className="hidden sm:block h-full w-full scale-110 object-cover object-top blur-[60px] saturate-125"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(180deg, transparent 0%, ${palette.surface} 100%)`,
            }}
          />
        </div>
      )}

      {/* Lights-Off Focus Dim Overlay */}
      {lightsOff && (
        <div
          onClick={() => setLightsOff(false)}
          aria-label="Turn lights back on"
          className="fixed inset-0 z-40 bg-black/[0.86] backdrop-blur-sm transition-opacity duration-300 cursor-pointer"
        />
      )}

      <div className="relative z-10 w-full flex-1 px-3 pb-28 pt-2 sm:px-5 space-y-5">
        {/* ── 1. Compact Header Row ── */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                playTapSound();
                router.back();
              }}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.08] px-3.5 text-[13px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/[0.15] active:scale-95 cursor-pointer"
            >
              <KagemiIcon name="chevron-left" size={16} />
              <span className="hidden sm:inline">Back</span>
            </button>
            <div className="min-w-0">
              <p className="truncate text-[14.5px] sm:text-[16px] font-semibold leading-tight text-white">
                {displayTitle}
              </p>
              <p className="truncate text-[12px] leading-tight text-white/50">
                Episode {activeEpNum}
                {currentEpisodeObj?.title &&
                currentEpisodeObj.title.trim().toLowerCase() !== `episode ${activeEpNum}`.toLowerCase() &&
                currentEpisodeObj.title.trim().toLowerCase() !== `ep ${activeEpNum}`.toLowerCase()
                  ? ` · ${currentEpisodeObj.title.trim()}`
                  : ''}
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
              onClick={() => {
                playTapSound();
                if (typeof navigator !== 'undefined' && navigator.share) {
                  navigator.share({ title: displayTitle, url: window.location.href }).catch(() => {});
                } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(window.location.href);
                  toast.success('Link copied');
                }
              }}
              aria-label="Share"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white/85 backdrop-blur-md transition-colors hover:bg-white/[0.15] cursor-pointer"
            >
              <KagemiIcon name="send" size={15} />
            </button>
          </div>
        </header>

        {/* ── 2. Theater Player + Pinned Episodes Panel (z-40 keeps Server dropdown above info card) ── */}
        <div className="relative z-40 grid w-full grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Player + Controls Column */}
          <div className={cn('flex flex-col gap-3.5 lg:col-span-8', lightsOff && 'relative z-50')}>
            <div className="relative aspect-video w-full overflow-hidden rounded-[26px] bg-black shadow-[0_28px_80px_rgba(0,0,0,0.82)]">
              {streamLoading ? (
                <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden">
                  {/* Soft blurred poster wash matching page Monet palette */}
                  {posterUrl && !posterUrl.includes('no-poster') && (
                    <img
                      src={posterUrl}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-[0.18] blur-[44px] saturate-150"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `radial-gradient(circle at 50% 45%, ${palette.ambientGlow} 0%, rgba(9,9,11,0.82) 70%)`,
                    }}
                  />
                  <KagemiPlayerLoader
                    text="Resolving stream..."
                    accentColor={palette.primary}
                    className="relative z-10"
                  />
                </div>
              ) : activeServer?.url ? (
                <OmniPlayer
                  ref={playerRef}
                  key={`${activeServer.serverId}-${activeEpNum}-${reloadKey}`}
                  url={activeServer.url}
                  episodeId={String(currentEpisodeObj?.id || `${seriesId}::${activeEpNum}`)}
                  title={`${displayTitle} · Ep ${activeEpNum}`}
                  poster={posterUrl}
                  subtitles={activeServer.tracks || []}
                  intro={activeServer.intro || undefined}
                  outro={activeServer.outro || undefined}
                  referer={activeServer.referer || null}
                  isEmbed={activeServer.type === 'embed'}
                  isM3U8={activeServer.type === 'm3u8'}
                  iframeUrl={activeServer.type === 'embed' ? activeServer.url : null}
                  autoPlay={autoPlay}
                  autoSkip={autoSkip}
                  autoSkipOutro={autoSkipOutro}
                  initialVolume={initialVolume}
                  audioTrack={activeAudio}
                  serverName={activeServer.serverName}
                  accentColor={palette.primary}
                  startTime={resumeSeconds}
                  animeTitle={displayTitle}
                  currentEpisodeNumber={activeEpNum}
                  totalEpisodes={media?.totalEpisodes || episodes.length}
                  status={media?.info?.status || media?.status || ''}
                  nextAiringEpisode={media?.nextAiringEpisode || media?.info?.nextAiringEpisode || null}
                  hasNext={Boolean(nextEp)}
                  onNext={() => nextEp && switchEpisode(nextEp.number)}
                  onPause={() => {
                    const sec = playerRef.current?.getCurrentTime() || lastPlaybackRef.current.seconds || 0;
                    const dur = playerRef.current?.getDuration() || lastPlaybackRef.current.duration || 1440;
                    if (sec > 3) persistProgressSnapshot(sec, dur, false);
                  }}
                  onSeek={(sec) => {
                    const dur = playerRef.current?.getDuration() || lastPlaybackRef.current.duration || 1440;
                    lastPlaybackRef.current = { seconds: sec, duration: dur };
                    if (sec > 3) persistProgressSnapshot(sec, dur, false);
                  }}
                  onSettingsChange={handlePlayerSettingsChange}
                  onEnded={() => {
                    const dur = playerRef.current?.getDuration() || lastPlaybackRef.current.duration || 1440;
                    persistProgressSnapshot(dur, dur, true);
                    if (autoNext && nextEp) switchEpisode(nextEp.number);
                  }}
                  onError={() => {
                    failedServersRef.current.add(activeServer.serverId);
                    const baseKey = (raw: string) =>
                      String(raw || '')
                        .toLowerCase()
                        .replace(/\([^)]*\)/g, '')
                        .replace(/\b(hls|mp4|direct|backup|copy|embed)\b/g, '')
                        .replace(/\s+\d+$/, '')
                        .replace(/[^a-z0-9]/g, '');
                    const failedBase = baseKey(activeServer.serverName);
                    // Only auto-replace with a working copy of the SAME server
                    const sameServerCopy = currentServers.find(
                      (s) =>
                        !failedServersRef.current.has(s.serverId) &&
                        baseKey(s.serverName) === failedBase
                    );
                    if (sameServerCopy) {
                      setActiveServerId(sameServerCopy.serverId);
                      toast.info(`Switched to backup ${sameServerCopy.serverName}`);
                      return;
                    }
                    toast.error(`${activeServer.serverName} failed — pick another server`);
                  }}
                  onProgress={handleProgress}
                />
              ) : (
                <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-6 text-center">
                  {/* Soft blurred poster wash matching page Monet palette */}
                  <img
                    src={posterUrl}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-[0.14] blur-[44px]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `radial-gradient(circle at 50% 42%, ${palette.ambientGlow} 0%, rgba(9,9,11,0.78) 65%)`,
                    }}
                  />

                  <div className="relative z-10 flex max-w-md flex-col items-center">
                    <KagemiIcon
                      name="tv"
                      size={68}
                      active
                      className="mb-4 text-white/90 drop-shadow-[0_12px_28px_rgba(0,0,0,0.55)]"
                    />

                    <h2 className="pb-0.5 text-[22px] sm:text-[26px] font-semibold leading-[1.15] tracking-tight text-white">
                      Episode {activeEpNum} unavailable
                    </h2>

                    <p className="mt-2 text-[13.5px] leading-relaxed text-white/58">
                      {streamError ||
                        'We could not find a playable stream for this episode yet. It may not have aired or mirrored yet.'}
                    </p>

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setReloadKey((k) => k + 1);
                          setStreamError(null);
                          setStreamLoading(true);
                          const sp = new URLSearchParams();
                          if (media?.idMal || media?.malId)
                            sp.set('malId', String(media.idMal || media.malId));
                          if (media?.title) sp.set('title', String(media.title));
                          sp.set('ep', String(activeEpNum || 1));
                          sp.set('country', isDonghua ? 'CN' : String(media?.countryOfOrigin || 'JP'));
                          if (activeAudio) sp.set('audio', activeAudio);
                          fetch(`/api/anime/stream?${sp.toString()}`)
                            .then((r) => (r.ok ? r.json() : null))
                            .then((json) => {
                              const data = json?.data;
                              if (data) {
                                setAudioTracks(data.audioTracks || []);
                                setServersByAudio(data.servers || {});
                                const list = data.servers?.[activeAudio] || [];
                                if (list.length > 0) setActiveServerId(list[0].serverId);
                                else setStreamError('No playable stream found for this episode yet.');
                              }
                            })
                            .catch(() => setStreamError('Retry failed. Please try again.'))
                            .finally(() => setStreamLoading(false));
                        }}
                        className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
                      >
                        <KagemiIcon name="refresh" size={14} />
                        <span>Retry</span>
                      </button>

                      {prevEp && (
                        <button
                          type="button"
                          onClick={() => switchEpisode(prevEp.number)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.1] px-4 text-[13.5px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/[0.18] cursor-pointer"
                        >
                          <KagemiIcon name="chevron-left" size={14} />
                          <span>Ep {prevEp.number}</span>
                        </button>
                      )}

                      {nextEp && (
                        <button
                          type="button"
                          onClick={() => switchEpisode(nextEp.number)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.1] px-4 text-[13.5px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/[0.18] cursor-pointer"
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

            {/* Unified Full Toolbox + Audio + Server Strip */}
            <div
              className="relative z-30 flex flex-col gap-3 rounded-[24px] px-3.5 py-3.5 sm:gap-3.5 sm:rounded-[28px] sm:px-5 sm:py-4.5 sm:backdrop-blur-xl"
              style={{
                backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 76%, transparent)`,
              }}
            >
              {/* Row 1: Prev/Next + Full Player Toolbox */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!prevEp}
                    onClick={() => prevEp && switchEpisode(prevEp.number)}
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-white/[0.08] px-3.5 text-[12.5px] font-semibold text-white/90 transition-colors hover:bg-white/[0.15] disabled:opacity-30 cursor-pointer"
                  >
                    <KagemiIcon name="chevron-left" size={14} />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={!nextEp}
                    onClick={() => nextEp && switchEpisode(nextEp.number)}
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-white/[0.08] px-3.5 text-[12.5px] font-semibold text-white/90 transition-colors hover:bg-white/[0.15] disabled:opacity-30 cursor-pointer"
                  >
                    <span>Next</span>
                    <KagemiIcon name="chevron-right" size={14} />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      updateSetting('autoPlay', !autoPlay);
                    }}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer',
                      autoPlay
                        ? 'bg-white/[0.14] text-white'
                        : 'bg-white/[0.05] text-white/50 hover:text-white'
                    )}
                    title="Auto-play episodes"
                  >
                    <KagemiIcon name="play" size={12} active={autoPlay} />
                    <span className="hidden sm:inline">Auto-play</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      updateSetting('autoNext', !autoNext);
                    }}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer',
                      autoNext
                        ? 'bg-[#f3e6cc]/[0.16] text-[#f3e6cc]'
                        : 'bg-white/[0.05] text-white/50 hover:text-white'
                    )}
                    title="Auto-advance to next episode"
                  >
                    <KagemiIcon name="arrow-right" size={13} />
                    <span className="hidden sm:inline">Auto-next</span>
                  </button>

                  <button
                    type="button"
                    disabled={activeServer?.type === 'embed'}
                    onClick={() => {
                      if (activeServer?.type === 'embed') return;
                      playTapSound();
                      const nextVal = !autoSkip;
                      updateSetting('autoSkip', nextVal);
                      updateSetting('autoSkipOpEd', nextVal);
                      updateSetting('autoSkipOutro', nextVal);
                    }}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors',
                      activeServer?.type === 'embed'
                        ? 'bg-white/[0.04] text-white/30 opacity-50 cursor-not-allowed'
                        : autoSkip
                          ? 'bg-white/[0.14] text-white cursor-pointer'
                          : 'bg-white/[0.05] text-white/50 hover:text-white cursor-pointer'
                    )}
                    title={
                      activeServer?.type === 'embed'
                        ? 'Auto-skip is unavailable on embed servers'
                        : 'Auto-skip intro and outro'
                    }
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="h-[14px] w-[14px] shrink-0"
                      aria-hidden="true"
                    >
                      <path d="M3.5 6.4c0-1 1.1-1.65 1.98-1.12l6.2 3.7c.85.5.85 1.74 0 2.24l-6.2 3.7C4.6 15.45 3.5 14.8 3.5 13.8V6.4z" transform="translate(0 1.9)" />
                      <path d="M11.5 6.4c0-1 1.1-1.65 1.98-1.12l6.2 3.7c.85.5.85 1.74 0 2.24l-6.2 3.7c-.88.53-1.98-.12-1.98-1.12V6.4z" transform="translate(0 1.9)" />
                    </svg>
                    <span className="hidden sm:inline">Skip Intro / Outro</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      const nextVal = !lightsOff;
                      setLightsOff(nextVal);
                      updateSetting('dimMode', nextVal);
                    }}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer',
                      lightsOff
                        ? 'bg-white text-[#09090b]'
                        : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.14] hover:text-white'
                    )}
                    title="Toggle focus mode (lights off)"
                  >
                    <KagemiIcon name={lightsOff ? 'sun' : 'moon'} size={14} active={lightsOff} />
                    <span className="hidden md:inline">{lightsOff ? 'Lights on' : 'Lights'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      setReloadKey((k) => k + 1);
                      toast.success('Reloading stream');
                    }}
                    aria-label="Reload stream"
                    title="Reload stream"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/75 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
                  >
                    <KagemiIcon name="refresh" size={14} />
                  </button>

                  <Link
                    href={`/rooms?title=${encodeURIComponent(displayTitle)}`}
                    onClick={() => playTapSound()}
                    aria-label="Watch party"
                    title="Start Watchroom"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/75 transition-colors hover:bg-white/[0.14] hover:text-white"
                  >
                    <KagemiIcon name="watch-party" size={15} />
                  </Link>

                  <Link
                    href={`/download/anime/${encodeURIComponent(String(media?.id || rawId))}?ep=${encodeURIComponent(String(activeEpNum))}`}
                    onClick={() => playTapSound()}
                    aria-label="Download episode"
                    title="Download episode"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 sm:px-3.5 text-[12.5px] font-semibold text-white/75 transition-colors hover:bg-white/[0.14] hover:text-white"
                  >
                    <KagemiIcon name="download" size={15} />
                    <span className="hidden sm:inline">Download</span>
                  </Link>
                </div>
              </div>

              {/* Row 2: Audio Tracks (auto-shrinks to hide unavailable) + Next Premiere Timer + ALL Playable Servers */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {(() => {
                    const playableAudioTracks = audioTracks.filter(
                      (t) => (serversByAudio[t.id] || []).length > 0
                    );
                    if (playableAudioTracks.length === 0) return null;
                    return (
                      <motion.div
                        layout
                        className="inline-flex flex-wrap items-center gap-1 rounded-full bg-white/[0.05] p-1"
                      >
                        <AnimatePresence initial={false}>
                          {playableAudioTracks.map((t) => {
                            const isActive = activeAudio === t.id;
                            return (
                              <motion.button
                                key={t.id}
                                layout
                                initial={{ opacity: 0, scale: 0.85 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.85 }}
                                transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
                                type="button"
                                onClick={() => handleSelectAudio(t.id)}
                                className={cn(
                                  'h-8 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer',
                                  isActive
                                    ? 'bg-white text-[#09090b]'
                                    : 'text-white/70 hover:text-white'
                                )}
                              >
                                {t.label}
                              </motion.button>
                            );
                          })}
                        </AnimatePresence>
                      </motion.div>
                    );
                  })()}

                  {/* Next Episode Premiere Timer / Schedule on right side of audio switcher */}
                  {(() => {
                    const na = media?.nextAiringEpisode || media?.info?.nextAiringEpisode;
                    if (!na) return null;
                    const targetMs = na.airingISOTimestamp
                      ? new Date(na.airingISOTimestamp).getTime()
                      : na.airingAt
                        ? Number(na.airingAt) * 1000
                        : na.airingTimestamp
                          ? Number(na.airingTimestamp) * 1000
                          : na.timeUntilAiring
                            ? Date.now() + Number(na.timeUntilAiring) * 1000
                            : null;
                    if (!targetMs || isNaN(targetMs)) return null;
                    const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
                    const d = Math.floor(diffSec / 86400);
                    const h = Math.floor((diffSec % 86400) / 3600);
                    const m = Math.floor((diffSec % 3600) / 60);
                    const countdown =
                      diffSec <= 0
                        ? 'Airing soon'
                        : d > 0
                          ? `${d}d ${h}h ${m}m`
                          : `${h}h ${m}m`;
                    return (
                      <div className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.06] px-3 text-[12px] font-semibold text-[#f3e6cc] tabular-nums whitespace-nowrap">
                        <KagemiIcon name="clock" size={13} className="text-[#f3e6cc]/80" />
                        <span>
                          {na.episode ? `Ep ${na.episode} in ${countdown}` : `Next in ${countdown}`}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                {currentServers.length > 0 && (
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
                        name={
                          activeServer?.type === 'm3u8'
                            ? 'bolt'
                            : activeServer?.type === 'mp4'
                              ? 'play'
                              : 'globe'
                        }
                        size={14}
                        active={activeServer?.type === 'm3u8'}
                        className="text-white/80"
                      />
                      <span className="max-w-[160px] truncate">
                        {activeServer?.serverName || 'Select server'}
                      </span>
                      {(() => {
                        const ping = activeServer ? serverPings[activeServer.serverId] : undefined;
                        if (typeof ping === 'number') {
                          return (
                            <span
                              className={cn(
                                'text-[11.5px] font-semibold tabular-nums',
                                ping < 280
                                  ? 'text-emerald-300/90'
                                  : ping < 700
                                    ? 'text-[#f3e6cc]'
                                    : 'text-rose-300/90'
                              )}
                            >
                              {ping} ms
                            </span>
                          );
                        }
                        if (ping === 'checking') {
                          return <span className="text-[11px] font-medium text-white/40">...</span>;
                        }
                        if (ping === 'error') {
                          return <span className="text-[11px] font-medium text-rose-300/75">Timeout</span>;
                        }
                        return null;
                      })()}
                      <KagemiIcon
                        name="chevron-down"
                        size={14}
                        className={cn(
                          'text-white/60 transition-transform duration-200',
                          showServerMenu && 'rotate-180 text-white'
                        )}
                      />
                    </button>

                    <AnimatePresence>
                      {showServerMenu && (
                        <motion.div
                          role="listbox"
                          initial={{ opacity: 0, y: -8, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -6, scale: 0.96 }}
                          transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
                          className="absolute top-full right-0 z-50 mt-2.5 flex w-[272px] sm:w-[296px] max-h-[min(360px,55vh)] flex-col overflow-hidden rounded-[24px] bg-[#141419]/[0.96] p-2 shadow-[0_24px_64px_rgba(0,0,0,0.75)] backdrop-blur-2xl"
                        >
                          <div className="shrink-0 flex items-center justify-between px-3 pb-2 pt-1.5">
                            <span className="text-[12px] font-semibold text-white/50">
                              Available Servers ({currentServers.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                playTapSound();
                                measureServerPings(currentServers);
                              }}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                            >
                              <KagemiIcon name="refresh" size={12} />
                              <span>Ping</span>
                            </button>
                          </div>

                          <div className="flex min-h-0 max-h-[264px] flex-col gap-0.5 overflow-y-auto overscroll-contain custom-scrollbar pr-0.5">
                            {rankedServers.map((srv) => {
                              const isSelected = activeServer?.serverId === srv.serverId;
                              const ping = serverPings[srv.serverId];
                              const pingLabel =
                                typeof ping === 'number'
                                  ? `${ping} ms`
                                  : ping === 'checking'
                                    ? '…'
                                    : ping === 'error'
                                      ? 'Timeout'
                                      : '—';
                              const pingTone =
                                typeof ping === 'number'
                                  ? ping < 280
                                    ? 'text-emerald-300'
                                    : ping < 700
                                      ? 'text-[#f3e6cc]'
                                      : 'text-rose-300'
                                  : ping === 'error'
                                    ? 'text-rose-300/80'
                                    : 'text-white/40';

                              return (
                                <button
                                  key={srv.serverId}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => handleSelectServer(srv)}
                                  className={cn(
                                    'flex h-11 w-full shrink-0 items-center justify-between gap-3 rounded-[16px] px-3.5 text-left transition-colors cursor-pointer',
                                    isSelected
                                      ? 'bg-white/[0.12] text-white'
                                      : 'text-white/80 hover:bg-white/[0.07] hover:text-white'
                                  )}
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <KagemiIcon
                                      name={
                                        srv.type === 'm3u8'
                                          ? 'bolt'
                                          : srv.type === 'mp4'
                                            ? 'play'
                                            : 'globe'
                                      }
                                      size={16}
                                      active={isSelected || srv.type === 'm3u8'}
                                      className={cn(
                                        'shrink-0',
                                        isSelected ? 'text-white' : 'text-white/55'
                                      )}
                                    />
                                    <span className="truncate text-[14px] font-semibold leading-none">
                                      {srv.serverName}
                                    </span>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-2">
                                    <span
                                      className={cn(
                                        'text-[12.5px] font-semibold leading-none tabular-nums',
                                        pingTone
                                      )}
                                    >
                                      {pingLabel}
                                    </span>
                                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                                      {isSelected && (
                                        <KagemiIcon
                                          name="check"
                                          size={15}
                                          className="text-white"
                                        />
                                      )}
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

          {/* Episodes Sidebar Panel (symmetrically matches Player + Toolbox height on desktop) */}
          <div className="relative z-10 lg:col-span-4">
            <aside
              className="flex max-h-[540px] flex-col rounded-[24px] p-3.5 sm:rounded-[28px] sm:p-4 sm:backdrop-blur-xl lg:absolute lg:inset-0 lg:max-h-none"
              style={{
                backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 72%, transparent)`,
              }}
            >
            {/* Pinned Header */}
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
                  {Array.from({ length: totalChunks }, (_, idx) => {
                    const start = idx * CHUNK_SIZE + 1;
                    const end = Math.min(episodes.length, (idx + 1) * CHUNK_SIZE);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setEpChunk(idx)}
                        className={cn(
                          'h-7 rounded-full px-2.5 text-[11.5px] font-semibold tabular-nums transition-colors cursor-pointer',
                          epChunk === idx
                            ? 'bg-white text-[#09090b]'
                            : 'bg-white/[0.06] text-white/55 hover:text-white'
                        )}
                      >
                        {start}–{end}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Feathered Scrollable Episode List */}
            <div
              className="flex-1 overflow-y-auto custom-scrollbar pr-0.5"
              style={{
                maskImage:
                  'linear-gradient(to bottom, transparent 0px, black 10px, black calc(100% - 14px), transparent 100%)',
              }}
            >
              {loadingMedia && episodes.length === 0 ? (
                <div className="grid grid-cols-5 gap-2 py-2">
                  {[...Array(15)].map((_, i) => (
                    <div key={i} className="h-10 rounded-[14px] bg-white/[0.05]" />
                  ))}
                </div>
              ) : filteredEpisodes.length === 0 ? (
                <p className="py-12 text-center text-[13px] text-white/40">
                  No matching episodes
                </p>
              ) : (
                <>
                  <style>{`
                    @keyframes kagemiFluidWaveA {
                      0% { transform: translateX(0%); }
                      100% { transform: translateX(-50%); }
                    }
                    @keyframes kagemiFluidWaveB {
                      0% { transform: translateX(-50%); }
                      100% { transform: translateX(0%); }
                    }
                    @keyframes kagemiFluidCaustic {
                      0% { transform: translate(-18%, -10%) scale(1); opacity: 0.48; }
                      50% { transform: translate(18%, 12%) scale(1.16); opacity: 0.72; }
                      100% { transform: translate(-18%, -10%) scale(1); opacity: 0.48; }
                    }
                    .kagemi-fluid-a {
                      animation: kagemiFluidWaveA 3.4s linear infinite;
                    }
                    .kagemi-fluid-b {
                      animation: kagemiFluidWaveB 5.2s linear infinite;
                    }
                    .kagemi-fluid-caustic {
                      animation: kagemiFluidCaustic 5.6s ease-in-out infinite;
                    }
                    @media (prefers-reduced-motion: reduce) {
                      .kagemi-fluid-a,
                      .kagemi-fluid-b,
                      .kagemi-fluid-caustic {
                        animation: none;
                      }
                    }
                  `}</style>
                  {epView === 'grid' ? (
                    <div className="grid grid-cols-5 gap-1.5 py-2 sm:grid-cols-6 lg:grid-cols-5">
                      {filteredEpisodes.map((ep) => {
                        const isActive = String(ep.number) === String(activeEpNum);
                        const pct = Math.max(0, Math.min(100, episodeProgress[String(ep.number)] || 0));
                        const isWatched = pct >= 88;
                        const liquidPct = isWatched ? 100 : pct;
                        const hasLiquid = liquidPct > 0 && !isWatched;
                        const showCrest = liquidPct > 0 && liquidPct < 98;
                        const bodyColor = isActive
                          ? `color-mix(in srgb, ${palette.primary} 46%, transparent)`
                          : isWatched
                            ? 'rgba(255,255,255,0.13)'
                            : 'rgba(255,255,255,0.12)';
                        const backWaveColor = isActive
                          ? `color-mix(in srgb, ${palette.primary} 28%, transparent)`
                          : 'rgba(255,255,255,0.07)';
                        const frontWaveColor = isActive
                          ? `color-mix(in srgb, ${palette.primary} 46%, transparent)`
                          : isWatched
                            ? 'rgba(255,255,255,0.13)'
                            : 'rgba(255,255,255,0.12)';

                        return (
                          <button
                            key={ep.id || ep.number}
                            type="button"
                            onClick={() => switchEpisode(ep.number)}
                            title={
                              isWatched
                                ? `Episode ${ep.number} · Watched`
                                : pct > 0
                                  ? `Episode ${ep.number} · ${pct}%`
                                  : `Episode ${ep.number}`
                            }
                            style={{
                              backgroundColor: isActive
                                ? `color-mix(in srgb, ${palette.primary} 30%, rgba(255,255,255,0.09))`
                                : isWatched
                                  ? `color-mix(in srgb, #f3e6cc 11%, rgba(255,255,255,0.03))`
                                  : undefined,
                            }}
                            className={cn(
                              'relative flex h-10 items-center justify-center overflow-hidden rounded-[14px] text-[13px] font-semibold tabular-nums active:scale-95 cursor-pointer transition-opacity duration-150',
                              isActive
                                ? 'text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_8px_24px_rgba(0,0,0,0.34)]'
                                : isWatched
                                  ? 'text-white/50 hover:text-white/80'
                                  : 'bg-white/[0.05] text-white/78 hover:bg-white/[0.11] hover:text-white'
                            )}
                          >
                            {/* Soft Internal Liquid Caustic Glow (Active Pill — Pure Material, No Bar) */}
                            {isActive && (
                              <span
                                aria-hidden="true"
                                className="kagemi-fluid-caustic pointer-events-none absolute -inset-2 rounded-full blur-lg"
                                style={{
                                  background: `radial-gradient(circle at 38% 72%, color-mix(in srgb, ${palette.primary} 55%, transparent) 0%, transparent 66%)`,
                                }}
                              />
                            )}

                            {/* Bottom-Up Rising Frosted Liquid Vessel */}
                            {hasLiquid && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 bottom-0 transition-[height] duration-700 ease-out"
                                style={{ height: `${liquidPct}%` }}
                              >
                                {showCrest && (
                                  <>
                                    {/* Back Fluid Wave (slower, opposite drift) */}
                                    <span className="pointer-events-none absolute inset-x-0 bottom-full -mb-[3px] h-[11px] overflow-hidden">
                                      <svg
                                        viewBox="0 0 200 14"
                                        preserveAspectRatio="none"
                                        className={cn('block h-full w-[200%]', isActive && 'kagemi-fluid-b')}
                                        style={{ fill: backWaveColor }}
                                      >
                                        <path d="M0,7 C20,12 35,12 50,7 C65,2 80,2 100,7 C120,12 135,12 150,7 C165,2 180,2 200,7 L200,14 L0,14 Z" />
                                      </svg>
                                    </span>

                                    {/* Front Fluid Wave (seamless match with liquid body) */}
                                    <span className="pointer-events-none absolute inset-x-0 bottom-full -mb-[1px] h-[10px] overflow-hidden">
                                      <svg
                                        viewBox="0 0 200 14"
                                        preserveAspectRatio="none"
                                        className={cn('block h-full w-[200%]', isActive && 'kagemi-fluid-a')}
                                        style={{ fill: frontWaveColor }}
                                      >
                                        <path d="M0,7 C17,2 33,2 50,7 C67,12 83,12 100,7 C117,2 133,2 150,7 C167,12 183,12 200,7 L200,14 L0,14 Z" />
                                      </svg>
                                    </span>
                                  </>
                                )}

                                {/* Translucent Liquid Volume */}
                                <span
                                  className="absolute inset-0"
                                  style={{
                                    background: isActive
                                      ? `linear-gradient(180deg, ${bodyColor} 0%, color-mix(in srgb, ${palette.primary} 34%, transparent) 100%)`
                                      : bodyColor,
                                  }}
                                />
                              </span>
                            )}

                            {/* Crisp Frosted Top Specular Sheen on Active Capsule */}
                            {isActive && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-2 top-0 h-[40%] rounded-b-full opacity-35"
                                style={{
                                  background:
                                    'linear-gradient(180deg, rgba(255,255,255,0.5) 0%, transparent 100%)',
                                }}
                              />
                            )}

                            <span className="relative z-10 flex items-center gap-0.5 leading-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                              <span>{ep.number}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-1 py-2">
                      {filteredEpisodes.map((ep) => {
                        const isActive = String(ep.number) === String(activeEpNum);
                        const pct = Math.max(0, Math.min(100, episodeProgress[String(ep.number)] || 0));
                        const isWatched = pct >= 88;
                        const liquidPct = isWatched ? 100 : pct;
                        const hasLiquid = liquidPct > 0 && !isWatched;
                        const showCrest = liquidPct > 0 && liquidPct < 98;
                        const bodyColor = isActive
                          ? `color-mix(in srgb, ${palette.primary} 42%, transparent)`
                          : isWatched
                            ? 'rgba(255,255,255,0.12)'
                            : 'rgba(255,255,255,0.1)';
                        const backWaveColor = isActive
                          ? `color-mix(in srgb, ${palette.primary} 24%, transparent)`
                          : 'rgba(255,255,255,0.06)';

                        return (
                          <button
                            key={ep.id || ep.number}
                            type="button"
                            onClick={() => switchEpisode(ep.number)}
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
                                  : 'bg-white/[0.04] text-white/82 hover:bg-white/[0.1]'
                            )}
                          >
                            {/* Soft Internal Liquid Caustic Glow */}
                            {isActive && (
                              <span
                                aria-hidden="true"
                                className="kagemi-fluid-caustic pointer-events-none absolute -inset-4 rounded-full blur-xl"
                                style={{
                                  background: `radial-gradient(ellipse at 26% 65%, color-mix(in srgb, ${palette.primary} 48%, transparent) 0%, transparent 64%)`,
                                }}
                              />
                            )}

                            {/* Bottom-Up Rising Frosted Liquid Vessel */}
                            {hasLiquid && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 bottom-0 transition-[height] duration-700 ease-out"
                                style={{ height: `${liquidPct}%` }}
                              >
                                {showCrest && (
                                  <>
                                    <span className="pointer-events-none absolute inset-x-0 bottom-full -mb-[3px] h-[10px] overflow-hidden">
                                      <svg
                                        viewBox="0 0 200 14"
                                        preserveAspectRatio="none"
                                        className={cn('block h-full w-[200%]', isActive && 'kagemi-fluid-b')}
                                        style={{ fill: backWaveColor }}
                                      >
                                        <path d="M0,7 C20,12 35,12 50,7 C65,2 80,2 100,7 C120,12 135,12 150,7 C165,2 180,2 200,7 L200,14 L0,14 Z" />
                                      </svg>
                                    </span>
                                    <span className="pointer-events-none absolute inset-x-0 bottom-full -mb-[1px] h-[9px] overflow-hidden">
                                      <svg
                                        viewBox="0 0 200 14"
                                        preserveAspectRatio="none"
                                        className={cn('block h-full w-[200%]', isActive && 'kagemi-fluid-a')}
                                        style={{ fill: bodyColor }}
                                      >
                                        <path d="M0,7 C17,2 33,2 50,7 C67,12 83,12 100,7 C117,2 133,2 150,7 C167,12 183,12 200,7 L200,14 L0,14 Z" />
                                      </svg>
                                    </span>
                                  </>
                                )}
                                <span
                                  className="absolute inset-0"
                                  style={{
                                    background: isActive
                                      ? `linear-gradient(180deg, ${bodyColor} 0%, color-mix(in srgb, ${palette.primary} 30%, transparent) 100%)`
                                      : bodyColor,
                                  }}
                                />
                              </span>
                            )}

                            <span className="relative z-10 flex min-w-0 items-center gap-3 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                              <span className="shrink-0 text-[13px] font-semibold tabular-nums">
                                {ep.number}
                              </span>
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
                </>
              )}
            </div>
            </aside>
          </div>
        </div>

        {/* ── 3. Symmetrical Info & 5-Level Cute Rating Card (z-30 keeps watchlist dropdown above sections below) ── */}
        {media && (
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

            <div className="flex w-full min-w-0 flex-1 flex-col items-center justify-between gap-4 text-center md:self-stretch md:items-start md:text-left">
              <div className="flex w-full flex-col items-center md:items-start">
                <div className="mb-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] font-semibold md:justify-start">
                  <span style={{ color: palette.primary }}>
                    {media?.stats?.quality || 'HD'}
                  </span>
                  {episodes.length > 0 && (
                    <span className="text-white/55 tabular-nums">{episodes.length} ep</span>
                  )}
                </div>

                <div className="flex w-full flex-col items-center gap-2 md:items-start lg:flex-row lg:items-center lg:justify-between lg:gap-4">
                  <h1 className="pb-0.5 text-[24px] sm:text-[30px] font-semibold leading-[1.12] tracking-tight text-white">
                    {displayTitle}
                  </h1>
                  <div className="hidden lg:ml-auto lg:flex lg:shrink-0">
                    <KagemiRatingWidget
                      mediaType={isDonghua ? 'donghua' : 'anime'}
                      mediaId={String(media.id || rawId)}
                      title={displayTitle}
                      poster={posterUrl}
                      externalScore={media.score || media.rating || media.malScore}
                    />
                  </div>
                </div>

                {(() => {
                  const genreList: string[] = Array.isArray(media?.info?.genres) && media.info.genres.length > 0
                    ? media.info.genres
                    : Array.isArray(media.genres)
                      ? media.genres
                      : [];
                  if (!genreList.length) return null;
                  return (
                    <div className="mt-3 flex flex-wrap justify-center gap-1.5 md:justify-start">
                      {genreList.slice(0, 6).map((g: string) => (
                        <Link
                          key={g}
                          href={`/explore?realm=${isDonghua ? 'donghua' : 'anime'}&genre=${encodeURIComponent(g.toLowerCase())}`}
                          className="rounded-full bg-white/[0.07] px-3 py-1 text-[12px] font-medium text-white/80 transition-colors hover:bg-white hover:text-[#09090b]"
                        >
                          {g}
                        </Link>
                      ))}
                    </div>
                  );
                })()}

                {synopsis && (
                  <p className="mt-3.5 max-w-3xl text-[14px] leading-relaxed text-white/68 line-clamp-3 md:line-clamp-4">
                    {synopsis}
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
                        transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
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
                            {savedItem?.status === st.id && <KagemiIcon name="check" size={13} strokeWidth={2.8} />}
                          </button>
                        ))}
                        {savedItem && (
                          <button
                            type="button"
                            onClick={() => {
                              removeFromLibrary(String(media.id || rawId));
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

                {/* Inline 5-Level Cute Mood Rating Bar (mobile/tablet — desktop sits flush right in title row) */}
                <div className="flex w-full justify-center md:w-auto md:ml-auto lg:hidden">
                  <KagemiRatingWidget
                    mediaType={isDonghua ? 'donghua' : 'anime'}
                    mediaId={String(media.id || rawId)}
                    title={displayTitle}
                    poster={posterUrl}
                    externalScore={media.score || media.rating || media.malScore}
                  />
                </div>
              </div>
            </div>
            </div>

            {/* Secondary Expanded Details Section — every value clickable to filtered /explore */}
            {(() => {
              const infoObj = media.info || {};
              const statsObj = media.stats || {};
              const realm = isDonghua ? 'donghua' : 'anime';

              const rawScore = statsObj.malScore ?? media.malScore ?? media.score ?? media.averageScore;
              const scoreNum = rawScore && rawScore !== '?' ? Number(rawScore) : NaN;
              const scoreLabel =
                Number.isFinite(scoreNum) && scoreNum > 0
                  ? scoreNum > 10
                    ? `${(scoreNum / 10).toFixed(1)} / 10`
                    : `${scoreNum.toFixed(1)} / 10`
                  : null;

              const rawStudios = infoObj.studios ?? media.studios;
              const studiosList: string[] = Array.isArray(rawStudios)
                ? rawStudios.map((s: any) => (typeof s === 'string' ? s : s?.name)).filter(Boolean)
                : Array.isArray(rawStudios?.nodes)
                  ? rawStudios.nodes.map((s: any) => s?.name).filter(Boolean)
                  : typeof media.studio === 'string' && media.studio
                    ? [media.studio]
                    : [];

              const rawProducers = infoObj.producers ?? media.producers;
              const producersList: string[] = Array.isArray(rawProducers)
                ? rawProducers.map((p: any) => (typeof p === 'string' ? p : p?.name)).filter(Boolean)
                : [];

              const formatSeason = (s: string) =>
                s
                  .toLowerCase()
                  .replace(/\b\w/g, (ch) => ch.toUpperCase());

              const premiered = infoObj.premiered && infoObj.premiered !== '?' ? formatSeason(String(infoObj.premiered)) : '';
              const aired = infoObj.aired && infoObj.aired !== '?' ? String(infoObj.aired) : '';
              const releaseLabel =
                premiered ||
                aired ||
                media.releaseDate ||
                (media.season && year ? formatSeason(`${media.season} ${year}`) : '') ||
                (year ? String(year) : '');

              const releaseYearMatch = releaseLabel.match(/\b(19|20)\d{2}\b/)?.[0] || (year ? String(year) : '');
              const releaseSeasonMatch = releaseLabel.match(/\b(winter|spring|summer|fall)\b/i)?.[1]?.toLowerCase() || '';
              const releaseHref = `/explore?realm=${realm}${releaseYearMatch ? `&year=${encodeURIComponent(releaseYearMatch)}` : ''}${releaseSeasonMatch ? `&season=${encodeURIComponent(releaseSeasonMatch)}` : ''}`;

              const rawStatus = String(infoObj.status || media.status || '').trim();
              const statusMap: Record<string, string> = {
                RELEASING: 'Airing',
                FINISHED: 'Finished',
                NOT_YET_RELEASED: 'Upcoming',
                CANCELLED: 'Cancelled',
                HIATUS: 'Hiatus',
              };
              const statusSlugMap: Record<string, string> = {
                Airing: 'releasing',
                Finished: 'finished',
                Upcoming: 'not_yet_released',
                Cancelled: 'cancelled',
                Hiatus: 'hiatus',
              };
              const airingStatus =
                statusMap[rawStatus.toUpperCase()] ||
                rawStatus ||
                (media.nextAiringEpisode || infoObj.nextAiringEpisode ? 'Airing' : null);
              const statusHref = airingStatus
                ? `/explore?realm=${realm}&status=${encodeURIComponent(statusSlugMap[airingStatus] || airingStatus.toLowerCase())}`
                : null;

              const ageLabel =
                statsObj.rating ||
                media.ageRating ||
                (media.isAdult ? '18+' : 'PG-13');
              const ageHref = `/explore?realm=${realm}&rating=${encodeURIComponent(ageLabel.toLowerCase())}`;

              const typeLabel = isDonghua ? 'Donghua' : String(statsObj.type || media.type || 'TV');
              const typeHref = `/explore?realm=${realm}&type=${encodeURIComponent(typeLabel.toLowerCase())}`;

              const dubItems: Array<{ label: string; href: string }> = [];
              if ((serversByAudio.en || []).length > 0) {
                dubItems.push({ label: 'English', href: `/explore?realm=${realm}&audio=dub` });
              }
              if ((serversByAudio.hi || []).length > 0) {
                dubItems.push({ label: 'Hindi', href: `/explore?realm=hindi` });
              }
              if (!dubItems.length) {
                dubItems.push({
                  label: isDonghua ? 'Mandarin' : 'Japanese Sub',
                  href: `/explore?realm=${realm}&audio=sub`,
                });
              }

              const rawSynonyms = [
                infoObj.japanese || media.jname || '',
                typeof infoObj.synonyms === 'string'
                  ? infoObj.synonyms
                  : Array.isArray(infoObj.synonyms)
                    ? infoObj.synonyms.join(', ')
                    : typeof media.synonyms === 'string'
                      ? media.synonyms
                      : Array.isArray(media.synonyms)
                        ? media.synonyms.join(', ')
                        : '',
              ]
                .flatMap((part) => String(part).split(','))
                .map((s) => s.trim())
                .filter((s, idx, arr) => s && s.toLowerCase() !== displayTitle.toLowerCase() && arr.indexOf(s) === idx);

              const linkClass =
                'text-white/90 transition-colors hover:text-[#f3e6cc] hover:underline underline-offset-4 cursor-pointer';

              return (
                <div className="space-y-4 border-t border-white/[0.06] pt-5">
                  <dl className="grid w-full grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                    {airingStatus && statusHref && (
                      <div className="min-w-0">
                        <dt className="text-[11.5px] font-semibold text-white/40">Airing Status</dt>
                        <dd className="mt-0.5 text-[14px] font-semibold leading-snug">
                          <Link href={statusHref} className={linkClass}>
                            {airingStatus}
                          </Link>
                        </dd>
                      </div>
                    )}

                    {releaseLabel && (
                      <div className="min-w-0">
                        <dt className="text-[11.5px] font-semibold text-white/40">Release Date</dt>
                        <dd className="mt-0.5 text-[14px] font-semibold leading-snug tabular-nums">
                          <Link href={releaseHref} className={linkClass}>
                            {releaseLabel}
                          </Link>
                        </dd>
                      </div>
                    )}

                    <div className="min-w-0">
                      <dt className="text-[11.5px] font-semibold text-white/40">Dub</dt>
                      <dd className="mt-0.5 text-[14px] font-semibold leading-snug">
                        {dubItems.map((item, idx) => (
                          <React.Fragment key={item.label}>
                            {idx > 0 && <span className="text-white/40">, </span>}
                            <Link href={item.href} className={linkClass}>
                              {item.label}
                            </Link>
                          </React.Fragment>
                        ))}
                      </dd>
                    </div>

                    <div className="min-w-0">
                      <dt className="text-[11.5px] font-semibold text-white/40">Age</dt>
                      <dd className="mt-0.5 text-[14px] font-semibold leading-snug tabular-nums">
                        <Link href={ageHref} className={linkClass}>
                          {ageLabel}
                        </Link>
                      </dd>
                    </div>

                    <div className="min-w-0">
                      <dt className="text-[11.5px] font-semibold text-white/40">Type</dt>
                      <dd className="mt-0.5 text-[14px] font-semibold leading-snug">
                        <Link href={typeHref} className={linkClass}>
                          {typeLabel}
                        </Link>
                      </dd>
                    </div>

                    {scoreLabel && (
                      <div className="min-w-0">
                        <dt className="text-[11.5px] font-semibold text-white/40">Score</dt>
                        <dd className="mt-0.5 text-[14px] font-semibold leading-snug tabular-nums">
                          <Link href={`/explore?realm=${realm}&sort=score`} className={linkClass}>
                            {scoreLabel}
                          </Link>
                        </dd>
                      </div>
                    )}

                    {studiosList.length > 0 && (
                      <div className="min-w-0">
                        <dt className="text-[11.5px] font-semibold text-white/40">Studios</dt>
                        <dd className="mt-0.5 text-[14px] font-semibold leading-snug">
                          {studiosList.slice(0, 4).map((studio, idx) => (
                            <React.Fragment key={studio}>
                              {idx > 0 && <span className="text-white/40">, </span>}
                              <Link
                                href={`/explore?realm=${realm}&q=${encodeURIComponent(studio)}`}
                                className={linkClass}
                              >
                                {studio}
                              </Link>
                            </React.Fragment>
                          ))}
                        </dd>
                      </div>
                    )}

                    {producersList.length > 0 && (
                      <div className="min-w-0">
                        <dt className="text-[11.5px] font-semibold text-white/40">Producers</dt>
                        <dd className="mt-0.5 text-[14px] font-semibold leading-snug">
                          {producersList.slice(0, 4).map((producer, idx) => (
                            <React.Fragment key={producer}>
                              {idx > 0 && <span className="text-white/40">, </span>}
                              <Link
                                href={`/explore?realm=${realm}&q=${encodeURIComponent(producer)}`}
                                className={linkClass}
                              >
                                {producer}
                              </Link>
                            </React.Fragment>
                          ))}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {rawSynonyms.length > 0 && (
                    <div className="pt-1">
                      <dt className="text-[11.5px] font-semibold text-white/40">Other Titles</dt>
                      <dd className="mt-1 text-[13.5px] font-medium leading-relaxed text-white/72">
                        {rawSynonyms.slice(0, 5).join(', ')}
                      </dd>
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
        )}

        {/* ── 4. Non-Intrusive Sponsored Strip ── */}
        <div className="relative z-10">
          <AdsterraNativeBanner location="watch" />
        </div>

        {/* ── 5. Characters & Voice Cast (12 per page, borderless Nholm UI) ── */}
        {Array.isArray(media?.characters) && media.characters.length > 0 && (() => {
          const chars: any[] = media.characters;
          const perPage = 12;
          const totalPages = Math.max(1, Math.ceil(chars.length / perPage));
          const safePage = Math.min(charPage, totalPages - 1);
          const visibleChars = chars.slice(safePage * perPage, (safePage + 1) * perPage);

          return (
            <section
              className="relative z-10 rounded-[32px] p-5 backdrop-blur-xl sm:p-7"
              style={{
                backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 64%, transparent)`,
              }}
            >
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <KagemiIcon name="user" size={24} active className="text-white/85" />
                  <h2 className="text-[20px] sm:text-[22px] font-semibold leading-none text-white">
                    Characters &amp; Cast
                  </h2>
                  <span className="text-[18px] font-semibold leading-none text-white/40 tabular-nums">
                    {chars.length}
                  </span>
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center gap-1 rounded-full bg-white/[0.06] p-1">
                    <button
                      type="button"
                      disabled={safePage === 0}
                      onClick={() => setCharPage((p) => Math.max(0, p - 1))}
                      aria-label="Previous characters"
                      className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/[0.12] disabled:opacity-25 cursor-pointer"
                    >
                      <KagemiIcon name="chevron-left" size={15} />
                    </button>
                    <span className="min-w-[44px] text-center text-[12.5px] font-semibold text-white/75 tabular-nums">
                      {safePage + 1} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages - 1}
                      onClick={() => setCharPage((p) => Math.min(totalPages - 1, p + 1))}
                      aria-label="Next characters"
                      className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/[0.12] disabled:opacity-25 cursor-pointer"
                    >
                      <KagemiIcon name="chevron-right" size={15} />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visibleChars.map((char: any, idx: number) => {
                  const charName = char.name || 'Character';
                  const isMain = char.role === 'MAIN';
                  const charRole = isMain
                    ? 'Main'
                    : char.role === 'SUPPORTING'
                      ? 'Supporting'
                      : char.role || 'Character';
                  const charPoster = getSafeImageUrl(char.poster);
                  const va = char.voiceActor;

                  return (
                    <button
                      key={char.id || `${charName}-${idx}`}
                      type="button"
                      onClick={() =>
                        setSelectedCast({
                          id: char.id,
                          name: charName,
                          role: charRole,
                          image: charPoster,
                          profileLarge: charPoster,
                          department: 'Character',
                          popularity: char.favorites,
                          mediaType: 'anime',
                          voiceActor: va
                            ? {
                                id: va.id,
                                name: va.name,
                                poster: getSafeImageUrl(va.poster),
                                language: va.language || 'Japanese',
                              }
                            : null,
                        })
                      }
                      className="group relative flex items-center justify-between gap-3 overflow-hidden rounded-[24px] bg-white/[0.045] p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/[0.09] active:scale-[0.985] cursor-pointer"
                    >
                      {/* Left: Tall Character Portrait + Identity */}
                      <div className="flex min-w-0 flex-1 items-center gap-3.5">
                        <div className="relative h-[74px] w-[54px] shrink-0 overflow-hidden rounded-[16px] bg-black/40 shadow-[0_8px_20px_rgba(0,0,0,0.45)]">
                          <img
                            src={charPoster}
                            alt={charName}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={(e) => {
                              const img = e.currentTarget;
                              if (!img.dataset.fallback) {
                                img.dataset.fallback = '1';
                                img.src = '/images/placeholder-no-img.jpg';
                              }
                            }}
                            className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                          />
                        </div>
                        <div className="flex min-w-0 flex-col justify-center">
                          <p className="truncate text-[15px] font-semibold leading-snug text-white">
                            {charName}
                          </p>
                          <p
                            className="mt-0.5 truncate text-[12.5px] font-medium leading-none"
                            style={{ color: isMain ? palette.primary : 'rgba(255,255,255,0.46)' }}
                          >
                            {charRole}
                          </p>
                        </div>
                      </div>

                      {/* Right: Full VA Name + Circular Portrait */}
                      {va && (
                        <div className="flex shrink-0 items-center gap-2.5 text-right">
                          <div className="min-w-0 max-w-[132px]">
                            <p className="truncate text-[13px] font-semibold leading-snug text-white/85 group-hover:text-white">
                              {va.name}
                            </p>
                            <p className="mt-0.5 truncate text-[11.5px] font-medium leading-none text-white/40">
                              {va.language
                                ? String(va.language)
                                    .toLowerCase()
                                    .replace(/\b\w/g, (c) => c.toUpperCase())
                                : 'Japanese'}
                            </p>
                          </div>
                          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-black/40 shadow-[0_6px_16px_rgba(0,0,0,0.4)]">
                            <img
                              src={getSafeImageUrl(va.poster)}
                              alt={va.name}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (!img.dataset.fallback) {
                                  img.dataset.fallback = '1';
                                  img.src = '/images/placeholder-no-img.jpg';
                                }
                              }}
                              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                            />
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <CastDetailModal
                isOpen={Boolean(selectedCast)}
                onClose={() => setSelectedCast(null)}
                data={selectedCast}
              />
            </section>
          );
        })()}

        {/* ── 6. Relations (Compact Prequel / Sequel / Related Cards) ── */}
        {Array.isArray(media?.related) && media.related.length > 0 && (() => {
          const formatRelation = (raw?: string) => {
            if (!raw) return 'Related';
            return String(raw)
              .replace(/_/g, ' ')
              .toLowerCase()
              .replace(/\b\w/g, (c) => c.toUpperCase());
          };
          const relRank = (raw?: string) => {
            const key = String(raw || '').toUpperCase();
            if (key === 'PREQUEL') return 0;
            if (key === 'SEQUEL') return 1;
            if (key === 'PARENT') return 2;
            if (key === 'SIDE_STORY') return 3;
            if (key === 'SPIN_OFF') return 4;
            if (key === 'ADAPTATION') return 5;
            return 6;
          };
          const sortedRelations = [...media.related].sort(
            (a: any, b: any) => relRank(a.relationType) - relRank(b.relationType)
          );

          return (
            <section
              className="relative z-10 rounded-[32px] p-5 backdrop-blur-xl sm:p-6"
              style={{
                backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 64%, transparent)`,
              }}
            >
              <div className="mb-4 flex items-center gap-2.5">
                <KagemiIcon name="layers" size={22} active className="text-white/85" />
                <h2 className="text-[20px] sm:text-[22px] font-semibold leading-none text-white">
                  Relations
                </h2>
                <span className="text-[18px] font-semibold leading-none text-white/40 tabular-nums">
                  {sortedRelations.length}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sortedRelations.slice(0, 12).map((rel: any, idx: number) => {
                  const rid = String(rel.id || idx);
                  const relLabel = formatRelation(rel.relationType);
                  const relTitle = rel.title || rel.name || 'Related Title';
                  const relFormat = String(rel.type || rel.format || 'TV').replace(/_/g, ' ');
                  const relHref = getWatchRoute(
                    rid,
                    undefined,
                    isDonghua ? 'donghua' : 'anime',
                    relTitle
                  );
                  const meta = [relFormat, rel.year || rel.seasonYear, rel.episodesCount ? `${rel.episodesCount} ep` : '']
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <Link
                      key={`${rid}-${relLabel}-${idx}`}
                      href={relHref}
                      onClick={() => playTapSound()}
                      className="group flex items-center gap-3 rounded-[20px] bg-white/[0.045] p-2.5 transition-colors hover:bg-white/[0.095] active:scale-[0.99]"
                    >
                      <div className="h-[68px] w-[50px] shrink-0 overflow-hidden rounded-[13px] bg-black/40">
                        <img
                          src={getSafeImageUrl(rel.poster || rel.image)}
                          alt={relTitle}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (!img.dataset.fallback) {
                              img.dataset.fallback = '1';
                              img.src = '/images/placeholder-no-img.jpg';
                            }
                          }}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                        <span
                          className="text-[11.5px] font-semibold leading-none"
                          style={{
                            color:
                              relLabel === 'Prequel' || relLabel === 'Sequel'
                                ? palette.primary
                                : '#f3e6cc',
                          }}
                        >
                          {relLabel}
                        </span>
                        <h3 className="line-clamp-1 text-[14px] font-semibold leading-snug text-white">
                          {relTitle}
                        </h3>
                        {meta && (
                          <span className="truncate text-[11.5px] leading-none text-white/45">
                            {meta}
                          </span>
                        )}
                      </div>

                      <KagemiIcon
                        name="chevron-right"
                        size={15}
                        className="shrink-0 text-white/30 transition-transform group-hover:translate-x-0.5 group-hover:text-white/80"
                      />
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* ── 7. Comments ── */}
        {media && (
          <section
            className="relative z-10 rounded-[32px] p-5 backdrop-blur-xl sm:p-6"
            style={{
              backgroundColor: `color-mix(in srgb, ${palette.surfaceLow} 58%, transparent)`,
            }}
          >
            <ShadowComments
              episodeId={`anime_${media.id || rawId}_ep_${activeEpNum}`}
            />
          </section>
        )}

        {/* ── 8. Suggestions / You might also like (Horizontal Scroll Rail) ── */}
        {(() => {
          const recItems: ExploreItem[] = Array.isArray(media?.recommendations)
            ? media.recommendations.map((rec: any, idx: number) => {
                const rid = String(rec.id || idx);
                const rawPoster =
                  rec.poster ||
                  rec.image ||
                  rec.coverImage?.extraLarge ||
                  rec.coverImage?.large ||
                  rec.thumbnail ||
                  '';
                return {
                  id: rid,
                  key: `rec:${rid}`,
                  realm: isDonghua ? 'donghua' : 'anime',
                  title: rec.title || rec.name || 'Recommended',
                  poster: getSafeImageUrl(rawPoster),
                  href: getWatchRoute(
                    rid,
                    undefined,
                    isDonghua ? 'donghua' : 'anime',
                    rec.title || rec.name
                  ),
                  format: rec.type || rec.format || 'TV',
                  year: rec.year ? Number(rec.year) : undefined,
                  score: rec.score ? Number(rec.score) : undefined,
                  genres: [],
                } as ExploreItem;
              })
            : [];

          const seen = new Set<string>([String(media?.id || rawId)]);
          const shelfItems: ExploreItem[] = [];
          for (const item of [...recItems, ...related]) {
            const key = String(item.id);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            shelfItems.push(item);
          }

          if (shelfItems.length === 0) return null;

          const scrollShelf = (dir: -1 | 1) => {
            playTapSound();
            const el = relatedScrollRef.current;
            if (!el) return;
            el.scrollBy({ left: dir * Math.max(360, el.clientWidth * 0.72), behavior: 'smooth' });
          };

          return (
            <section className="relative z-10 space-y-4">
              <div className="flex items-center justify-between gap-3 px-1">
                <div className="flex items-center gap-2.5">
                  <KagemiIcon name="tv" size={22} active className="text-white/85" />
                  <h2 className="text-[20px] sm:text-[22px] font-semibold text-white">
                    You might also like
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <div className="hidden sm:flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollShelf(-1)}
                      aria-label="Scroll left"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/75 transition-colors hover:bg-white/[0.16] hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="chevron-left" size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollShelf(1)}
                      aria-label="Scroll right"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/75 transition-colors hover:bg-white/[0.16] hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="chevron-right" size={15} />
                    </button>
                  </div>
                  <Link
                    href={`/explore?realm=${isDonghua ? 'donghua' : 'anime'}`}
                    className="ml-1 text-[13px] font-semibold text-white/58 transition-colors hover:text-white"
                  >
                    Explore all
                  </Link>
                </div>
              </div>

              <div
                ref={relatedScrollRef}
                className="flex gap-3.5 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-hide"
                style={{
                  maskImage:
                    'linear-gradient(to right, black 0%, black calc(100% - 40px), transparent 100%)',
                }}
              >
                {shelfItems.map((item) => (
                  <div
                    key={item.key}
                    className="w-[164px] sm:w-[188px] md:w-[208px] shrink-0 snap-start"
                  >
                    <ExploreCard item={item} />
                  </div>
                ))}
              </div>
            </section>
          );
        })()}
      </div>

      <Footer compact hideAds />
    </div>
  );
}
