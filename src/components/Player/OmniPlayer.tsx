"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo, forwardRef, useImperativeHandle } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Hls from 'hls.js';
import {
  Play, Pause, Volume2, VolumeX,
  Settings, Maximize, Minimize, Subtitles,
  Wand2, AudioWaveform, Gauge, Clock,
  ChevronRight, ChevronLeft, MousePointerClick,
  ChevronsLeft, ChevronsRight, Sun, MoveHorizontal, MoveVertical, RotateCcw, RotateCw,
  Loader2, Cast, Radio, FastForward, SkipForward, Check, PictureInPicture2
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  subscribePlayerPrefs,
  PLAYER_PREFS_CHANNEL,
  type UnifiedPlayerPrefs,
} from '@/lib/playerPrefs';
import { KagemiPlayerLoader } from './AscendingOmniPlayerLoader';
import { adManager } from '@/lib/adManager';
import IframeAdShield from './IframeAdShield';
import PlayerAdBreakOverlay from './PlayerAdBreakOverlay';
import PlayerEndingOverlay from './PlayerEndingOverlay';

// --- 1. CONFIGURATION CONSTANTS ---
const SUB_COLORS = {
  White: '#ffffff', Yellow: '#fbbf24', Cyan: '#22d3ee', Red: '#f87171',
  Green: '#4ade80', Purple: '#c084fc', Black: '#000000'
};
const SUB_SIZES = { Small: '0.8em', Medium: '1.15em', Large: '1.5em', Huge: '2.0em' };
const SUB_FONTS = {
  Anime: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif',
  Sans: '"Inter", sans-serif', Serif: '"Merriweather", serif',
  Mono: '"JetBrains Mono", monospace', Hand: '"BadUnicorn", sans-serif',
  Manga: '"Monas", sans-serif'
};
const SUB_LIFTS = { Bottom: '0px', Middle: '-5vh', High: '-12vh' };
const SUB_BACKGROUNDS = { None: 'transparent', Outline: 'text-shadow', Box: 'smart', Blur: 'smart-blur', Bar: 'bar' };

const DEFAULT_SUB_STYLE = { color: 'White', size: 'Medium', bg: 'Outline', font: 'Anime', lift: 'Middle', opacity: 75 };

// --- WHISPER HELPER ---
const notifyWhisper = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
  if (typeof window !== 'undefined') {
    const event = new CustomEvent('shadow-whisper', {
      detail: { id: Date.now(), type, title: "Player", message }
    });
    window.dispatchEvent(event);
  }
};

interface ParsedCue {
  start: number;
  end: number;
  text: string;
}

interface ThumbnailCue {
  start: number;
  end: number;
  url: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

const getProxiedSubUrl = (rawUrl?: string, ref?: string | null) => {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/api/proxy') || rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) return rawUrl;
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
    const refParam = ref ? `&referer=${encodeURIComponent(ref)}` : '';
    return `/api/proxy?url=${encodeURIComponent(rawUrl)}${refParam}`;
  }
  return rawUrl;
};

const parseVtt = (vttText: string): ParsedCue[] => {
  const cues: ParsedCue[] = [];
  const lines = vttText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let i = 0;

  const parseTimestamp = (ts: string): number | null => {
    const parts = ts.trim().split(':');
    let secs = 0;
    if (parts.length === 3) {
      secs = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
    } else if (parts.length === 2) {
      secs = parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
    } else {
      return null;
    }
    return isNaN(secs) ? null : secs;
  };

  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.includes('-->')) {
      const timeParts = line.split('-->');
      const start = parseTimestamp(timeParts[0]);
      const endPart = timeParts[1].trim().split(/\s+/)[0];
      const end = parseTimestamp(endPart);

      i++;
      const textLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '') {
        textLines.push(lines[i].trim());
        i++;
      }
      if (start !== null && end !== null && textLines.length > 0) {
        cues.push({
          start,
          end,
          text: textLines.join('\n')
        });
      }
    } else {
      i++;
    }
  }
  return cues;
};

const parseThumbnailVtt = (vttText: string, baseUrl: string): ThumbnailCue[] => {
  const cues: ThumbnailCue[] = [];
  const lines = vttText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let i = 0;

  const parseTimestamp = (ts: string): number | null => {
    const parts = ts.trim().split(':');
    let secs = 0;
    if (parts.length === 3) {
      secs = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
    } else if (parts.length === 2) {
      secs = parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
    } else {
      return null;
    }
    return isNaN(secs) ? null : secs;
  };

  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.includes('-->')) {
      const timeParts = line.split('-->');
      const start = parseTimestamp(timeParts[0]);
      const endPart = timeParts[1].trim().split(/\s+/)[0];
      const end = parseTimestamp(endPart);
      i++;
      if (i < lines.length && lines[i].trim()) {
        const payload = lines[i].trim();
        const [imgPath, hash] = payload.split('#');
        let fullUrl = imgPath;
        if (!fullUrl.startsWith('http://') && !fullUrl.startsWith('https://') && !fullUrl.startsWith('/')) {
          const lastSlash = baseUrl.lastIndexOf('/');
          fullUrl = lastSlash !== -1 ? baseUrl.slice(0, lastSlash + 1) + imgPath : imgPath;
        }
        let x: number | undefined;
        let y: number | undefined;
        let w: number | undefined;
        let h: number | undefined;
        if (hash && hash.startsWith('xywh=')) {
          const coords = hash.replace('xywh=', '').split(',').map(Number);
          if (coords.length === 4) {
            [x, y, w, h] = coords;
          }
        }
        if (start !== null && end !== null) {
          cues.push({ start, end, url: fullUrl, x, y, w, h });
        }
      }
    }
    i++;
  }
  return cues;
};

export interface OmniPlayerProps {
  url: string;
  episodeId?: string | null;
  title?: string;
  poster?: string;
  subtitles?: any[];
  intro?: { start: number; end: number };
  outro?: { start: number; end: number };
  // The upstream CDN behind `url` may require this exact Referer header or
  // it rejects the request. Forwarded to /api/proxy so it can send it.
  referer?: string | null;
  iframeUrl?: string | null;
  isEmbed?: boolean;
  isM3U8?: boolean;
  autoSkip?: boolean;
  autoSkipOutro?: boolean;
  autoPlay?: boolean;
  startTime?: number;
  onEnded?: () => void;
  onNext?: () => void;
  hasNext?: boolean;
  onPlay?: () => void;
  onSkipIntro?: () => void;
  onSkipOutro?: () => void;
  onProgress?: (state: { playedSeconds: number; loadedSeconds: number; duration?: number }) => void;
  onSeek?: (seconds: number) => void;
  onInteract?: () => void;
  onPause?: () => void;
  onBuffer?: () => void;
  controlsTimeout?: number;
  onControlsChange?: (visible: boolean) => void;
  initialVolume?: number;
  initialSpeed?: number;
  onSettingsChange?: (key: string, value: any) => void;
  onError?: (error: any) => void;
  onAspectRatioChange?: (ratio: number) => void;
  nextAiringEpisode?: {
    episode?: number;
    airingAt?: number;
    timeUntilAiring?: number;
    airingISOTimestamp?: string;
    airingTimestamp?: number;
  } | null;
  status?: string;
  animeTitle?: string;
  totalEpisodes?: number;
  currentEpisodeNumber?: number | string;
  onReplay?: () => void;
  audioTrack?: string;
  serverName?: string;
  accentColor?: string;
}

export interface OmniPlayerRef {
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: (time: number) => void;
  focus: () => void;
  togglePiP?: () => void;
  isPiPActive?: () => boolean;
}

export type AnimePlayerProps = OmniPlayerProps;
export type AnimePlayerRef = OmniPlayerRef;

const EMPTY_SUBTITLES: any[] = [];

// ── Bold Puffed Rounded Cutout Player Glyphs (Nholm UI) ──────────────────────
function PlayerGlyph({
  name,
  className,
}: {
  name:
    | 'play'
    | 'pause'
    | 'next'
    | 'rew'
    | 'fwd'
    | 'vol'
    | 'mute'
    | 'settings'
    | 'audio'
    | 'cc'
    | 'pip'
    | 'max'
    | 'min';
  className?: string;
}) {
  const cls = cn('shrink-0', className || 'h-[22px] w-[22px] sm:h-[24px] sm:w-[24px]');
  switch (name) {
    case 'play':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={cls} aria-hidden="true">
          <path d="M7.5 4.8c0-1.1 1.2-1.8 2.15-1.25l10.2 6.05c.95.56.95 1.94 0 2.5l-10.2 6.05c-.95.55-2.15-.15-2.15-1.25V4.8z" />
        </svg>
      );
    case 'pause':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={cls} aria-hidden="true">
          <rect x="5.5" y="4" width="5" height="16" rx="2.5" />
          <rect x="13.5" y="4" width="5" height="16" rx="2.5" />
        </svg>
      );
    case 'next':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={cls} aria-hidden="true">
          <path d="M5 5.4c0-1 1.1-1.65 1.98-1.13l8.6 5.1c.85.5.85 1.76 0 2.26l-8.6 5.1C6.1 17.25 5 16.6 5 15.6V5.4z" />
          <rect x="16.5" y="4.5" width="3.5" height="15" rx="1.75" />
        </svg>
      );
    case 'rew':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className={cls} aria-hidden="true">
          <path d="M12.5 17.5 7 12l5.5-5.5" />
          <path d="M18.5 17.5 13 12l5.5-5.5" />
        </svg>
      );
    case 'fwd':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className={cls} aria-hidden="true">
          <path d="M5.5 17.5 11 12 5.5 6.5" />
          <path d="M11.5 17.5 17 12l-5.5-5.5" />
        </svg>
      );
    case 'vol':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={cls} aria-hidden="true">
          <path d="M4 9.5A2 2 0 0 1 6 7.5h2.2l4.15-3.4a1.5 1.5 0 0 1 2.45 1.16v13.48a1.5 1.5 0 0 1-2.45 1.16L8.2 16.5H6a2 2 0 0 1-2-2v-5z" />
          <path d="M17.4 8.6a1.3 1.3 0 0 1 1.84.08 4.8 4.8 0 0 1 0 6.64 1.3 1.3 0 1 1-1.92-1.76 2.2 2.2 0 0 0 0-3.12 1.3 1.3 0 0 1 .08-1.84z" />
        </svg>
      );
    case 'mute':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={cls} aria-hidden="true">
          <path d="M3.5 9.5A2 2 0 0 1 5.5 7.5h2.2l4.15-3.4a1.5 1.5 0 0 1 2.45 1.16v13.48a1.5 1.5 0 0 1-2.45 1.16L7.7 16.5H5.5a2 2 0 0 1-2-2v-5z" />
          <path d="M16.9 9.1a1.25 1.25 0 0 1 1.77 0L20 10.43l1.33-1.33a1.25 1.25 0 0 1 1.77 1.77L21.77 12.2l1.33 1.33a1.25 1.25 0 0 1-1.77 1.77L20 13.97l-1.33 1.33a1.25 1.25 0 0 1-1.77-1.77l1.33-1.33-1.33-1.33a1.25 1.25 0 0 1 0-1.77z" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" clipRule="evenodd" className={cls} aria-hidden="true">
          <path d="M10.1 2.9a2 2 0 0 1 3.8 0l.35 1.1c.24.75 1.05 1.15 1.79.89l1.08-.39a2 2 0 0 1 2.68 2.68l-.39 1.08c-.26.74.14 1.55.89 1.79l1.1.35a2 2 0 0 1 0 3.8l-1.1.35c-.75.24-1.15 1.05-.89 1.79l.39 1.08a2 2 0 0 1-2.68 2.68l-1.08-.39c-.74-.26-1.55.14-1.79.89l-.35 1.1a2 2 0 0 1-3.8 0l-.35-1.1c-.24-.75-1.05-1.15-1.79-.89l-1.08.39a2 2 0 0 1-2.68-2.68l.39-1.08c.26-.74-.14-1.55-.89-1.79l-1.1-.35a2 2 0 0 1 0-3.8l1.1-.35c.75-.24 1.15-1.05.89-1.79l-.39-1.08a2 2 0 0 1 2.68-2.68l1.08.39c.74.26 1.55-.14 1.79-.89l.35-1.1zM12 8.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6z" />
        </svg>
      );
    case 'audio':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={cls} aria-hidden="true">
          <rect x="3" y="9.5" width="3" height="5" rx="1.5" />
          <rect x="7.5" y="5.5" width="3" height="13" rx="1.5" />
          <rect x="12" y="3.5" width="3" height="17" rx="1.5" />
          <rect x="16.5" y="7" width="3" height="10" rx="1.5" />
          <rect x="20.5" y="9.5" width="2.5" height="5" rx="1.25" />
        </svg>
      );
    case 'cc':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" clipRule="evenodd" className={cls} aria-hidden="true">
          <path d="M5.5 4.5h13a3.5 3.5 0 0 1 3.5 3.5v8a3.5 3.5 0 0 1-3.5 3.5h-13A3.5 3.5 0 0 1 2 16V8a3.5 3.5 0 0 1 3.5-3.5zM6.5 11.4a1.1 1.1 0 0 1 1.1-1.1h4.1a1.1 1.1 0 1 1 0 2.2H7.6a1.1 1.1 0 0 1-1.1-1.1zm7.2 0a1.1 1.1 0 0 1 1.1-1.1h1.6a1.1 1.1 0 1 1 0 2.2h-1.6a1.1 1.1 0 0 1-1.1-1.1zm-7.2 3.8a1.1 1.1 0 0 1 1.1-1.1h1.9a1.1 1.1 0 1 1 0 2.2H7.6a1.1 1.1 0 0 1-1.1-1.1zm5.2 0a1.1 1.1 0 0 1 1.1-1.1h3.6a1.1 1.1 0 1 1 0 2.2h-3.6a1.1 1.1 0 0 1-1.1-1.1z" />
        </svg>
      );
    case 'pip':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" clipRule="evenodd" className={cls} aria-hidden="true">
          <path d="M5.2 4h13.6A3.2 3.2 0 0 1 22 7.2v9.6a3.2 3.2 0 0 1-3.2 3.2H5.2A3.2 3.2 0 0 1 2 16.8V7.2A3.2 3.2 0 0 1 5.2 4zm0 2.5a.7.7 0 0 0-.7.7v9.6c0 .39.31.7.7.7h13.6a.7.7 0 0 0 .7-.7V7.2a.7.7 0 0 0-.7-.7H5.2z" />
          <rect x="11.2" y="10.8" width="6.8" height="5.2" rx="1.6" />
        </svg>
      );
    case 'max':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className={cls} aria-hidden="true">
          <path d="M4.5 9.5V6.5a2 2 0 0 1 2-2h3" />
          <path d="M14.5 4.5h3a2 2 0 0 1 2 2v3" />
          <path d="M19.5 14.5v3a2 2 0 0 1-2 2h-3" />
          <path d="M9.5 19.5h-3a2 2 0 0 1-2-2v-3" />
        </svg>
      );
    case 'min':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className={cls} aria-hidden="true">
          <path d="M9.5 4.5v3a2 2 0 0 1-2 2h-3" />
          <path d="M19.5 9.5h-3a2 2 0 0 1-2-2v-3" />
          <path d="M14.5 19.5v-3a2 2 0 0 1 2-2h3" />
          <path d="M4.5 14.5h3a2 2 0 0 1 2 2v3" />
        </svg>
      );
  }
}

