'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ShortsCommentsPanel from './ShortsCommentsPanel';
import type { ShortDramaDetail } from '@/lib/shorts/types';
import { playGummyTap } from '@/lib/audioManager';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

interface VerticalWatchFeedProps {
  drama: ShortDramaDetail;
  initialEpisode: number;
}

interface SubtitleTrackOption {
  id: string;
  label: string;
  lang?: string;
  kind: 'hls' | 'external' | 'auto';
  hlsIndex?: number;
  url?: string;
}

interface VttCue {
  start: number;
  end: number;
  text: string;
}

function parseVttTime(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number.isFinite(parts[0]) ? parts[0] : 0;
}

function parseVttCues(vtt: string): VttCue[] {
  const blocks = vtt.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n\n+/);
  const cues: VttCue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;
    const [startStr, endStr] = lines[arrowIdx].split('-->');
    const start = parseVttTime(startStr);
    const end = parseVttTime(endStr.trim().split(/\s+/)[0]);
    const text = lines.slice(arrowIdx + 1).join('\n').trim();
    if (text && Number.isFinite(start) && Number.isFinite(end)) {
      cues.push({ start, end, text });
    }
  }
  return cues;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const WATCHED_EPS_KEY = 'kagemi_shorts_watched_eps';

function loadWatchedEpisodes(dramaId: string): Set<number> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(WATCHED_EPS_KEY);
    if (!raw) return new Set();
    const map = JSON.parse(raw);
    const list = map?.[dramaId];
    return Array.isArray(list) ? new Set(list.map(Number).filter(Number.isFinite)) : new Set();
  } catch {
    return new Set();
  }
}

function saveWatchedEpisode(dramaId: string, epNum: number, prev: Set<number>): Set<number> {
  if (prev.has(epNum)) return prev;
  const next = new Set(prev);
  next.add(epNum);
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(WATCHED_EPS_KEY);
      const map = raw ? JSON.parse(raw) : {};
      map[dramaId] = Array.from(next).sort((a, b) => a - b);
      localStorage.setItem(WATCHED_EPS_KEY, JSON.stringify(map));
    } catch {}
  }
  return next;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function saveShortProgress(
  drama: ShortDramaDetail,
  epNum: number,
  progress: number,
  duration: number
) {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem('shadow_continue_watching');
    const map = raw ? JSON.parse(raw) : {};
    map[drama.id] = {
      anime_id: drama.id,
      anime_title: drama.title,
      episode_id: `${drama.id}-ep-${epNum}`,
      episode_number: epNum,
      total_episodes: drama.totalEpisodes || drama.episodes.length,
      progress: Math.floor(progress || 0),
      duration: Math.floor(duration || 0),
      episode_image: drama.cover || drama.banner || '/images/no-poster.png',
      poster: drama.cover,
      type: 'Short',
      media_type: 'short',
      last_updated: new Date().toISOString(),
    };
    localStorage.setItem('shadow_continue_watching', JSON.stringify(map));
  } catch {}
}

interface ShortSlideProps {
  episode: ShortDramaDetail['episodes'][number];
  drama: ShortDramaDetail;
  isActive: boolean;
  shouldPreload: boolean;
  muted: boolean;
  volume: number;
  playbackRate: number;
  loopEpisode: boolean;
  fitMode: 'cover' | 'contain';
  activeSubId: string;
  autoSubUrl: string | null;
  autoCues: VttCue[];
  ccPosition: number;
  ccSize: number;
  generatingCc: boolean;
  onSubTracksDetected: (tracks: SubtitleTrackOption[]) => void;
  onToggleSubtitles: () => void;
  onToggleMute: () => void;
  onCycleSpeed: () => void;
  onOpenSettings: () => void;
  onMarkWatched: (epNum: number) => void;
  onEnded: () => void;
  onOpenEpisodes: () => void;
  onOpenComments: () => void;
  onOpenInfo: () => void;
  onPrev: () => void;
  onNext: () => void;
  canPrev: boolean;
  canNext: boolean;
  isSaved: boolean;
  onToggleSave: () => void;
  slideRef: (el: HTMLDivElement | null) => void;
}