const OmniPlayer = forwardRef<OmniPlayerRef, OmniPlayerProps>(({
  url, iframeUrl, isEmbed, episodeId, title, poster, intro, outro, referer, isM3U8, autoSkip = false, autoSkipOutro = false, autoPlay = true, startTime = 0, subtitles = EMPTY_SUBTITLES,
  onEnded, onNext, hasNext, onPlay, onSkipIntro, onSkipOutro, onProgress, onSeek, onInteract, onPause, onBuffer,
  controlsTimeout = 3000, onControlsChange, initialVolume = 1, initialSpeed = 1, onSettingsChange, onError, onAspectRatioChange,
  nextAiringEpisode, status, animeTitle, totalEpisodes, currentEpisodeNumber, onReplay,
  audioTrack, serverName, accentColor
}, ref) => {
  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const canGoNext = hasNext !== undefined ? hasNext : (onNext !== undefined && onNext !== null);
  const hlsRef = useRef<Hls | null>(null);
  const titleContainerRef = useRef<HTMLDivElement>(null);
  const titleTextRef = useRef<HTMLSpanElement>(null);

  // Timers
  const clickTimerRef = useRef<NodeJS.Timeout | null>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const seekOverlayTimerRef = useRef<NodeJS.Timeout | null>(null);
  const bufferDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const seekAccumulatorRef = useRef(0);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Logic Refs
  const seekTargetRef = useRef<number | null>(null);
  const hasInitializedRef = useRef(false);
  const hasSeekedStartTimeRef = useRef(false);
  const hasSkippedIntroRef = useRef(false);
  const hasSkippedOutroRef = useRef(false);
  const originalSpeedRef = useRef(initialSpeed);

  // Secondary Preview Video Refs for instant thumbnail generation & zero-lag frame caching
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const previewHlsRef = useRef<Hls | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const isPreviewSeekingRef = useRef(false);
  const pendingSeekTimeRef = useRef<number | null>(null);
  const previewSeekTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hoverTimeRef = useRef<number | null>(null);
  const frameCacheRef = useRef<Map<number, ImageData>>(new Map());
  const [hasEverLoadedFrame, setHasEverLoadedFrame] = useState(false);
  const [hoverPixelX, setHoverPixelX] = useState<number>(0);
  const [seekbarWidth, setSeekbarWidth] = useState<number>(0);

  // Player container dynamic dimension tracking for perfect vertical centering & adaptive button sizing
  const [playerDimensions, setPlayerDimensions] = useState<{ width: number; height: number }>({ width: 0, height: 0 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setPlayerDimensions({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setPlayerDimensions({ width, height });
        }
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Center play/pause button size auto-adapts dynamically to both player height and width
  const playBtnSize = useMemo(() => {
    if (playerDimensions.width > 0 && playerDimensions.height > 0) {
      const proportional = Math.min(playerDimensions.width * 0.12, playerDimensions.height * 0.18);
      return Math.max(46, Math.min(80, Math.round(proportional)));
    }
    return 60;
  }, [playerDimensions.width, playerDimensions.height]);

  // Synchronized Player Controls (Auto Skip, Auto Play)
  const [localAutoSkip, setLocalAutoSkip] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const p = JSON.parse(localStorage.getItem('shadow_player_prefs') || '{}');
        if (typeof p.autoSkip === 'boolean') return p.autoSkip;
      } catch { }
    }
    return autoSkip;
  });
  const [localAutoSkipOutro, setLocalAutoSkipOutro] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const p = JSON.parse(localStorage.getItem('shadow_player_prefs') || '{}');
        if (typeof p.autoSkipOutro === 'boolean') return p.autoSkipOutro;
      } catch { }
    }
    return autoSkipOutro;
  });
  const [localAutoPlay, setLocalAutoPlay] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const p = JSON.parse(localStorage.getItem('shadow_player_prefs') || '{}');
        if (typeof p.autoPlay === 'boolean') return p.autoPlay;
      } catch { }
    }
    return autoPlay;
  });

  useEffect(() => { setLocalAutoSkip(autoSkip); }, [autoSkip]);
  useEffect(() => { setLocalAutoSkipOutro(autoSkipOutro); }, [autoSkipOutro]);
  useEffect(() => { setLocalAutoPlay(autoPlay); }, [autoPlay]);

  // Synchronize with external changes dispatched from watch controls
  useEffect(() => {
    const handlePrefsUpdate = (e: any) => {
      const prefs = e.detail?.playerPrefs || (() => {
        try { return JSON.parse(localStorage.getItem('shadow_player_prefs') || '{}'); } catch { return {}; }
      })();
      setTimeout(() => {
        if (typeof prefs.autoSkip === 'boolean') setLocalAutoSkip(prefs.autoSkip);
        if (typeof prefs.autoSkipOutro === 'boolean') setLocalAutoSkipOutro(prefs.autoSkipOutro);
        if (typeof prefs.autoPlay === 'boolean') setLocalAutoPlay(prefs.autoPlay);
      }, 0);
    };
    window.addEventListener('update_player_prefs', handlePrefsUpdate);
    return () => window.removeEventListener('update_player_prefs', handlePrefsUpdate);
  }, []);

  // Gesture Refs
  const touchStartRef = useRef<{ x: number, y: number, time: number, val: number, bright: number, curTime: number } | null>(null);
  const touchSeekTargetRef = useRef<number | null>(null);
  const gestureLockRef = useRef<'vertical' | 'horizontal' | null>(null);
  const lastTapTimeRef = useRef(0);

  // Playback State
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [isStreamReady, setIsStreamReady] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);

  // Series Finale / Next Episode Digital Countdown Overlay State
  const [showEndingOverlay, setShowEndingOverlay] = useState(false);

  useEffect(() => {
    setShowEndingOverlay(false);
    hasSeekedStartTimeRef.current = false;
  }, [url, episodeId]);

  const handleReplayEnding = useCallback(() => {
    setShowEndingOverlay(false);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => { });
    }
    onReplay?.();
  }, [onReplay]);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(initialVolume);
  const [isMuted, setIsMuted] = useState(false);
  const [brightness, setBrightness] = useState(1);
  const [isLongPressing, setIsLongPressing] = useState(false);
  const [castAvailable, setCastAvailable] = useState(false);
  const [isPiPActive, setIsPiPActive] = useState(false);

  const [videoAspectRatio, setVideoAspectRatio] = useState<number | null>(null);

  // UI State
  const [showControls, setShowControls] = useState(true);
  const showControlsRef = useRef(showControls);
  const controlsWereHiddenAtStartRef = useRef(false);
  const touchInteractionActiveRef = useRef(false);
  useEffect(() => {
    showControlsRef.current = showControls;
  }, [showControls]);
  const [showSkipIntro, setShowSkipIntro] = useState(false);
  const [showSkipOutro, setShowSkipOutro] = useState(false);
  const [skippedHudToast, setSkippedHudToast] = useState<'intro' | 'outro' | null>(null);
  const skippedHudTimerRef = useRef<NodeJS.Timeout | null>(null);

  const triggerSkippedHudToast = useCallback((type: 'intro' | 'outro') => {
    if (skippedHudTimerRef.current) clearTimeout(skippedHudTimerRef.current);
    setSkippedHudToast(type);
    skippedHudTimerRef.current = setTimeout(() => {
      setSkippedHudToast(null);
    }, 2500);
  }, []);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isDirectlyInteractingSeekbar, setIsDirectlyInteractingSeekbar] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<number>(0);
  const [isTitleOverflowing, setIsTitleOverflowing] = useState(false);

  const drawPreviewToCanvas = useCallback(() => {
    const canvas = previewCanvasRef.current;
    const video = previewVideoRef.current;
    if (!canvas || !video || video.readyState < 2) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    try {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      setHasEverLoadedFrame(true);
      const key = Math.round(video.currentTime);
      if (frameCacheRef.current.size < 60 && !frameCacheRef.current.has(key)) {
        try {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          frameCacheRef.current.set(key, imgData);
        } catch { }
      }
    } catch { }
  }, []);

  const requestPreviewSeek = useCallback((time: number) => {
    hoverTimeRef.current = time;
    if (!duration || isNaN(time)) return;

    const targetTime = Math.max(0, Math.min(duration, time));
    const key = Math.round(targetTime);

    // 1. Instant check: If the main active video is near this playback position, grab its frame directly with 0ms delay
    if (videoRef.current && videoRef.current.readyState >= 2 && Math.abs(targetTime - videoRef.current.currentTime) <= 2.5) {
      const canvas = previewCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          try {
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            setHasEverLoadedFrame(true);
            return;
          } catch { }
        }
      }
    }

    // 2. Instant in-memory cache lookup
    if (frameCacheRef.current.has(key) && previewCanvasRef.current) {
      const ctx = previewCanvasRef.current.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        try {
          ctx.putImageData(frameCacheRef.current.get(key)!, 0, 0);
          setHasEverLoadedFrame(true);
          return;
        } catch { }
      }
    }

    const video = previewVideoRef.current;
    if (!video) return;

    // 3. Queue seek if currently decoding to avoid thrashing pipeline
    if (video.seeking || isPreviewSeekingRef.current) {
      pendingSeekTimeRef.current = targetTime;
      return;
    }

    isPreviewSeekingRef.current = true;
    if (previewSeekTimeoutRef.current) clearTimeout(previewSeekTimeoutRef.current);
    previewSeekTimeoutRef.current = setTimeout(() => {
      // Safety release if seek event hangs
      isPreviewSeekingRef.current = false;
      if (pendingSeekTimeRef.current !== null) {
        const nextTime = pendingSeekTimeRef.current;
        pendingSeekTimeRef.current = null;
        requestPreviewSeek(nextTime);
      }
    }, 250);

    try {
      if (typeof (video as any).fastSeek === 'function') {
        (video as any).fastSeek(targetTime);
      } else {
        video.currentTime = targetTime;
      }
    } catch {
      isPreviewSeekingRef.current = false;
    }
  }, [duration]);

  const handlePreviewSeeked = useCallback(() => {
    if (previewSeekTimeoutRef.current) {
      clearTimeout(previewSeekTimeoutRef.current);
      previewSeekTimeoutRef.current = null;
    }
    isPreviewSeekingRef.current = false;
    drawPreviewToCanvas();

    if (pendingSeekTimeRef.current !== null) {
      const nextTime = pendingSeekTimeRef.current;
      pendingSeekTimeRef.current = null;
      requestPreviewSeek(nextTime);
    }
  }, [drawPreviewToCanvas, requestPreviewSeek]);

  const [seekOverlay, setSeekOverlay] = useState<string | null>(null);
  const [gestureOverlay, setGestureOverlay] = useState<{ icon: React.ReactNode, text: string } | null>(null);

  // Mid-roll & Ad State
  const [showMidRollPrompt, setShowMidRollPrompt] = useState(false);
  const hasTriggeredMidRollRef = useRef(false);

  useEffect(() => {
    hasSkippedIntroRef.current = false;
    hasSkippedOutroRef.current = false;
    setShowSkipIntro(false);
    setShowSkipOutro(false);
    hasTriggeredMidRollRef.current = false;
    setShowMidRollPrompt(false);
    frameCacheRef.current.clear();
    setHasEverLoadedFrame(false);
    pendingSeekTimeRef.current = null;
    isPreviewSeekingRef.current = false;
  }, [url, episodeId]);

  // Settings State
  const [speed, setSpeed] = useState(initialSpeed);
  const [qualities, setQualities] = useState<{ height: number; index: number }[]>([]);
  const [currentQuality, setCurrentQuality] = useState(-1);
  const [autoResolutionText, setAutoResolutionText] = useState('Auto');
  const [audioTracks, setAudioTracks] = useState<any[]>([]);
  const [currentAudio, setCurrentAudio] = useState(-1);
  const [currentSubtitle, setCurrentSubtitle] = useState(-1);
  const [trackSubtitles, setTrackSubtitles] = useState<any[]>([]);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [isHoveringSeek, setIsHoveringSeek] = useState(false);
  const parsedCuesRef = useRef<ParsedCue[]>([]);
  const thumbnailCuesRef = useRef<ThumbnailCue[]>([]);
  const [thumbnailTrack, setThumbnailTrack] = useState<any | null>(null);

  // Subtitle Alignment & Sync State per Audio Track
  const effectiveAudioTrack = (audioTrack || 'jp').toLowerCase();
  const [subOffset, setSubOffset] = useState<number>(0);

  // Preferences
  const [subStyle, setSubStyle] = useState(DEFAULT_SUB_STYLE);
  const [isMobile, setIsMobile] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playerHeight, setPlayerHeight] = useState(0);
  const [playerWidth, setPlayerWidth] = useState(0);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);

    const checkFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', checkFs);
    document.addEventListener('webkitfullscreenchange', checkFs);

    const updateSize = () => {
      if (containerRef.current) {
        setPlayerHeight(containerRef.current.clientHeight);
        setPlayerWidth(containerRef.current.clientWidth);
      }
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }
    window.addEventListener('resize', updateSize);

    return () => {
      window.removeEventListener('resize', checkMobile);
      document.removeEventListener('fullscreenchange', checkFs);
      document.removeEventListener('webkitfullscreenchange', checkFs);
      window.removeEventListener('resize', updateSize);
      ro?.disconnect();
    };
  }, []);

  // Compute aspect-ratio-aware menu bounds so settings & caption panels NEVER overlap
  // the top title pill or bottom controls on any screen ratio, inline preview, or landscape phone.
  const { menuMaxHeight, menuMaxWidth, isCompactMenu } = useMemo(() => {
    const h = playerHeight;
    const w = playerWidth;
    if (h <= 0 || w <= 0) {
      return {
        menuMaxHeight: isFullscreen ? 320 : 240,
        menuMaxWidth: 280,
        isCompactMenu: isMobile,
      };
    }

    const ratio = w / Math.max(h, 1);
    const isShortOrNarrow = h < 360 || w < 480 || ratio > 2.0;

    // Strict clearance: bottom bar (~48px) + top title pill (~56px–68px)
    const verticalClearance = isFullscreen
      ? (h < 460 ? 104 : 116)
      : (h < 280 ? 84 : 112);

    const computedHeight = Math.max(
      118,
      Math.min(isFullscreen ? 460 : 390, h - verticalClearance)
    );

    const computedWidth = Math.max(196, Math.min(316, w - 24));

    return {
      menuMaxHeight: computedHeight,
      menuMaxWidth: computedWidth,
      isCompactMenu: isShortOrNarrow,
    };
  }, [playerHeight, playerWidth, isFullscreen, isMobile]);

  const [doubleTapMode, setDoubleTapMode] = useState<'seek' | 'playpause' | 'fullscreen'>('seek');
  const [verticalGesture, setVerticalGesture] = useState<'vol_bright' | 'fullscreen' | 'none'>('vol_bright');
  const [horizontalGesture, setHorizontalGesture] = useState<'seek' | 'nav' | 'volume' | 'none'>('seek');
  const [activeMenu, setActiveMenu] = useState<'none' | 'main' | 'quality' | 'speed' | 'audio' | 'subs' | 'subSettings' | 'gestures' | 'vGesture' | 'hGesture'>('none');

  const canSaveRef = useRef(false);
  const lastProgressTimeRef = useRef(0);
  const [hlsFailed, setHlsFailed] = useState(false);
  const useIframe = isEmbed || hlsFailed || !url;
  const iframeTimeRef = useRef(startTime || 0);
  const iframeDurationRef = useRef(1440);

  // Helper
  const formatTime = (t: number) => {
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = Math.floor(t % 60);
    return h > 0 ? `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}` : `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  useImperativeHandle(ref, () => ({
    getCurrentTime: () => (useIframe ? iframeTimeRef.current : (videoRef.current?.currentTime || 0)),
    getDuration: () => {
      if (useIframe) return iframeDurationRef.current || 1440;
      const d = videoRef.current?.duration;
      return (typeof d === 'number' && !isNaN(d) && isFinite(d) && d > 0) ? d : (duration > 0 ? duration : 1440);
    },
    seekTo: (time: number) => {
      if (useIframe) {
        iframeTimeRef.current = time;
        setCurrentTime(time);
        try {
          const ifr = containerRef.current?.querySelector('iframe');
          if (ifr && ifr.contentWindow) {
            ifr.contentWindow.postMessage(JSON.stringify({ event: 'seek', time }), '*');
            ifr.contentWindow.postMessage({ command: 'seek', time }, '*');
            ifr.contentWindow.postMessage({ event: 'command', func: 'seekTo', args: [time, true] }, '*');
          }
        } catch { }
        if (canSaveRef.current) onInteract?.();
      } else if (videoRef.current) {
        seekTargetRef.current = time;
        videoRef.current.currentTime = time;
        setCurrentTime(time);
        if (seekAccumulatorRef.current) clearTimeout(seekAccumulatorRef.current);
        // @ts-ignore
        seekAccumulatorRef.current = setTimeout(() => { seekTargetRef.current = null; }, 800);
        if (canSaveRef.current) onInteract?.();
      }
    },
    focus: () => containerRef.current?.focus(),
    togglePiP: () => togglePiP(),
    isPiPActive: () => isPiPActive
  }));

  // Embed Playback Tracking for iframes
  useEffect(() => {
    if (!useIframe) return;

    const handleMessage = (e: MessageEvent) => {
      try {
        let data = e.data;
        if (typeof data === 'string') {
          try { data = JSON.parse(data); } catch { return; }
        }
        if (!data || typeof data !== 'object') return;
        const time = data.time ?? data.currentTime ?? data.seconds ?? data.value;
        const dur = data.duration ?? data.total;
        if (typeof dur === 'number' && dur > 0) {
          iframeDurationRef.current = dur;
          setDuration(dur);
        }
        if (typeof time === 'number' && time >= 0) {
          iframeTimeRef.current = time;
          setCurrentTime(time);
          onProgress?.({ playedSeconds: time, loadedSeconds: time, duration: iframeDurationRef.current || 1440 });
        }
        if (data.event === 'ended' || data.type === 'ended') {
          onEnded?.();
          if (canGoNext) {
            onNext?.();
          } else {
            setShowEndingOverlay(true);
          }
        }
      } catch { }
    };

    window.addEventListener('message', handleMessage);

    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      iframeTimeRef.current += 1;
      const cur = iframeTimeRef.current;
      const dur = iframeDurationRef.current || 1440;
      setCurrentTime(cur);
      setDuration(dur);
      onProgress?.({ playedSeconds: cur, loadedSeconds: cur, duration: dur });

      const introStart = intro ? Number(intro.start) : NaN;
      const introEnd = intro ? Number(intro.end) : NaN;
      const hasValidIntro = !isNaN(introStart) && !isNaN(introEnd) && introEnd > introStart + 5 && introStart >= 0;

      const outroStart = outro ? Number(outro.start) : NaN;
      const outroEnd = outro ? Number(outro.end) : NaN;
      const hasValidOutro = !isNaN(outroStart) && outroStart >= 45 && (!hasValidIntro || outroStart > introEnd);

      // Rewind reset: If playback seeks backward before intro/outro, reset skip flags
      if (hasValidIntro && cur < introStart - 2) {
        hasSkippedIntroRef.current = false;
      }
      if (hasValidOutro && cur < outroStart - 2) {
        hasSkippedOutroRef.current = false;
      }

      // Mutual exclusivity: only intro OR outro can ever trigger
      if (hasValidIntro && cur >= introStart && cur < introEnd) {
        setShowSkipOutro(false);
        if (localAutoSkip && !hasSkippedIntroRef.current) {
          executeSkipIntro();
        } else if (!localAutoSkip && !hasSkippedIntroRef.current) {
          setShowSkipIntro(true);
        }
      } else if (hasValidOutro && cur >= outroStart && cur <= ((!isNaN(outroEnd) && outroEnd > 0) ? outroEnd : dur)) {
        setShowSkipIntro(false);
        if (localAutoSkipOutro && !hasSkippedOutroRef.current) {
          executeSkipOutro();
        } else if (!localAutoSkipOutro && !hasSkippedOutroRef.current) {
          setShowSkipOutro(true);
        }
      } else {
        setShowSkipIntro(false);
        setShowSkipOutro(false);
      }

      if (cur >= dur - 15) {
        onEnded?.();
        if (canGoNext) {
          onNext?.();
        } else {
          setShowEndingOverlay(true);
        }
      }
    }, 1000);

    return () => {
      window.removeEventListener('message', handleMessage);
      clearInterval(timer);
    };
  }, [useIframe, localAutoSkip, localAutoSkipOutro, intro, outro, onProgress, onEnded, onNext, onSkipIntro, onSkipOutro]);

  // --- PREFERENCE LOADING + LIVE TWO-WAY SYNC ---
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const applyPrefsObj = (parsed: Partial<UnifiedPlayerPrefs> | any) => {
      if (!parsed || typeof parsed !== 'object') return;
      if (parsed.subStyle) {
        const rawFont = parsed.subStyle.font;
        const validFont =
          rawFont && rawFont in SUB_FONTS
            ? rawFont
            : rawFont === 'Rounded'
              ? 'Anime'
              : DEFAULT_SUB_STYLE.font;
        setSubStyle(prev => ({
          ...prev,
          ...parsed.subStyle,
          font: validFont,
        }));
      }
      if (parsed.doubleTapMode) setDoubleTapMode(parsed.doubleTapMode);
      if (parsed.verticalGesture) setVerticalGesture(parsed.verticalGesture);
      if (parsed.horizontalGesture) setHorizontalGesture(parsed.horizontalGesture);
      if (typeof parsed.autoSkip === 'boolean') setLocalAutoSkip(parsed.autoSkip);
      if (typeof parsed.autoSkipOutro === 'boolean') setLocalAutoSkipOutro(parsed.autoSkipOutro);
      if (typeof parsed.autoPlay === 'boolean') setLocalAutoPlay(parsed.autoPlay);
    };

    const savedPrefs = localStorage.getItem('shadow_player_prefs');
    if (savedPrefs) {
      try {
        applyPrefsObj(JSON.parse(savedPrefs));
      } catch (_) { }
    }

    return subscribePlayerPrefs((next) => applyPrefsObj(next));
  }, []);

  // --- SUBTITLES TRACK PROCESSING ---
  useEffect(() => {
    const validSubs = subtitles?.filter(s => {
      const label = s.label?.toLowerCase() || '';
      const isThumb = label.includes('thumb') || s.kind === 'thumbnails' || label.includes('sprite');
      const hasUrl = !!(s.url || s.file || s.src);
      return !isThumb && hasUrl;
    }) || [];
    setTrackSubtitles(validSubs);

    const thumb = subtitles?.find(s => {
      const label = s.label?.toLowerCase() || '';
      const isThumb = label.includes('thumb') || s.kind === 'thumbnails' || label.includes('sprite');
      return isThumb && !!(s.url || s.file);
    });
    setThumbnailTrack(thumb || null);
  }, [subtitles]);

  const updateLocalPrefs = (updates: any) => {
    if (updates.subStyle) setSubStyle(prev => ({ ...prev, ...updates.subStyle }));
    if (updates.doubleTapMode) setDoubleTapMode(updates.doubleTapMode);
    if (updates.verticalGesture) setVerticalGesture(updates.verticalGesture);
    if (updates.horizontalGesture) setHorizontalGesture(updates.horizontalGesture);
    if (typeof updates.autoSkip === 'boolean') setLocalAutoSkip(updates.autoSkip);
    if (typeof updates.autoSkipOutro === 'boolean') setLocalAutoSkipOutro(updates.autoSkipOutro);
    if (typeof updates.autoPlay === 'boolean') setLocalAutoPlay(updates.autoPlay);

    const current = JSON.parse(localStorage.getItem('shadow_player_prefs') || '{}');
    const newState = { ...current, ...updates };
    if (updates.subStyle) {
      newState.subStyle = {
        ...DEFAULT_SUB_STYLE,
        ...(current.subStyle || {}),
        ...updates.subStyle
      };
    }
    localStorage.setItem('shadow_player_prefs', JSON.stringify(newState));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('update_player_prefs', { detail: { playerPrefs: newState } }));
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel(PLAYER_PREFS_CHANNEL);
          ch.postMessage({ type: 'PLAYER_PREFS_UPDATED', playerPrefs: newState });
          ch.close();
        }
      } catch {}
    }
  };

  // --- DYNAMIC CSS ---
  useEffect(() => {
    const styleId = 'shadow-player-subs';
    let styleTag = document.getElementById(styleId);
    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = styleId;
      document.head.appendChild(styleTag);
    }
    styleTag.textContent = `
        @font-face { font-family: 'BadUnicorn'; src: '/fonts/BadUnicornDemoRegular.ttf' format('truetype'); }
        @font-face { font-family: 'Monas'; src: '/fonts/Monas.ttf' format('truetype'); }
    `;
  }, []);

  // --- PLAYER SETUP ---
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = initialVolume;
      videoRef.current.playbackRate = initialSpeed;

      const checkForCast = () => {
        const v = videoRef.current;
        if (typeof window !== 'undefined') {
          const hasCastFramework = !!(window as any).cast?.framework || !!(window as any).chrome?.cast;
          const hasRemote = v && typeof (v as any).remote !== 'undefined';
          const hasAirPlay = v && typeof (v as any).webkitShowPlaybackTargetPicker === 'function';
          const hasPresentation = 'PresentationRequest' in window || (typeof navigator !== 'undefined' && 'presentation' in navigator);
          if (hasCastFramework || hasRemote || hasAirPlay || hasPresentation) {
            setCastAvailable(true);
          }
          if (v && typeof (v as any).addEventListener === 'function') {
            (v as any).addEventListener('webkitplaybacktargetavailabilitychanged', (e: any) => {
              if (e.availability === 'available') setCastAvailable(true);
            });
          }

          // Dynamically inject Google Cast SDK for Chrome / Edge
          if (!(window as any).__googleCastLoaded) {
            (window as any).__googleCastLoaded = true;
            (window as any)['__onGCastApiAvailable'] = (isAvailable: boolean) => {
              if (isAvailable && (window as any).cast?.framework) {
                try {
                  const castContext = (window as any).cast.framework.CastContext.getInstance();
                  castContext.setOptions({
                    receiverApplicationId: (window as any).chrome?.cast?.media?.DEFAULT_MEDIA_RECEIVER_APP_ID || 'CC1AD845',
                    autoJoinPolicy: (window as any).chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED || 'origin_scoped',
                  });
                  setCastAvailable(true);
                } catch { }
              }
            };
            const s = document.createElement('script');
            s.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
            s.async = true;
            document.head.appendChild(s);
          }
        }
      };
      checkForCast();
      setTimeout(checkForCast, 1000);
    }
    setVolume(initialVolume);
    setSpeed(initialSpeed);
    originalSpeedRef.current = initialSpeed;
  }, [initialVolume, initialSpeed]);

  useEffect(() => { onControlsChange?.(showControls); }, [showControls, onControlsChange]);

  useEffect(() => {
    if (titleContainerRef.current && titleTextRef.current) {
      setIsTitleOverflowing(titleTextRef.current.scrollWidth > titleContainerRef.current.clientWidth);
    }
  }, [title]);

  const updateBuffering = (status: boolean) => {
    if (bufferDebounceRef.current) clearTimeout(bufferDebounceRef.current);
    if (status) {
      bufferDebounceRef.current = setTimeout(() => setIsBuffering(true), 300);
    } else {
      setIsBuffering(false);
    }
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return;

    setHasStarted(false);
    setIsStreamReady(false);
    hasInitializedRef.current = false;
    hasSeekedStartTimeRef.current = false;
    setIsBuffering(true);
    if (hlsRef.current) hlsRef.current.destroy();

    const isAlreadyProxied = url.includes('/api/proxy') || url.includes('anikoto') || url.includes('satoru');
    const isMp4 = url.toLowerCase().includes('.mp4');
    const finalUrl = (url.startsWith('http') && !isAlreadyProxied)
      ? `/api/proxy?url=${encodeURIComponent(url)}${referer ? `&referer=${encodeURIComponent(referer)}` : ''}`
      : url;

    canSaveRef.current = false;
    const timer = setTimeout(() => { canSaveRef.current = true; }, 500);

    const onLevelLoaded = () => {
      setIsBuffering(false);
      if (startTime > 0 && !hasSeekedStartTimeRef.current) {
        try {
          video.currentTime = startTime;
          setCurrentTime(startTime);
          hasSeekedStartTimeRef.current = true;
        } catch (e) { }
      }
      hasInitializedRef.current = true;
      canSaveRef.current = true;
    };

    const shouldUseNative = isMp4 || isM3U8 === false;

    let nativeLoadedHandler: (() => void) | null = null;
    let nativeErrorHandler: ((e: any) => void) | null = null;

    if (!shouldUseNative && Hls.isSupported()) {
      const hls = new Hls({ capLevelToPlayerSize: true, autoStartLoad: true, startLevel: -1, startPosition: startTime > 0 ? startTime : -1 });
      hls.loadSource(finalUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
        const levels = data.levels.map((l, i) => ({ height: l.height, index: i })).sort((a, b) => b.height - a.height);
        setQualities(levels);

        // Ensure direct HLS accurately seeks to saved progress on startup
        if (startTime > 0 && !hasSeekedStartTimeRef.current) {
          try {
            video.currentTime = startTime;
            setCurrentTime(startTime);
            hasSeekedStartTimeRef.current = true;
          } catch (e) { }
        }
        hasInitializedRef.current = true;
        canSaveRef.current = true;

        if (autoPlay) {
          const playPromise = video.play();
          if (playPromise !== undefined) {
            playPromise.then(() => setIsPlaying(true)).catch((err) => {
              console.warn("Autoplay policy restriction, attempting muted play", err);
              video.muted = true;
              setIsMuted(true);
              video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
            });
          }
        }
      });
      hls.on(Hls.Events.LEVEL_LOADED, (_, data) => {
        if (startTime > 0 && !hasSeekedStartTimeRef.current && data.details && !data.details.live) {
          try {
            video.currentTime = startTime;
            setCurrentTime(startTime);
            hasSeekedStartTimeRef.current = true;
          } catch (e) { }
        }
        hasInitializedRef.current = true;
        canSaveRef.current = true;
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
        const height = hls.levels[data.level]?.height;
        if (hls.autoLevelEnabled) { setCurrentQuality(-1); setAutoResolutionText(`Auto (${height}p)`); } else { setCurrentQuality(data.level); setAutoResolutionText('Auto'); }
      });
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_, data) => { setAudioTracks(data.audioTracks); setCurrentAudio(data.audioTracks.findIndex(t => t.default)); });
      hls.on(Hls.Events.FRAG_BUFFERED, onLevelLoaded);
      hls.on(Hls.Events.ERROR, (e, data) => {
        if (data.fatal) {
          setIsBuffering(false);
          if (onError) onError(data);
          else if (iframeUrl) setHlsFailed(true);
        }
      });
      hlsRef.current = hls;

      // Attach secondary preview video to decode thumbnail frames smoothly
      if (previewVideoRef.current) {
        if (previewHlsRef.current) previewHlsRef.current.destroy();
        const prevHls = new Hls({
          autoStartLoad: true,
          startLevel: 0,
          capLevelToPlayerSize: true,
          maxBufferLength: 8,
          maxMaxBufferLength: 15,
          maxBufferSize: 4 * 1000 * 1000,
          enableWorker: true
        });
        prevHls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) prevHls.startLoad();
            else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) prevHls.recoverMediaError();
          }
        });
        prevHls.loadSource(finalUrl);
        prevHls.attachMedia(previewVideoRef.current);
        previewHlsRef.current = prevHls;
        frameCacheRef.current.clear();
        setHasEverLoadedFrame(false);
      }
    } else if (shouldUseNative || video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = finalUrl;
      video.load();
      if (previewVideoRef.current) {
        previewVideoRef.current.src = finalUrl;
        previewVideoRef.current.load();
        frameCacheRef.current.clear();
        setHasEverLoadedFrame(false);
      }

      nativeLoadedHandler = () => {
        if (startTime > 0 && !hasSeekedStartTimeRef.current) {
          try {
            video.currentTime = startTime;
            setCurrentTime(startTime);
            hasSeekedStartTimeRef.current = true;
          } catch (e) { }
        }
        hasInitializedRef.current = true;
        canSaveRef.current = true;
        if (autoPlay) {
          const playPromise = video.play();
          if (playPromise !== undefined) {
            playPromise.then(() => setIsPlaying(true)).catch((err) => {
              console.warn("Native autoplay restricted, trying muted play", err);
              video.muted = true;
              setIsMuted(true);
              video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
            });
          }
        }
      };

      nativeErrorHandler = (error: any) => {
        if (onError) onError(error);
        else if (iframeUrl) setHlsFailed(true);
      };

      video.addEventListener('loadedmetadata', nativeLoadedHandler);
      video.addEventListener('error', nativeErrorHandler);
    } else {
      if (iframeUrl) setHlsFailed(true);
    }

    const onEnterPiP = () => setIsPiPActive(true);
    const onLeavePiP = () => setIsPiPActive(false);
    const onWebkitPiP = () => setIsPiPActive((video as any).webkitPresentationMode === 'picture-in-picture');
    video.addEventListener('enterpictureinpicture', onEnterPiP);
    video.addEventListener('leavepictureinpicture', onLeavePiP);
    video.addEventListener('webkitpresentationmodechanged', onWebkitPiP);

    return () => {
      clearTimeout(timer);
      if (hlsRef.current) hlsRef.current.destroy();
      if (previewHlsRef.current) previewHlsRef.current.destroy();
      video.removeEventListener('enterpictureinpicture', onEnterPiP);
      video.removeEventListener('leavepictureinpicture', onLeavePiP);
      video.removeEventListener('webkitpresentationmodechanged', onWebkitPiP);
      if (nativeLoadedHandler) video.removeEventListener('loadedmetadata', nativeLoadedHandler);
      if (nativeErrorHandler) video.removeEventListener('error', nativeErrorHandler);
    };
  }, [url, referer]);

  const [activeCueText, setActiveCueText] = useState<string | null>(null);

  // --- CC & SUBTITLE ENGINE ---
  // A. Auto-select English or default subtitle track
  useEffect(() => {
    if (trackSubtitles.length > 0) {
      const engIndex = trackSubtitles.findIndex(t =>
        t.label?.toLowerCase().includes('eng') || t.lang?.toLowerCase().includes('eng')
      );
      const defaultIndex = trackSubtitles.findIndex(t => t.default);
      const targetIndex = engIndex !== -1 ? engIndex : (defaultIndex !== -1 ? defaultIndex : 0);
      setCurrentSubtitle(targetIndex);
    } else {
      setCurrentSubtitle(-1);
      parsedCuesRef.current = [];
      setActiveCueText(null);
    }
  }, [trackSubtitles]);

  // B. Fetch & parse active subtitle VTT into memory for 100% reliable cue sync
  useEffect(() => {
    if (currentSubtitle === -1 || !trackSubtitles[currentSubtitle]) {
      parsedCuesRef.current = [];
      setActiveCueText(null);
      if (videoRef.current?.textTracks) {
        for (let i = 0; i < videoRef.current.textTracks.length; i++) {
          videoRef.current.textTracks[i].mode = 'disabled';
        }
      }
      return;
    }

    const activeSub = trackSubtitles[currentSubtitle];
    const rawSubUrl = activeSub.url || activeSub.file;
    const proxiedSubUrl = getProxiedSubUrl(rawSubUrl, referer);

    // Sync HTML5 textTracks mode
    if (videoRef.current?.textTracks) {
      for (let i = 0; i < videoRef.current.textTracks.length; i++) {
        videoRef.current.textTracks[i].mode = (i === currentSubtitle) ? 'hidden' : 'disabled';
      }
    }

    let isMounted = true;
    if (proxiedSubUrl) {
      fetch(proxiedSubUrl)
        .then(res => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.text();
        })
        .then(text => {
          if (!isMounted) return;
          const parsed = parseVtt(text);
          parsedCuesRef.current = parsed;
          const curTime = videoRef.current ? videoRef.current.currentTime : currentTime;
          const effectiveTime = curTime + subOffset;
          const matches = parsed.filter(c => effectiveTime >= c.start && effectiveTime <= c.end);
          if (matches.length > 0) {
            setActiveCueText(matches.map(m => m.text).join('\n'));
          } else {
            setActiveCueText(null);
          }
        })
        .catch(err => {
          console.warn("Client subtitle parse warning:", err);
        });
    }

    return () => {
      isMounted = false;
    };
  }, [currentSubtitle, trackSubtitles, referer, subOffset]);

  // Load saved subtitle offset for this specific audio track (e.g. jp, en, hi)
  useEffect(() => {
    try {
      const prefs = JSON.parse(localStorage.getItem('shadow_player_prefs') || '{}');
      const offsets = prefs.subOffsets || {};
      const saved = offsets[effectiveAudioTrack];
      if (typeof saved === 'number' && !isNaN(saved)) {
        setSubOffset(saved);
      } else {
        setSubOffset(0);
      }
    } catch {
      setSubOffset(0);
    }
  }, [effectiveAudioTrack]);

  // C. Sync Subtitle Cues at timestamp with offset
  const syncSubtitlesAtTime = useCallback((time: number, customOffset?: number) => {
    if (currentSubtitle === -1) {
      setActiveCueText(null);
      return;
    }

    const activeOffset = typeof customOffset === 'number' ? customOffset : subOffset;
    const effectiveTime = time + activeOffset;

    // 1. Check parsed in-memory cues (fastest & most reliable)
    let inMemory = parsedCuesRef.current;
    if ((!inMemory || inMemory.length === 0) && videoRef.current?.textTracks?.[currentSubtitle]) {
      const nativeTrack = videoRef.current.textTracks[currentSubtitle];
      if (nativeTrack.cues && nativeTrack.cues.length > 0) {
        const extracted = Array.from(nativeTrack.cues).map((c: any) => ({
          start: c.startTime,
          end: c.endTime,
          text: c.text
        }));
        parsedCuesRef.current = extracted;
        inMemory = extracted;
      }
    }

    if (inMemory && inMemory.length > 0) {
      const matches = inMemory.filter(c => effectiveTime >= c.start && effectiveTime <= c.end);
      if (matches.length > 0) {
        const text = matches.map(m => m.text).join('\n');
        setActiveCueText(prev => prev === text ? prev : text);
        return;
      } else {
        setActiveCueText(prev => prev === null ? null : null);
        return;
      }
    }

    // 2. Fallback to textTracks activeCues
    const video = videoRef.current;
    if (video && video.textTracks && video.textTracks[currentSubtitle]) {
      const track = video.textTracks[currentSubtitle];
      const cues = track.activeCues;
      if (cues && cues.length > 0) {
        const texts: string[] = [];
        for (let i = 0; i < cues.length; i++) {
          const cue = cues[i] as any;
          if (cue.text) texts.push(cue.text);
        }
        const joined = texts.join('\n');
        setActiveCueText(prev => prev === joined ? prev : joined);
        return;
      }
    }

    setActiveCueText(prev => prev === null ? null : null);
  }, [currentSubtitle, subOffset]);

  // Update subtitle offset with persistence and instant re-sync
  const updateSubOffset = useCallback((newOffsetOrUpdater: number | ((prev: number) => number), showToast = true) => {
    setSubOffset(prev => {
      const rawVal = typeof newOffsetOrUpdater === 'function' ? newOffsetOrUpdater(prev) : newOffsetOrUpdater;
      const val = Math.max(-30, Math.min(30, Math.round(rawVal * 100) / 100));
      try {
        const prefs = JSON.parse(localStorage.getItem('shadow_player_prefs') || '{}');
        const offsets = prefs.subOffsets || {};
        offsets[effectiveAudioTrack] = val;
        prefs.subOffsets = offsets;
        localStorage.setItem('shadow_player_prefs', JSON.stringify(prefs));
      } catch (e) {
        console.warn("Could not save subOffset to localStorage", e);
      }

      if (showToast) {
        if (val === 0) {
          notifyWhisper("Sub Sync: Reset (0.00s)", "info");
        } else {
          const sign = val > 0 ? "+" : "";
          notifyWhisper(`Sub Sync: ${sign}${val.toFixed(2)}s (${val > 0 ? 'Advance' : 'Delay'})`, "info");
        }
      }

      const curTime = videoRef.current ? videoRef.current.currentTime : currentTime;
      setTimeout(() => {
        syncSubtitlesAtTime(curTime, val);
      }, 0);

      return val;
    });
  }, [effectiveAudioTrack, currentTime, syncSubtitlesAtTime]);

  // Global hotkeys for Subtitle Sync ([ or Z to delay, ] or X to advance, \ or G to reset)
  useEffect(() => {
    const handleGlobalSubKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.code === 'BracketLeft' || (e.key?.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        const step = e.shiftKey ? -1.0 : -0.25;
        updateSubOffset(prev => prev + step);
      } else if (e.code === 'BracketRight' || (e.key?.toLowerCase() === 'x' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        const step = e.shiftKey ? 1.0 : 0.25;
        updateSubOffset(prev => prev + step);
      } else if (e.code === 'Backslash' || (e.key?.toLowerCase() === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        updateSubOffset(0);
      }
    };

    window.addEventListener('keydown', handleGlobalSubKey);
    return () => window.removeEventListener('keydown', handleGlobalSubKey);
  }, [updateSubOffset]);

  // D. Native cuechange listener
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleCueChange = () => {
      syncSubtitlesAtTime(video.currentTime);
    };

    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      tracks[i].addEventListener('cuechange', handleCueChange);
    }

    return () => {
      for (let i = 0; i < tracks.length; i++) {
        tracks[i].removeEventListener('cuechange', handleCueChange);
      }
    };
  }, [syncSubtitlesAtTime]);

  // E. Thumbnail track fetching
  useEffect(() => {
    if (!thumbnailTrack) {
      thumbnailCuesRef.current = [];
      return;
    }
    const rawUrl = thumbnailTrack.url || thumbnailTrack.file;
    if (!rawUrl) return;
    const proxiedUrl = getProxiedSubUrl(rawUrl, referer);
    fetch(proxiedUrl)
      .then(res => res.text())
      .then(text => {
        thumbnailCuesRef.current = parseThumbnailVtt(text, rawUrl);
      })
      .catch(err => {
        console.warn("Failed to load thumbnail cues:", err);
      });
  }, [thumbnailTrack, referer]);

  // --- HANDLERS ---
  const togglePlay = useCallback(() => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      adManager.triggerFirstPlay(episodeId || title || 'episode');
      videoRef.current.play().then(() => {
        setIsPlaying(true);
      }).catch((err) => {
        console.warn('Autoplay with audio blocked, trying muted fallback:', err);
        if (videoRef.current) {
          videoRef.current.muted = true;
          setIsMuted(true);
          videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
        }
      });
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
      if (canSaveRef.current) onInteract?.();
    }
  }, [episodeId, title, onInteract]);

  const executeSkipIntro = useCallback(() => {
    const introEnd = Number(intro?.end);
    if (isNaN(introEnd) || introEnd <= 0) return;
    hasSkippedIntroRef.current = true;
    setShowSkipIntro(false);
    triggerSkippedHudToast('intro');
    notifyWhisper("Skipped Intro", "success");
    onSkipIntro?.();

    if (useIframe) {
      iframeTimeRef.current = introEnd;
      setCurrentTime(introEnd);
      try {
        const ifr = containerRef.current?.querySelector('iframe');
        ifr?.contentWindow?.postMessage(JSON.stringify({ event: 'seek', time: introEnd }), '*');
        ifr?.contentWindow?.postMessage({ command: 'seek', time: introEnd }, '*');
        ifr?.contentWindow?.postMessage({ event: 'command', func: 'seekTo', args: [introEnd, true] }, '*');
      } catch { }
    } else if (videoRef.current) {
      seekTargetRef.current = introEnd;
      videoRef.current.currentTime = introEnd;
      setCurrentTime(introEnd);
      if (seekAccumulatorRef.current) clearTimeout(seekAccumulatorRef.current);
      // @ts-ignore
      seekAccumulatorRef.current = setTimeout(() => { seekTargetRef.current = null; }, 800);
    }
    if (canSaveRef.current) onInteract?.();
  }, [intro, useIframe, onSkipIntro, onInteract]);

  const executeSkipOutro = useCallback(() => {
    hasSkippedOutroRef.current = true;
    setShowSkipOutro(false);
    triggerSkippedHudToast('outro');
    notifyWhisper("Skipped Outro", "success");
    onSkipOutro?.();

    if (canGoNext && onNext) {
      onNext();
    } else {
      const outroEnd = Number(outro?.end);
      const epOutroEnd = (!isNaN(outroEnd) && outroEnd > 0) ? outroEnd : (duration > 1 ? duration - 1 : 1440);
      if (useIframe) {
        iframeTimeRef.current = epOutroEnd;
        setCurrentTime(epOutroEnd);
        try {
          const ifr = containerRef.current?.querySelector('iframe');
          ifr?.contentWindow?.postMessage(JSON.stringify({ event: 'seek', time: epOutroEnd }), '*');
          ifr?.contentWindow?.postMessage({ command: 'seek', time: epOutroEnd }, '*');
          ifr?.contentWindow?.postMessage({ event: 'command', func: 'seekTo', args: [epOutroEnd, true] }, '*');
        } catch { }
      } else if (videoRef.current) {
        seekTargetRef.current = epOutroEnd;
        videoRef.current.currentTime = epOutroEnd;
        setCurrentTime(epOutroEnd);
        if (seekAccumulatorRef.current) clearTimeout(seekAccumulatorRef.current);
        // @ts-ignore
        seekAccumulatorRef.current = setTimeout(() => { seekTargetRef.current = null; }, 800);
      }
    }
    if (canSaveRef.current) onInteract?.();
  }, [canGoNext, onNext, outro, duration, useIframe, onSkipOutro, onInteract]);

  const seek = (amount: number) => {
    if (videoRef.current) {
      const basisTime = seekTargetRef.current !== null ? seekTargetRef.current : videoRef.current.currentTime;
      let target = basisTime + amount;
      target = Math.max(0, Math.min(target, duration || 100000));
      seekTargetRef.current = target;
      videoRef.current.currentTime = target;
      setCurrentTime(target);
      if (canSaveRef.current) onInteract?.();
      showUI();
      if (seekAccumulatorRef.current) clearTimeout(seekAccumulatorRef.current);
      // @ts-ignore
      seekAccumulatorRef.current = setTimeout(() => { seekTargetRef.current = null; }, 500);
    }
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      if (containerRef.current) {
        await containerRef.current.requestFullscreen();
        // @ts-ignore
        if (screen.orientation && 'lock' in screen.orientation) { screen.orientation.lock('landscape').catch(() => { }); }
      }
    } else {
      await document.exitFullscreen();
      // @ts-ignore
      if (screen.orientation && 'unlock' in screen.orientation) { screen.orientation.unlock(); }
    }
  };

  const togglePiP = async () => {
    if (!videoRef.current) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (videoRef.current.requestPictureInPicture) {
        await videoRef.current.requestPictureInPicture();
      } else if ((videoRef.current as any).webkitSetPresentationMode) {
        const mode = (videoRef.current as any).webkitPresentationMode;
        (videoRef.current as any).webkitSetPresentationMode(mode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
      }
    } catch (e) {
      console.error("PiP failed", e);
    }
  };

  const handleCast = async () => {
    // 1. Google Cast Framework (Chromecast, Google TV, Android TV, Smart TVs)
    if (typeof window !== 'undefined') {
      try {
        const castContext = (window as any).cast?.framework?.CastContext?.getInstance?.();
        if (castContext) {
          await castContext.requestSession();
          notifyWhisper("Casting connected", "success");
          return;
        }
      } catch (e: any) {
        if (e?.name === 'Cancel' || e?.errorCode === 'cancel' || e?.message?.includes('cancel')) {
          return; // User cancelled
        }
        console.warn("Google Cast request error", e);
      }
    }

    const v = videoRef.current;

    // 2. Apple Safari AirPlay
    if (v && typeof (v as any).webkitShowPlaybackTargetPicker === 'function') {
      try {
        (v as any).webkitShowPlaybackTargetPicker();
        return;
      } catch (e: any) {
        console.warn("AirPlay prompt failed", e);
      }
    }

    // 3. Chromium Remote Playback API
    if (v && 'remote' in v && typeof (v as any).remote?.prompt === 'function') {
      try {
        await (v as any).remote.prompt();
        return;
      } catch (e: any) {
        if (e.name === 'NotAllowedError' || e.name === 'AbortError') {
          return; // User dismissed picker
        }
        console.warn("Remote Playback failed, trying Presentation API fallback", e);
      }
    }

    // 4. Presentation API Fallback (Supported on Chrome/Edge/Smart TVs)
    if (typeof window !== 'undefined' && 'PresentationRequest' in window) {
      try {
        const targetUrl = (url && url.startsWith('http')) ? url : window.location.href;
        const request = new (window as any).PresentationRequest([targetUrl]);
        await request.start();
        notifyWhisper("Cast connection initiated", "success");
        return;
      } catch (e: any) {
        if (e.name === 'NotAllowedError' || e.name === 'AbortError') {
          return; // User cancelled
        }
        console.warn("Presentation API error", e);
      }
    }

    notifyWhisper("Casting initiated or use browser menu (⋮ > Cast)", "info");
  };

  const toggleMute = () => {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    if (videoRef.current) {
      videoRef.current.muted = newMuted;
      if (newMuted) {
        setVolume(0);
      } else {
        setVolume(1);
        videoRef.current.volume = 1;
      }
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value);
    setVolume(newVol);
    if (videoRef.current) {
      videoRef.current.volume = newVol;
      const shouldMute = newVol === 0;
      setIsMuted(shouldMute);
      videoRef.current.muted = shouldMute;
    }
    onSettingsChange?.('volume', newVol);
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || isScrubbing) return;

    if (seekTargetRef.current === null) {
      setCurrentTime(video.currentTime);
    }

    if (video.buffered.length > 0) {
      setBufferedEnd(video.buffered.end(video.buffered.length - 1));
    }
    syncSubtitlesAtTime(video.currentTime);

    if (!hasStarted && video.currentTime > 0) setHasStarted(true);

    // Do not report 0s progress if we are supposed to resume from startTime > 0
    if (startTime > 5 && video.currentTime < 2 && !hasSeekedStartTimeRef.current) {
      return;
    }

    if (onProgress && (canSaveRef.current || video.currentTime > 0)) {
      canSaveRef.current = true;
      const now = Date.now();
      if (now - lastProgressTimeRef.current > 350) {
        onProgress({
          playedSeconds: video.currentTime,
          loadedSeconds: video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0,
          duration: video.duration || 0
        });
        lastProgressTimeRef.current = now;
      }
    }

    const introStart = intro ? Number(intro.start) : NaN;
    const introEnd = intro ? Number(intro.end) : NaN;
    const hasValidIntro = !isNaN(introStart) && !isNaN(introEnd) && introEnd > introStart + 5 && introStart >= 0;

    const outroStart = outro ? Number(outro.start) : NaN;
    const outroEnd = outro ? Number(outro.end) : NaN;
    const hasValidOutro = !isNaN(outroStart) && outroStart >= 45 && (!hasValidIntro || outroStart > introEnd);

    // Rewind reset: If playback moves backward before intro/outro start, reset skip flags
    if (hasValidIntro && video.currentTime < introStart - 2) {
      hasSkippedIntroRef.current = false;
    }
    if (hasValidOutro && video.currentTime < outroStart - 2) {
      hasSkippedOutroRef.current = false;
    }

    // Mutual exclusivity: only intro OR outro can ever trigger
    if (hasValidIntro && video.currentTime >= introStart && video.currentTime < introEnd) {
      setShowSkipOutro(false);
      if (localAutoSkip && !hasSkippedIntroRef.current) {
        executeSkipIntro();
      } else if (!localAutoSkip && !hasSkippedIntroRef.current) {
        setShowSkipIntro(true);
      }
    } else if (hasValidOutro && video.currentTime >= outroStart && video.currentTime <= ((!isNaN(outroEnd) && outroEnd > 0) ? outroEnd : (video.duration || 1440))) {
      setShowSkipIntro(false);
      if (localAutoSkipOutro && !hasSkippedOutroRef.current) {
        executeSkipOutro();
      } else if (!localAutoSkipOutro && !hasSkippedOutroRef.current) {
        setShowSkipOutro(true);
      }
    } else {
      setShowSkipIntro(false);
      setShowSkipOutro(false);
    }

    // Mid-roll interruptions disabled — sponsor break now shows strictly between episodes (never on last episode).
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyF', 'KeyM', 'KeyS', 'KeyN'].includes(e.code)) {
      e.preventDefault();
    }

    if (e.code === 'Space') togglePlay();
    if (e.code === 'ArrowRight') seek(10);
    if (e.code === 'ArrowLeft') seek(-10);
    if (e.code === 'KeyF') toggleFullscreen();
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'KeyS') {
      if (showSkipIntro && intro) {
        if (useIframe) {
          iframeTimeRef.current = intro.end;
          setCurrentTime(intro.end);
        } else if (videoRef.current) {
          videoRef.current.currentTime = intro.end;
          setCurrentTime(intro.end);
        }
        setShowSkipIntro(false);
        notifyWhisper("Skipped Intro", "success");
        onSkipIntro?.();
      } else if (showSkipOutro) {
        setShowSkipOutro(false);
        notifyWhisper("Skipped Outro", "success");
        onSkipOutro?.();
        if (onNext) onNext();
      }
    }
    if (e.code === 'KeyN' && onNext) onNext();

    // Subtitle Alignment Hotkeys
    if (e.code === 'BracketLeft' || e.code === 'KeyZ') {
      e.preventDefault();
      const step = e.shiftKey ? -1.0 : -0.25;
      updateSubOffset(prev => prev + step);
    }
    if (e.code === 'BracketRight' || e.code === 'KeyX') {
      e.preventDefault();
      const step = e.shiftKey ? 1.0 : 0.25;
      updateSubOffset(prev => prev + step);
    }
    if (e.code === 'Backslash' || (e.code === 'KeyG' && !e.ctrlKey && !e.metaKey)) {
      e.preventDefault();
      updateSubOffset(0);
    }

    showUI();
  };

  const handleContainerClick = (e: React.MouseEvent) => {
    containerRef.current?.focus();
    handleGesture(e);
  };

  const changeQuality = (index: number) => {
    if (hlsRef.current) { hlsRef.current.currentLevel = index; if (index === -1) setAutoResolutionText("Auto"); }
    setCurrentQuality(index);
    if (canSaveRef.current) onInteract?.(); onSettingsChange?.('quality', index);
  };
  const changeSpeed = (rate: number) => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
    setSpeed(rate);
    originalSpeedRef.current = rate;
    if (canSaveRef.current) onInteract?.(); onSettingsChange?.('speed', rate);
  };
  const changeAudio = (index: number) => {
    if (hlsRef.current) hlsRef.current.audioTrack = index;
    setCurrentAudio(index); if (canSaveRef.current) onInteract?.();
  };
  const changeSubtitle = (index: number) => {
    setCurrentSubtitle(index);
    if (index === -1) {
      parsedCuesRef.current = [];
      setActiveCueText(null);
    }
    if (videoRef.current) {
      const tracks = videoRef.current.textTracks;
      for (let i = 0; i < tracks.length; i++) {
        tracks[i].mode = 'disabled';
      }
      if (index !== -1 && tracks[index]) {
        tracks[index].mode = 'hidden';
      }
    }
    setActiveMenu('none');
    if (canSaveRef.current) onInteract?.();
  };

  // --- TOUCH & GESTURE LOGIC ---
  const startLongPress = () => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      setIsLongPressing(true);
      if (videoRef.current) videoRef.current.playbackRate = 2.0;
    }, 500);
  };

  const endLongPress = () => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    if (isLongPressing) {
      setIsLongPressing(false);
      if (videoRef.current) videoRef.current.playbackRate = originalSpeedRef.current;
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchInteractionActiveRef.current = true;
    controlsWereHiddenAtStartRef.current = !showControlsRef.current;

    // Seekbar preview must NEVER show or get stuck during player video touch / gestures
    setHoverTime(null);
    setIsHoveringSeek(false);
    setIsScrubbing(false);
    setIsDirectlyInteractingSeekbar(false);
    touchSeekTargetRef.current = null;

    // When controls are visible, allow clicks/taps on controls/buttons to pass through to their handlers
    if (showControlsRef.current) {
      const target = e.target as HTMLElement;
      if (target.closest('button') || target.closest('input') || target.closest('[role="menu"]') || target.closest('[data-player-menu="true"]') || target.closest('.absolute.bottom-12') || target.closest('.absolute.bottom-16') || target.closest('[class*="group/seek"]') || target.closest('[class*="bg-black/60"]')) return;
    }

    if (!videoRef.current || !containerRef.current) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
      val: volume,
      bright: brightness,
      curTime: videoRef.current.currentTime
    };
    gestureLockRef.current = null;
    startLongPress();
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || !containerRef.current || !videoRef.current) return;

    const deltaX = e.touches[0].clientX - touchStartRef.current.x;
    const deltaY = touchStartRef.current.y - e.touches[0].clientY;

    if (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10) {
      endLongPress();
    }

    if (!gestureLockRef.current) {
      if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 10) {
        gestureLockRef.current = 'horizontal';
      } else if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 10) {
        gestureLockRef.current = 'vertical';
      }
    }

    if (!gestureLockRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();

    if (gestureLockRef.current === 'horizontal') {
      if (horizontalGesture === 'seek') {
        const seekTime = Math.max(0, Math.min(duration, touchStartRef.current.curTime + (deltaX / rect.width) * 90));
        touchSeekTargetRef.current = seekTime;
        setCurrentTime(seekTime);
        const deltaSeconds = Math.round(seekTime - touchStartRef.current.curTime);
        const deltaSign = deltaSeconds > 0 ? '+' : '';
        const seekIcon = deltaX > 0 ? <ChevronsRight size={32} /> : <ChevronsLeft size={32} />;
        setGestureOverlay({
          icon: seekIcon,
          text: `${deltaSign}${deltaSeconds}s (${formatTime(seekTime)})`
        });
      } else if (horizontalGesture === 'volume') {
        const newVol = Math.max(0, Math.min(1, touchStartRef.current.val + (deltaX / 200)));
        setVolume(newVol);
        if (videoRef.current) videoRef.current.volume = newVol;
        setGestureOverlay({ icon: <Volume2 size={32} />, text: `${Math.round(newVol * 100)}%` });
      }
    } else if (gestureLockRef.current === 'vertical') {
      if (verticalGesture === 'vol_bright') {
        if (touchStartRef.current.x > rect.width / 2) {
          const newVol = Math.max(0, Math.min(1, touchStartRef.current.val + (deltaY / 200)));
          setVolume(newVol);
          if (videoRef.current) videoRef.current.volume = newVol;
          setGestureOverlay({ icon: <Volume2 size={32} />, text: `${Math.round(newVol * 100)}%` });
        } else {
          const newBright = Math.max(0.2, Math.min(1.5, touchStartRef.current.bright + (deltaY / 300)));
          setBrightness(newBright);
          setGestureOverlay({ icon: <Sun size={32} />, text: `${Math.round(newBright * 100)}%` });
        }
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    endLongPress();
    setGestureOverlay(null);
    setHoverTime(null);
    setIsHoveringSeek(false);
    setIsScrubbing(false);
    setIsDirectlyInteractingSeekbar(false);

    if (!touchStartRef.current) return;

    // If horizontal seek gesture was performed, commit the target seek position cleanly on touch release
    if (gestureLockRef.current === 'horizontal' && horizontalGesture === 'seek' && touchSeekTargetRef.current !== null) {
      const finalSeekTime = touchSeekTargetRef.current;
      if (videoRef.current) {
        videoRef.current.currentTime = finalSeekTime;
        setCurrentTime(finalSeekTime);
      }
      syncSubtitlesAtTime(finalSeekTime);
      if (onSeek) onSeek(finalSeekTime);
      if (canSaveRef.current) onInteract?.();
      touchSeekTargetRef.current = null;
    }

    const deltaX = e.changedTouches[0].clientX - touchStartRef.current.x;
    const deltaY = touchStartRef.current.y - e.changedTouches[0].clientY;
    const timeDiff = Date.now() - touchStartRef.current.time;

    if (timeDiff < 300 && (Math.abs(deltaX) > 50 || Math.abs(deltaY) > 50)) {
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        if (horizontalGesture === 'nav' && onNext) {
          if (deltaX < -50) onNext();
          if (deltaX > 50 && videoRef.current) videoRef.current.currentTime = 0;
        }
      } else {
        if (verticalGesture === 'fullscreen') toggleFullscreen();
      }
    }
    const hadActiveGesture = gestureLockRef.current !== null;
    touchStartRef.current = null;
    gestureLockRef.current = null;
    touchSeekTargetRef.current = null;
    setTimeout(() => {
      touchInteractionActiveRef.current = false;
    }, 350);
    // Only trigger showUI if there was an actual swipe gesture (dragged volume/brightness/seek).
    // Simple taps are cleanly handled by handleGesture so controls don't double-toggle and vanish!
    if (hadActiveGesture) {
      showUI();
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    controlsWereHiddenAtStartRef.current = !showControlsRef.current;
    if ((e.target as HTMLElement).closest('[data-ad-overlay="true"]')) return;
    if (showControlsRef.current) {
      if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('input') || (e.target as HTMLElement).closest('[data-player-control="true"]')) return;
    }
    startLongPress();
  };
  const handleMouseUp = () => endLongPress();

  const handleGesture = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-ad-overlay="true"]')) return;
    // 1. If controls were hidden when tap started, tap MUST reveal UI and NOT immediately hide!
    if (!showControlsRef.current || controlsWereHiddenAtStartRef.current) {
      controlsWereHiddenAtStartRef.current = false;
      if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
      showUI();
      return;
    }

    // 2. When controls are showing, ignore clicks on interactive elements
    if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('input') || (e.target as HTMLElement).closest('[data-player-control="true"]') || (e.target as HTMLElement).closest('[role="menu"]') || (e.target as HTMLElement).closest('[data-player-menu="true"]') || (e.target as HTMLElement).closest('.absolute.bottom-12') || (e.target as HTMLElement).closest('.absolute.bottom-16') || (e.target as HTMLElement).closest('[class*="group/seek"]') || (e.target as HTMLElement).closest('[class*="bg-black/60"]')) return;
    if (activeMenu !== 'none') { setActiveMenu('none'); return; }

    const now = Date.now();
    const timeDiff = now - lastTapTimeRef.current;
    const isDoubleClick = (timeDiff > 0 && timeDiff < 450) || e.detail === 2;

    if (isDoubleClick) {
      if (clickTimerRef.current) clearTimeout(clickTimerRef.current);

      if (doubleTapMode === 'seek') {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const x = e.clientX - rect.left;
        const delta = x > rect.width * 0.5 ? 10 : -10;

        const currentAccumulator = parseInt(seekOverlay?.replace(/[^0-9-]/g, '') || '0');
        const newAccumulator = (timeDiff < 700 ? currentAccumulator : 0) + delta;
        setSeekOverlay(`${newAccumulator > 0 ? '+' : ''}${newAccumulator}s`);

        seek(delta);

        if (seekOverlayTimerRef.current) clearTimeout(seekOverlayTimerRef.current);
        seekOverlayTimerRef.current = setTimeout(() => { setSeekOverlay(null); }, 800);
      } else if (doubleTapMode === 'playpause') {
        togglePlay();
      } else if (doubleTapMode === 'fullscreen') {
        toggleFullscreen();
      }

      lastTapTimeRef.current = now;
      return;
    }

    lastTapTimeRef.current = now;
    clickTimerRef.current = setTimeout(() => {
      if (showControlsRef.current) {
        setShowControls(false);
      } else {
        showUI();
      }
      clickTimerRef.current = null;
    }, 250);
  };

  const handleSeekStart = (e: React.MouseEvent<HTMLInputElement> | React.TouchEvent<HTMLInputElement>) => {
    setIsDirectlyInteractingSeekbar(true);
    setIsScrubbing(true);
    updateBuffering(false);
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0) {
      setSeekbarWidth(rect.width);
      const clientX = 'touches' in e && e.touches.length > 0 ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
      if (clientX !== undefined) {
        const clampedX = Math.max(0, Math.min(rect.width, clientX - rect.left));
        setHoverPixelX(clampedX);
      }
    }
  };

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setCurrentTime(time);
    setHoverTime(time);
    if (duration > 0) {
      const pct = (time / duration) * 100;
      setHoverPos(pct);
      if (seekbarWidth > 0) {
        setHoverPixelX((pct / 100) * seekbarWidth);
      }
    }
    syncSubtitlesAtTime(time);
    if (!thumbnailCuesRef.current.length) {
      requestPreviewSeek(time);
    }
  };

  const handleSeekEnd = (e: React.MouseEvent<HTMLInputElement> | React.TouchEvent<HTMLInputElement>) => {
    const time = parseFloat(e.currentTarget.value);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
      setCurrentTime(time);
      seekTargetRef.current = null;
    }
    setIsScrubbing(false);
    setIsDirectlyInteractingSeekbar(false);
    // On touch devices or touch events, ALWAYS clear hoverTime and isHoveringSeek immediately
    const isTouch = 'changedTouches' in e || 'touches' in e || (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    if (isTouch || !isHoveringSeek) {
      setHoverTime(null);
      setIsHoveringSeek(false);
    }
    syncSubtitlesAtTime(time);
    if (onSeek) onSeek(time);
    if (canSaveRef.current) onInteract?.();
  };

  const handleSeekHover = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only handle hover for fine mouse pointer devices (never touch-synthesized mouse events)
    if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clampedX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const percent = rect.width > 0 ? (clampedX / rect.width) * 100 : 0;
    const time = (percent / 100) * duration;
    setHoverTime(time);
    setHoverPos(percent);
    setHoverPixelX(clampedX);
    setSeekbarWidth(rect.width);
    if (!thumbnailCuesRef.current.length) {
      requestPreviewSeek(time);
    }
  };

  const handleTouchSeek = (e: React.TouchEvent<HTMLInputElement>) => {
    if (e.touches.length > 0) {
      const touch = e.touches[0];
      const rect = e.currentTarget.getBoundingClientRect();
      const clampedX = Math.max(0, Math.min(rect.width, touch.clientX - rect.left));
      const percent = rect.width > 0 ? (clampedX / rect.width) * 100 : 0;
      const time = (percent / 100) * (duration || 0);
      setIsDirectlyInteractingSeekbar(true);
      setIsScrubbing(true);
      setHoverTime(time);
      setHoverPos(percent);
      setHoverPixelX(clampedX);
      setSeekbarWidth(rect.width);
      syncSubtitlesAtTime(time);
      if (!thumbnailCuesRef.current.length) {
        requestPreviewSeek(time);
      }
    }
  };

  const showUI = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    if (isPlaying && activeMenu === 'none' && !isScrubbing && !isDirectlyInteractingSeekbar) {
      controlsTimeoutRef.current = setTimeout(() => setShowControls(false), controlsTimeout || 3500);
    }
  };

  // Auto-hide controls effect: ensures player UI reliably auto-hides after grace time
  useEffect(() => {
    if (!showControls) {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      return;
    }

    // Keep controls visible if paused, in a menu, or actively scrubbing/seeking
    if (!isPlaying || activeMenu !== 'none' || isScrubbing || isDirectlyInteractingSeekbar) {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      return;
    }

    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      setShowControls(false);
    }, controlsTimeout || 3500);

    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [showControls, isPlaying, activeMenu, isScrubbing, isDirectlyInteractingSeekbar, controlsTimeout]);

  const handleContainerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (touchInteractionActiveRef.current) return;
    if (showSkipIntro || showSkipOutro) {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        const inSkipIntroArea = showSkipIntro && mouseX < 280 && mouseY > rect.height - 140;
        const inSkipOutroArea = showSkipOutro && mouseX > rect.width - 280 && mouseY > rect.height - 140;
        if (inSkipIntroArea || inSkipOutroArea) {
          // Keep controls hidden so user can easily click the skip button
          return;
        }
      }
    }
    showUI();
  };

  // --- ASYNC START TIME RECOVERY ---
  useEffect(() => {
    if (startTime > 0 && videoRef.current && !hasSeekedStartTimeRef.current) {
      try {
        if (videoRef.current.readyState >= 1) {
          videoRef.current.currentTime = startTime;
          setCurrentTime(startTime);
          hasSeekedStartTimeRef.current = true;
        }
      } catch (e) { }
    }
  }, [startTime]);

  if (useIframe && (iframeUrl || url)) {
    const activeIframeSrc = iframeUrl || url;
    return (
      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className="relative w-full aspect-video bg-black rounded-[30px] overflow-hidden ring-1 ring-white/10 shadow-2xl focus:outline-none"
      >
        <IframeAdShield enabled={true} className="relative w-full h-full">
          <iframe
            src={activeIframeSrc}
            className="w-full h-full border-0"
            allowFullScreen
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            referrerPolicy="no-referrer"
            title={title || 'Player'}
          />
        </IframeAdShield>

        {title && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-black/70 backdrop-blur-md border border-white/10 rounded-full px-4 py-1.5 pointer-events-none z-40 shadow-lg shadow-black/50">
            <span className="text-[9px] font-black text-white uppercase tracking-widest truncate max-w-xs block">{title}</span>
          </div>
        )}

      </div>
    );
  }

  if (useIframe && !iframeUrl && !url) {
    return (
      <div className="w-full aspect-video bg-black rounded-[30px] flex items-center justify-center ring-1 ring-white/10 shadow-2xl">
        <div className="text-zinc-500 text-sm font-bold uppercase tracking-widest flex items-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin" /> No stream available
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className={cn(
        "group relative w-full h-full bg-black overflow-hidden font-sans select-none rounded-[inherit] shadow-2xl ring-1 ring-white/10 outline-none focus:outline-none focus-visible:ring-0",
        showControls ? "cursor-auto" : "cursor-none"
      )}
      style={{ touchAction: 'none' }}
      onClick={handleContainerClick}
      onKeyDown={handleKeyDown}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseMove={handleContainerMouseMove}
      onMouseLeave={() => { isPlaying && activeMenu === 'none' && setShowControls(false); endLongPress(); }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onContextMenu={(e) => e.preventDefault()}
    >
      <video
        ref={videoRef}
        poster={poster}
        className="w-full h-full object-contain transition-all duration-100 outline-none focus:outline-none"
        style={{ filter: isPiPActive ? 'none' : `brightness(${brightness})` }}
        onPlay={() => { setIsPlaying(true); updateBuffering(false); onPlay?.(); showUI(); }}
        onPause={() => {
          setIsPlaying(false);
          if (videoRef.current) {
            onProgress?.({
              playedSeconds: videoRef.current.currentTime,
              loadedSeconds: videoRef.current.buffered.length ? videoRef.current.buffered.end(videoRef.current.buffered.length - 1) : 0,
              duration: videoRef.current.duration || 0
            });
          }
          onPause?.();
          if (canSaveRef.current) onInteract?.();
          showUI();
        }}
        onSeeked={() => {
          if (videoRef.current) {
            onSeek?.(videoRef.current.currentTime);
            onProgress?.({
              playedSeconds: videoRef.current.currentTime,
              loadedSeconds: videoRef.current.buffered.length ? videoRef.current.buffered.end(videoRef.current.buffered.length - 1) : 0,
              duration: videoRef.current.duration || 0
            });
          }
        }}
        onWaiting={() => { if (!seekOverlay) updateBuffering(true); }}
        onLoadedData={() => { setIsStreamReady(true); updateBuffering(false); }}
        onPlaying={() => { updateBuffering(false); setIsStreamReady(true); setHasStarted(true); }}
        onCanPlay={() => {
          setIsStreamReady(true);
          updateBuffering(false);
          if (startTime > 0 && !hasSeekedStartTimeRef.current && videoRef.current) {
            try {
              if (Math.abs(videoRef.current.currentTime - startTime) > 2) {
                videoRef.current.currentTime = startTime;
                setCurrentTime(startTime);
              }
              hasSeekedStartTimeRef.current = true;
            } catch (err) { }
          }
        }}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={() => {
          if (videoRef.current) {
            setDuration(videoRef.current.duration || 0);
            if (videoRef.current.videoWidth && videoRef.current.videoHeight) {
              const r = videoRef.current.videoWidth / videoRef.current.videoHeight;
              if (r > 0.3 && r < 3) {
                setVideoAspectRatio(r);
                onAspectRatioChange?.(r);
              }
            }
            if (startTime > 0 && !hasSeekedStartTimeRef.current) {
              try {
                videoRef.current.currentTime = startTime;
                setCurrentTime(startTime);
                hasSeekedStartTimeRef.current = true;
              } catch (err) { }
            }
            if (autoPlay) {
              videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {
                if (videoRef.current) {
                  videoRef.current.muted = true;
                  setIsMuted(true);
                  videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
                }
              });
            }
          }
        }}
        onEnded={() => {
          if (canSaveRef.current) onInteract?.();
          const epIdent = episodeId || title || 'episode';
          const adCfg = adManager.getConfig();
          const shouldShowBetweenEpBreak =
            Boolean(hasNext) &&
            !hasTriggeredMidRollRef.current &&
            adCfg.enabled &&
            adCfg.smartlinkEnabled &&
            !adManager.isExempt() &&
            !adManager.hasShownMidRoll(epIdent);

          if (shouldShowBetweenEpBreak) {
            hasTriggeredMidRollRef.current = true;
            setShowMidRollPrompt(true);
            showUI();
            return;
          }

          onEnded?.();
          if (!canGoNext) {
            setShowEndingOverlay(true);
          }
        }}
        playsInline
        {...(trackSubtitles.length > 0 ? { crossOrigin: "anonymous" } : {})}
      >
        {trackSubtitles.map((sub, i) => (
          <track key={i} kind="captions" src={getProxiedSubUrl(sub.url || sub.file, referer)} label={sub.label} srcLang={sub.lang} default={i === currentSubtitle} />
        ))}
      </video>

      {/* Background Decoder Video for instant seek preview thumbnail frames */}
      <video
        ref={previewVideoRef}
        muted
        playsInline
        preload="auto"
        crossOrigin="anonymous"
        style={{
          position: 'fixed',
          left: -9999,
          top: -9999,
          width: 160,
          height: 90,
          opacity: 0,
          pointerEvents: 'none'
        }}
        onSeeked={handlePreviewSeeked}
        onCanPlay={drawPreviewToCanvas}
        onLoadedData={drawPreviewToCanvas}
      />

      {activeCueText && currentSubtitle !== -1 && (
        <div
          className={cn(
            "absolute z-30 pointer-events-none text-center select-none whitespace-pre-line transition-all duration-300",
            subStyle.bg === 'Bar' ? "left-0 right-0 w-full" : "left-1/2 -translate-x-1/2 w-[92%] sm:w-[85%] max-w-4xl"
          )}
          style={{
            bottom: showControls
              ? (isMobile ? '68px' : '78px')
              : (isMobile ? '10px' : '18px'),
            transform: subStyle.bg === 'Bar'
              ? `translateY(${subStyle.lift === 'High' ? (isMobile ? '-32px' : '-50px') : subStyle.lift === 'Middle' ? (isMobile ? '-14px' : '-24px') : '0px'})`
              : `translateX(-50%) translateY(${subStyle.lift === 'High' ? (isMobile ? '-32px' : '-50px') : subStyle.lift === 'Middle' ? (isMobile ? '-14px' : '-24px') : '0px'})`,
            transition: 'bottom 0.25s ease-out, transform 0.25s ease-out',
            backgroundColor: subStyle.bg === 'Bar' ? `rgba(0,0,0, ${(subStyle.opacity ?? 75) / 100})` : 'transparent',
            padding: subStyle.bg === 'Bar' ? '6px 0' : '0',
          }}
        >
          <span
            className={cn(
              "px-3 py-1 sm:px-4 sm:py-1.5 rounded-lg inline-block font-semibold leading-snug tracking-normal max-w-full break-words"
            )}
            style={{
              color: SUB_COLORS[subStyle.color as keyof typeof SUB_COLORS] || '#ffffff',
              fontSize: subStyle.size === 'Small'
                ? (isMobile ? '12px' : 'calc(10px + 0.8vw)')
                : subStyle.size === 'Medium'
                  ? (isMobile ? '14px' : 'calc(14px + 1.2vw)')
                  : subStyle.size === 'Large'
                    ? (isMobile ? '17px' : 'calc(18px + 1.6vw)')
                    : (isMobile ? '20px' : 'calc(22px + 2vw)'),
              fontFamily:
                SUB_FONTS[subStyle.font as keyof typeof SUB_FONTS] || SUB_FONTS.Anime,
              backgroundColor: subStyle.bg === 'Box' ? `rgba(0,0,0, ${(subStyle.opacity ?? 75) / 100})` : subStyle.bg === 'Blur' ? `rgba(0,0,0, ${(subStyle.opacity ?? 45) / 100})` : 'transparent',
              backdropFilter: subStyle.bg === 'Blur' ? 'blur(8px)' : 'none',
              textShadow: (subStyle.bg === 'Outline' || subStyle.bg === 'None' || !subStyle.bg)
                ? `2px 2px 0px #000, -2px -2px 0px #000, 2px -2px 0px #000, -2px 2px 0px #000, 0px 2px 0px #000, 0px -2px 0px #000, 2px 0px 0px #000, -2px 0px 0px #000, 0px 0px 8px rgba(0,0,0,0.9)`
                : 'none',
              border: subStyle.bg === 'Blur' ? '1px solid rgba(255,255,255,0.05)' : 'none',
            }}
          >
            {activeCueText.replace(/<[^>]+>/g, '')}
          </span>
        </div>
      )}

      {isLongPressing && (
        <div className="absolute top-8 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-md px-4 py-1.5 rounded-full flex items-center gap-2 text-white z-50 animate-in fade-in zoom-in-95">
          <span className="text-[10px] font-black uppercase tracking-widest">2X Speed</span>
          <ChevronsRight size={14} className="animate-pulse" />
        </div>
      )}

      {seekOverlay && (<div className="absolute inset-0 z-50 flex items-center justify-center pointer-events-none animate-in fade-in zoom-in-50 duration-200"><div className="bg-black/50 backdrop-blur-md py-4 rounded-full text-white font-black text-3xl tracking-widest border border-white/10 shadow-2xl">{seekOverlay}</div></div>)}
      {gestureOverlay && (<div className="absolute inset-0 z-50 flex flex-col items-center justify-center pointer-events-none animate-in fade-in zoom-in-50 duration-200"><div className="bg-black/60 backdrop-blur-md p-6 rounded-full text-white border border-white/10 shadow-2xl mb-4">{gestureOverlay.icon}</div><span className="text-xl font-bold text-white text-shadow">{gestureOverlay.text}</span></div>)}

      {!hasStarted && !isStreamReady && !seekOverlay && !gestureOverlay && (
        <div className="absolute inset-0 z-[65] flex flex-col items-center justify-center overflow-hidden bg-black/[0.78] backdrop-blur-xl pointer-events-none">
          <KagemiPlayerLoader text="Loading stream..." accentColor={accentColor} />
        </div>
      )}

      {hasStarted && isBuffering && !seekOverlay && !gestureOverlay && (
        <div className="absolute inset-0 z-[65] flex flex-col items-center justify-center overflow-hidden bg-black/[0.35] backdrop-blur-sm pointer-events-none">
          <KagemiPlayerLoader text="Buffering..." transparent accentColor={accentColor} />
        </div>
      )}

      {/* Between-Episode Intermission (ONLY shown after episode ends when a next episode exists; NEVER mid-roll or on last episode) */}
      <PlayerAdBreakOverlay
        isOpen={Boolean(showMidRollPrompt && hasNext)}
        title={title}
        nextEpisodeNumber={
          currentEpisodeNumber !== undefined && currentEpisodeNumber !== ''
            ? Number(currentEpisodeNumber) + 1
            : undefined
        }
        onResume={() => {
          adManager.triggerMidRoll(episodeId || title || 'episode');
          setShowMidRollPrompt(false);
          if (onNext) onNext();
          else onEnded?.();
        }}
        onSkip={() => {
          setShowMidRollPrompt(false);
          if (onNext) onNext();
          else onEnded?.();
        }}
      />

      {/* Series Finale / Next Episode Digital Countdown Overlay */}
      <PlayerEndingOverlay
        isOpen={showEndingOverlay}
        onClose={() => setShowEndingOverlay(false)}
        onReplay={handleReplayEnding}
        animeTitle={animeTitle || title}
        currentEpisodeNumber={currentEpisodeNumber}
        totalEpisodes={totalEpisodes}
        status={status}
        nextAiringEpisode={nextAiringEpisode}
      />

      {/* Title Island with Cast */}
      <div style={{ pointerEvents: (showControls && !showEndingOverlay) ? 'auto' : 'none' }} className={cn("absolute top-4 sm:top-5 md:top-6 left-1/2 -translate-x-1/2 z-[70] transition-all duration-300 max-w-[88%] w-auto", (showControls && !showEndingOverlay) ? "opacity-100 translate-y-0 pointer-events-auto visible" : "opacity-0 -translate-y-8 pointer-events-none invisible")}>
        <div
          ref={titleContainerRef}
          className={cn(
            "flex items-center gap-2.5 overflow-hidden rounded-full bg-white/[0.12] px-4 py-2 shadow-[0_14px_40px_rgba(0,0,0,0.4)] backdrop-blur-2xl font-sans",
            (showControls && !showEndingOverlay) ? "pointer-events-auto" : "pointer-events-none"
          )}
        >
          <div className="overflow-hidden w-full relative flex items-center">
            <span
              ref={titleTextRef}
              className={cn(
                "text-[13px] md:text-[14px] font-semibold leading-none tracking-tight text-white/95 whitespace-nowrap",
                isTitleOverflowing && "animate-marquee-slow"
              )}
            >
              {title || "OmniPlayer"}
            </span>
          </div>

          {castAvailable && (
            <button
              onClick={(e) => { e.stopPropagation(); handleCast(); }}
              title="Cast"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
            >
              <Cast size={14} strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>

      {/* Center Controls Cluster (Play/Pause flanked by Mobile Quick Seek -10s / +10s) */}
      <div
        className={cn(
          "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[55] flex items-center justify-center gap-6 sm:gap-8 md:gap-0 transition-[opacity,visibility] duration-250",
          (showControls && !showEndingOverlay && activeMenu === 'none' && !((!hasStarted && !isStreamReady) || (hasStarted && isBuffering)))
            ? "opacity-100 visible pointer-events-auto"
            : "opacity-0 pointer-events-none invisible"
        )}
        style={{
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
        }}
      >
        {!((!hasStarted && !isStreamReady) || (hasStarted && isBuffering)) && !seekOverlay && !gestureOverlay && !showEndingOverlay && (
          <>
            {/* Mobile Quick Rewind 10s (Hidden on desktop to preserve desktop UI) */}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); seek(-10); }}
              className={cn(
                "md:hidden flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 border border-white/20 backdrop-blur-xl active:scale-90 active:bg-white/20 transition-all duration-200 text-white shadow-[0_4px_16px_rgba(0,0,0,0.5)] select-none",
                showControls ? "opacity-100 scale-100 pointer-events-auto" : "opacity-0 scale-75 pointer-events-none"
              )}
              title="Rewind 10s"
            >
              <div className="relative flex items-center justify-center w-6 h-6">
                <RotateCcw size={22} className="text-white drop-shadow" strokeWidth={1.75} />
                <span className="absolute inset-0 flex items-center justify-center text-[7.5px] font-black tracking-tighter leading-none text-white select-none pointer-events-none pt-[0.5px]">
                  10
                </span>
              </div>
            </button>

            <button
              type="button"
              data-player-control="true"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                togglePlay();
              }}
              style={{
                width: `${Math.max(playBtnSize, 72)}px`,
                height: `${Math.max(playBtnSize, 72)}px`,
              }}
              className={cn(
                "group/playbtn relative aspect-square rounded-full shrink-0 flex items-center justify-center cursor-pointer active:scale-90 transition-all duration-300 border-0 outline-none focus:outline-none p-0 bg-white/[0.12] backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.4)] hover:bg-white/[0.2]",
                showControls
                  ? "opacity-100 scale-100 hover:scale-105 pointer-events-auto"
                  : "opacity-0 scale-125 pointer-events-none"
              )}
              aria-label={isPlaying ? "Pause video" : "Play video"}
              title={isPlaying ? "Pause (Space)" : "Play (Space)"}
            >
              <PlayerGlyph
                name={isPlaying ? 'pause' : 'play'}
                className={cn(
                  "h-[52%] w-[52%] text-white drop-shadow-[0_4px_14px_rgba(0,0,0,0.5)] transition-transform duration-200 group-hover/playbtn:scale-105 pointer-events-none",
                  !isPlaying && "translate-x-[3%]"
                )}
              />
            </button>

            {/* Mobile Quick Fast-Forward 10s (Hidden on desktop to preserve desktop UI) */}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); seek(10); }}
              className={cn(
                "md:hidden flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 border border-white/20 backdrop-blur-xl active:scale-90 active:bg-white/20 transition-all duration-200 text-white shadow-[0_4px_16px_rgba(0,0,0,0.5)] select-none",
                showControls ? "opacity-100 scale-100 pointer-events-auto" : "opacity-0 scale-75 pointer-events-none"
              )}
              title="Forward 10s"
            >
              <div className="relative flex items-center justify-center w-6 h-6">
                <RotateCw size={22} className="text-white drop-shadow" strokeWidth={1.75} />
                <span className="absolute inset-0 flex items-center justify-center text-[7.5px] font-black tracking-tighter leading-none text-white select-none pointer-events-none pt-[0.5px]">
                  10
                </span>
              </div>
            </button>
          </>
        )}
      </div>

      <div style={{ pointerEvents: 'none' }} className={cn("absolute inset-0 bg-gradient-to-t from-black/[0.92] via-black/[0.2] to-transparent flex flex-col justify-end px-3 pb-1.5 sm:px-4.5 sm:pb-2 transition-[opacity,visibility] duration-300 pointer-events-none", activeMenu !== 'none' ? "z-[90]" : "z-[60]", (showControls && !showEndingOverlay) ? "opacity-100 visible" : "opacity-0 invisible")}>
        {(() => {
          const isTouchOnly = typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches;
          // Seek preview should ONLY show when directly interacting with the seekbar:
          // - On mobile / touch devices: ONLY while actively touching & scrubbing the seekbar (isScrubbing === true)
          // - On desktop with mouse: while scrubbing OR while actively hovering over the seekbar with mouse (isHoveringSeek && hoverTime !== null)
          const showPreview = duration > 0 && isDirectlyInteractingSeekbar && (
            isTouchOnly
              ? isScrubbing
              : (isScrubbing || (hoverTime !== null && isHoveringSeek))
          );
          const previewTime = isScrubbing ? (hoverTime ?? currentTime) : (hoverTime ?? 0);
          const previewPos = duration > 0 ? (previewTime / duration) * 100 : 0;
          const currentVideoTime = useIframe ? iframeTimeRef.current : (videoRef.current?.currentTime || 0);
          const seekDeltaSeconds = Math.round(previewTime - currentVideoTime);
          const seekDelta = seekDeltaSeconds > 0
            ? `+${formatTime(seekDeltaSeconds)}`
            : seekDeltaSeconds < 0
              ? `-${formatTime(Math.abs(seekDeltaSeconds))}`
              : '0s';

          const activeThumbnail = thumbnailCuesRef.current.find(c => previewTime >= c.start && previewTime <= c.end);

          // Card centering & Arrow precision calculations
          const cardHalfWidth = 104; // ~208px total card width / 2
          const hasMeasuredWidth = seekbarWidth > 0;
          const cardLeftPx = hasMeasuredWidth
            ? Math.max(cardHalfWidth, Math.min(seekbarWidth - cardHalfWidth, hoverPixelX))
            : null;

          // Down Arrow offset from card center to directly pinpoint the cursor
          const rawArrowDiff = (cardLeftPx !== null) ? hoverPixelX - cardLeftPx : 0;
          const arrowOffsetPx = Math.max(-cardHalfWidth + 18, Math.min(cardHalfWidth - 18, rawArrowDiff));

          const hasIntro = duration > 0 && !!intro && typeof intro.start === 'number' && typeof intro.end === 'number' && intro.end > intro.start && intro.start < duration;
          const introStartPct = hasIntro ? Math.max(0, Math.min(100, (intro.start / duration) * 100)) : 0;
          const introWidthPct = hasIntro ? Math.max(0.8, Math.min(100 - introStartPct, ((intro.end - intro.start) / duration) * 100)) : 0;

          const hasOutro = duration > 0 && !!outro && typeof outro.start === 'number' && typeof outro.end === 'number' && outro.end > outro.start && outro.start < duration;
          const outroStartPct = hasOutro ? Math.max(0, Math.min(100, (outro.start / duration) * 100)) : 0;
          const outroWidthPct = hasOutro ? Math.max(0.8, Math.min(100 - outroStartPct, ((outro.end - outro.start) / duration) * 100)) : 0;

          // Clean transparent gaps to visibly separate Intro / Outro chapter blocks
          const cuts: number[] = [];
          if (hasIntro && introStartPct > 0.4 && introStartPct < 99.6) {
            cuts.push(introStartPct);
            if (introStartPct + introWidthPct < 99.6) cuts.push(introStartPct + introWidthPct);
          }
          if (hasOutro && outroStartPct > 0.4 && outroStartPct < 99.6) {
            cuts.push(outroStartPct);
            if (outroStartPct + outroWidthPct < 99.6) cuts.push(outroStartPct + outroWidthPct);
          }
          let cutMask: string | undefined = undefined;
          if (cuts.length > 0) {
            const sorted = [...new Set(cuts)].sort((a, b) => a - b);
            const stops: string[] = ['black 0%'];
            sorted.forEach((cut) => {
              stops.push(`black calc(${cut}% - 2px)`);
              stops.push(`transparent calc(${cut}% - 2px)`);
              stops.push(`transparent calc(${cut}% + 2px)`);
              stops.push(`black calc(${cut}% + 2px)`);
            });
            stops.push('black 100%');
            cutMask = `linear-gradient(to right, ${stops.join(', ')})`;
          }

          return (
            <div
              className={cn("group/seek relative w-full h-4 sm:h-5 flex items-center cursor-pointer mb-0.5 sm:mb-1 select-none", (showControls && !showEndingOverlay) ? "pointer-events-auto" : "pointer-events-none")}
              onMouseMove={handleSeekHover}
              onMouseEnter={(e) => {
                if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
                setIsHoveringSeek(true);
                setIsDirectlyInteractingSeekbar(true);
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width > 0) setSeekbarWidth(rect.width);
              }}
              onMouseLeave={() => { setHoverTime(null); setIsHoveringSeek(false); setIsDirectlyInteractingSeekbar(false); }}
            >
              {/* Seek Preview Card (Floats cleanly ABOVE the seekbar, never overlapping) */}
              <div
                style={{
                  left: cardLeftPx !== null ? `${cardLeftPx}px` : `clamp(106px, ${previewPos}%, calc(100% - 106px))`,
                }}
                className="absolute bottom-full mb-3 sm:mb-4 -translate-x-1/2 z-[75] pointer-events-none select-none flex flex-col items-center"
              >
                <AnimatePresence>
                  {showPreview && duration > 0 && (
                    <motion.div
                      key="omni-seekbar-preview"
                      initial={{ opacity: 0, scale: 0.88, y: 10 }}
                      animate={{
                        opacity: 1,
                        scale: 1,
                        y: 0,
                        transition: {
                          type: "spring",
                          stiffness: 460,
                          damping: 28,
                          mass: 0.65
                        }
                      }}
                      exit={{
                        opacity: 0,
                        scale: 0.9,
                        y: 6,
                        transition: {
                          duration: 0.12,
                          ease: "easeOut"
                        }
                      }}
                      className="flex flex-col items-center select-none pointer-events-none"
                    >
                      <div className="bg-[#111115]/[0.92] backdrop-blur-2xl rounded-[22px] shadow-[0_20px_56px_rgba(0,0,0,0.82)] p-2 flex flex-col items-center gap-2">
                        {/* Thumbnail Preview Frame */}
                        {activeThumbnail ? (
                          <div
                            className="w-[168px] h-[95px] sm:w-[192px] sm:h-[108px] rounded-[16px] overflow-hidden relative bg-black shrink-0"
                            style={activeThumbnail.w ? {
                              backgroundImage: `url(${getProxiedSubUrl(activeThumbnail.url, referer)})`,
                              backgroundPosition: `-${activeThumbnail.x || 0}px -${activeThumbnail.y || 0}px`,
                              backgroundRepeat: 'no-repeat',
                            } : {}}
                          >
                            {!activeThumbnail.w && (
                              <img
                                src={getProxiedSubUrl(activeThumbnail.url, referer)}
                                alt="preview"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                        ) : (
                          <div className="w-[168px] h-[95px] sm:w-[192px] sm:h-[108px] rounded-[16px] overflow-hidden relative bg-black/70 shrink-0 flex items-center justify-center">
                            <canvas
                              ref={previewCanvasRef}
                              width={192}
                              height={108}
                              className={cn(
                                "w-full h-full object-cover pointer-events-none transition-opacity duration-150",
                                hasEverLoadedFrame ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {!hasEverLoadedFrame && (
                              <div className="absolute inset-0 bg-black/60 flex items-center justify-center z-10">
                                <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                              </div>
                            )}
                          </div>
                        )}

                        {/* Rounded Time & Quiet Delta */}
                        <div className="flex items-center justify-center gap-2 px-1 pb-0.5 font-sans">
                          <span className="text-[15px] font-semibold leading-none tabular-nums text-white">
                            {formatTime(previewTime)}
                          </span>
                          {seekDelta !== '0s' && (
                            <span className="text-[12.5px] font-semibold leading-none tabular-nums text-white/48">
                              {seekDelta}
                            </span>
                          )}
                        </div>

                        {/* Skip Range Label */}
                        {hasIntro && previewTime >= intro.start && previewTime <= intro.end && (
                          <span className="text-[11px] font-semibold leading-none text-[#f3e6cc] pb-0.5 whitespace-nowrap">
                            Intro · {formatTime(intro.start)}–{formatTime(intro.end)}
                          </span>
                        )}
                        {hasOutro && previewTime >= outro.start && previewTime <= outro.end && (
                          <span className="text-[11px] font-semibold leading-none text-violet-300 pb-0.5 whitespace-nowrap">
                            Outro · {formatTime(outro.start)}–{formatTime(outro.end)}
                          </span>
                        )}
                      </div>

                      {/* Subtle Rounded Pointer */}
                      <div
                        style={{
                          transform: `translateX(${arrowOffsetPx}px) rotate(45deg)`,
                        }}
                        className="w-3 h-3 rounded-[2px] bg-[#111115]/[0.92] -mt-1.5 transition-transform duration-75"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Rounded Seekbar Track with Distinct Intro/Outro Chapter Blocks */}
              <div
                className="absolute top-1/2 -translate-y-1/2 w-full h-[6px] sm:h-[7px] group-hover/seek:h-[9px] bg-white/[0.18] rounded-full overflow-hidden transition-all duration-200"
                style={cutMask ? { maskImage: cutMask, WebkitMaskImage: cutMask } : undefined}
              >
                {/* Buffered Progress */}
                {duration > 0 && bufferedEnd > 0 && (
                  <div
                    className="absolute inset-y-0 left-0 bg-white/[0.22] rounded-full transition-all duration-300 pointer-events-none"
                    style={{ width: `${Math.min(100, (bufferedEnd / duration) * 100)}%` }}
                  />
                )}

                {/* Hover Ghost Preview Fill */}
                {showPreview && duration > 0 && (
                  <div
                    className="absolute inset-y-0 left-0 bg-white/[0.28] rounded-full pointer-events-none"
                    style={{ width: `${Math.min(100, Math.max(0, previewPos))}%` }}
                  />
                )}

                {/* Skip Intro Block */}
                {hasIntro && (
                  <div
                    className="absolute inset-y-0 bg-[#f3e6cc] z-[2] pointer-events-none transition-opacity"
                    style={{ left: `${introStartPct}%`, width: `${introWidthPct}%` }}
                  />
                )}

                {/* Skip Outro Block */}
                {hasOutro && (
                  <div
                    className="absolute inset-y-0 bg-violet-400 z-[2] pointer-events-none transition-opacity"
                    style={{ left: `${outroStartPct}%`, width: `${outroWidthPct}%` }}
                  />
                )}

                {/* Played Progress Bar (Monet Poster Accent Color) */}
                <div
                  className="h-full rounded-full relative z-[3]"
                  style={{
                    width: `${Math.min(100, Math.max(0, (currentTime / (duration || 1)) * 100))}%`,
                    backgroundColor: accentColor || 'var(--kagemi-accent, #c8102e)',
                  }}
                />
              </div>

              {/* Centered Plump White Thumb */}
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 sm:w-[18px] sm:h-[18px] bg-white rounded-full shadow-[0_2px_14px_rgba(0,0,0,0.65)] scale-0 group-hover/seek:scale-100 transition-transform duration-150 pointer-events-none z-[5]"
                style={{
                  left: `${Math.min(Math.max((currentTime / (duration || 1)) * 100, 0), 100)}%`,
                  boxShadow: accentColor
                    ? `0 0 0 2px ${accentColor}55, 0 2px 14px rgba(0,0,0,0.65)`
                    : undefined,
                }}
              />

              {/* Range input for scrubbing and dragging */}
              <input
                type="range"
                min={0}
                max={duration || 100}
                step="0.1"
                value={currentTime}
                onMouseDown={handleSeekStart}
                onTouchStart={handleSeekStart}
                onChange={handleSeekChange}
                onTouchMove={handleTouchSeek}
                onMouseUp={handleSeekEnd}
                onTouchEnd={handleSeekEnd}
                onTouchCancel={handleSeekEnd}
                className={cn("absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10", (showControls && !showEndingOverlay) ? "pointer-events-auto" : "pointer-events-none")}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          );
        })()}

        <div className={cn("flex items-center justify-between pt-0", (showControls && !showEndingOverlay) ? "pointer-events-auto" : "pointer-events-none")}>
          {/* Left Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 md:gap-3">
            <button
              onClick={(e) => { e.stopPropagation(); togglePlay(); }}
              className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center text-white/95 transition-all hover:text-white hover:scale-105 active:scale-90 cursor-pointer"
              title={isPlaying ? "Pause" : "Play"}
            >
              <PlayerGlyph name={isPlaying ? 'pause' : 'play'} className="h-[26px] w-[26px] sm:h-[28px] sm:w-[28px]" />
            </button>

            {/* Next Episode Button on Mobile (Only when onNext is available) */}
            {canGoNext && onNext && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onNext(); }}
                className="md:hidden flex h-9 w-9 items-center justify-center text-white/75 hover:text-white active:scale-90 transition-all cursor-pointer"
                title="Next Episode"
              >
                <PlayerGlyph name="next" className="h-[22px] w-[22px]" />
              </button>
            )}

            {/* Video Timestamp directly to the right of Play/Pause button */}
            <div className="font-sans text-[14px] sm:text-[15.5px] font-semibold tabular-nums text-white/55 shrink-0 select-none flex items-center gap-1.5 px-1">
              <span className="text-white">{formatTime(currentTime)}</span>
              <span className="text-white/30">/</span>
              <span>{formatTime(duration)}</span>
            </div>

            {/* Desktop-only -10s / +10s seek buttons */}
            <div className="hidden md:flex items-center gap-3.5 pl-1">
              <button
                onClick={(e) => { e.stopPropagation(); seek(-10); }}
                className="flex items-center gap-1 text-white/70 transition-all hover:text-white hover:scale-105 active:scale-90 cursor-pointer"
                title="Back 10 seconds"
              >
                <PlayerGlyph name="rew" className="h-[17px] w-[17px]" />
                <span className="font-sans text-[14px] font-semibold leading-none tabular-nums">10</span>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); seek(10); }}
                className="flex items-center gap-1 text-white/70 transition-all hover:text-white hover:scale-105 active:scale-90 cursor-pointer"
                title="Forward 10 seconds"
              >
                <span className="font-sans text-[14px] font-semibold leading-none tabular-nums">10</span>
                <PlayerGlyph name="fwd" className="h-[17px] w-[17px]" />
              </button>
            </div>

            {/* Volume Control: Always expanded slider on mobile (no hover); hover-expand on desktop */}
            <div className={cn("items-center gap-1.5 group/vol", !isFullscreen ? "flex" : "hidden md:flex")}>
              <button
                onClick={(e) => { e.stopPropagation(); toggleMute(); }}
                className="flex h-10 w-10 items-center justify-center text-white/80 transition-all hover:text-white hover:scale-105 active:scale-90 cursor-pointer"
                title={isMuted || volume === 0 ? "Unmute" : "Mute"}
                aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
              >
                <PlayerGlyph name={isMuted || volume === 0 ? 'mute' : 'vol'} className="h-[23px] w-[23px] sm:h-[25px] sm:w-[25px]" />
              </button>
              <div className="flex w-11 sm:w-14 md:w-0 overflow-hidden md:group-hover/vol:w-16 lg:group-hover/vol:w-20 md:active:w-16 lg:active:w-20 transition-all duration-300 items-center pr-0.5 md:pr-0">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  aria-label="Volume"
                  className="w-full h-1.5 accent-white cursor-pointer bg-white/25 rounded-full"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                />
              </div>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 relative">
            <div className="relative">
              <button
                onClick={(e) => { e.stopPropagation(); setActiveMenu(activeMenu === 'main' ? 'none' : 'main'); }}
                className={cn(
                  "flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center transition-all hover:scale-105 active:scale-90 cursor-pointer",
                  activeMenu !== 'none' && activeMenu !== 'audio' && activeMenu !== 'subs'
                    ? "text-white"
                    : "text-white/55 hover:text-white"
                )}
                title="Settings"
              >
                <motion.span
                  animate={{
                    rotate:
                      activeMenu !== 'none' && activeMenu !== 'audio' && activeMenu !== 'subs'
                        ? 90
                        : 0,
                  }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  className="inline-flex items-center justify-center"
                >
                  <PlayerGlyph
                    name="settings"
                    className="h-[22px] w-[22px] sm:h-[24px] sm:w-[24px]"
                  />
                </motion.span>
              </button>

              {activeMenu === 'main' && (
                <div
                  data-player-menu="true"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  style={{ maxHeight: `${menuMaxHeight}px`, maxWidth: `${menuMaxWidth}px` }}
                  className={cn(
                    "absolute bottom-12 right-0 z-[75] flex w-[236px] sm:w-[252px] flex-col overflow-y-auto overscroll-contain custom-scrollbar rounded-[24px] bg-[#121216]/[0.94] font-sans shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150",
                    isCompactMenu ? "gap-0.5 p-1.5" : "gap-0.5 p-2"
                  )}
                >
                  <button
                    onClick={(e) => { e.stopPropagation(); setActiveMenu('quality'); }}
                    className="flex w-full items-center justify-between gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.09] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-[14px] font-semibold text-white">
                      <PlayerGlyph name="settings" className="h-[17px] w-[17px] text-white/70" />
                      <span>Quality</span>
                    </span>
                    <span className="flex items-center gap-1 text-[12.5px] font-medium text-white/50 truncate">
                      <span>{currentQuality === -1 ? autoResolutionText : `${qualities.find(q => q.index === currentQuality)?.height}p`}</span>
                      <ChevronRight size={14} className="text-white/35 shrink-0" />
                    </span>
                  </button>

                  <button
                    onClick={(e) => { e.stopPropagation(); setActiveMenu('speed'); }}
                    className="flex w-full items-center justify-between gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.09] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-[14px] font-semibold text-white">
                      <Gauge size={17} strokeWidth={2.2} className="text-white/70" />
                      <span>Speed</span>
                    </span>
                    <span className="flex items-center gap-1 text-[12.5px] font-medium tabular-nums text-white/50">
                      <span>{speed === 1 ? 'Normal' : `${speed}x`}</span>
                      <ChevronRight size={14} className="text-white/35 shrink-0" />
                    </span>
                  </button>

                  <button
                    onClick={(e) => { e.stopPropagation(); setActiveMenu('gestures'); }}
                    className="flex w-full items-center justify-between gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.09] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-[14px] font-semibold text-white">
                      <MousePointerClick size={17} strokeWidth={2.2} className="text-white/70" />
                      <span>Gestures</span>
                    </span>
                    <span className="flex items-center gap-1 text-[12.5px] font-medium capitalize text-white/50">
                      <span>{doubleTapMode}</span>
                      <ChevronRight size={14} className="text-white/35 shrink-0" />
                    </span>
                  </button>

                  {castAvailable && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleCast(); setActiveMenu('none'); }}
                      className="lg:hidden flex w-full items-center justify-between gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.09] cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 text-[14px] font-semibold text-white">
                        <Cast size={17} strokeWidth={2.2} className="text-white/70" />
                        <span>Cast</span>
                      </span>
                    </button>
                  )}

                  <div className="lg:hidden mt-1 pt-1 flex flex-col gap-0.5 bg-white/[0.03] rounded-[18px] p-1">
                    <button
                      onClick={(e) => { e.stopPropagation(); setActiveMenu('vGesture'); }}
                      className="flex w-full items-center justify-between gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 text-[13.5px] font-semibold text-white/90">
                        <MoveVertical size={16} strokeWidth={2.2} className="text-white/60" />
                        <span>V-Swipe</span>
                      </span>
                      <span className="text-[12px] font-medium capitalize text-white/48">
                        {verticalGesture === 'vol_bright' ? 'Vol / Bri' : verticalGesture}
                      </span>
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); setActiveMenu('hGesture'); }}
                      className="flex w-full items-center justify-between gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 text-[13.5px] font-semibold text-white/90">
                        <MoveHorizontal size={16} strokeWidth={2.2} className="text-white/60" />
                        <span>H-Swipe</span>
                      </span>
                      <span className="text-[12px] font-medium capitalize text-white/48">
                        {horizontalGesture === 'nav' ? 'Next / Prev' : horizontalGesture}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {activeMenu === 'vGesture' && (
                <div
                  data-player-menu="true"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  style={{ maxHeight: `${menuMaxHeight}px` }}
                  className="absolute bottom-12 right-0 z-[75] flex w-[212px] max-w-[calc(100vw-24px)] flex-col gap-1 overflow-y-auto overscroll-contain rounded-[24px] bg-[#121216]/[0.94] p-2 font-sans shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150"
                >
                  <button
                    onClick={(e) => { e.stopPropagation(); setActiveMenu('main'); }}
                    className="flex items-center gap-1.5 rounded-[14px] px-2.5 py-2 text-[13px] font-semibold text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white cursor-pointer"
                  >
                    <ChevronLeft size={16} strokeWidth={2.5} />
                    <span>V-Swipe</span>
                  </button>
                  {['vol_bright', 'fullscreen', 'none'].map((m) => (
                    <button
                      key={m}
                      onClick={(e) => { e.stopPropagation(); updateLocalPrefs({ verticalGesture: m }); setActiveMenu('main'); }}
                      className={cn(
                        "flex items-center justify-between rounded-[16px] px-3 py-2 text-left text-[13.5px] font-semibold capitalize transition-colors cursor-pointer",
                        verticalGesture === m
                          ? "bg-white text-[#09090b]"
                          : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                      )}
                    >
                      <span>{m === 'vol_bright' ? 'Volume & Brightness' : m}</span>
                      {verticalGesture === m && <Check size={15} strokeWidth={2.8} />}
                    </button>
                  ))}
                </div>
              )}

              {activeMenu === 'hGesture' && (
                <div
                  data-player-menu="true"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  style={{ maxHeight: `${menuMaxHeight}px` }}
                  className="absolute bottom-12 right-0 z-[75] flex w-[212px] max-w-[calc(100vw-24px)] flex-col gap-1 overflow-y-auto overscroll-contain rounded-[24px] bg-[#121216]/[0.94] p-2 font-sans shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150"
                >
                  <button
                    onClick={(e) => { e.stopPropagation(); setActiveMenu('main'); }}
                    className="flex items-center gap-1.5 rounded-[14px] px-2.5 py-2 text-[13px] font-semibold text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white cursor-pointer"
                  >
                    <ChevronLeft size={16} strokeWidth={2.5} />
                    <span>H-Swipe</span>
                  </button>
                  {['seek', 'nav', 'volume', 'none'].map((m) => (
                    <button
                      key={m}
                      onClick={(e) => { e.stopPropagation(); updateLocalPrefs({ horizontalGesture: m }); setActiveMenu('main'); }}
                      className={cn(
                        "flex items-center justify-between rounded-[16px] px-3 py-2 text-left text-[13.5px] font-semibold capitalize transition-colors cursor-pointer",
                        horizontalGesture === m
                          ? "bg-white text-[#09090b]"
                          : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                      )}
                    >
                      <span>{m === 'nav' ? 'Next / Prev' : m}</span>
                      {horizontalGesture === m && <Check size={15} strokeWidth={2.8} />}
                    </button>
                  ))}
                </div>
              )}

              {activeMenu === 'quality' && (
                <div
                  data-player-menu="true"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  style={{ maxHeight: `${menuMaxHeight}px` }}
                  className="absolute bottom-12 right-0 z-[75] flex w-[188px] max-w-[calc(100vw-24px)] flex-col gap-1 overflow-y-auto overscroll-contain rounded-[24px] bg-[#121216]/[0.94] p-2 font-sans shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150"
                >
                  <button
                    onClick={(e) => { e.stopPropagation(); setActiveMenu('main'); }}
                    className="flex items-center gap-1.5 rounded-[14px] px-2.5 py-2 text-[13px] font-semibold text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white cursor-pointer"
                  >
                    <ChevronLeft size={16} strokeWidth={2.5} />
                    <span>Quality</span>
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); changeQuality(-1); }}
                    className={cn(
                      "flex items-center justify-between rounded-[16px] px-3 py-2 text-left text-[13.5px] font-semibold transition-colors cursor-pointer",
                      currentQuality === -1
                        ? "bg-white text-[#09090b]"
                        : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                    )}
                  >
                    <span>Auto</span>
                    {currentQuality === -1 && <Check size={15} strokeWidth={2.8} />}
                  </button>
                  {qualities.map((q) => (
                    <button
                      key={q.index}
                      onClick={(e) => { e.stopPropagation(); changeQuality(q.index); }}
                      className={cn(
                        "flex items-center justify-between rounded-[16px] px-3 py-2 text-left text-[13.5px] font-semibold tabular-nums transition-colors cursor-pointer",
                        currentQuality === q.index
                          ? "bg-white text-[#09090b]"
                          : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                      )}
                    >
                      <span>{q.height}p</span>
                      {currentQuality === q.index && <Check size={15} strokeWidth={2.8} />}
                    </button>
                  ))}
                </div>
              )}

              {activeMenu === 'speed' && (
                <div
                  data-player-menu="true"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  style={{ maxHeight: `${menuMaxHeight}px` }}
                  className="absolute bottom-12 right-0 z-[75] flex w-[180px] max-w-[calc(100vw-24px)] flex-col gap-1 overflow-y-auto overscroll-contain rounded-[24px] bg-[#121216]/[0.94] p-2 font-sans shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150"
                >
                  <button
                    onClick={(e) => { e.stopPropagation(); setActiveMenu('main'); }}
                    className="flex items-center gap-1.5 rounded-[14px] px-2.5 py-2 text-[13px] font-semibold text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white cursor-pointer"
                  >
                    <ChevronLeft size={16} strokeWidth={2.5} />
                    <span>Speed</span>
                  </button>
                  {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                    <button
                      key={r}
                      onClick={(e) => { e.stopPropagation(); changeSpeed(r); }}
                      className={cn(
                        "flex items-center justify-between rounded-[16px] px-3 py-2 text-left text-[13.5px] font-semibold tabular-nums transition-colors cursor-pointer",
                        speed === r
                          ? "bg-white text-[#09090b]"
                          : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                      )}
                    >
                      <span>{r === 1 ? 'Normal (1x)' : `${r}x`}</span>
                      {speed === r && <Check size={15} strokeWidth={2.8} />}
                    </button>
                  ))}
                </div>
              )}

              {activeMenu === 'gestures' && (
                <div
                  data-player-menu="true"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  style={{ maxHeight: `${menuMaxHeight}px` }}
                  className="absolute bottom-12 right-0 z-[75] flex w-[204px] max-w-[calc(100vw-24px)] flex-col gap-1 overflow-y-auto overscroll-contain rounded-[24px] bg-[#121216]/[0.94] p-2 font-sans shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150"
                >
                  <button
                    onClick={(e) => { e.stopPropagation(); setActiveMenu('main'); }}
                    className="flex items-center gap-1.5 rounded-[14px] px-2.5 py-2 text-[13px] font-semibold text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white cursor-pointer"
                  >
                    <ChevronLeft size={16} strokeWidth={2.5} />
                    <span>Double-Tap</span>
                  </button>
                  {['seek', 'playpause', 'fullscreen'].map((m) => (
                    <button
                      key={m}
                      onClick={(e) => { e.stopPropagation(); updateLocalPrefs({ doubleTapMode: m }); setActiveMenu('none'); }}
                      className={cn(
                        "flex items-center justify-between rounded-[16px] px-3 py-2 text-left text-[13.5px] font-semibold capitalize transition-colors cursor-pointer",
                        doubleTapMode === m
                          ? "bg-white text-[#09090b]"
                          : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                      )}
                    >
                      <span>{m === 'playpause' ? 'Play / Pause' : m}</span>
                      {doubleTapMode === m && <Check size={15} strokeWidth={2.8} />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {audioTracks.length > 1 && (
              <div className="relative">
                <button
                  onClick={(e) => { e.stopPropagation(); setActiveMenu(activeMenu === 'audio' ? 'none' : 'audio'); }}
                  className={cn(
                    "flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center transition-all hover:scale-105 active:scale-90 cursor-pointer",
                    activeMenu === 'audio' ? "text-white" : "text-white/55 hover:text-white"
                  )}
                  title="Audio Track"
                >
                  <PlayerGlyph name="audio" className="h-[21px] w-[21px] sm:h-[23px] sm:w-[23px]" />
                </button>
                {activeMenu === 'audio' && (
                  <div
                    data-player-menu="true"
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                    style={{ maxHeight: `${menuMaxHeight}px` }}
                    className="absolute bottom-12 right-0 z-[75] flex w-[212px] max-w-[calc(100vw-24px)] flex-col gap-1 overflow-y-auto overscroll-contain rounded-[24px] bg-[#121216]/[0.94] p-2 font-sans shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150"
                  >
                    <div className="px-2.5 pb-1 pt-1.5 text-[12px] font-semibold text-white/48">
                      Audio Track
                    </div>
                    {audioTracks.map((t, i) => (
                      <button
                        key={i}
                        onClick={(e) => { e.stopPropagation(); changeAudio(i); }}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-[16px] px-3 py-2 text-left text-[13.5px] font-semibold truncate transition-colors cursor-pointer",
                          currentAudio === i
                            ? "bg-white text-[#09090b]"
                            : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                        )}
                      >
                        <span className="truncate">{t.name || `Audio ${i + 1}`}</span>
                        {currentAudio === i && <Check size={15} strokeWidth={2.8} className="shrink-0" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {trackSubtitles.length > 0 && (
              <div className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenu(
                      activeMenu === 'subs' || activeMenu === 'subSettings' ? 'none' : 'subs'
                    );
                  }}
                  className={cn(
                    "flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center transition-all hover:scale-105 active:scale-90 cursor-pointer",
                    (activeMenu === 'subs' || activeMenu === 'subSettings' || currentSubtitle !== -1)
                      ? "text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.45)]"
                      : "text-white/40 hover:text-white"
                  )}
                  title="Subtitles"
                >
                  <PlayerGlyph name="cc" className="h-[22px] w-[22px] sm:h-[24px] sm:w-[24px]" />
                </button>
                {activeMenu === 'subs' && (
                  <div
                    data-player-menu="true"
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                    style={{ maxHeight: `${menuMaxHeight}px`, maxWidth: `${menuMaxWidth}px` }}
                    className={cn(
                      "absolute bottom-12 right-0 z-[95] flex w-[236px] sm:w-[256px] flex-col overflow-hidden overscroll-contain rounded-[24px] bg-[#121216]/[0.95] font-sans shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150",
                      isCompactMenu ? "p-2" : "p-2.5"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 shrink-0">
                      <button
                        onClick={(e) => { e.stopPropagation(); setActiveMenu('subSettings'); }}
                        className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-white/[0.15] cursor-pointer"
                      >
                        <PlayerGlyph name="settings" className="h-[14px] w-[14px]" />
                        <span>Customize</span>
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); changeSubtitle(-1); }}
                        className={cn(
                          "rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer",
                          currentSubtitle === -1
                            ? "bg-white text-[#09090b]"
                            : "bg-white/[0.06] text-white/65 hover:bg-white/[0.14] hover:text-white"
                        )}
                      >
                        Off
                      </button>
                    </div>

                    <div className="flex flex-1 flex-col gap-1 overflow-y-auto custom-scrollbar pr-0.5">
                      {trackSubtitles.map((t, i) => (
                        <button
                          key={i}
                          onClick={(e) => { e.stopPropagation(); changeSubtitle(i); }}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-[16px] px-3 py-2 text-left text-[13px] font-semibold transition-colors truncate cursor-pointer",
                            currentSubtitle === i
                              ? "bg-white text-[#09090b]"
                              : "bg-white/[0.04] text-white/80 hover:bg-white/[0.1] hover:text-white"
                          )}
                          title={t.label || t.name || t.lang}
                        >
                          <span className="truncate">{t.label || t.name || t.lang}</span>
                          {currentSubtitle === i && <Check size={14} strokeWidth={2.8} className="shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeMenu === 'subSettings' && (
                  <div
                    data-player-menu="true"
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                    style={{ maxHeight: `${menuMaxHeight}px`, maxWidth: `${menuMaxWidth}px` }}
                    className={cn(
                      "absolute bottom-12 right-0 z-[75] flex w-[288px] sm:w-[316px] flex-col overflow-y-auto overscroll-contain custom-scrollbar rounded-[26px] bg-[#121216]/[0.95] font-sans shadow-[0_24px_64px_rgba(0,0,0,0.86)] backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2 duration-150",
                      isCompactMenu ? "gap-2 p-2.5" : "gap-3 p-3.5"
                    )}
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2 shrink-0">
                      <button
                        onClick={(e) => { e.stopPropagation(); setActiveMenu('subs'); }}
                        className="inline-flex items-center gap-1.5 rounded-full py-1 pr-2 text-[14px] font-semibold text-white/85 transition-colors hover:text-white cursor-pointer"
                      >
                        <ChevronLeft size={17} strokeWidth={2.5} />
                        <span>Captions</span>
                      </button>
                      <span className="text-[11.5px] font-semibold tabular-nums text-white/48">
                        {effectiveAudioTrack.toUpperCase()} · {subOffset === 0 ? 'Synced' : `${subOffset > 0 ? '+' : ''}${subOffset.toFixed(2)}s`}
                      </span>
                    </div>

                    {/* Subtitle Timing / Sync */}
                    <div className="space-y-2.5 rounded-[20px] bg-white/[0.05] p-3">
                      <div className="flex items-center justify-between text-[12.5px] font-semibold">
                        <span className="flex items-center gap-1.5 text-white/80">
                          <Clock size={14} strokeWidth={2.2} className="text-white/55" />
                          <span>Sync offset</span>
                        </span>
                        <span
                          className={cn(
                            "tabular-nums text-[12px]",
                            subOffset === 0 ? "text-white/45" : "text-[#f3e6cc]"
                          )}
                        >
                          {subOffset > 0 ? `+${subOffset.toFixed(2)}s` : subOffset < 0 ? `${subOffset.toFixed(2)}s` : '0.00s'}
                        </span>
                      </div>

                      <div className="grid grid-cols-5 gap-1">
                        {[-1.0, -0.25, 0, 0.25, 1.0].map((step) => {
                          const isReset = step === 0;
                          const label = isReset ? '0s' : `${step > 0 ? '+' : ''}${step}`;
                          return (
                            <button
                              key={step}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateSubOffset(isReset ? 0 : (prev) => prev + step);
                              }}
                              className={cn(
                                "rounded-full py-1.5 text-[11.5px] font-semibold tabular-nums transition-colors cursor-pointer",
                                isReset && subOffset === 0
                                  ? "bg-white text-[#09090b]"
                                  : "bg-white/[0.07] text-white/78 hover:bg-white/[0.15] hover:text-white"
                              )}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>

                      <input
                        type="range"
                        min="-10"
                        max="10"
                        step="0.1"
                        value={subOffset}
                        onChange={(e) => {
                          e.stopPropagation();
                          updateSubOffset(parseFloat(e.target.value), false);
                        }}
                        className="w-full h-1.5 accent-white bg-white/[0.14] rounded-full cursor-pointer"
                        onClick={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onTouchMove={(e) => e.stopPropagation()}
                      />
                    </div>

                    {/* Text Color */}
                    <div className="space-y-2">
                      <span className="text-[12px] font-semibold text-white/50">Color</span>
                      <div className="flex items-center gap-2 flex-wrap">
                        {Object.keys(SUB_COLORS).map((c) => {
                          const isSelected = subStyle.color === c;
                          return (
                            <button
                              key={c}
                              onClick={(e) => { e.stopPropagation(); updateLocalPrefs({ subStyle: { color: c } }); }}
                              title={c}
                              className={cn(
                                "flex h-7 w-7 items-center justify-center rounded-full transition-transform active:scale-90 shrink-0 cursor-pointer",
                                isSelected ? "scale-110 shadow-[0_0_0_2px_rgba(255,255,255,0.9)]" : "opacity-65 hover:opacity-100"
                              )}
                              style={{ background: SUB_COLORS[c as keyof typeof SUB_COLORS] }}
                            >
                              {isSelected && (
                                <Check
                                  size={13}
                                  strokeWidth={3}
                                  className={c === 'White' || c === 'Yellow' || c === 'Cyan' || c === 'Green' ? 'text-black' : 'text-white'}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Size */}
                    <div className="space-y-1.5">
                      <span className="text-[12px] font-semibold text-white/50">Size</span>
                      <div className="flex gap-1 rounded-[16px] bg-white/[0.05] p-1">
                        {Object.keys(SUB_SIZES).map((s) => (
                          <button
                            key={s}
                            onClick={(e) => { e.stopPropagation(); updateLocalPrefs({ subStyle: { size: s } }); }}
                            className={cn(
                              "flex-1 rounded-[12px] py-1.5 text-[12px] font-semibold transition-colors cursor-pointer",
                              subStyle.size === s
                                ? "bg-white text-[#09090b]"
                                : "text-white/60 hover:text-white"
                            )}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Background Style */}
                    <div className="space-y-1.5">
                      <span className="text-[12px] font-semibold text-white/50">Background</span>
                      <div className="flex gap-1 rounded-[16px] bg-white/[0.05] p-1 overflow-x-auto scrollbar-hide">
                        {Object.keys(SUB_BACKGROUNDS).map((b) => (
                          <button
                            key={b}
                            onClick={(e) => { e.stopPropagation(); updateLocalPrefs({ subStyle: { bg: b } }); }}
                            className={cn(
                              "rounded-[12px] px-2.5 py-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                              subStyle.bg === b
                                ? "bg-white text-[#09090b]"
                                : "text-white/60 hover:text-white"
                            )}
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Opacity */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] font-semibold">
                        <span className="text-white/50">Opacity</span>
                        <span className="tabular-nums text-white/80">{subStyle.opacity ?? 75}%</span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="100"
                        value={subStyle.opacity ?? 75}
                        onChange={(e) => { e.stopPropagation(); updateLocalPrefs({ subStyle: { opacity: parseInt(e.target.value) } }); }}
                        className="w-full h-1.5 accent-white bg-white/[0.14] rounded-full cursor-pointer"
                        onClick={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onTouchMove={(e) => e.stopPropagation()}
                      />
                    </div>

                    {/* Position */}
                    <div className="space-y-1.5">
                      <span className="text-[12px] font-semibold text-white/50">Position</span>
                      <div className="flex gap-1 rounded-[16px] bg-white/[0.05] p-1">
                        {Object.keys(SUB_LIFTS).map((l) => (
                          <button
                            key={l}
                            onClick={(e) => { e.stopPropagation(); updateLocalPrefs({ subStyle: { lift: l } }); }}
                            className={cn(
                              "flex-1 rounded-[12px] py-1.5 text-[12px] font-semibold transition-colors cursor-pointer",
                              subStyle.lift === l
                                ? "bg-white text-[#09090b]"
                                : "text-white/60 hover:text-white"
                            )}
                          >
                            {l}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Font */}
                    <div className="space-y-1.5">
                      <span className="text-[12px] font-semibold text-white/50">Font</span>
                      <div className="flex gap-1 rounded-[16px] bg-white/[0.05] p-1 overflow-x-auto scrollbar-hide">
                        {Object.keys(SUB_FONTS).map((f) => (
                          <button
                            key={f}
                            onClick={(e) => { e.stopPropagation(); updateLocalPrefs({ subStyle: { font: f } }); }}
                            className={cn(
                              "rounded-[12px] px-2.5 py-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                              subStyle.font === f
                                ? "bg-white text-[#09090b]"
                                : "text-white/60 hover:text-white"
                            )}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              onClick={(e) => { e.stopPropagation(); togglePiP(); }}
              className={cn(
                "flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center transition-all hover:scale-105 active:scale-90 cursor-pointer",
                isPiPActive ? "text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.45)]" : "text-white/55 hover:text-white"
              )}
              title={isPiPActive ? "Exit Picture-in-Picture" : "Picture-in-Picture"}
            >
              <PlayerGlyph name="pip" className="h-[22px] w-[22px] sm:h-[24px] sm:w-[24px]" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center text-white/80 transition-all hover:text-white hover:scale-105 active:scale-90 cursor-pointer"
              title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            >
              <PlayerGlyph name={isFullscreen ? 'min' : 'max'} className="h-[22px] w-[22px] sm:h-[24px] sm:w-[24px]" />
            </button>
          </div>
        </div>
      </div>
      {!useIframe && showSkipIntro && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            executeSkipIntro();
          }}
          onMouseMove={(e) => e.stopPropagation()}
          onMouseEnter={(e) => e.stopPropagation()}
          onMouseOver={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            bottom: showControls ? (isMobile ? '58px' : '66px') : (isMobile ? '12px' : '14px'),
            transition: 'bottom 0.28s cubic-bezier(0.32, 0.72, 0, 1), transform 0.2s ease',
          }}
          className="absolute left-4 sm:left-6 z-[80] flex items-center gap-2 rounded-full bg-[#121216]/[0.88] px-4 sm:px-5 py-2.5 font-sans text-[13.5px] sm:text-[14px] font-semibold leading-none text-white shadow-[0_14px_38px_rgba(0,0,0,0.55)] backdrop-blur-2xl transition-colors hover:bg-white hover:text-[#09090b] active:scale-95 animate-in fade-in slide-in-from-left-3 duration-200 cursor-pointer pointer-events-auto"
        >
          <FastForward size={16} strokeWidth={2.4} className="text-[#f3e6cc] shrink-0" />
          <span>Skip Intro</span>
        </button>
      )}
      {!useIframe && showSkipOutro && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            executeSkipOutro();
          }}
          onMouseMove={(e) => e.stopPropagation()}
          onMouseEnter={(e) => e.stopPropagation()}
          onMouseOver={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            bottom: showControls ? (isMobile ? '58px' : '66px') : (isMobile ? '12px' : '14px'),
            transition: 'bottom 0.28s cubic-bezier(0.32, 0.72, 0, 1), transform 0.2s ease',
          }}
          className="absolute right-4 sm:right-6 z-[80] flex items-center gap-2 rounded-full bg-[#121216]/[0.88] px-4 sm:px-5 py-2.5 font-sans text-[13.5px] sm:text-[14px] font-semibold leading-none text-white shadow-[0_14px_38px_rgba(0,0,0,0.55)] backdrop-blur-2xl transition-colors hover:bg-white hover:text-[#09090b] active:scale-95 animate-in fade-in slide-in-from-right-3 duration-200 cursor-pointer pointer-events-auto"
        >
          <span>Skip Outro</span>
          <SkipForward size={16} strokeWidth={2.4} className="text-violet-300 shrink-0" />
        </button>
      )}
      {/* In-Player Skipped Intro Toast (LEFT) */}
      <AnimatePresence>
        {skippedHudToast === 'intro' && (
          <motion.div
            initial={{ opacity: 0, x: -20, scale: 0.94 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -16, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            style={{
              bottom: showControls ? (isMobile ? '76px' : '86px') : (isMobile ? '22px' : '26px'),
            }}
            className="absolute left-4 sm:left-6 z-[85] pointer-events-none flex items-center gap-2 rounded-full bg-[#121216]/[0.9] px-4 py-2 font-sans text-[13px] font-semibold leading-none text-[#f3e6cc] shadow-[0_14px_38px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
          >
            <Check size={15} strokeWidth={2.8} className="shrink-0" />
            <span>Skipped Intro</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* In-Player Skipped Outro Toast (RIGHT) */}
      <AnimatePresence>
        {skippedHudToast === 'outro' && (
          <motion.div
            initial={{ opacity: 0, x: 20, scale: 0.94 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 16, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            style={{
              bottom: showControls ? (isMobile ? '76px' : '86px') : (isMobile ? '22px' : '26px'),
            }}
            className="absolute right-4 sm:right-6 z-[85] pointer-events-none flex items-center gap-2 rounded-full bg-[#121216]/[0.9] px-4 py-2 font-sans text-[13px] font-semibold leading-none text-violet-300 shadow-[0_14px_38px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
          >
            <span>Skipped Outro</span>
            <Check size={15} strokeWidth={2.8} className="shrink-0" />
          </motion.div>
        )}
      </AnimatePresence>

      {!isPlaying && duration > 0 && Math.abs(currentTime - duration) < 1 && canGoNext && onNext && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onNext(); }}
          onMouseMove={(e) => e.stopPropagation()}
          onMouseEnter={(e) => e.stopPropagation()}
          onMouseOver={(e) => e.stopPropagation()}
          style={{
            bottom: showControls ? (isMobile ? '80px' : '88px') : (isMobile ? '20px' : '28px'),
            transition: 'bottom 0.3s ease-in-out, transform 0.3s ease-in-out',
          }}
          className="absolute right-6 bg-zinc-900/90 hover:bg-zinc-800 text-white py-3 px-5 rounded-full font-black text-xs uppercase tracking-widest hover:scale-105 flex items-center gap-2 shadow-[0_8px_30px_rgba(0,0,0,0.6)] border border-white/20 z-50 animate-bounce atrax-bubbly-btn atrax-squish-tap cursor-pointer pointer-events-auto"
        >
          Next Episode <ChevronRight size={14} />
        </button>
      )}
      <style jsx>{` @keyframes slide-fast { from { transform: translateX(-100%); } to { transform: translateX(100%); } } .animate-slide-fast { animation: slide-fast 1.5s infinite linear; } .animate-marquee-slow { animation: marquee 10s linear infinite; } @keyframes marquee { 0% { transform: translateX(100%); } 100% { transform: translateX(-100%); } } `}</style>
    </div>
  );
});
OmniPlayer.displayName = "OmniPlayer";
export { OmniPlayer };
export const AnimePlayer = OmniPlayer;
export default OmniPlayer;