function ShortEpisodeSlide({
  episode,
  drama,
  isActive,
  shouldPreload,
  muted,
  volume,
  playbackRate,
  loopEpisode,
  fitMode,
  activeSubId,
  autoSubUrl,
  autoCues,
  ccPosition,
  ccSize,
  generatingCc,
  onSubTracksDetected,
  onToggleSubtitles,
  onToggleMute,
  onCycleSpeed,
  onOpenSettings,
  onMarkWatched,
  onEnded,
  onOpenEpisodes,
  onOpenComments,
  onOpenInfo,
  onPrev,
  onNext,
  canPrev,
  canNext,
  isSaved,
  onToggleSave,
  slideRef,
}: ShortSlideProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<any>(null);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState(false);
  const [progress, setProgress] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showTapFlash, setShowTapFlash] = useState<'play' | 'pause' | null>(null);
  const [seekFlash, setSeekFlash] = useState<'back' | 'forward' | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' } | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rawSrc = episode.streamUrl || '';
  const hasExternalSubs = Boolean(episode.subtitles && episode.subtitles.length > 0);
  const rawPoster = episode.thumbnail || drama.cover;
  const videoPoster =
    hasExternalSubs && /^https?:\/\//i.test(rawPoster || '')
      ? `/api/proxy?url=${encodeURIComponent(rawPoster)}`
      : rawPoster;
  const isEmbed = episode.type === 'embed';
  const isBlockedDailymotion =
    episode.source === 'dailymotion' || drama.source === 'dailymotion';
  const dmExternalUrl = drama.id.startsWith('dm_')
    ? `https://www.dailymotion.com/video/${drama.id.replace(/^dm_/, '')}`
    : rawSrc;
  const isApiResolver = !isEmbed && rawSrc.startsWith('/api/shorts/stream');

  // Report external subtitle tracks provided by the source when active
  useEffect(() => {
    if (!isActive) return;
    const extTracks: SubtitleTrackOption[] = (episode.subtitles || []).map((s, idx) => ({
      id: `ext-${idx}`,
      label: s.label || s.lang || `Subtitle ${idx + 1}`,
      lang: s.lang,
      kind: 'external',
      url: s.url,
    }));
    onSubTracksDetected(extTracks);
  }, [isActive, episode.subtitles, onSubTracksDetected]);

  // Attach HLS or native source only when active or immediately upcoming
  useEffect(() => {
    const video = videoRef.current;
    if (isEmbed || isBlockedDailymotion || !video || !rawSrc || (!isActive && !shouldPreload))
      return;

    let cancelled = false;
    setError(false);

    const attachSource = async (targetUrl: string, forceHls: boolean, triedProxy = false) => {
      if (cancelled || !videoRef.current) return;

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      if (forceHls) {
        try {
          const { default: Hls } = await import('hls.js');
          if (cancelled || !videoRef.current) return;
          if (Hls.isSupported()) {
            const hls = new Hls({
              maxBufferLength: 18,
              maxMaxBufferLength: 36,
              enableWorker: true,
            });
            hls.loadSource(targetUrl);
            hls.attachMedia(video);
            hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
              if (!isActive || cancelled) return;
              const hlsSubs: SubtitleTrackOption[] = (hls.subtitleTracks || []).map(
                (t: any, idx: number) => ({
                  id: `hls-${idx}`,
                  label: t.name || t.lang || `Track ${idx + 1}`,
                  lang: t.lang,
                  kind: 'hls' as const,
                  hlsIndex: idx,
                })
              );
              if (hlsSubs.length > 0) {
                onSubTracksDetected(hlsSubs);
              }
            });
            hls.on(Hls.Events.ERROR, (_e: any, data: any) => {
              if (!data?.fatal || cancelled) return;
              if (!triedProxy && /^https?:\/\//i.test(targetUrl)) {
                const proxied = `/api/proxy?url=${encodeURIComponent(targetUrl)}`;
                hls.destroy();
                hlsRef.current = null;
                attachSource(proxied, true, true);
                return;
              }
              setError(true);
            });
            hlsRef.current = hls;
            return;
          }
          if (video.canPlayType('application/vnd.apple.mpegurl')) {
            video.src = targetUrl;
            return;
          }
        } catch {
          if (!cancelled) video.src = targetUrl;
          return;
        }
      }

      if (video.src !== targetUrl) {
        video.src = targetUrl;
      }
    };

    const run = async () => {
      let resolvedUrl = rawSrc;
      let isHls = /\.m3u8(\?|$)/i.test(rawSrc) || episode.type === 'hls';

      if (isApiResolver) {
        try {
          const probe = await fetch(rawSrc, { method: 'GET' });
          if (cancelled) return;
          if (!probe.ok) {
            setError(true);
            return;
          }
          const ct = (probe.headers.get('content-type') || '').toLowerCase();
          resolvedUrl = probe.url || rawSrc;
          isHls =
            ct.includes('mpegurl') ||
            /\.m3u8(\?|$)/i.test(resolvedUrl) ||
            episode.type === 'hls';
        } catch {
          if (!cancelled) setError(true);
          return;
        }
      }

      await attachSource(resolvedUrl, isHls);
    };

    run();

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [
    rawSrc,
    isEmbed,
    isBlockedDailymotion,
    isApiResolver,
    episode.type,
    isActive,
    shouldPreload,
    onSubTracksDetected,
  ]);

  // Apply selected subtitle track (HLS or DOM TextTracks)
  useEffect(() => {
    const video = videoRef.current;
    const hls = hlsRef.current;
    if (hls) {
      if (activeSubId.startsWith('hls-')) {
        const idx = parseInt(activeSubId.replace('hls-', ''), 10);
        hls.subtitleTrack = Number.isFinite(idx) ? idx : -1;
        hls.subtitleDisplay = true;
      } else {
        hls.subtitleTrack = -1;
        hls.subtitleDisplay = false;
      }
    }
    if (video && video.textTracks) {
      for (let i = 0; i < video.textTracks.length; i++) {
        const tr = video.textTracks[i];
        const matchAuto = activeSubId === 'auto-en' && tr.label === 'Auto CC (English)';
        const matchExt =
          activeSubId.startsWith('ext-') &&
          tr.label === (episode.subtitles?.[parseInt(activeSubId.replace('ext-', ''), 10)]?.label || '');
        tr.mode = activeSubId !== 'off' && (matchAuto || matchExt) ? 'showing' : 'hidden';
      }
    }
  }, [activeSubId, episode.subtitles]);

  // Sync audio & playback rate
  useEffect(() => {
    const video = videoRef.current;
    if (isEmbed || !video) return;
    video.muted = muted;
    video.volume = volume;
    video.playbackRate = playbackRate;
    video.loop = loopEpisode;
  }, [isEmbed, muted, volume, playbackRate, loopEpisode]);

  // Autoplay when active (muted fallback if browser blocks unmuted start)
  useEffect(() => {
    const video = videoRef.current;
    if (isEmbed || isBlockedDailymotion || !video) return;
    video.muted = muted;

    if (isActive) {
      const p = video.play();
      if (p && typeof p.then === 'function') {
        p.then(() => setPlaying(true)).catch(() => {
          if (!video.muted) {
            video.muted = true;
            onToggleMute();
            video
              .play()
              .then(() => setPlaying(true))
              .catch(() => setPlaying(false));
          } else {
            setPlaying(false);
          }
        });
      }
    } else {
      video.pause();
      setPlaying(false);
    }
  }, [isActive, isEmbed, isBlockedDailymotion, muted, onToggleMute]);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Keyboard shortcuts for active slide player controls
  useEffect(() => {
    if (!isActive || isEmbed) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const video = videoRef.current;
      if (!video) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => setPlaying(true)).catch(() => {});
      setShowTapFlash('play');
    } else {
      video.pause();
      setPlaying(false);
      setShowTapFlash('pause');
    }
    setTimeout(() => setShowTapFlash(null), 500);
  };

  const skipBy = (delta: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
    setProgress(video.currentTime);
    setSeekFlash(delta < 0 ? 'back' : 'forward');
    if (seekFlashTimerRef.current) clearTimeout(seekFlashTimerRef.current);
    seekFlashTimerRef.current = setTimeout(() => setSeekFlash(null), 550);
  };

  // Single tap/click toggles play/pause; double tap/click on left/right half seeks -10s / +10s
  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEmbed || isBlockedDailymotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const side: 'left' | 'right' = e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    const now = Date.now();
    const prev = lastTapRef.current;

    if (prev && now - prev.time < 260 && prev.side === side) {
      lastTapRef.current = null;
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      skipBy(side === 'left' ? -10 : 10, e);
      return;
    }

    lastTapRef.current = { time: now, side };
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    singleTapTimerRef.current = setTimeout(() => {
      lastTapRef.current = null;
      togglePlay();
    }, 230);
  };

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (seekFlashTimerRef.current) clearTimeout(seekFlashTimerRef.current);
    };
  }, []);

  const toggleFullscreen = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const el = frameRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {}
  };

  const togglePiP = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video || !(document as any).pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {}
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    video.currentTime = ratio * duration;
    setProgress(video.currentTime);
  };

  const pct = duration > 0 ? Math.min(100, (progress / duration) * 100) : 0;
  const bufPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const subsOn = activeSubId !== 'off';
  const activeCueText = useMemo(() => {
    if (activeSubId !== 'auto-en' || !autoCues?.length) return '';
    const hit = autoCues.find((c) => progress >= c.start && progress <= c.end);
    return hit?.text || '';
  }, [activeSubId, autoCues, progress]);

  return (
    <div
      ref={slideRef}
      data-ep={episode.episodeNumber}
      className="relative flex h-full w-full shrink-0 snap-start snap-always items-center justify-center overflow-hidden gap-3.5 px-0 lg:px-4"
    >
      {/* Centered Cinema Frame */}
      <div
        ref={frameRef}
        onClick={isEmbed || isBlockedDailymotion ? undefined : handleStageClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={cn(
          'relative overflow-hidden bg-black',
          isFullscreen
            ? 'h-full w-full rounded-none'
            : isEmbed || isBlockedDailymotion
              ? 'h-full w-full md:h-auto md:max-h-[calc(100dvh-40px)] md:aspect-video md:max-w-[780px] md:rounded-[28px] md:shadow-[0_28px_80px_rgba(0,0,0,0.85)]'
              : 'h-full w-full md:h-[calc(100dvh-28px)] md:max-h-[860px] md:w-auto md:aspect-[9/16] md:max-w-full md:rounded-[28px] md:shadow-[0_28px_80px_rgba(0,0,0,0.85)] lg:h-[calc(100dvh-32px)] lg:rounded-[30px] cursor-pointer'
        )}
      >
        {isBlockedDailymotion ? (
          <div className="relative flex h-full w-full flex-col items-center justify-center gap-4 overflow-hidden bg-[#0e0e13] px-6 text-center">
            <img
              src={episode.thumbnail || drama.cover}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-md"
            />
            <div className="relative z-10 flex max-w-[380px] flex-col items-center gap-3">
              <p className="text-[18px] font-semibold leading-snug text-white">
                {drama.title}
              </p>
              <p className="text-[13.5px] leading-relaxed text-zinc-300">
                Dailymotion blocks embedded playback on this host. You can open it directly on Dailymotion or watch unlocked HLS shorts here.
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
                <a
                  href={dmExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center rounded-full bg-[#f3e6cc] px-5 text-[13.5px] font-semibold text-[#161412] transition-transform active:scale-95"
                >
                  Open on Dailymotion
                </a>
                <Link
                  href="/shorts"
                  className="inline-flex h-10 items-center rounded-full bg-white/10 px-5 text-[13.5px] font-medium text-white backdrop-blur-md transition-colors hover:bg-white/18"
                >
                  Browse Shorts
                </Link>
              </div>
            </div>
          </div>
        ) : isEmbed ? (
          isActive ? (
            <iframe
              src={rawSrc}
              title={`${drama.title} - ${episode.title}`}
              referrerPolicy="no-referrer"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              allowFullScreen
              className="h-full w-full border-0 bg-black"
            />
          ) : (
            <img
              src={episode.thumbnail || drama.cover}
              alt={drama.title}
              className="h-full w-full object-cover opacity-80"
            />
          )
        ) : (
          <video
            ref={videoRef}
            poster={videoPoster}
            playsInline
            preload={isActive ? 'auto' : shouldPreload ? 'metadata' : 'none'}
            muted={muted}
            crossOrigin={hasExternalSubs ? 'anonymous' : undefined}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
            onProgress={(e) => {
              const v = e.currentTarget;
              if (v.buffered.length > 0) {
                setBufferedEnd(v.buffered.end(v.buffered.length - 1));
              }
            }}
            onTimeUpdate={(e) => {
              const cur = e.currentTarget.currentTime;
              setProgress(cur);
              if (isActive && cur >= 2) {
                onMarkWatched(episode.episodeNumber);
              }
              if (isActive && cur > 2 && Math.floor(cur) % 5 === 0) {
                saveShortProgress(drama, episode.episodeNumber, cur, e.currentTarget.duration || 0);
              }
            }}
            onEnded={() => {
              onMarkWatched(episode.episodeNumber);
              onEnded();
            }}
            onError={() => setError(true)}
            className={cn(
              'h-full w-full bg-black',
              fitMode === 'cover' ? 'object-cover' : 'object-contain'
            )}
          >
            {(episode.subtitles || []).map((s, idx) => (
              <track
                key={`ext-${idx}`}
                kind="subtitles"
                src={s.url}
                srcLang={s.lang}
                label={s.label || s.lang}
                default={activeSubId === `ext-${idx}`}
              />
            ))}
          </video>
        )}

        {/* Minimal Top & Bottom Feathered Scrims */}
        {!isEmbed && !isBlockedDailymotion && (
          <>
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-20"
              style={{
                background:
                  'linear-gradient(180deg, rgba(9,9,11,0.68) 0%, transparent 100%)',
              }}
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-32"
              style={{
                background:
                  'linear-gradient(0deg, rgba(9,9,11,0.88) 0%, rgba(9,9,11,0.34) 55%, transparent 100%)',
              }}
            />
          </>
        )}

        {/* Buffering Ring */}
        {buffering && isActive && !error && !isEmbed && !isBlockedDailymotion && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-11 w-11 animate-spin rounded-full border-[3px] border-white/20 border-t-[#f3e6cc]" />
          </div>
        )}

        {/* Stream Error Fallback */}
        {error && !isBlockedDailymotion && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/75 px-6 text-center">
            <p className="text-[15px] font-medium text-zinc-200">
              Episode {episode.episodeNumber} stream is unavailable.
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setError(false);
                const v = videoRef.current;
                if (v) {
                  v.load();
                  v.play().catch(() => {});
                }
              }}
              className="rounded-full bg-[#f3e6cc] px-5 py-2 text-[13.5px] font-semibold text-[#161412]"
            >
              Retry
            </button>
          </div>
        )}

        {/* Double-tap Seek Feedback Flash (Left -10s / Right +10s) */}
        <AnimatePresence>
          {seekFlash && (
            <motion.div
              key={seekFlash}
              initial={{ opacity: 0, scale: 0.86 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.08 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                'pointer-events-none absolute inset-y-0 z-20 flex w-1/2 items-center justify-center',
                seekFlash === 'back' ? 'left-0' : 'right-0'
              )}
            >
              <span className="flex h-14 min-w-[64px] items-center justify-center rounded-full bg-black/52 px-4 text-[14px] font-semibold tabular-nums text-[#f3e6cc] backdrop-blur-md">
                {seekFlash === 'back' ? '-10s' : '+10s'}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Center Play / Pause Button (visible when paused, smoothly reveals on hover while playing) */}
        {!isEmbed && !isBlockedDailymotion && isActive && !error && !buffering && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
              aria-label={playing ? 'Pause' : 'Play'}
              className={cn(
                'flex h-16 w-16 cursor-pointer items-center justify-center rounded-full bg-black/52 text-white backdrop-blur-md transition-all duration-200 hover:scale-105 hover:bg-black/72 active:scale-90',
                !playing || isHovered || showTapFlash
                  ? 'pointer-events-auto scale-100 opacity-100'
                  : 'pointer-events-none scale-95 opacity-0'
              )}
            >
              <KagemiIcon
                name={playing ? 'pause' : 'play'}
                size={28}
                active
                cutoutColor="#141419"
                className={playing ? '' : 'translate-x-[1.5px]'}
              />
            </button>
          </div>
        )}

        {/* Subtle Top-Left Episode Badge (desktop) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none absolute left-3.5 top-3.5 z-20 hidden lg:block"
        >
          <span className="rounded-full bg-black/48 px-3 py-1 text-[12px] font-semibold tabular-nums text-white backdrop-blur-md">
            EP {episode.episodeNumber} / {drama.totalEpisodes || drama.episodes.length}
          </span>
        </div>

        {/* Mobile Floating Right Action Rail (< lg only) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-20 right-3 z-20 flex flex-col items-center gap-2 lg:hidden"
        >
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onToggleSave();
            }}
            aria-label={isSaved ? 'Remove from watchlist' : 'Save to watchlist'}
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md active:scale-90',
              isSaved ? 'bg-[#f3e6cc] text-[#161412]' : 'bg-black/48 text-white'
            )}
          >
            <KagemiIcon name={isSaved ? 'check' : 'plus'} size={18} strokeWidth={2.7} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/48 text-white backdrop-blur-md active:scale-90"
          >
            <KagemiIcon name={muted ? 'volume-off' : 'volume'} size={18} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onOpenEpisodes();
            }}
            aria-label="Episodes"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/48 text-white backdrop-blur-md active:scale-90"
          >
            <KagemiIcon name="layers" size={17} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onOpenComments();
            }}
            aria-label="Comments"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/48 text-white backdrop-blur-md active:scale-90"
          >
            <KagemiIcon name="message" size={17} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onToggleSubtitles();
            }}
            aria-label="Subtitles"
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md active:scale-90',
              subsOn ? 'bg-[#f3e6cc] text-[#161412]' : 'bg-black/48 text-white'
            )}
          >
            <KagemiIcon name="cc" size={18} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onOpenSettings();
            }}
            aria-label="Player settings"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/48 text-white backdrop-blur-md active:scale-90"
          >
            <KagemiIcon name="settings" size={17} />
          </button>

          <button
            type="button"
            onClick={togglePiP}
            aria-label="Picture in Picture"
            title="Picture in Picture"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/48 text-white backdrop-blur-md active:scale-90"
          >
            <KagemiIcon name="pip" size={17} />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/48 text-white backdrop-blur-md active:scale-90"
          >
            <KagemiIcon name={isFullscreen ? 'exit-fullscreen' : 'fullscreen'} size={17} />
          </button>
        </div>

        {/* Real-time Synced Auto-CC Subtitle Overlay (user-adjustable position & size) */}
        {!isEmbed && !isBlockedDailymotion && activeCueText && (
          <div
            className="pointer-events-none absolute inset-x-4 z-20 flex justify-center"
            style={{ bottom: `${ccPosition}%` }}
          >
            <span
              className="max-w-[90%] text-center font-semibold leading-snug text-white"
              style={{
                fontSize: `${ccSize}px`,
                textShadow:
                  '0 2px 4px rgba(0,0,0,0.95), 0 0 10px rgba(0,0,0,0.85), 0 1px 1px rgba(0,0,0,1)',
                WebkitTextStroke: '0.35px rgba(0,0,0,0.75)',
              }}
            >
              {activeCueText}
            </span>
          </div>
        )}

        {/* Clean Unobstructed Bottom Scrubber + Timestamp */}
        {!isEmbed && !isBlockedDailymotion && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 z-20 space-y-1.5 px-3.5 pb-3 pr-16 lg:pr-3.5"
          >
            <div className="space-y-0.5 lg:hidden">
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-medium text-[#f3e6cc]">
                <span>
                  EP {episode.episodeNumber} of {drama.totalEpisodes || drama.episodes.length}
                </span>
                {(drama.sourceName || episode.source) && (
                  <span className="text-zinc-300/80">
                    · {drama.sourceName || episode.source}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  playGummyTap();
                  onOpenInfo();
                }}
                aria-label="Toggle drama info and Up Next"
                className="group/title flex w-full items-center gap-1 text-left"
              >
                <h1 className="line-clamp-1 text-[16px] font-semibold leading-snug text-white group-active/title:text-[#f3e6cc]">
                  {drama.title}
                </h1>
                <KagemiIcon name="chevron-right" size={14} className="shrink-0 text-zinc-300/80" />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <div
                onClick={handleSeek}
                className="group/bar flex h-4 flex-1 cursor-pointer items-center"
              >
                <div className="relative h-[3.5px] w-full overflow-hidden rounded-full bg-white/24 transition-all group-hover/bar:h-[5px]">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-white/32"
                    style={{ width: `${bufPct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-[#f3e6cc]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              {duration > 0 && (
                <span className="shrink-0 text-[11.5px] font-medium tabular-nums text-zinc-200/90">
                  {formatTime(progress)} / {formatTime(duration)}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ==================== DESKTOP VERTICAL RIGHT-SIDE PLAYER CONTROLS ==================== */}
      {!isEmbed && !isBlockedDailymotion && (
        <div
          onClick={(e) => e.stopPropagation()}
          aria-label="Video player controls"
          className="hidden h-[calc(100dvh-32px)] max-h-[860px] flex-col items-center justify-center gap-2 lg:flex"
        >
          {/* Episode Prev / Next */}
          <button
            type="button"
            disabled={!canPrev}
            onClick={() => {
              playGummyTap();
              onPrev();
            }}
            aria-label="Previous episode"
            title="Previous episode (↑)"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-zinc-200 backdrop-blur-md transition-all hover:bg-white/14 hover:text-white active:scale-90 disabled:opacity-28"
          >
            <KagemiIcon name="chevron-up" size={18} />
          </button>

          <button
            type="button"
            disabled={!canNext}
            onClick={() => {
              playGummyTap();
              onNext();
            }}
            aria-label="Next episode"
            title="Next episode (↓)"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-zinc-200 backdrop-blur-md transition-all hover:bg-white/14 hover:text-white active:scale-90 disabled:opacity-28"
          >
            <KagemiIcon name="chevron-down" size={18} />
          </button>

          <div className="my-1 h-px w-5 bg-white/10" />

          {/* Mute / Unmute */}
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            title="Mute (M)"
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md transition-all active:scale-90',
              muted || volume === 0
                ? 'bg-white/18 text-[#f3e6cc]'
                : 'bg-white/[0.06] text-zinc-200 hover:bg-white/14 hover:text-white'
            )}
          >
            <KagemiIcon name={muted || volume === 0 ? 'volume-off' : 'volume'} size={17} />
          </button>

          {/* Playback Speed */}
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onCycleSpeed();
            }}
            aria-label="Playback speed"
            title="Playback speed"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-[11px] font-semibold tabular-nums text-[#f3e6cc] backdrop-blur-md transition-all hover:bg-white/14 active:scale-90"
          >
            {playbackRate}x
          </button>

          {/* Subtitles / CC (source track or on-demand Auto-CC via Groq Whisper) */}
          <button
            type="button"
            disabled={generatingCc}
            onClick={() => {
              playGummyTap();
              onToggleSubtitles();
            }}
            aria-label={generatingCc ? 'Generating captions' : 'Subtitles'}
            title={
              generatingCc
                ? 'Generating English CC...'
                : subsOn
                  ? 'Turn off CC (S)'
                  : 'Subtitles / Generate Auto-CC (S)'
            }
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md transition-all active:scale-90 disabled:cursor-wait',
              subsOn
                ? 'bg-[#f3e6cc] text-[#161412]'
                : generatingCc
                  ? 'bg-white/18 text-[#f3e6cc]'
                  : 'bg-white/[0.06] text-zinc-200 hover:bg-white/14 hover:text-white'
            )}
          >
            {generatingCc ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#f3e6cc]/30 border-t-[#f3e6cc]" />
            ) : (
              <KagemiIcon name="cc" size={17} />
            )}
          </button>

          <div className="my-1 h-px w-5 bg-white/10" />

          {/* PiP */}
          <button
            type="button"
            onClick={togglePiP}
            aria-label="Picture in Picture"
            title="Picture in Picture"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-zinc-200 backdrop-blur-md transition-all hover:bg-white/14 hover:text-white active:scale-90"
          >
            <KagemiIcon name="pip" size={17} />
          </button>

          {/* Player Settings */}
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              onOpenSettings();
            }}
            aria-label="Player settings"
            title="Player settings"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-zinc-200 backdrop-blur-md transition-all hover:bg-white/14 hover:text-white active:scale-90"
          >
            <KagemiIcon name="settings" size={16} />
          </button>

          {/* Fullscreen */}
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-zinc-200 backdrop-blur-md transition-all hover:bg-white/14 hover:text-white active:scale-90"
          >
            <KagemiIcon name={isFullscreen ? 'exit-fullscreen' : 'fullscreen'} size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

export default function VerticalWatchFeed({ drama, initialEpisode }: VerticalWatchFeedProps) {
  const router = useRouter();
  const episodes = useMemo(() => drama.episodes || [], [drama.episodes]);
  const recommendations = useMemo(() => drama.recommendations || [], [drama.recommendations]);
  const [activeEp, setActiveEp] = useState<number>(
    Math.max(1, Math.min(episodes.length || 1, initialEpisode || 1))
  );
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [loopEpisode, setLoopEpisode] = useState(false);
  const [fitMode, setFitMode] = useState<'cover' | 'contain'>('contain');
  const [rightTab, setRightTab] = useState<'episodes' | 'comments'>('episodes');
  const [epRangeIdx, setEpRangeIdx] = useState(0);
  const [expandedDesc, setExpandedDesc] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState<'episodes' | 'comments' | 'info' | null>(null);
  const [tabletPanel, setTabletPanel] = useState<'info' | 'episodes' | 'comments' | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [watchedEps, setWatchedEps] = useState<Set<number>>(() => new Set());

  // Source-driven subtitle state + on-demand Auto-CC via /api/shorts/captions (Groq Whisper)
  const [subTracks, setSubTracks] = useState<SubtitleTrackOption[]>([]);
  const [activeSubId, setActiveSubId] = useState<string>('off');
  const [autoSubUrls, setAutoSubUrls] = useState<Record<number, string>>({});
  const [autoSubCues, setAutoSubCues] = useState<Record<number, VttCue[]>>({});
  const [generatingCc, setGeneratingCc] = useState(false);
  const [ccPosition, setCcPosition] = useState(20);
  const [ccSize, setCcSize] = useState(16);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('kagemi_shorts_cc_prefs');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Number.isFinite(parsed?.position)) setCcPosition(Math.min(45, Math.max(8, parsed.position)));
        if (Number.isFinite(parsed?.size)) setCcSize(Math.min(26, Math.max(12, parsed.size)));
      }
    } catch {}
  }, []);

  const updateCcPrefs = useCallback((nextPos: number, nextSize: number) => {
    setCcPosition(nextPos);
    setCcSize(nextSize);
    try {
      localStorage.setItem(
        'kagemi_shorts_cc_prefs',
        JSON.stringify({ position: nextPos, size: nextSize })
      );
    } catch {}
  }, []);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const RANGE_SIZE = 40;
  const totalRanges = Math.ceil(episodes.length / RANGE_SIZE);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('yt_shorts_watchlist') || '[]');
      if (Array.isArray(stored)) setSaved(stored.includes(drama.id));
    } catch {}
    setWatchedEps(loadWatchedEpisodes(drama.id));
  }, [drama.id]);

  const handleMarkWatched = useCallback(
    (epNum: number) => {
      setWatchedEps((prev) => saveWatchedEpisode(drama.id, epNum, prev));
    },
    [drama.id]
  );

  useEffect(() => {
    const idx = Math.floor((activeEp - 1) / RANGE_SIZE);
    if (idx >= 0 && idx < totalRanges) setEpRangeIdx(idx);
  }, [activeEp, totalRanges]);

  useEffect(() => {
    const el = slideRefs.current.get(initialEpisode);
    if (el) el.scrollIntoView({ behavior: 'instant' as ScrollBehavior });
  }, [initialEpisode]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
            const epNum = Number((entry.target as HTMLElement).dataset.ep || 1);
            setActiveEp(epNum);
            saveShortProgress(drama, epNum, 0, 0);
          }
        }
      },
      { root, threshold: 0.65 }
    );

    slideRefs.current.forEach((node) => io.observe(node));
    return () => io.disconnect();
  }, [drama, episodes.length]);

  const jumpToEpisode = useCallback(
    (epNum: number) => {
      const clamped = Math.max(1, Math.min(episodes.length, epNum));
      const el = slideRefs.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
        setActiveEp(clamped);
      }
      setMobileDrawer(null);
    },
    [episodes.length]
  );

  const handleSubTracksDetected = useCallback((incoming: SubtitleTrackOption[]) => {
    setSubTracks((prev) => {
      const map = new Map<string, SubtitleTrackOption>();
      for (const p of prev) {
        if (p.kind === 'hls') map.set(p.id, p);
      }
      for (const t of incoming) {
        map.set(t.id, t);
      }
      return Array.from(map.values());
    });
  }, []);

  const handleGenerateAutoCc = useCallback(async () => {
    const ep = episodes.find((e) => e.episodeNumber === activeEp);
    const streamUrl = ep?.streamUrl || '';
    if (!streamUrl || ep?.type === 'embed' || generatingCc) return;

    if (autoSubUrls[activeEp]) {
      setActiveSubId('auto-en');
      toast.success('Auto CC (English) enabled');
      return;
    }

    setGeneratingCc(true);
    toast.info('Generating English CC from audio...');
    try {
      const apiUrl = `/api/shorts/captions?url=${encodeURIComponent(streamUrl)}&mode=translate`;
      const res = await fetch(apiUrl);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error || 'Could not generate captions');
        return;
      }
      const vtt = await res.text();
      const parsedCues = parseVttCues(vtt);
      const blob = new Blob([vtt], { type: 'text/vtt' });
      const blobUrl = URL.createObjectURL(blob);
      setAutoSubUrls((prev) => ({ ...prev, [activeEp]: blobUrl }));
      setAutoSubCues((prev) => ({ ...prev, [activeEp]: parsedCues }));
      setSubTracks((prev) => {
        const rest = prev.filter((t) => t.id !== 'auto-en');
        return [
          ...rest,
          { id: 'auto-en', label: 'Auto CC (English)', lang: 'en', kind: 'auto', url: blobUrl },
        ];
      });
      setActiveSubId('auto-en');
      toast.success(
        parsedCues.length > 0
          ? `Auto CC ready (${parsedCues.length} cues)`
          : 'Auto CC generated (no speech detected)'
      );
    } catch {
      toast.error('Caption generation failed');
    } finally {
      setGeneratingCc(false);
    }
  }, [episodes, activeEp, autoSubUrls, generatingCc]);

  const handleToggleSubtitles = useCallback(() => {
    if (activeSubId !== 'off') {
      setActiveSubId('off');
      toast.success('Subtitles off');
      return;
    }
    if (subTracks.length > 0) {
      const first = subTracks[0];
      setActiveSubId(first.id);
      toast.success(`Subtitles: ${first.label}`);
      return;
    }
    if (autoSubUrls[activeEp]) {
      setActiveSubId('auto-en');
      toast.success('Auto CC (English) enabled');
      return;
    }
    handleGenerateAutoCc();
  }, [activeSubId, subTracks, autoSubUrls, activeEp, handleGenerateAutoCc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        jumpToEpisode(activeEp + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        jumpToEpisode(activeEp - 1);
      } else if (e.key === 'm' || e.key === 'M') {
        setMuted((m) => !m);
      } else if (e.key === 's' || e.key === 'S') {
        handleToggleSubtitles();
      } else if (e.key === 'e' || e.key === 'E') {
        setRightTab('episodes');
        if (window.innerWidth < 1024) setMobileDrawer((d) => (d === 'episodes' ? null : 'episodes'));
      } else if (e.key === 'c' || e.key === 'C') {
        setRightTab('comments');
        if (window.innerWidth < 1024) setMobileDrawer((d) => (d === 'comments' ? null : 'comments'));
      } else if (e.key === 'Escape') {
        setMobileDrawer(null);
        setTabletPanel(null);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeEp, jumpToEpisode, handleToggleSubtitles]);

  const handleToggleSave = useCallback(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('yt_shorts_watchlist') || '[]');
      const set = new Set<string>(Array.isArray(stored) ? stored : []);
      if (set.has(drama.id)) {
        set.delete(drama.id);
        setSaved(false);
        toast.success('Removed from watchlist');
      } else {
        set.add(drama.id);
        setSaved(true);
        toast.success('Saved to watchlist');
      }
      localStorage.setItem('yt_shorts_watchlist', JSON.stringify(Array.from(set)));
    } catch {}
  }, [drama.id]);

  const handleShare = useCallback(async () => {
    playGummyTap();
    const shareUrl = `${window.location.origin}/shorts/watch?id=${encodeURIComponent(drama.id)}&ep=${activeEp}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Episode link copied');
    } catch {
      toast.success('Share link ready');
    }
  }, [drama.id, activeEp]);

  const handleCycleSpeed = useCallback(() => {
    setPlaybackRate((cur) => {
      const idx = SPEED_OPTIONS.indexOf(cur);
      return SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    });
  }, []);

  const visibleRangeEpisodes = useMemo(() => {
    const start = epRangeIdx * RANGE_SIZE;
    return episodes.slice(start, start + RANGE_SIZE);
  }, [episodes, epRangeIdx]);

  if (episodes.length === 0) {
    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-4 bg-[#09090b] px-6 text-center text-white">
        <p className="text-[17px] font-medium text-zinc-200">
          No episodes available for this short.
        </p>
        <Link
          href="/shorts"
          className="rounded-full bg-[#f3e6cc] px-6 py-2.5 text-[14px] font-semibold text-[#161412]"
        >
          Back to Shorts
        </Link>
      </div>
    );
  }

  return (
    <div
      className="relative flex h-[100dvh] w-full overflow-hidden bg-[#09090b] text-white"
      style={{ fontFamily: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif' }}
    >
      {/* Full-canvas subtle ambient poster backdrop */}
      <img
        src={drama.cover || '/images/no-poster.png'}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full scale-110 object-cover opacity-[0.16] blur-[68px]"
      />

      {/* Mobile / Tablet Top Minimal Overlay */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between px-4 pt-4 lg:hidden">
        <button
          type="button"
          onClick={() => {
            playGummyTap();
            if (window.history.length > 1) router.back();
            else router.push('/shorts');
          }}
          aria-label="Back to Shorts"
          className={cn(
            'pointer-events-auto inline-flex h-10 items-center gap-1.5 rounded-full bg-black/48 pl-3 pr-4 text-[13.5px] font-medium text-white backdrop-blur-md active:scale-95',
            tabletPanel === 'info' && 'md:invisible'
          )}
        >
          <KagemiIcon name="chevron-left" size={16} strokeWidth={2.7} />
          <span>Shorts</span>
        </button>

        <div
          className={cn(
            'pointer-events-auto flex items-center gap-2 transition-opacity duration-200',
            (tabletPanel === 'episodes' || tabletPanel === 'comments') && 'md:opacity-0 md:pointer-events-none'
          )}
        >
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setAutoAdvance((a) => !a);
              toast.success(!autoAdvance ? 'Auto-next enabled' : 'Auto-next paused');
            }}
            className={cn(
              'inline-flex h-9 items-center rounded-full px-3.5 text-[12.5px] font-medium backdrop-blur-md',
              autoAdvance ? 'bg-[#f3e6cc]/20 text-[#f3e6cc]' : 'bg-black/48 text-zinc-300'
            )}
          >
            Auto
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              if (window.innerWidth >= 768) {
                setRightTab('episodes');
                setTabletPanel((p) => (p === 'episodes' ? null : 'episodes'));
              } else {
                setMobileDrawer((d) => (d === 'episodes' ? null : 'episodes'));
              }
            }}
            className={cn(
              'inline-flex h-9 items-center rounded-full px-3.5 text-[12.5px] font-semibold tabular-nums backdrop-blur-md',
              tabletPanel === 'episodes'
                ? 'bg-[#f3e6cc] text-[#161412]'
                : 'bg-black/48 text-white'
            )}
          >
            EP {activeEp}/{episodes.length}
          </button>
        </div>
      </header>

      {/* ==================== LEFT RAIL: Info + Suggestions (always on lg+, smooth glide slide on md) ==================== */}
      <aside
        aria-hidden={tabletPanel !== 'info' ? undefined : false}
        className={cn(
          'relative z-20 hidden h-full shrink-0 flex-col gap-5 overflow-y-auto py-5 transition-[width,opacity,transform,padding] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width,transform,opacity] md:flex lg:w-[280px] lg:translate-x-0 lg:px-5 lg:opacity-100 lg:pointer-events-auto xl:w-[330px] xl:px-6',
          tabletPanel === 'info'
            ? 'md:w-[270px] md:translate-x-0 md:px-4 md:opacity-100 md:pointer-events-auto'
            : 'md:w-0 md:-translate-x-4 md:overflow-hidden md:px-0 md:opacity-0 md:pointer-events-none'
        )}
        style={{
          scrollbarWidth: 'none',
          overscrollBehavior: 'contain',
          background: 'linear-gradient(90deg, rgba(9,9,11,0.72) 0%, rgba(9,9,11,0.38) 100%)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              if (window.history.length > 1) router.back();
              else router.push('/shorts');
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] pl-2.5 pr-4 text-[13px] font-medium text-zinc-200 transition-colors hover:bg-white/12 hover:text-white active:scale-95"
          >
            <KagemiIcon name="chevron-left" size={15} strokeWidth={2.6} />
            <span>Shorts</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setTabletPanel(null);
            }}
            aria-label="Close info panel"
            title="Close panel"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 transition-colors hover:bg-white/12 hover:text-white active:scale-95 lg:hidden"
          >
            <KagemiIcon name="close" size={15} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setSettingsOpen(true);
            }}
            aria-label="Player settings"
            title="Player settings"
            className="hidden h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 transition-colors hover:bg-white/12 hover:text-white active:scale-95 lg:flex"
          >
            <KagemiIcon name="settings" size={16} />
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <img
              src={drama.cover || '/images/no-poster.png'}
              alt={drama.title}
              onError={(e) => {
                e.currentTarget.src = '/images/no-poster.png';
              }}
              className="aspect-[3/4] w-[70px] shrink-0 rounded-[16px] object-cover shadow-lg bg-white/[0.05]"
            />
            <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
              <h1 className="line-clamp-3 text-[16.5px] font-semibold leading-[1.2] text-white">
                {drama.title}
              </h1>
              <p className="text-[12px] font-medium text-zinc-400">
                {drama.totalEpisodes || episodes.length} eps · {drama.language}
              </p>
              <p className="text-[12px] font-medium text-[#f3e6cc]/90">
                {drama.status}
                {drama.sourceName ? ` · ${drama.sourceName}` : ''}
              </p>
            </div>
          </div>

          {drama.description && (
            <div className="space-y-1">
              <p
                className={cn(
                  'text-[13px] leading-relaxed text-zinc-300/85',
                  !expandedDesc && 'line-clamp-3'
                )}
              >
                {drama.description}
              </p>
              {drama.description.length > 120 && (
                <button
                  type="button"
                  onClick={() => setExpandedDesc((d) => !d)}
                  className="text-[12px] font-medium text-[#f3e6cc] hover:underline"
                >
                  {expandedDesc ? 'Show less' : 'Read more'}
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                handleToggleSave();
              }}
              className={cn(
                'inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold transition-all active:scale-95',
                saved
                  ? 'bg-[#f3e6cc] text-[#161412]'
                  : 'bg-white/[0.07] text-white hover:bg-white/14'
              )}
            >
              <KagemiIcon
                name={saved ? 'check' : 'bookmark'}
                size={15}
                active={saved}
                cutoutColor="#f3e6cc"
              />
              <span>{saved ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/[0.07] text-[13px] font-medium text-zinc-100 transition-colors hover:bg-white/14 active:scale-95"
            >
              <KagemiIcon name="arrow-up-right" size={15} />
              <span>Share</span>
            </button>
          </div>
        </div>

        {recommendations.length > 0 && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-white">Up Next</h2>
              <Link
                href="/shorts"
                className="text-[12px] font-medium text-zinc-400 transition-colors hover:text-[#f3e6cc]"
              >
                See all
              </Link>
            </div>

            <div className="space-y-2">
              {recommendations.slice(0, 8).map((rec) => (
                <Link
                  key={rec.id}
                  href={`/shorts/watch?id=${encodeURIComponent(rec.id)}&ep=1`}
                  onClick={() => playGummyTap()}
                  className="group flex items-center gap-3 rounded-[18px] p-1.5 transition-colors hover:bg-white/[0.06]"
                >
                  <img
                    src={rec.cover || '/images/no-poster.png'}
                    alt={rec.title}
                    onError={(e) => {
                      e.currentTarget.src = '/images/no-poster.png';
                    }}
                    className="aspect-[3/4] w-12 shrink-0 rounded-[12px] object-cover bg-white/[0.05] transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="line-clamp-2 text-[13px] font-medium leading-snug text-zinc-100 group-hover:text-white">
                      {rec.title}
                    </p>
                    <p className="text-[11.5px] text-zinc-400">
                      {rec.totalEpisodes || 1} eps · {rec.language}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* ==================== CENTER STAGE: Scroll-Snap Player + Vertical Controls ==================== */}
      <main className="relative z-10 h-[100dvh] flex-1 overflow-hidden">
        <div
          ref={scrollerRef}
          className="h-[100dvh] w-full snap-y snap-mandatory overflow-y-scroll scroll-smooth"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {episodes.map((ep) => (
            <ShortEpisodeSlide
              key={ep.episodeNumber}
              episode={ep}
              drama={drama}
              isActive={activeEp === ep.episodeNumber}
              shouldPreload={Math.abs(activeEp - ep.episodeNumber) === 1}
              muted={muted}
              volume={volume}
              playbackRate={playbackRate}
              loopEpisode={loopEpisode}
              fitMode={fitMode}
              activeSubId={activeSubId}
              autoSubUrl={autoSubUrls[ep.episodeNumber] || null}
              autoCues={autoSubCues[ep.episodeNumber] || []}
              ccPosition={ccPosition}
              ccSize={ccSize}
              generatingCc={generatingCc && activeEp === ep.episodeNumber}
              onSubTracksDetected={handleSubTracksDetected}
              onToggleSubtitles={handleToggleSubtitles}
              onToggleMute={() => setMuted((m) => !m)}
              onCycleSpeed={handleCycleSpeed}
              onOpenSettings={() => setSettingsOpen(true)}
              onMarkWatched={handleMarkWatched}
              onEnded={() => {
                if (!loopEpisode && autoAdvance && ep.episodeNumber < episodes.length) {
                  jumpToEpisode(ep.episodeNumber + 1);
                }
              }}
              onOpenEpisodes={() => {
                if (window.innerWidth >= 768 && window.innerWidth < 1024) {
                  setRightTab('episodes');
                  setTabletPanel((p) => (p === 'episodes' ? null : 'episodes'));
                } else {
                  setMobileDrawer('episodes');
                }
              }}
              onOpenComments={() => {
                if (window.innerWidth >= 768 && window.innerWidth < 1024) {
                  setRightTab('comments');
                  setTabletPanel((p) => (p === 'comments' ? null : 'comments'));
                } else {
                  setMobileDrawer('comments');
                }
              }}
              onOpenInfo={() => {
                if (window.innerWidth >= 768 && window.innerWidth < 1024) {
                  setTabletPanel((p) => (p === 'info' ? null : 'info'));
                } else {
                  setMobileDrawer('info');
                }
              }}
              onPrev={() => jumpToEpisode(ep.episodeNumber - 1)}
              onNext={() => jumpToEpisode(ep.episodeNumber + 1)}
              canPrev={ep.episodeNumber > 1}
              canNext={ep.episodeNumber < episodes.length}
              isSaved={saved}
              onToggleSave={handleToggleSave}
              slideRef={(el) => {
                if (el) slideRefs.current.set(ep.episodeNumber, el);
                else slideRefs.current.delete(ep.episodeNumber);
              }}
            />
          ))}
        </div>
      </main>

      {/* ==================== RIGHT RAIL: Episodes | Comments (always on lg+, smooth glide slide on md) ==================== */}
      <aside
        className={cn(
          'relative z-20 hidden h-full shrink-0 flex-col overflow-hidden py-5 transition-[width,opacity,transform,padding] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width,transform,opacity] md:flex lg:w-[300px] lg:translate-x-0 lg:px-5 lg:opacity-100 lg:pointer-events-auto xl:w-[350px] xl:px-6',
          tabletPanel === 'episodes' || tabletPanel === 'comments'
            ? 'md:w-[290px] md:translate-x-0 md:px-4 md:opacity-100 md:pointer-events-auto'
            : 'md:w-0 md:translate-x-4 md:px-0 md:opacity-0 md:pointer-events-none'
        )}
        style={{
          background: 'linear-gradient(270deg, rgba(9,9,11,0.72) 0%, rgba(9,9,11,0.38) 100%)',
        }}
      >
        <div className="mb-4 flex shrink-0 items-center gap-2">
          <div className="flex flex-1 items-center rounded-full bg-white/[0.06] p-1">
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                setRightTab('episodes');
              }}
              className={cn(
                'flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold transition-colors',
                rightTab === 'episodes'
                  ? 'bg-[#f3e6cc] text-[#161412]'
                  : 'text-zinc-300 hover:text-white'
              )}
            >
              <KagemiIcon
                name="layers"
                size={14}
                active={rightTab === 'episodes'}
                cutoutColor="#f3e6cc"
              />
              <span>Episodes</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playGummyTap();
                setRightTab('comments');
              }}
              className={cn(
                'flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold transition-colors',
                rightTab === 'comments'
                  ? 'bg-[#f3e6cc] text-[#161412]'
                  : 'text-zinc-300 hover:text-white'
              )}
            >
              <KagemiIcon
                name="message"
                size={14}
                active={rightTab === 'comments'}
                cutoutColor="#f3e6cc"
              />
              <span>Comments</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setTabletPanel(null);
            }}
            aria-label="Close panel"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 hover:bg-white/12 hover:text-white lg:hidden"
          >
            <KagemiIcon name="close" size={14} />
          </button>
        </div>

        {rightTab === 'episodes' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-3 flex shrink-0 items-center justify-between text-[12.5px]">
              <span className="font-medium text-zinc-400">
                {watchedEps.size} / {episodes.length} watched
              </span>
              <span className="font-semibold tabular-nums text-[#f3e6cc]">
                Now: EP {activeEp}
              </span>
            </div>

            {totalRanges > 1 && (
              <div className="mb-3 flex shrink-0 flex-wrap gap-1.5">
                {Array.from({ length: totalRanges }).map((_, idx) => {
                  const s = idx * RANGE_SIZE + 1;
                  const e = Math.min(episodes.length, (idx + 1) * RANGE_SIZE);
                  const active = idx === epRangeIdx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        playGummyTap();
                        setEpRangeIdx(idx);
                      }}
                      className={cn(
                        'rounded-full px-3 py-1 text-[11.5px] font-semibold tabular-nums transition-colors',
                        active
                          ? 'bg-white/16 text-white'
                          : 'bg-white/[0.04] text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
                      )}
                    >
                      {s}–{e}
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className="grid min-h-0 flex-1 auto-rows-min grid-cols-5 gap-2 overflow-y-auto pr-1"
              style={{ overscrollBehavior: 'contain' }}
            >
              {visibleRangeEpisodes.map((ep) => {
                const active = ep.episodeNumber === activeEp;
                const isPlayed = watchedEps.has(ep.episodeNumber);
                return (
                  <button
                    key={ep.episodeNumber}
                    type="button"
                    title={isPlayed ? `Episode ${ep.episodeNumber} (Played)` : `Episode ${ep.episodeNumber}`}
                    onClick={() => {
                      playGummyTap();
                      jumpToEpisode(ep.episodeNumber);
                    }}
                    className={cn(
                      'relative flex h-11 items-center justify-center rounded-[14px] text-[13.5px] font-semibold tabular-nums transition-colors active:scale-95',
                      active
                        ? 'bg-[#f3e6cc] text-[#161412]'
                        : isPlayed
                          ? 'bg-[#f3e6cc]/14 text-[#f3e6cc] hover:bg-[#f3e6cc]/22'
                          : 'bg-white/[0.05] text-zinc-200 hover:bg-white/12'
                    )}
                  >
                    <span>{ep.episodeNumber}</span>
                    {isPlayed && !active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-3 bottom-1.5 h-[2px] rounded-full bg-[#f3e6cc]/65"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 shrink-0 pt-3 text-[11.5px] leading-relaxed text-zinc-500">
              Space Play · ↑/↓ Episode · ←/→ ±10s · M Mute · S Subs · F Fullscreen · C Comments
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1">
            <ShortsCommentsPanel dramaId={drama.id} episodeNumber={activeEp} />
          </div>
        )}
      </aside>

      {/* ==================== MOBILE FROSTED DRAWER (Episodes / Comments) ==================== */}
      <AnimatePresence>
        {mobileDrawer && (
          <div className="fixed inset-0 z-50 flex items-end justify-center lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileDrawer(null)}
              className="fixed inset-0 bg-black/55 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, y: 36 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 28 }}
              transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
              className="relative z-10 flex max-h-[75vh] w-full flex-col overflow-hidden rounded-t-[32px] p-5"
              style={{
                backgroundColor: 'rgba(18, 18, 23, 0.9)',
                backdropFilter: 'blur(32px) saturate(1.5)',
                WebkitBackdropFilter: 'blur(32px) saturate(1.5)',
                boxShadow: '0 -20px 60px rgba(0, 0, 0, 0.7)',
              }}
            >
              <div className="mb-4 flex shrink-0 items-center justify-between gap-2">
                <div className="inline-flex rounded-full bg-white/[0.06] p-1">
                  <button
                    type="button"
                    onClick={() => setMobileDrawer('info')}
                    className={cn(
                      'rounded-full px-3.5 py-1.5 text-[13px] font-semibold',
                      mobileDrawer === 'info'
                        ? 'bg-[#f3e6cc] text-[#161412]'
                        : 'text-zinc-300'
                    )}
                  >
                    Info
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileDrawer('episodes')}
                    className={cn(
                      'rounded-full px-3.5 py-1.5 text-[13px] font-semibold',
                      mobileDrawer === 'episodes'
                        ? 'bg-[#f3e6cc] text-[#161412]'
                        : 'text-zinc-300'
                    )}
                  >
                    Episodes
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileDrawer('comments')}
                    className={cn(
                      'rounded-full px-3.5 py-1.5 text-[13px] font-semibold',
                      mobileDrawer === 'comments'
                        ? 'bg-[#f3e6cc] text-[#161412]'
                        : 'text-zinc-300'
                    )}
                  >
                    Comments
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setMobileDrawer(null)}
                  aria-label="Close drawer"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300"
                >
                  <KagemiIcon name="close" size={15} />
                </button>
              </div>

              {mobileDrawer === 'info' ? (
                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pb-2 pr-1">
                  <div className="flex items-start gap-3.5">
                    <img
                      src={drama.cover || '/images/no-poster.png'}
                      alt={drama.title}
                      onError={(e) => {
                        e.currentTarget.src = '/images/no-poster.png';
                      }}
                      className="aspect-[3/4] w-[78px] shrink-0 rounded-[16px] bg-white/[0.05] object-cover shadow-lg"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
                      <h2 className="text-[17px] font-semibold leading-snug text-white">
                        {drama.title}
                      </h2>
                      <p className="text-[12.5px] font-medium text-zinc-400">
                        {drama.totalEpisodes || episodes.length} eps · {drama.language}
                      </p>
                      <p className="text-[12.5px] font-medium text-[#f3e6cc]/90">
                        {drama.status}
                        {drama.sourceName ? ` · ${drama.sourceName}` : ''}
                      </p>
                    </div>
                  </div>

                  {drama.description && (
                    <p className="text-[13.5px] leading-relaxed text-zinc-300">
                      {drama.description}
                    </p>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        playGummyTap();
                        handleToggleSave();
                      }}
                      className={cn(
                        'inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-semibold transition-all active:scale-95',
                        saved
                          ? 'bg-[#f3e6cc] text-[#161412]'
                          : 'bg-white/[0.08] text-white'
                      )}
                    >
                      <KagemiIcon
                        name={saved ? 'check' : 'bookmark'}
                        size={15}
                        active={saved}
                        cutoutColor="#f3e6cc"
                      />
                      <span>{saved ? 'Saved' : 'Save'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleShare}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/[0.08] text-[13.5px] font-medium text-zinc-100 active:scale-95"
                    >
                      <KagemiIcon name="arrow-up-right" size={15} />
                      <span>Share</span>
                    </button>
                  </div>

                  {recommendations.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      <h3 className="text-[15px] font-semibold text-white">Up Next</h3>
                      <div className="space-y-2">
                        {recommendations.slice(0, 8).map((rec) => (
                          <Link
                            key={rec.id}
                            href={`/shorts/watch?id=${encodeURIComponent(rec.id)}&ep=1`}
                            onClick={() => {
                              playGummyTap();
                              setMobileDrawer(null);
                            }}
                            className="flex items-center gap-3 rounded-[18px] p-1.5 transition-colors active:bg-white/[0.08]"
                          >
                            <img
                              src={rec.cover || '/images/no-poster.png'}
                              alt={rec.title}
                              onError={(e) => {
                                e.currentTarget.src = '/images/no-poster.png';
                              }}
                              className="aspect-[3/4] w-12 shrink-0 rounded-[12px] bg-white/[0.05] object-cover"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="line-clamp-2 text-[13px] font-medium leading-snug text-zinc-100">
                                {rec.title}
                              </p>
                              <p className="text-[11.5px] text-zinc-400">
                                {rec.totalEpisodes || 1} eps · {rec.language}
                              </p>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : mobileDrawer === 'episodes' ? (
                <div className="grid grid-cols-5 gap-2 overflow-y-auto py-1 sm:grid-cols-6">
                  {episodes.map((ep) => {
                    const active = ep.episodeNumber === activeEp;
                    const isPlayed = watchedEps.has(ep.episodeNumber);
                    return (
                      <button
                        key={ep.episodeNumber}
                        type="button"
                        onClick={() => {
                          playGummyTap();
                          jumpToEpisode(ep.episodeNumber);
                        }}
                        className={cn(
                          'relative flex h-11 items-center justify-center rounded-[14px] text-[13.5px] font-semibold tabular-nums',
                          active
                            ? 'bg-[#f3e6cc] text-[#161412]'
                            : isPlayed
                              ? 'bg-[#f3e6cc]/14 text-[#f3e6cc]'
                              : 'bg-white/[0.06] text-zinc-200'
                        )}
                      >
                        <span>{ep.episodeNumber}</span>
                        {isPlayed && !active && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-3 bottom-1.5 h-[2px] rounded-full bg-[#f3e6cc]/65"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="min-h-[42vh] flex-1 overflow-hidden">
                  <ShortsCommentsPanel dramaId={drama.id} episodeNumber={activeEp} />
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== FROSTED PLAYER SETTINGS MODAL (incl. Subtitles / CC) ==================== */}
      <AnimatePresence>
        {settingsOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setSettingsOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
              className="relative z-10 w-full max-w-[420px] space-y-5 rounded-t-[30px] p-6 sm:rounded-[30px]"
              style={{
                backgroundColor: 'rgba(20, 20, 25, 0.88)',
                backdropFilter: 'blur(32px) saturate(1.6)',
                WebkitBackdropFilter: 'blur(32px) saturate(1.6)',
                boxShadow: '0 32px 84px rgba(0, 0, 0, 0.7)',
              }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[18px] font-semibold text-white">Player Settings</h3>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close player settings"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 hover:bg-white/12 hover:text-white"
                >
                  <KagemiIcon name="close" size={14} />
                </button>
              </div>

              {/* Subtitles / CC (source track or on-demand Groq Whisper Auto-CC) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-medium text-zinc-300">Subtitles / CC</p>
                  <button
                    type="button"
                    disabled={generatingCc}
                    onClick={() => {
                      playGummyTap();
                      handleGenerateAutoCc();
                    }}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[#f3e6cc]/16 px-3 text-[11.5px] font-semibold text-[#f3e6cc] transition-colors hover:bg-[#f3e6cc]/24 disabled:opacity-50"
                  >
                    {generatingCc ? 'Generating...' : 'Auto CC (EN)'}
                  </button>
                </div>
                {subTracks.length === 0 ? (
                  <p className="text-[12px] leading-relaxed text-zinc-400">
                    No CC track from this source. Tap <span className="text-[#f3e6cc]">Auto CC (EN)</span> to transcribe and translate the episode audio into WebVTT subtitles.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        playGummyTap();
                        setActiveSubId('off');
                      }}
                      className={cn(
                        'h-8 rounded-full px-3.5 text-[12px] font-semibold transition-colors',
                        activeSubId === 'off'
                          ? 'bg-[#f3e6cc] text-[#161412]'
                          : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                      )}
                    >
                      Off
                    </button>
                    {subTracks.map((tr) => {
                      const active = activeSubId === tr.id;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => {
                            playGummyTap();
                            setActiveSubId(tr.id);
                          }}
                          className={cn(
                            'h-8 rounded-full px-3.5 text-[12px] font-semibold transition-colors',
                            active
                              ? 'bg-[#f3e6cc] text-[#161412]'
                              : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                          )}
                        >
                          {tr.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* CC Position & Size Sliders */}
              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-medium text-zinc-300">CC Position</span>
                    <span className="tabular-nums text-zinc-400">{ccPosition}%</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={45}
                    step={1}
                    value={ccPosition}
                    onChange={(e) => updateCcPrefs(Number(e.target.value), ccSize)}
                    aria-label="CC Position"
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/16 accent-[#f3e6cc]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-medium text-zinc-300">CC Size</span>
                    <span className="tabular-nums text-zinc-400">{ccSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={26}
                    step={1}
                    value={ccSize}
                    onChange={(e) => updateCcPrefs(ccPosition, Number(e.target.value))}
                    aria-label="CC Size"
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/16 accent-[#f3e6cc]"
                  />
                </div>
              </div>

              {/* Volume Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium text-zinc-300">Volume</span>
                  <span className="tabular-nums text-zinc-400">
                    {muted ? 'Muted' : `${Math.round(volume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setVolume(v);
                    setMuted(v === 0);
                  }}
                  aria-label="Volume"
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/16 accent-[#f3e6cc]"
                />
              </div>

              {/* Playback Speed */}
              <div className="space-y-2">
                <p className="text-[13px] font-medium text-zinc-300">Playback Speed</p>
                <div className="grid grid-cols-5 gap-1.5">
                  {SPEED_OPTIONS.map((spd) => {
                    const active = playbackRate === spd;
                    return (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => {
                          playGummyTap();
                          setPlaybackRate(spd);
                        }}
                        className={cn(
                          'h-9 rounded-full text-[12.5px] font-semibold tabular-nums transition-colors',
                          active
                            ? 'bg-[#f3e6cc] text-[#161412]'
                            : 'bg-white/[0.06] text-zinc-200 hover:bg-white/12'
                        )}
                      >
                        {spd}x
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Video Fit Mode */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] font-medium text-white">Video Framing</p>
                  <p className="text-[12px] text-zinc-400">Fill frame or show full uncropped video</p>
                </div>
                <div className="inline-flex rounded-full bg-white/[0.06] p-0.5 text-[12px] font-semibold">
                  {(['cover', 'contain'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        playGummyTap();
                        setFitMode(mode);
                      }}
                      className={cn(
                        'rounded-full px-3 py-1 capitalize transition-colors',
                        fitMode === mode ? 'bg-[#f3e6cc] text-[#161412]' : 'text-zinc-300'
                      )}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Auto-Next Toggle */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] font-medium text-white">Auto-Next Episode</p>
                  <p className="text-[12px] text-zinc-400">Jump smoothly when an episode ends</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoAdvance}
                  onClick={() => {
                    playGummyTap();
                    setAutoAdvance((a) => !a);
                  }}
                  className={cn(
                    'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors',
                    autoAdvance ? 'bg-[#f3e6cc]' : 'bg-white/14'
                  )}
                >
                  <span
                    className={cn(
                      'h-6 w-6 rounded-full shadow transition-transform',
                      autoAdvance ? 'translate-x-5 bg-[#161412]' : 'translate-x-0 bg-white'
                    )}
                  />
                </button>
              </div>

              {/* Loop Episode Toggle */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] font-medium text-white">Loop Current Episode</p>
                  <p className="text-[12px] text-zinc-400">Replay the active episode continuously</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={loopEpisode}
                  onClick={() => {
                    playGummyTap();
                    setLoopEpisode((l) => !l);
                  }}
                  className={cn(
                    'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors',
                    loopEpisode ? 'bg-[#f3e6cc]' : 'bg-white/14'
                  )}
                >
                  <span
                    className={cn(
                      'h-6 w-6 rounded-full shadow transition-transform',
                      loopEpisode ? 'translate-x-5 bg-[#161412]' : 'translate-x-0 bg-white'
                    )}
                  />
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
