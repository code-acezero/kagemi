"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import KagemiIcon, { KagemiIconName } from '@/components/UIx/KagemiIcons';
import Link from 'next/link';
import { SHORTS_FILTER_AI_KEY } from '@/lib/shorts/aiFilter';
import { motion, AnimatePresence } from 'framer-motion';
import { useSettings } from '@/hooks/useSettings';
import { useAuth } from '@/context/AuthContext';
import { useTravellerProfile, saveTravellerProfile } from '@/hooks/useTravellerProfile';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { MASCOT_ROSTER, STYLE_OPTIONS, DEFAULT_CONFIG, MascotConfig } from '@/components/Mascot/MascotPerch';
import PageMascot, { PetFinish } from '@/components/Mascot/PageMascot';
import { refreshVoiceCache, getVoiceSettings, dispatchTelepathy, getCharacterLine, triggerTelepathy, playVoiceSample, saveAccountVoice, CHARACTER_META, CHARACTER_SCRIPTS } from '@/lib/voice';
import AvatarSelectorModal, { getRandomAvatar } from '@/components/User/AvatarSelectorModal';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { playTapSound, playGummyTap, playSquishyJelly } from '@/lib/audioManager';
import { pullFromAniList, twoWaySync } from '@/lib/anilistSync';
import { PuffedAnilist, PuffedRefresh, PuffedBookmark, PuffedPlay, PuffedCheck } from '@/components/Watchlist/PuffedIcons';
import { COLOR_PALETTES, applyColorPalette } from '@/lib/theme';
import OmniPlayer from '@/components/Player/OmniPlayer';
import {
  DEFAULT_UNIFIED_PLAYER_PREFS,
  SUB_BG_OPTIONS,
  SUB_COLOR_MAP,
  SUB_FONT_OPTIONS,
  SUB_LIFT_OPTIONS,
  SUB_SIZE_OPTIONS,
  readPlayerPrefs,
  subscribePlayerPrefs,
  writePlayerPrefs,
  type SubColorKey,
  type UnifiedPlayerPrefs,
} from '@/lib/playerPrefs';

interface FrostedSelectOption {
  value: string;
  label: string;
  hint?: string;
}

function FrostedSelect({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: string;
  options: FrostedSelectOption[];
  onChange: (next: string) => void;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const selected = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "w-full h-11 px-4 rounded-full bg-white/[0.065] hover:bg-white/[0.11] text-white flex items-center justify-between gap-2 transition-colors cursor-pointer outline-none",
          open && "bg-white/[0.12]"
        )}
      >
        <span className="text-[13.5px] font-semibold leading-none whitespace-nowrap truncate settings-display">
          {selected?.label}
        </span>
        <span
          className={cn(
            "text-white/55 shrink-0 transition-transform duration-200 inline-flex items-center justify-center",
            open && "rotate-180 text-white"
          )}
        >
          <KagemiIcon name="chevron-down" size={16} />
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
            className="absolute left-0 right-0 top-full mt-2 z-[90] rounded-[22px] bg-[#141418]/[0.96] backdrop-blur-2xl shadow-[0_20px_54px_rgba(0,0,0,0.72)] p-1.5 flex flex-col gap-0.5 max-h-[260px] overflow-y-auto custom-scrollbar"
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full px-3.5 py-2.5 rounded-[16px] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer",
                    active
                      ? "bg-white text-[#09090b]"
                      : "text-white/85 hover:bg-white/[0.08] hover:text-white"
                  )}
                >
                  <div className="min-w-0 flex flex-col">
                    <span className="text-[13.5px] font-semibold leading-tight whitespace-nowrap truncate settings-display">
                      {opt.label}
                    </span>
                    {opt.hint && (
                      <span className={cn("text-[11px] font-medium leading-tight mt-0.5", active ? "text-zinc-600" : "text-white/45")}>
                        {opt.hint}
                      </span>
                    )}
                  </div>
                  {active && (
                    <span className="shrink-0 inline-flex items-center justify-center">
                      <KagemiIcon name="check" size={15} active cutoutColor="#ffffff" />
                    </span>
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CaptionCustomizationPanel({
  onSyncSettings,
}: {
  onSyncSettings: (prefs: UnifiedPlayerPrefs) => void;
}) {
  const [prefs, setPrefs] = useState<UnifiedPlayerPrefs>(DEFAULT_UNIFIED_PLAYER_PREFS);

  useEffect(() => {
    setPrefs(readPlayerPrefs());
    return subscribePlayerPrefs((next) => setPrefs(next));
  }, []);

  const updateSub = (patch: Partial<UnifiedPlayerPrefs['subStyle']>) => {
    const next = writePlayerPrefs({ subStyle: patch });
    setPrefs(next);
    onSyncSettings(next);
  };

  const { subStyle } = prefs;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Text Size */}
        <div className="space-y-2.5">
          <label className="text-[12px] font-semibold text-white/60 pl-1 block settings-display">
            Text Size
          </label>
          <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.055]">
            {SUB_SIZE_OPTIONS.map((sz) => {
              const active = subStyle.size === sz;
              const short = sz === 'Small' ? 'S' : sz === 'Medium' ? 'M' : sz === 'Large' ? 'L' : 'XL';
              return (
                <button
                  key={sz}
                  type="button"
                  title={sz}
                  onClick={() => updateSub({ size: sz })}
                  className={cn(
                    "flex-1 h-9 rounded-full text-[12.5px] font-semibold transition-all cursor-pointer settings-display",
                    active
                      ? "bg-white text-[#09090b] shadow-sm"
                      : "text-white/65 hover:text-white hover:bg-white/[0.08]"
                  )}
                >
                  {short}
                </button>
              );
            })}
          </div>
        </div>

        {/* Position */}
        <div className="space-y-2.5">
          <label className="text-[12px] font-semibold text-white/60 pl-1 block settings-display">
            Position
          </label>
          <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.055]">
            {SUB_LIFT_OPTIONS.map((pos) => {
              const active = subStyle.lift === pos;
              return (
                <button
                  key={pos}
                  type="button"
                  onClick={() => updateSub({ lift: pos })}
                  className={cn(
                    "flex-1 h-9 rounded-full text-[12px] font-semibold transition-all cursor-pointer settings-display",
                    active
                      ? "bg-white text-[#09090b] shadow-sm"
                      : "text-white/65 hover:text-white hover:bg-white/[0.08]"
                  )}
                >
                  {pos}
                </button>
              );
            })}
          </div>
        </div>

        {/* Background Style */}
        <div className="space-y-2.5">
          <label className="text-[12px] font-semibold text-white/60 pl-1 block settings-display">
            Background
          </label>
          <FrostedSelect
            ariaLabel="Subtitle background style"
            value={subStyle.bg}
            options={SUB_BG_OPTIONS.map((o) => ({ value: o.id, label: o.label, hint: o.hint }))}
            onChange={(val) => updateSub({ bg: val as UnifiedPlayerPrefs['subStyle']['bg'] })}
          />
        </div>

        {/* Subtitle Font */}
        <div className="space-y-2.5">
          <label className="text-[12px] font-semibold text-white/60 pl-1 block settings-display">
            Font
          </label>
          <FrostedSelect
            ariaLabel="Subtitle font"
            value={subStyle.font}
            options={SUB_FONT_OPTIONS.map((o) => ({ value: o.id, label: o.label, hint: o.hint }))}
            onChange={(val) => updateSub({ font: val as UnifiedPlayerPrefs['subStyle']['font'] })}
          />
        </div>
      </div>

      {/* Text Color + Opacity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
        <div className="space-y-2.5">
          <label className="text-[12px] font-semibold text-white/60 pl-1 block settings-display">
            Text Color
          </label>
          <div className="flex flex-wrap items-center gap-2.5 pl-0.5">
            {(Object.keys(SUB_COLOR_MAP) as SubColorKey[]).map((key) => {
              const hex = SUB_COLOR_MAP[key];
              const active = subStyle.color === key;
              return (
                <button
                  key={key}
                  type="button"
                  title={key}
                  onClick={() => updateSub({ color: key })}
                  className={cn(
                    "w-8 h-8 rounded-full transition-transform cursor-pointer",
                    active
                      ? "scale-110 ring-2 ring-[#f3e6cc] ring-offset-2 ring-offset-[#0e0e11]"
                      : "opacity-75 hover:opacity-100 hover:scale-105",
                    key === 'Black' && "ring-1 ring-white/25"
                  )}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[12px] font-semibold pl-1 pr-0.5 settings-display">
            <span className="text-white/60">Background Opacity</span>
            <span className="tabular-nums text-white/90">{subStyle.opacity}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={subStyle.opacity}
            onChange={(e) => updateSub({ opacity: parseInt(e.target.value, 10) })}
            className="w-full h-1.5 accent-white bg-white/[0.15] rounded-full cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}

const CALIBRATION_PRESETS = [
  {
    id: 'hls-demo',
    label: 'HLS Demo + CC',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    isM3U8: true,
    subtitles: [
      { url: '/videos/preview.vtt', lang: 'en', label: 'English (Calibration)', default: true },
    ],
    intro: { start: 5, end: 22 },
    outro: { start: 580, end: 620 },
  },
  {
    id: 'local-demo',
    label: 'Local MP4 + CC',
    url: '/videos/demo.mp4',
    isM3U8: false,
    subtitles: [
      { url: '/videos/demo.vtt', lang: 'en', label: 'English (Demo)', default: true },
    ],
    intro: { start: 2, end: 6 },
    outro: { start: 15, end: 19 },
  },
] as const;

function CalibrationStudioPreview({
  autoSkipOpEd,
  autoSkipOutro,
}: {
  autoSkipOpEd?: boolean;
  autoSkipOutro?: boolean;
}) {
  const [presetId, setPresetId] = useState<'hls-demo' | 'local-demo' | 'custom'>('hls-demo');
  const [customInput, setCustomInput] = useState('');
  const [customUrl, setCustomUrl] = useState('');

  const activePreset = CALIBRATION_PRESETS.find((p) => p.id === presetId) ?? CALIBRATION_PRESETS[0];
  const streamUrl = presetId === 'custom' && customUrl ? customUrl : activePreset.url;
  const isHls = presetId === 'custom' ? /\.m3u8(\?|$)/i.test(streamUrl) : activePreset.isM3U8;
  const activeSubs = presetId === 'custom'
    ? [{ url: '/videos/preview.vtt', lang: 'en', label: 'English (Preview)', default: true }]
    : [...activePreset.subtitles];

  const handleLoadCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customInput.trim();
    if (!trimmed) return;
    setCustomUrl(trimmed);
    setPresetId('custom');
  };

  return (
    <div className="space-y-3 max-w-2xl">
      <div className="flex flex-wrap items-center gap-2">
        {CALIBRATION_PRESETS.map((p) => {
          const active = presetId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className={cn(
                "px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer",
                active
                  ? "bg-white text-[#09090b] shadow-sm"
                  : "bg-white/[0.07] text-white/75 hover:bg-white/[0.12] hover:text-white"
              )}
            >
              {p.label}
            </button>
          );
        })}
        {presetId === 'custom' && customUrl && (
          <button
            type="button"
            onClick={() => { setCustomUrl(''); setCustomInput(''); setPresetId('hls-demo'); }}
            className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white/[0.06] text-white/60 hover:text-white cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      <form onSubmit={handleLoadCustom} className="flex items-center gap-2">
        <input
          type="url"
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          placeholder="Paste demo .m3u8 or .mp4 link to test streaming..."
          className="flex-1 h-9 px-3.5 rounded-full bg-white/[0.06] text-xs text-white placeholder:text-white/35 outline-none focus:bg-white/[0.1] transition-colors"
        />
        <button
          type="submit"
          disabled={!customInput.trim()}
          className="h-9 px-4 rounded-full bg-white text-[#09090b] text-xs font-semibold disabled:opacity-35 hover:bg-white/90 transition-all cursor-pointer shrink-0"
        >
          Load
        </button>
      </form>

      <div className="w-full aspect-video rounded-2xl overflow-hidden shadow-2xl bg-black relative">
        <OmniPlayer
          key={streamUrl}
          url={streamUrl}
          title={presetId === 'custom' ? 'Custom Stream Test' : `Omni Calibration • ${activePreset.label}`}
          isM3U8={isHls}
          subtitles={activeSubs}
          intro={presetId === 'custom' ? undefined : activePreset.intro}
          outro={presetId === 'custom' ? undefined : activePreset.outro}
          autoPlay={false}
          autoSkip={autoSkipOpEd}
          autoSkipOutro={autoSkipOutro}
        />
      </div>
    </div>
  );
}
import {
  getUsernameCooldownStatus,
  normalizeUsername,
  validateDisplayName,
  validateUsername,
  UsernameCooldownStatus,
} from '@/lib/identity';

// --- SOCIAL PROFILE LINK TYPES ---
export type SocialPlatform = 'instagram' | 'twitter' | 'discord' | 'youtube' | 'tiktok' | 'github' | 'website';

export interface SocialLink {
  platform: SocialPlatform;
  url: string;
}

const parseSocialLinks = (raw?: string | null): SocialLink[] => {
  if (!raw || typeof raw !== 'string' || !raw.trim()) return [];
  const clean = raw.trim();
  if (clean.startsWith('[') || clean.startsWith('{')) {
    try {
      const parsed = JSON.parse(clean);
      if (Array.isArray(parsed)) {
        return parsed.filter(item => item && item.url && item.url.trim().length > 0);
      }
    } catch (_) {}
  }
  let platform: SocialPlatform = 'website';
  const lower = clean.toLowerCase();
  if (lower.includes('instagram.com')) platform = 'instagram';
  else if (lower.includes('twitter.com') || lower.includes('x.com')) platform = 'twitter';
  else if (lower.includes('discord.gg') || lower.includes('discord.com')) platform = 'discord';
  else if (lower.includes('youtube.com') || lower.includes('youtu.be')) platform = 'youtube';
  else if (lower.includes('tiktok.com')) platform = 'tiktok';
  else if (lower.includes('github.com')) platform = 'github';

  return [{ platform, url: clean }];
};

// --- MENU NAVIGATION & iOS GROUPED SETTINGS SYSTEM ---
interface MenuItem {
  id: string;
  label: string;
  desc: string;
  icon: KagemiIconName;
  group: 'identity' | 'media' | 'companion' | 'system';
}

const MENU_GROUPS = [
  { id: 'identity', title: 'Account' },
  { id: 'media', title: 'Playback & Media' },
  { id: 'companion', title: 'Voice & Companion' },
  { id: 'system', title: 'System & Storage' },
];

const MENU_ITEMS: MenuItem[] = [
  {
    id: 'general',
    label: 'Account',
    desc: 'Profile identity, username, appearance & privacy',
    icon: 'fingerprint',
    group: 'identity',
  },
  {
    id: 'player',
    label: 'Player',
    desc: 'Live preview, title language & captions',
    icon: 'play',
    group: 'media',
  },
  {
    id: 'media',
    label: 'Media',
    desc: 'Anime, Donghua, Flixverse & Manga preferences',
    icon: 'layers',
    group: 'media',
  },
  {
    id: 'shorts',
    label: 'Shorts',
    desc: 'Auto-advance, audio, aspect fill & gestures',
    icon: 'smartphone',
    group: 'media',
  },
  {
    id: 'sound',
    label: 'Sound & Haptics',
    desc: 'Tactile UI audio profiles & vibrations',
    icon: 'volume',
    group: 'media',
  },
  {
    id: 'whisper',
    label: 'Voice',
    desc: 'Companion voice packs & frequency',
    icon: 'mic',
    group: 'companion',
  },
  {
    id: 'mascot',
    label: 'Pet Companion',
    desc: 'Choose your companion, finish & reactions',
    icon: 'paw',
    group: 'companion',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    desc: 'Push alerts & episode releases',
    icon: 'bell',
    group: 'system',
  },
  {
    id: 'integrations',
    label: 'AniList Sync',
    desc: 'Cloud link & two-way progress sync',
    icon: 'globe',
    group: 'system',
  },
  {
    id: 'data',
    label: 'Backup & Storage',
    desc: 'Portable XML backup, restore & cache',
    icon: 'storage',
    group: 'system',
  },
  {
    id: 'guide',
    label: 'Guide',
    desc: 'Quick reference for every option',
    icon: 'guide',
    group: 'system',
  },
];

const APP_FONTS = [
  { id: 'inter', label: 'Inter Modern', desc: 'Clean, legible UI standard', style: '"Inter", sans-serif' },
  { id: 'hunters', label: 'Hunters Blade', desc: 'Heroic, sharp edge display', style: 'var(--font-hunters, sans-serif)' },
  { id: 'badUnicorn', label: 'Bad Unicorn', desc: 'Playful anime sketch style', style: 'BadUnicorn, cursive' },
  { id: 'demoness', label: 'Demoness Gothic', desc: 'Dark occult fantasy', style: 'Demoness, serif' },
  { id: 'horrorshow', label: 'Horrorshow Void', desc: 'Aggressive shadow aesthetic', style: 'Horrorshow, display' },
  { id: 'monas', label: 'Monas Cinematic', desc: 'Futuristic wide title font', style: 'Monas, sans-serif' },
  { id: 'onePiece', label: 'Grand Line', desc: 'Adventure title typography', style: '"One Piece", display' },
];

const SOUND_PRESETS = [
  { id: 'jelly', label: 'Squishy Jelly', desc: 'Rubbery playful pop with low acoustic body' },
  { id: 'switch', label: 'Tactile Snap', desc: 'Crisp mechanical tactile feedback' },
  { id: 'taptic', label: 'Kagemi Pulse', desc: 'Subterranean resonance impulse' },
  { id: 'bubble', label: 'Liquid Drop', desc: 'Gentle organic aquatic drop' },
  { id: 'pop', label: 'Air Burst', desc: 'Bright airy bubble snap' },
  { id: 'wood', label: 'Acoustic Clack', desc: 'Warm organic hollow strike' },
];

export interface MediaPreferences {
  mangvels: {
    readingDirection: 'webtoon' | 'rtl' | 'ltr';
    pageLayout: 'single' | 'double' | 'fit-width';
    preloadChapters: number;
    readerTheme: 'oled-black' | 'dark-slate' | 'sepia' | 'paper';
    imageQuality: 'original' | 'compressed' | 'data-saver';
    volumePageTurn: boolean;
  };
  flixverse: {
    defaultCinemaServer: string;
    audioTrackLanguage: string;
    ambientTheaterMode: boolean;
    autoSkipRecap: boolean;
    surroundSound: boolean;
    aspectRatio: '16:9' | '21:9' | 'fill';
  };
  donghua: {
    audioPriority: 'mandarin' | 'english' | 'hindi';
    hanziSubtitles: boolean;
    pinyinGuide: boolean;
    introSkipOffset: number;
    serverRegion: string;
  };
}

const DEFAULT_MEDIA_PREFS: MediaPreferences = {
  mangvels: {
    readingDirection: 'webtoon',
    pageLayout: 'fit-width',
    preloadChapters: 3,
    readerTheme: 'oled-black',
    imageQuality: 'original',
    volumePageTurn: true,
  },
  flixverse: {
    defaultCinemaServer: 'auto',
    audioTrackLanguage: 'en',
    ambientTheaterMode: true,
    autoSkipRecap: true,
    surroundSound: false,
    aspectRatio: '16:9',
  },
  donghua: {
    audioPriority: 'mandarin',
    hanziSubtitles: true,
    pinyinGuide: false,
    introSkipOffset: 90,
    serverRegion: 'asia-pacific',
  },
};

const SITE_GUIDES = [
  {
    category: 'identity',
    title: 'Username',
    desc: 'Your unique operative codename displayed across leaderboards, guild chats, and public profile badges.',
    defaultValue: 'Chosen on registration',
    proTip: 'Username is unique and cannot be duplicated by other operatives in the realm.',
    badge: 'CORE'
  },
  {
    category: 'identity',
    title: 'Gender Identity',
    desc: 'Select your preferred identity (Male, Female, Rather not say, None) to configure community title address.',
    defaultValue: 'Male',
    proTip: 'Only authentic standard options are supported to maintain clean profile records.',
    badge: 'ACCOUNT'
  },
  {
    category: 'identity',
    title: 'Avatar Atelier',
    desc: 'Choose from 170+ official character avatars or upload custom portraits from the Atelier.',
    defaultValue: 'Default Shadow Crest',
    proTip: 'Equipping an Eternal or Ascendant frame grants active animated electric and ether auras.',
    badge: 'COSMETIC'
  },
  {
    category: 'identity',
    title: 'Social & Guild Connections',
    desc: 'Attach verified links to Instagram, X (Twitter), Discord, YouTube, GitHub, and personal webs.',
    defaultValue: 'None',
    proTip: 'Connected links appear on your public Adventurer Card for other operatives to follow.',
    badge: 'PROFILE'
  },
  {
    category: 'identity',
    title: 'Danger Zone & Account Eradication',
    desc: 'Permanently purge your operative account and all related bookmarks, history, and records from the database.',
    defaultValue: 'Active',
    proTip: 'Requires typing DELETE in capital letters to prevent accidental loss. Irreversible.',
    badge: 'SECURITY'
  },
  {
    category: 'playback',
    title: 'Global Anime Title Language',
    desc: 'Switches display titles for all anime across Kagemi between English (localized), Romaji (transliterated Japanese), and Japanese (original Kanji/Kana).',
    defaultValue: 'English',
    proTip: 'This global setting is exclusive to anime and dynamically updates cards, watch views, carousels, and search results.',
    badge: 'ANIME ONLY'
  },
  {
    category: 'playback',
    title: 'Omni Player Engine',
    desc: 'Next-gen streaming player supporting adaptive HLS streaming, MP4 direct video, multi-track audio, and gesture controls.',
    defaultValue: 'Active',
    proTip: 'Double tap left or right to skip 10 seconds. Swipe vertically on the right half to adjust volume.',
    badge: 'PLAYBACK'
  },
  {
    category: 'playback',
    title: 'Auto-Skip OP / ED',
    desc: 'Automatically skips anime opening and ending themes using precise frame timestamps.',
    defaultValue: 'Enabled',
    proTip: 'Can be manually triggered via the on-screen skip pill if automatic trigger is bypassed.',
    badge: 'AUTOMATION'
  },
  {
    category: 'playback',
    title: 'Auto-Play Next Episode',
    desc: 'Continuously advances to the next chapter or episode upon credit completion.',
    defaultValue: 'Enabled',
    proTip: 'Ideal for binge-watching marathons without needing to touch your controller or keyboard.',
    badge: 'AUTOMATION'
  },
  {
    category: 'playback',
    title: 'Resume Playback',
    desc: 'Preserves timestamp stamps so you can pause on mobile and resume on desktop exactly where you left off.',
    defaultValue: 'Enabled',
    proTip: 'Synced with Continue Watching row on the Home page.',
    badge: 'SYNC'
  },
  {
    category: 'playback',
    title: 'Caption Customization Studio',
    desc: 'Customize subtitle font size, color palette, outline contrast, and frosted glass background box.',
    defaultValue: 'Medium · White · Semi-Black Box',
    proTip: 'Yellow captions offer highest legibility against high-brightness action anime scenes.',
    badge: 'SUBTITLES'
  },
  {
    category: 'sound',
    title: 'Sound & Haptics Engine',
    desc: 'Synthesized low-latency Web Audio sound effects for taps, clicks, switches, and sliders.',
    defaultValue: 'Squishy Jelly · 35% Volume',
    proTip: 'Test permissions using the Grant Sound Permission button if browser autoplay muted audio.',
    badge: 'AUDIO'
  },
  {
    category: 'telepathy',
    title: 'Telepathy Voice System',
    desc: 'Hear whispered anime voice greetings and status announcements from your chosen companion character.',
    defaultValue: 'Enabled · Hana',
    proTip: 'Click the Preview button on any card in the Companion Roster to hear their greeting line.',
    badge: 'VOICE'
  },
  {
    category: 'mascot',
    title: 'Pet Mascot Perch',
    desc: 'An animated interactive pet that perches atop the Whisper Island navigation bar.',
    defaultValue: 'Enabled · Cid Kagenou',
    proTip: 'Click the pet anytime on the search island to boop them and hear their reactions.',
    badge: 'MASCOT'
  },
  {
    category: 'mangvels',
    title: 'Reading Direction & Mode',
    desc: 'Toggle between Vertical Webtoon (continuous scroll for Manhwa/Webtoons) and RTL (Right-to-Left traditional Manga).',
    defaultValue: 'Vertical Webtoon',
    proTip: 'Use RTL mode for traditional Japanese tankobon manga to read in authentic orientation.',
    badge: 'MANGA'
  },
  {
    category: 'mangvels',
    title: 'Chapter Preloading',
    desc: 'Caches the next 1 to 5 chapters in browser memory so pages load instantly as you scroll.',
    defaultValue: '3 Chapters',
    proTip: 'Reduces wait times on slower mobile internet connections.',
    badge: 'PERFORMANCE'
  },
  {
    category: 'mangvels',
    title: 'OLED Reader Theme',
    desc: 'Renders the reading stage in pure pitch black (#000000) to maximize battery savings and contrast on OLED displays.',
    defaultValue: 'OLED Pitch Black',
    proTip: 'Warm Sepia is also available for night reading without eye fatigue.',
    badge: 'THEME'
  },
  {
    category: 'flixverse',
    title: 'Cinema Stream Routing',
    desc: 'Dedicated high-bandwidth stream server routes optimized for full-length movies and western series.',
    defaultValue: 'Multi-CDN Auto',
    proTip: 'Switch to VIP Stream Direct if you experience peak evening buffering.',
    badge: 'CINEMA'
  },
  {
    category: 'flixverse',
    title: 'Ambient Theater Mode',
    desc: 'Projects a soft dynamic glow outside the video container matching scene lighting.',
    defaultValue: 'Enabled',
    proTip: 'Best experienced in a darkened room on wide desktop displays.',
    badge: 'CINEMA'
  },
  {
    category: 'donghua',
    title: 'Mandarin Voice Priority',
    desc: 'Ensures original Chinese Mandarin audio is selected first, with fallback to English or Hindi dubs.',
    defaultValue: 'Mandarin (Original)',
    proTip: 'Cultivation and wuxia titles deliver their fullest impact in the original voice acting.',
    badge: 'DONGHUA'
  },
  {
    category: 'donghua',
    title: 'Dual Hanzi & Pinyin Subtitles',
    desc: 'Displays traditional/simplified Hanzi characters and pinyin pronunciation alongside English subtitles.',
    defaultValue: 'Hanzi Enabled · Pinyin Disabled',
    proTip: 'Invaluable for learners practicing Chinese cultivation terminology.',
    badge: 'SUBTITLES'
  },
  {
    category: 'system',
    title: 'Library & Account Migration (XML)',
    desc: 'Android-style portable XML archive. Export or restore your entire library, history, settings, and companion.',
    defaultValue: 'Portable XML',
    proTip: 'Your username is never overwritten on restore, guaranteeing account safety across devices.',
    badge: 'BACKUP'
  },
  {
    category: 'system',
    title: 'AniList Two-Way Mirror',
    desc: 'Bi-directionally synchronize episode progress and watch status with your AniList.co profile.',
    defaultValue: 'Available',
    proTip: 'Run 2-Way Sync to merge recent activity without losing episode milestones.',
    badge: 'SYNC'
  }
];

// Helper: Custom Whisper Toast
const notifyWhisper = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
  if (typeof window !== 'undefined') {
    const event = new CustomEvent('shadow-whisper', {
      detail: { id: Date.now(), type, title: "Magical Core", message }
    });
    window.dispatchEvent(event);
  }
};

export default function Settings() {
  const { user, profile, refreshSession, signOut } = useAuth();
  const { settings, updateSetting, resetSettings, storageUsage, clearCache } = useSettings();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState('general');
  const [mediaRealm, setMediaRealm] = useState<'anime' | 'cinema' | 'manga'>('anime');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('shadow_settings_sidebar_collapsed');
      const collapsed = saved === 'true';
      if (saved !== null) {
        setIsSidebarCollapsed(collapsed);
      }
      window.dispatchEvent(
        new CustomEvent('kagemi-settings-sidebar-changed', { detail: { collapsed } })
      );
    }
  }, []);

  const toggleSidebarCollapsed = () => {
    playSquishyJelly(0.35);
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('shadow_settings_sidebar_collapsed', String(next));
        window.dispatchEvent(
          new CustomEvent('kagemi-settings-sidebar-changed', { detail: { collapsed: next } })
        );
      }
      return next;
    });
  };

  // Profile Identity States
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameCooldown, setUsernameCooldown] = useState<UsernameCooldownStatus>(() =>
    getUsernameCooldownStatus(null)
  );
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [gender, setGender] = useState('male');
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>([]);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  // Account Deletion States
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Password Update
  const [passData, setPassData] = useState({ newPass: '', confirmPass: '' });
  const [isChangingPass, setIsChangingPass] = useState(false);

  // Audio Permission Engine & Checker
  const [audioPermission, setAudioPermission] = useState<'granted' | 'needs_interaction' | 'unsupported'>('needs_interaction');
  const [isCheckingAudio, setIsCheckingAudio] = useState(false);

  const checkAudioPermission = useCallback(() => {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) {
      setAudioPermission('unsupported');
      return;
    }
    if ((navigator as any).userActivation?.hasBeenActive) {
      setAudioPermission('granted');
    } else {
      try {
        const testCtx = new AudioCtx();
        if (testCtx.state === 'running') {
          setAudioPermission('granted');
        } else {
          setAudioPermission('needs_interaction');
        }
        testCtx.close().catch(() => {});
      } catch (_) {
        setAudioPermission('needs_interaction');
      }
    }
  }, []);

  useEffect(() => {
    checkAudioPermission();
  }, [checkAudioPermission]);

  const requestAndTestSoundPermission = async () => {
    setIsCheckingAudio(true);
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        toast.error('Web Audio API not supported in this browser.');
        setAudioPermission('unsupported');
        return;
      }
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.25, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);

      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 400);

      setAudioPermission('granted');
      toast.success('Sound permission verified! Audio feedback active.');
      notifyWhisper('Audio engine initialized and permitted by browser.', 'success');
    } catch (err: any) {
      toast.error('Could not activate audio. Please interact with the page.');
    } finally {
      setIsCheckingAudio(false);
    }
  };

  // Traveller Profile (Guest)
  const traveller = useTravellerProfile();
  const [travellerName, setTravellerName] = useState('');
  const [travellerAvatar, setTravellerAvatar] = useState('');
  const [isSavingTraveller, setIsSavingTraveller] = useState(false);

  // Voice Preview State
  const [voiceLanguageTab, setVoiceLanguageTab] = useState<'en' | 'jp'>('en');
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);

  // Pet Mascot Configuration
  const [mascotConfig, setMascotConfig] = useState<MascotConfig>(DEFAULT_CONFIG);

  // AniList Sync
  const [anilistUsername, setAnilistUsername] = useState('');
  const [hasAnilistToken, setHasAnilistToken] = useState(false);
  const [syncActionType, setSyncActionType] = useState<'two-way' | 'pull-override' | 'push-override' | null>(null);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);

  // Storage and Watchlist stats
  const [watchlistCount, setWatchlistCount] = useState<number>(0);
  const [historyCount, setHistoryCount] = useState<number>(0);

  // Media Preferences (Mangvels, Flixverse, Donghua)
  const [mediaPrefs, setMediaPrefs] = useState<MediaPreferences>(DEFAULT_MEDIA_PREFS);
  const [mediaSubTab, setMediaSubTab] = useState<'anime' | 'donghua' | 'cinema' | 'manga'>('anime');

  // XML Backup & Account Migration States
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [backupModules, setBackupModules] = useState({
    library: true,
    history: true,
    settings: true,
    companion: true,
    profile: true,
    mediaPrefs: true,
  });
  const [restoreModules, setRestoreModules] = useState({
    library: true,
    history: true,
    settings: true,
    companion: true,
    profile: true,
    mediaPrefs: true,
  });
  const [parsedBackupData, setParsedBackupData] = useState<any | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // Guide Section States
  const [guideQuery, setGuideQuery] = useState('');
  const [guideCategory, setGuideCategory] = useState<string>('all');

  // Active Voice Audio Ref
  const activeVoiceAudioRef = useRef<HTMLAudioElement | null>(null);

  const isAuthenticated = !!(profile && profile.id && !profile.is_guest);

  useEffect(() => {
    setMounted(true);
    refreshVoiceCache();

    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace('#', '');
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab') || hash;
      const savedTab = localStorage.getItem('shadow_settings_tab');
      const targetTab = tabParam || savedTab;
      if (targetTab && MENU_ITEMS.some(m => m.id === targetTab)) {
        setActiveTab(targetTab);
      } else if (targetTab === 'donghua' || targetTab === 'mangvels' || targetTab === 'flixverse') {
        setActiveTab('media');
        setMediaRealm(targetTab === 'mangvels' ? 'manga' : targetTab === 'flixverse' ? 'cinema' : 'anime');
      }
      try {
        const savedMascot = localStorage.getItem('shadow_mascot_config');
        if (savedMascot) setMascotConfig(prev => ({ ...prev, ...JSON.parse(savedMascot) }));
      } catch {}

      try {
        const savedMedia = localStorage.getItem('kagemi_media_preferences');
        if (savedMedia) setMediaPrefs(prev => ({ ...prev, ...JSON.parse(savedMedia) }));
      } catch {}

      // Calculate watchlist count & history
      try {
        const rawHistory = localStorage.getItem('shadow_continue_watching') || '[]';
        setHistoryCount(JSON.parse(rawHistory).length || 0);
      } catch {}
      try {
        const rawWl = localStorage.getItem('shadow_watchlist_v1') || '[]';
        setWatchlistCount(JSON.parse(rawWl).length || 0);
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setUsername(profile.username || '');
      setUsernameCooldown(getUsernameCooldownStatus(profile.username_changed_at));
      setBio(profile.bio || '');
      setAvatarUrl(profile.avatar_url || '');
      setGender(profile.gender || 'male');
      setSocialLinks(parseSocialLinks(profile.website));
      if (profile.media_preferences && typeof profile.media_preferences === 'object') {
        setMediaPrefs(prev => ({ ...prev, ...profile.media_preferences }));
      }
    }
  }, [profile]);

  useEffect(() => {
    if (!isAuthenticated || !supabase) return;
    let cancelled = false;
    supabase.auth.getSession().then(({ data: { session } }: any) => {
      if (cancelled || !session?.access_token) return;
      fetch('/api/profile/identity', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data) return;
          if (data.cooldown) setUsernameCooldown(data.cooldown);
          if (typeof data.full_name === 'string' && data.full_name) {
            setFullName(data.full_name);
          }
          if (typeof data.username === 'string' && data.username) {
            setUsername(data.username);
          }
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setTravellerName(traveller.name);
      setTravellerAvatar(traveller.avatar);
    }
  }, [isAuthenticated, traveller.name, traveller.avatar]);

  useEffect(() => {
    const savedUser = profile?.settings?.anilist_username || localStorage.getItem('shadow_anilist_username') || '';
    const savedToken = profile?.settings?.anilist_token || localStorage.getItem('shadow_anilist_token') || '';
    if (savedUser) setAnilistUsername(savedUser);
    setHasAnilistToken(!!savedToken && isAuthenticated);
  }, [profile, isAuthenticated]);

  const changeTab = (id: string) => {
    setActiveTab(id);
    setIsMobileMenuOpen(false);
    playSquishyJelly(0.35);
    if (typeof window !== 'undefined') {
      localStorage.setItem('shadow_settings_tab', id);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      window.dispatchEvent(new Event('kagemi-reset-scroll'));
    }
  };

  const getItemValueSnippet = (itemId: string): string => {
    switch (itemId) {
      case 'general':
        return isAuthenticated ? (username || profile?.username || 'Member') : (travellerName || traveller.name || 'Traveller');
      case 'player':
        return `${(settings.animeTitleLanguage || 'en').toUpperCase()} • ${settings.defaultQuality || '1080p'}`;
      case 'media':
        return `${mediaPrefs.mangvels.readingDirection.toUpperCase()} • ${mediaPrefs.flixverse.aspectRatio}`;
      case 'shorts':
        return `${settings.shortsMuted ? 'Muted' : 'Sound On'} • ${settings.shortsAutoAdvance ? 'Auto-Next' : 'Loop'}`;
      case 'mangvels':
        return `${mediaPrefs.mangvels.readingDirection === 'rtl' ? 'RTL' : mediaPrefs.mangvels.readingDirection === 'webtoon' ? 'Webtoon' : 'LTR'} • ${mediaPrefs.mangvels.readerTheme}`;
      case 'flixverse':
        return `${mediaPrefs.flixverse.defaultCinemaServer} • ${mediaPrefs.flixverse.audioTrackLanguage.toUpperCase()}`;
      case 'donghua':
        return `${mediaPrefs.donghua.audioPriority === 'mandarin' ? 'Mandarin' : 'Dub'} • ${mediaPrefs.donghua.introSkipOffset}s`;
      case 'sound':
        return SOUND_PRESETS.find(s => s.id === settings.tapSoundEffect)?.label || 'Squishy Jelly';
      case 'whisper':
        return CHARACTER_META[settings.whisperVoice]?.name || 'Fern';
      case 'mascot':
        return !mascotConfig.hidden ? (MASCOT_ROSTER.find(m => m.id === mascotConfig.characterId)?.name || 'Active') : 'Hidden';
      case 'notifications':
        return settings.newEpAlerts ? 'Enabled' : 'Muted';
      case 'integrations':
        return hasAnilistToken ? (anilistUsername || 'Synced') : 'Off';
      case 'data':
        return `${historyCount} watched`;
      case 'guide':
        return 'Docs & Specs';
      default:
        return '';
    }
  };

  const updateMediaPref = <K extends keyof MediaPreferences, F extends keyof MediaPreferences[K]>(
    category: K,
    field: F,
    value: MediaPreferences[K][F]
  ) => {
    setMediaPrefs(prev => {
      const updated = {
        ...prev,
        [category]: {
          ...prev[category],
          [field]: value
        }
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem('kagemi_media_preferences', JSON.stringify(updated));
      }
      if (isAuthenticated && profile?.id) {
        supabase.from('profiles').update({
          media_preferences: updated,
          updated_at: new Date().toISOString()
        }).eq('id', profile.id).then(() => {});
      }
      return updated;
    });
    playSquishyJelly(0.2);
    toast.success('Media preference saved');
  };

  const handleSaveProfile = async () => {
    if (!isAuthenticated) {
      setIsSavingTraveller(true);
      saveTravellerProfile({ name: travellerName, avatar: travellerAvatar });
      notifyWhisper('Traveller profile saved!', 'success');
      setTimeout(() => setIsSavingTraveller(false), 500);
      return;
    }

    setIsSavingProfile(true);
    try {
      const nameCheck = validateDisplayName(fullName || profile?.username || '');
      if (!nameCheck.ok) {
        toast.error(nameCheck.error || 'Invalid display name');
        return;
      }

      const normIncoming = normalizeUsername(username);
      const normCurrent = normalizeUsername(profile?.username);
      if (normIncoming !== normCurrent) {
        if (!usernameCooldown.canChange) {
          toast.error(`Username locked: ${usernameCooldown.label}`);
          return;
        }
        const uCheck = validateUsername(normIncoming, normCurrent);
        if (!uCheck.ok) {
          toast.error(uCheck.error || 'Invalid username');
          return;
        }
      }

      const validSocialLinks = socialLinks.filter(l => l.url && l.url.trim().length > 0);
      const serializedWebsite = validSocialLinks.length > 0 ? JSON.stringify(validSocialLinks) : '';

      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Please sign in again to save profile changes.');

      const res = await fetch('/api/profile/identity', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          full_name: nameCheck.value,
          username: normIncoming,
          bio,
          avatar_url: avatarUrl,
          gender,
          website: serializedWebsite,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (payload?.cooldown) setUsernameCooldown(payload.cooldown);
        throw new Error(payload?.error || 'Failed to update profile');
      }

      if (payload?.cooldown) setUsernameCooldown(payload.cooldown);
      setFullName(nameCheck.value);
      setUsername(normIncoming);

      await refreshSession();
      toast.success(
        payload?.usernameChanged
          ? 'Profile & username updated! Username is now locked for 6 months.'
          : 'Profile updated successfully!'
      );
      notifyWhisper('Profile record synchronized.', 'success');
    } catch (err: any) {
      toast.error(err.message || 'Failed to update profile');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      toast.error('Type DELETE to confirm account eradication.');
      return;
    }

    setIsDeletingAccount(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        throw new Error('No active operative session detected.');
      }

      const res = await fetch('/api/user/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to erase account.');
      }

      // Purge client storage
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch (_) {}

      await supabase.auth.signOut();
      if (signOut) {
        try { await signOut(); } catch (_) {}
      }

      toast.success('Your operative identity has been permanently erased.');
      setIsDeleteModalOpen(false);
      setTimeout(() => {
        window.location.href = '/';
      }, 1000);
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete account.');
      setIsDeletingAccount(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!passData.newPass || passData.newPass !== passData.confirmPass) {
      toast.error("Passwords do not match or are empty!");
      return;
    }
    setIsChangingPass(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: passData.newPass });
      if (error) throw error;
      toast.success("Security Key updated successfully!");
      setPassData({ newPass: '', confirmPass: '' });
    } catch (err: any) {
      toast.error(err.message || "Failed to update password");
    } finally {
      setIsChangingPass(false);
    }
  };

  const handleSelectPalette = (paletteId: string) => {
    playSquishyJelly(0.35);
    applyColorPalette(paletteId);
    updateSetting('accentColor', paletteId as any);
    toast.success(`Theme switched to ${paletteId.replace(/-/g, ' ')}`);
  };

  const handleSelectFont = (fontId: string) => {
    playSquishyJelly(0.35);
    updateSetting('fontFamily', fontId as any);
    toast.success(`Font family updated`);
  };

  const handlePlayVoicePreview = (charId: string) => {
    if (activeVoiceAudioRef.current) {
      try {
        activeVoiceAudioRef.current.pause();
        activeVoiceAudioRef.current.currentTime = 0;
      } catch (_) {}
    }
    setPreviewingVoice(charId);
    try {
      const audio = playVoiceSample(charId, voiceLanguageTab);
      if (audio) {
        activeVoiceAudioRef.current = audio;
        audio.onended = () => setPreviewingVoice(null);
      } else {
        setTimeout(() => setPreviewingVoice(null), 2500);
      }
    } catch (err) {
      console.error('Failed to play voice sample:', err);
      setTimeout(() => setPreviewingVoice(null), 2500);
    }
  };

  const handleGenerateXmlBackup = () => {
    try {
      const rawWatchlist = localStorage.getItem('shadow_watchlist_v1') || '[]';
      const rawHistory = localStorage.getItem('shadow_continue_watching') || '[]';
      const rawMascot = localStorage.getItem('shadow_mascot_config') || '{}';
      const voicePack = settings.whisperVoice || 'hana';

      const cleanUsername = username || profile?.username || 'traveller';
      const dateStr = new Date().toISOString().split('T')[0];
      const timestamp = new Date().toISOString();

      let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
      xml += `<kagemi_backup version="2.4" timestamp="${timestamp}">\n`;
      xml += `  <metadata>\n`;
      xml += `    <app>Kagemi</app>\n`;
      xml += `    <version>2.4</version>\n`;
      xml += `    <username>${cleanUsername.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</username>\n`;
      xml += `    <created_at>${timestamp}</created_at>\n`;
      xml += `  </metadata>\n`;
      xml += `  <modules>\n`;

      if (backupModules.library) {
        xml += `    <library>\n`;
        xml += `      <![CDATA[${rawWatchlist}]]>\n`;
        xml += `    </library>\n`;
      }

      if (backupModules.history) {
        xml += `    <history>\n`;
        xml += `      <![CDATA[${rawHistory}]]>\n`;
        xml += `    </history>\n`;
      }

      if (backupModules.settings) {
        xml += `    <settings>\n`;
        xml += `      <![CDATA[${JSON.stringify(settings)}]]>\n`;
        xml += `    </settings>\n`;
      }

      if (backupModules.companion) {
        xml += `    <companion>\n`;
        xml += `      <![CDATA[${JSON.stringify({ mascot: JSON.parse(rawMascot), voice: voicePack, volume: settings.whisperVolume })}]]>\n`;
        xml += `    </companion>\n`;
      }

      if (backupModules.profile) {
        // NOTE: Username is explicitly EXCLUDED to safeguard recipient operative's account username
        xml += `    <profile_config>\n`;
        xml += `      <bio><![CDATA[${bio || ''}]]></bio>\n`;
        xml += `      <gender>${gender || 'male'}</gender>\n`;
        xml += `      <avatar_url><![CDATA[${avatarUrl || ''}]]></avatar_url>\n`;
        xml += `      <socials><![CDATA[${JSON.stringify(socialLinks)}]]></socials>\n`;
        xml += `    </profile_config>\n`;
      }

      if (backupModules.mediaPrefs) {
        xml += `    <media_preferences>\n`;
        xml += `      <![CDATA[${JSON.stringify(mediaPrefs)}]]>\n`;
        xml += `    </media_preferences>\n`;
      }

      xml += `  </modules>\n`;
      xml += `</kagemi_backup>`;

      const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `kagemi_backup_${cleanUsername}_${dateStr}.xml`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setIsBackupModalOpen(false);
      toast.success(`Backup archive saved: kagemi_backup_${cleanUsername}_${dateStr}.xml`);
      notifyWhisper('Portable Android-style XML archive exported.', 'success');
    } catch (err: any) {
      toast.error('Failed to generate XML backup: ' + (err.message || ''));
    }
  };

  const handleFileSelectForRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const xmlStr = event.target?.result as string;
        const parser = new DOMParser();
        const doc = parser.parseFromString(xmlStr, 'text/xml');

        if (doc.querySelector('parsererror')) {
          throw new Error('Invalid XML document syntax.');
        }

        const root = doc.querySelector('kagemi_backup');
        if (!root) {
          throw new Error('Not a valid Kagemi backup archive.');
        }

        const sourceUser = doc.querySelector('metadata > username')?.textContent || 'Operative';
        const createdAt = doc.querySelector('metadata > created_at')?.textContent || '';

        const libraryNode = doc.querySelector('modules > library');
        const historyNode = doc.querySelector('modules > history');
        const settingsNode = doc.querySelector('modules > settings');
        const companionNode = doc.querySelector('modules > companion');
        const profileNode = doc.querySelector('modules > profile_config');
        const mediaPrefsNode = doc.querySelector('modules > media_preferences');

        const parsed: any = {
          metadata: { sourceUser, createdAt },
          hasLibrary: !!libraryNode,
          hasHistory: !!historyNode,
          hasSettings: !!settingsNode,
          hasCompanion: !!companionNode,
          hasProfile: !!profileNode,
          hasMediaPrefs: !!mediaPrefsNode,
        };

        if (libraryNode) {
          try {
            parsed.library = JSON.parse(libraryNode.textContent || '[]');
          } catch {}
        }
        if (historyNode) {
          try {
            parsed.history = JSON.parse(historyNode.textContent || '[]');
          } catch {}
        }
        if (settingsNode) {
          try {
            parsed.settings = JSON.parse(settingsNode.textContent || '{}');
          } catch {}
        }
        if (companionNode) {
          try {
            parsed.companion = JSON.parse(companionNode.textContent || '{}');
          } catch {}
        }
        if (profileNode) {
          // EXCLUDING USERNAME!
          parsed.profile = {
            bio: profileNode.querySelector('bio')?.textContent || '',
            gender: profileNode.querySelector('gender')?.textContent || 'male',
            avatar_url: profileNode.querySelector('avatar_url')?.textContent || '',
            socials: []
          };
          try {
            const socialsText = profileNode.querySelector('socials')?.textContent;
            if (socialsText) parsed.profile.socials = JSON.parse(socialsText);
          } catch {}
        }
        if (mediaPrefsNode) {
          try {
            parsed.mediaPrefs = JSON.parse(mediaPrefsNode.textContent || '{}');
          } catch {}
        }

        setParsedBackupData(parsed);
        setRestoreModules({
          library: !!parsed.hasLibrary,
          history: !!parsed.hasHistory,
          settings: !!parsed.hasSettings,
          companion: !!parsed.hasCompanion,
          profile: !!parsed.hasProfile,
          mediaPrefs: !!parsed.hasMediaPrefs,
        });
        setIsRestoreModalOpen(true);
      } catch (err: any) {
        toast.error('XML parse error: ' + (err.message || 'Invalid format'));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExecuteRestore = async () => {
    if (!parsedBackupData) return;
    setIsRestoring(true);

    try {
      let restoredCount = 0;

      // 1. Library / Watchlist
      if (restoreModules.library && parsedBackupData.library) {
        localStorage.setItem('shadow_watchlist_v1', JSON.stringify(parsedBackupData.library));
        setWatchlistCount(parsedBackupData.library.length || 0);
        restoredCount++;
      }

      // 2. History & Progress
      if (restoreModules.history && parsedBackupData.history) {
        localStorage.setItem('shadow_continue_watching', JSON.stringify(parsedBackupData.history));
        setHistoryCount(parsedBackupData.history.length || 0);
        window.dispatchEvent(new Event('shadow_continue_watching_updated'));
        restoredCount++;
      }

      // 3. Settings
      if (restoreModules.settings && parsedBackupData.settings) {
        Object.entries(parsedBackupData.settings).forEach(([key, val]) => {
          updateSetting(key as any, val as any);
        });
        restoredCount++;
      }

      // 4. Companion
      if (restoreModules.companion && parsedBackupData.companion) {
        if (parsedBackupData.companion.mascot) {
          updateMascot(parsedBackupData.companion.mascot);
        }
        if (parsedBackupData.companion.voice) {
          updateSetting('whisperVoice', parsedBackupData.companion.voice);
        }
        if (parsedBackupData.companion.volume !== undefined) {
          updateSetting('whisperVolume', parsedBackupData.companion.volume);
        }
        restoredCount++;
      }

      // 5. Profile (EXCLUDING USERNAME!)
      if (restoreModules.profile && parsedBackupData.profile) {
        const { bio: rBio, gender: rGender, avatar_url: rAvatar, socials: rSocials } = parsedBackupData.profile;
        if (rBio !== undefined) setBio(rBio);
        if (rGender !== undefined) setGender(rGender);
        if (rAvatar !== undefined) setAvatarUrl(rAvatar);
        if (Array.isArray(rSocials)) setSocialLinks(rSocials);

        if (isAuthenticated && profile?.id) {
          await supabase.from('profiles').update({
            bio: rBio || '',
            gender: rGender || 'male',
            avatar_url: rAvatar || '',
            website: rSocials?.length ? JSON.stringify(rSocials) : '',
            updated_at: new Date().toISOString()
          }).eq('id', profile.id);
          await refreshSession();
        }
        restoredCount++;
      }

      // 6. Media Prefs
      if (restoreModules.mediaPrefs && parsedBackupData.mediaPrefs) {
        setMediaPrefs(prev => ({ ...prev, ...parsedBackupData.mediaPrefs }));
        localStorage.setItem('kagemi_media_preferences', JSON.stringify(parsedBackupData.mediaPrefs));
        if (isAuthenticated && profile?.id) {
          await supabase.from('profiles').update({
            media_preferences: parsedBackupData.mediaPrefs,
            updated_at: new Date().toISOString()
          }).eq('id', profile.id);
        }
        restoredCount++;
      }

      toast.success(`Account migration restored successfully (${restoredCount} modules)!`);
      notifyWhisper('Library and preferences synchronized from XML backup.', 'success');
      setIsRestoreModalOpen(false);
      setParsedBackupData(null);
    } catch (err: any) {
      toast.error('Restoration failed: ' + (err.message || 'Unknown error'));
    } finally {
      setIsRestoring(false);
    }
  };

  const updateMascot = (patch: Partial<MascotConfig>) => {
    setMascotConfig(prev => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem('shadow_mascot_config', JSON.stringify(next));
        window.dispatchEvent(new CustomEvent('shadow_mascot_config_changed', { detail: next }));
      } catch {}
      return next;
    });
    toast.success("Pet Companion updated");
  };

  const handleClearWatchHistory = () => {
    if (typeof window === 'undefined') return;
    if (!confirm('Clear all episode progress and continue watching history? This cannot be undone.')) return;
    localStorage.removeItem('shadow_continue_watching');
    localStorage.removeItem('shadow_watch_history');
    Object.keys(localStorage).forEach(key => {
      if (key.startsWith('shadow_progress_') || key.startsWith('kagemi_progress_')) {
        localStorage.removeItem(key);
      }
    });
    setHistoryCount(0);
    window.dispatchEvent(new Event('shadow_continue_watching_updated'));
    toast.success('Watch history cleared successfully.');
  };

  const handleExportWatchlist = () => {
    if (typeof window === 'undefined') return;
    try {
      const data = {
        kagemi_export: true,
        version: "2.0",
        timestamp: new Date().toISOString(),
        watchlist: JSON.parse(localStorage.getItem('shadow_watchlist_v1') || '[]'),
        history: JSON.parse(localStorage.getItem('shadow_continue_watching') || '[]'),
        settings
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kagemi_vault_backup_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Watchlist Vault exported successfully!");
    } catch {
      toast.error("Failed to export vault data.");
    }
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (json.watchlist) localStorage.setItem('shadow_watchlist_v1', JSON.stringify(json.watchlist));
        if (json.history) localStorage.setItem('shadow_continue_watching', JSON.stringify(json.history));
        window.dispatchEvent(new Event('shadow_continue_watching_updated'));
        toast.success("Vault backup restored successfully!");
        setTimeout(() => window.location.reload(), 1000);
      } catch {
        toast.error("Invalid backup JSON file.");
      }
    };
    reader.readAsText(file);
  };

  // AniList Handlers
  const handleTwoWaySync = async () => {
    if (!anilistUsername) {
      toast.error('Please enter your AniList username');
      return;
    }
    setSyncActionType('two-way');
    setSyncStatusMsg('Running intelligent two-way library mirror...');
    try {
      const token = profile?.settings?.anilist_token || localStorage.getItem('shadow_anilist_token') || undefined;
      const result = await twoWaySync(profile?.id || 'guest', anilistUsername, token);
      if (result.success) {
        toast.success(result.message || 'Two-way sync complete!');
      } else {
        toast.error(result.message || 'Sync failed.');
      }
    } catch (e: any) {
      toast.error(e.message || 'Sync error.');
    } finally {
      setSyncActionType(null);
      setSyncStatusMsg(null);
    }
  };

  const handlePullOverride = async () => {
    if (!anilistUsername) {
      toast.error('Please enter your AniList username');
      return;
    }
    setSyncActionType('pull-override');
    setSyncStatusMsg('Pulling complete library from AniList...');
    try {
      const result = await pullFromAniList(anilistUsername, profile?.id);
      if (result.success) {
        toast.success(`Imported ${result.totalAnime} anime and ${result.totalManga} manga from AniList!`);
      } else {
        toast.error('Pull failed.');
      }
    } catch (e: any) {
      toast.error(e.message || 'Pull error.');
    } finally {
      setSyncActionType(null);
      setSyncStatusMsg(null);
    }
  };

  const currentTheme = settings.accentColor || 'sky-purple-violet';

  const renderSectionContent = () => (
    <div className="w-full min-w-0">
          {activeTab === 'general' && (
            <SectionBlock title="Account" desc="Manage your avatar, display name, and preferences.">
              {/* Symmetrical Borderless Profile Identity Card */}
              <div className="rounded-[32px] p-6 sm:p-8 space-y-7" style={{ backgroundColor: 'rgba(255, 255, 255, 0.042)' }}>
                {/* Balanced Avatar + Info + Matching Pill Actions */}
                <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
                  <div className="shrink-0 pb-4">
                    <div
                      className="relative group cursor-pointer"
                      onClick={() => setAvatarModalOpen(true)}
                    >
                      <ProfileAvatar
                        profile={isAuthenticated ? (profile ? { ...profile, avatar_url: avatarUrl || profile.avatar_url } : { avatar_url: avatarUrl }) : null}
                        travellerAvatar={travellerAvatar || undefined}
                        className="w-24 h-24 sm:w-[108px] sm:h-[108px]"
                        showLevel={profile?.show_level !== false}
                        animate="always"
                      />
                      <div className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white text-[12px] font-semibold z-40 pointer-events-none settings-display">
                        Change
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col items-center sm:items-start text-center sm:text-left gap-3.5">
                    <div className="space-y-1 min-w-0 max-w-full">
                      <h3 className="text-[22px] sm:text-[26px] font-semibold text-white leading-tight truncate settings-display">
                        {isAuthenticated ? (username || profile?.username || 'Member') : (travellerName || 'Guest Traveller')}
                      </h3>
                      <p className="text-[13.5px] sm:text-[14.5px] text-zinc-400 font-medium leading-snug max-w-md">
                        {isAuthenticated
                          ? 'Signed in · Synced across your devices'
                          : 'Guest mode · Saved locally in this browser'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          playSquishyJelly(0.22);
                          setAvatarModalOpen(true);
                        }}
                        className="h-10 px-5 rounded-full bg-white/[0.1] hover:bg-white/[0.16] text-white text-[13.5px] font-semibold transition-colors cursor-pointer settings-display ios-tap"
                      >
                        Browse 170+
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playSquishyJelly(0.22);
                          const rand = getRandomAvatar();
                          if (isAuthenticated) setAvatarUrl(rand);
                          else setTravellerAvatar(rand);
                          toast.success("Random avatar selected!");
                        }}
                        className="h-10 px-5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 hover:text-white text-[13.5px] font-semibold transition-colors cursor-pointer settings-display ios-tap"
                      >
                        Random
                      </button>
                    </div>
                  </div>
                </div>

                {/* Full-Width Aligned Form Fields */}
                <div className="space-y-5 pt-2">
                  {isAuthenticated ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between px-1">
                            <label className="text-[13.5px] font-semibold text-zinc-300">
                              Display Name
                            </label>
                            <span className="text-[11px] font-medium text-[#5eead4]/85">
                              Change anytime
                            </span>
                          </div>
                          <input
                            type="text"
                            value={fullName}
                            maxLength={40}
                            onChange={(e) => setFullName(e.target.value)}
                            className="w-full h-12 px-4 rounded-[20px] bg-white/[0.05] text-white text-[15px] outline-none transition-all focus:bg-white/[0.08]"
                            placeholder="Your name shown everywhere"
                          />
                        </div>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 px-1">
                            <label className="text-[13.5px] font-semibold text-zinc-300">
                              Username
                            </label>
                            <span
                              className={cn(
                                'text-[11px] font-medium truncate',
                                usernameCooldown.canChange ? 'text-white/45' : 'text-[#f3e6cc]'
                              )}
                            >
                              {usernameCooldown.canChange ? 'Once every 6 months' : usernameCooldown.label}
                            </span>
                          </div>
                          <div className="relative flex items-center">
                            <span className="pointer-events-none absolute left-4 text-[15px] text-white/40">@</span>
                            <input
                              type="text"
                              value={username}
                              maxLength={24}
                              disabled={!usernameCooldown.canChange}
                              onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                              className={cn(
                                'w-full h-12 pl-8 pr-4 rounded-[20px] bg-white/[0.05] text-white text-[15px] outline-none transition-all focus:bg-white/[0.08]',
                                !usernameCooldown.canChange && 'opacity-55 cursor-not-allowed'
                              )}
                              placeholder="username"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[13.5px] font-semibold text-zinc-300 block pl-1">
                          Gender
                        </label>
                        <select
                          value={gender}
                          onChange={(e) => setGender(e.target.value)}
                          className="w-full sm:w-1/2 h-12 px-4 rounded-[20px] bg-white/[0.05] text-white text-[15px] outline-none cursor-pointer"
                        >
                          <option value="male" className="bg-zinc-900">Male</option>
                          <option value="female" className="bg-zinc-900">Female</option>
                          <option value="rather_not_say" className="bg-zinc-900">Rather not say</option>
                          <option value="none" className="bg-zinc-900">None</option>
                        </select>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[13.5px] font-semibold text-zinc-300 block pl-1">
                          Bio
                        </label>
                        <textarea
                          value={bio}
                          onChange={(e) => setBio(e.target.value)}
                          rows={2}
                          className="w-full p-4 rounded-[22px] text-white text-[15px] outline-none transition-all resize-none"
                          placeholder="Tell people what you're watching..."
                        />
                      </div>

                      {/* Social & Guild Links */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between px-1">
                          <label className="text-[13.5px] font-semibold text-zinc-300">
                            Social Links
                          </label>
                          {socialLinks.length < 6 && (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={{ type: "spring", stiffness: 450, damping: 18 }}
                              onClick={() => {
                                playSquishyJelly(0.2);
                                setSocialLinks([...socialLinks, { platform: 'instagram', url: '' }]);
                              }}
                              className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[13px] font-semibold text-zinc-100 flex items-center gap-1.5 transition-colors cursor-pointer settings-display"
                            >
                              <KagemiIcon name="plus" size={16} strokeWidth={2.7} /> Add Link
                            </motion.button>
                          )}
                        </div>

                        {socialLinks.length === 0 ? (
                          <div className="py-5 px-4 rounded-[22px] bg-white/[0.03] text-center flex flex-col items-center justify-center gap-1.5">
                            <p className="text-[14px] text-zinc-400">No social links added yet.</p>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={{ type: "spring", stiffness: 450, damping: 18 }}
                              onClick={() => {
                                playSquishyJelly(0.2);
                                setSocialLinks([{ platform: 'instagram', url: '' }]);
                              }}
                              className="text-[13.5px] font-semibold text-[#f3e6cc] hover:text-[#faf3e5] flex items-center gap-1.5 cursor-pointer mt-0.5 settings-display"
                            >
                              <KagemiIcon name="plus" size={16} strokeWidth={2.7} /> Add your first link
                            </motion.button>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {socialLinks.map((link, idx) => (
                              <div key={idx} className="flex items-center gap-2.5 p-2 rounded-[22px] bg-white/[0.04]">
                                <div className="w-32 sm:w-36 shrink-0">
                                  <select
                                    value={link.platform}
                                    onChange={(e) => {
                                      playGummyTap();
                                      const updated = [...socialLinks];
                                      updated[idx].platform = e.target.value as SocialPlatform;
                                      setSocialLinks(updated);
                                    }}
                                    className="w-full h-10 px-3 rounded-[16px] text-white text-[14px] outline-none cursor-pointer"
                                  >
                                    <option value="instagram" className="bg-zinc-900">Instagram</option>
                                    <option value="twitter" className="bg-zinc-900">X / Twitter</option>
                                    <option value="discord" className="bg-zinc-900">Discord</option>
                                    <option value="youtube" className="bg-zinc-900">YouTube</option>
                                    <option value="tiktok" className="bg-zinc-900">TikTok</option>
                                    <option value="github" className="bg-zinc-900">GitHub</option>
                                    <option value="website" className="bg-zinc-900">Website</option>
                                  </select>
                                </div>

                                <div className="flex-1 min-w-0">
                                  <input
                                    type="text"
                                    value={link.url}
                                    onChange={(e) => {
                                      const updated = [...socialLinks];
                                      updated[idx].url = e.target.value;
                                      setSocialLinks(updated);
                                    }}
                                    placeholder={
                                      link.platform === 'instagram' ? '@username' :
                                      link.platform === 'twitter' ? '@handle' :
                                      link.platform === 'discord' ? 'discord.gg/invite' :
                                      link.platform === 'youtube' ? '@channel' :
                                      link.platform === 'github' ? 'username' :
                                      link.platform === 'tiktok' ? '@handle' :
                                      'https://...'
                                    }
                                    className="w-full h-10 px-3 rounded-[16px] text-white text-[14px] placeholder:text-zinc-500 outline-none"
                                  />
                                </div>

                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.9 }}
                                  transition={{ type: "spring", stiffness: 450, damping: 18 }}
                                  onClick={() => {
                                    playGummyTap();
                                    setSocialLinks(socialLinks.filter((_, i) => i !== idx));
                                  }}
                                  className="w-9 h-9 rounded-full text-zinc-400 hover:text-rose-400 hover:bg-rose-500/12 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                                  title="Remove link"
                                >
                                  <KagemiIcon name="trash" size={19} />
                                </motion.button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-4 items-end">
                      <div className="space-y-2">
                        <label className="text-[14px] font-semibold text-zinc-300 block pl-1">
                          Traveller Name
                        </label>
                        <input
                          type="text"
                          value={travellerName}
                          onChange={(e) => setTravellerName(e.target.value)}
                          className="w-full h-12 px-4 rounded-full text-white text-[15.5px] outline-none"
                          placeholder="Shadow Walker"
                        />
                      </div>

                      <motion.button
                        whileTap={{ scale: 0.95 }}
                        transition={{ type: "spring", stiffness: 450, damping: 20 }}
                        onClick={() => {
                          playSquishyJelly(0.35);
                          handleSaveProfile();
                        }}
                        disabled={isSavingProfile || isSavingTraveller}
                        className="h-12 px-8 rounded-full bg-white hover:bg-zinc-200 text-[#09090b] text-[15px] font-semibold disabled:opacity-50 transition-colors shrink-0 cursor-pointer settings-display ios-tap"
                      >
                        {(isSavingProfile || isSavingTraveller) ? "Saving..." : "Save Changes"}
                      </motion.button>
                    </div>
                  )}

                  {/* Signed-in Save Action Row (cleanly right-aligned to form edge) */}
                  {isAuthenticated && (
                    <div className="pt-2 flex justify-end">
                      <motion.button
                        whileTap={{ scale: 0.95 }}
                        transition={{ type: "spring", stiffness: 450, damping: 20 }}
                        onClick={() => {
                          playSquishyJelly(0.35);
                          handleSaveProfile();
                        }}
                        disabled={isSavingProfile || isSavingTraveller}
                        className="h-12 px-8 rounded-full bg-white hover:bg-zinc-200 text-[#09090b] text-[15px] font-semibold disabled:opacity-50 transition-colors cursor-pointer settings-display ios-tap"
                      >
                        {(isSavingProfile || isSavingTraveller) ? "Saving..." : "Save Changes"}
                      </motion.button>
                    </div>
                  )}
                </div>
              </div>

              {/* Theme Appearance (Dark / Light Mode) */}
              <div className="pt-8 pb-8 border-b border-white/[0.06] space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="flex items-center gap-2">
                    <KagemiIcon name="sun" size={22} className="text-[#f3e6cc] shrink-0" /> <span>Appearance</span>
                  </h4>
                  <span className="text-[10px] font-mono text-zinc-500 uppercase">
                    {(settings.themeMode || 'dark') === 'light' ? 'Light Ethereal' : 'Dark Cosmos'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                  {/* Dark Mode Card */}
                  <motion.div
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      playSquishyJelly(0.35);
                      updateSetting('themeMode', 'dark');
                      applyColorPalette((settings as any).accentColor || 'sky-purple-violet', 'dark');
                      toast.success("Appearance switched to Dark Cosmos");
                    }}
                    className={cn(
                      "p-4 rounded-2xl border cursor-pointer transition-all flex items-center justify-between",
                      (settings.themeMode || 'dark') === 'dark'
                        ? "bg-white/[0.08] border-primary/50 shadow-md"
                        : "bg-white/[0.02] border-white/5 hover:border-white/15 hover:bg-white/[0.04]"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className={cn(
                        "w-9 h-9 rounded-xl flex items-center justify-center transition-colors",
                        (settings.themeMode || 'dark') === 'dark' ? "bg-white text-[#09090b]" : "bg-white/[0.06] text-zinc-400"
                      )}>
                        <KagemiIcon name="moon" size={19} active={(settings.themeMode || 'dark') === 'dark'} />
                      </div>
                      <div>
                        <div className="text-[13.5px] font-semibold text-white settings-display">Dark Cosmos</div>
                        <div className="text-[11.5px] text-zinc-400">Carbon monochrome & mint glow</div>
                      </div>
                    </div>
                    {(settings.themeMode || 'dark') === 'dark' && (
                      <div className="w-6 h-6 rounded-full bg-white flex items-center justify-center text-[#09090b] shrink-0">
                        <KagemiIcon name="check" size={13} strokeWidth={3.2} />
                      </div>
                    )}
                  </motion.div>

                  {/* Light Mode Card */}
                  <motion.div
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      playSquishyJelly(0.35);
                      updateSetting('themeMode', 'light');
                      applyColorPalette((settings as any).accentColor || 'sky-purple-violet', 'light');
                      toast.success("Appearance switched to Light Ethereal");
                    }}
                    className={cn(
                      "p-4 rounded-2xl border cursor-pointer transition-all flex items-center justify-between",
                      settings.themeMode === 'light'
                        ? "bg-white text-[#09090b] shadow-md"
                        : "bg-white/[0.04] hover:bg-white/[0.08]"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className={cn(
                        "w-9 h-9 rounded-full flex items-center justify-center transition-colors",
                        settings.themeMode === 'light' ? "bg-[#09090b] text-white" : "bg-white/[0.06] text-zinc-400"
                      )}>
                        <KagemiIcon name="sun" size={19} active={settings.themeMode === 'light'} />
                      </div>
                      <div>
                        <div className={cn("text-[13.5px] font-semibold settings-display", settings.themeMode === 'light' ? "text-[#09090b]" : "text-white")}>Light Ethereal</div>
                        <div className={cn("text-[11.5px]", settings.themeMode === 'light' ? "text-zinc-600" : "text-zinc-400")}>Crisp high-contrast surfaces</div>
                      </div>
                    </div>
                    {settings.themeMode === 'light' && (
                      <div className="w-6 h-6 rounded-full bg-[#09090b] flex items-center justify-center text-white shrink-0">
                        <KagemiIcon name="check" size={13} strokeWidth={3.2} />
                      </div>
                    )}
                  </motion.div>
                </div>
              </div>

              {/* Security & Access Section */}
              <div className="pt-8 pb-8 border-b border-white/[0.06] space-y-4">
                <h4 className="flex items-center gap-2">
                  <KagemiIcon name="shield" size={22} className="text-[#f3e6cc] shrink-0" /> <span>Security & Privacy</span>
                </h4>
                <div className="divide-y divide-white/[0.04]">
                  <ToggleItem
                    title="Display Online Presence"
                    desc="Show an online presence status indicator on your public card."
                    checked={!settings.hideOnlineStatus}
                    onChange={(v) => updateSetting('hideOnlineStatus', !v)}
                  />
                  <ToggleItem
                    title="Public Activity Stream"
                    desc="Allow other operatives to view your recent bookmarks and badges."
                    checked={settings.publicActivity}
                    onChange={(v) => updateSetting('publicActivity', v)}
                  />
                  <ToggleItem
                    title="Login Alerts"
                    desc="Notify me when a new login is detected from an unrecognized device."
                    checked={settings.loginAlerts}
                    onChange={(v) => updateSetting('loginAlerts', v)}
                  />
                  <ToggleItem
                    title="Two-Factor Verification (2FA)"
                    desc="Require a one-time authorization code on sign-in."
                    checked={settings.twoFactor}
                    onChange={(v) => updateSetting('twoFactor', v)}
                  />
                </div>
              </div>

              {/* Password Update (if authenticated) */}
              {isAuthenticated && (
                <div className="pt-8 pb-8 border-b border-white/[0.06] space-y-4">
                  <h4 className="flex items-center gap-2">
                    <KagemiIcon name="key" size={22} className="text-[#f3e6cc] shrink-0" /> <span>Update Password</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                    <input
                      type="password"
                      placeholder="New Secret Key"
                      value={passData.newPass}
                      onChange={(e) => setPassData(p => ({ ...p, newPass: e.target.value }))}
                      className="h-10 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-white text-sm focus:border-primary outline-none"
                    />
                    <input
                      type="password"
                      placeholder="Confirm New Key"
                      value={passData.confirmPass}
                      onChange={(e) => setPassData(p => ({ ...p, confirmPass: e.target.value }))}
                      className="h-10 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-white text-sm focus:border-primary outline-none"
                    />
                  </div>
                  <Button
                    onClick={handleUpdatePassword}
                    disabled={isChangingPass || !passData.newPass}
                    className="h-9 px-5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
                  >
                    {isChangingPass ? "Updating..." : "Update Password"}
                  </Button>
                </div>
              )}

              {/* Sign Out / Danger Zone */}
              <div className="pt-8 space-y-3">
                <h4 className="text-rose-300 flex items-center gap-2">
                  <KagemiIcon name="alert" size={22} className="text-rose-400 shrink-0" /> <span>Danger Zone</span>
                </h4>
                <div className="flex flex-wrap items-center gap-3">
                  {isAuthenticated ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => signOut && signOut()}
                        className="h-9 px-4 rounded-full border-0 bg-white/[0.07] text-rose-300 hover:bg-rose-500/15 font-semibold text-xs inline-flex items-center gap-1.5"
                      >
                        <KagemiIcon name="log-out" size={18} /> Sign Out
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          playSquishyJelly(0.25);
                          setIsDeleteModalOpen(true);
                          setDeleteConfirmText('');
                        }}
                        className="h-9 px-4 rounded-full border-0 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 font-semibold text-xs inline-flex items-center gap-1.5"
                      >
                        <KagemiIcon name="trash" size={18} /> Delete Account
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => router.push('/login')}
                      className="h-9 rounded-full border-primary/30 text-primary hover:bg-primary/10 font-bold text-xs"
                    >
                      Sign In / Register
                    </Button>
                  )}
                </div>
              </div>
            </SectionBlock>
          )}

          {activeTab === 'player' && (
            <SectionBlock title="Anime & Video Player Studio" desc="Calibrate anime title display language, playback automations, stream qualities, and subtitle styling with the live Omni player.">
              {/* Global Anime Title Display Language (Exclusive to Anime) */}
              <div className="pb-8 border-b border-white/[0.06] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
                        Global Anime Title Language
                      </h4>
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-primary/20 text-primary border border-primary/30 uppercase tracking-wider">
                        Anime Only
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      Select your preferred title naming language for anime across all cards, streams, and browsing directories.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      id: 'en',
                      label: 'English',
                      sub: 'Official Localized Title',
                      example: 'Attack on Titan',
                      badge: 'EN'
                    },
                    {
                      id: 'romaji',
                      label: 'Romaji',
                      sub: 'Romanized Japanese Title',
                      example: 'Shingeki no Kyojin',
                      badge: 'RO'
                    },
                    {
                      id: 'jp',
                      label: 'Japanese',
                      sub: 'Original Kanji / Kana',
                      example: '進撃の巨人',
                      badge: 'JP'
                    }
                  ].map((option) => {
                    const isSelected = (settings.animeTitleLanguage || 'en') === option.id;
                    return (
                      <motion.button
                        key={option.id}
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => {
                          playSquishyJelly(0.35);
                          updateSetting('animeTitleLanguage', option.id as any);
                          localStorage.setItem('shadow_anime_title_language', option.id);
                          if (typeof window !== 'undefined') {
                            window.dispatchEvent(new Event('shadow_settings_changed'));
                          }
                        }}
                        className={cn(
                          "p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-3 cursor-pointer",
                          isSelected
                            ? "bg-primary/10 border-primary text-white shadow-lg shadow-primary/10 ring-1 ring-primary/40"
                            : "bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06] text-zinc-400"
                        )}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-xs font-black uppercase tracking-wider text-white">
                            {option.label}
                          </span>
                          <span className={cn(
                            "text-[9px] font-black px-1.5 py-0.5 rounded uppercase font-mono",
                            isSelected ? "bg-white text-[#09090b]" : "bg-white/10 text-zinc-400"
                          )}>
                            {option.badge}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] text-zinc-400 font-medium">
                            {option.sub}
                          </p>
                          <p className="text-xs font-semibold text-zinc-200">
                            {option.example}
                          </p>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Live Omni Player Calibration Canvas */}
              <div className="pb-8 border-b border-white/[0.06] space-y-4">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                    Live Omni Player Calibration Studio
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Live Omni engine running with adaptive controls, skip gestures, and hardware acceleration.
                  </p>
                </div>

                <CalibrationStudioPreview
                  autoSkipOpEd={settings.autoSkipOpEd}
                  autoSkipOutro={settings.autoSkipOutro}
                />
              </div>

              {/* Subtitle Customization Controls (Synced live two-way with OmniPlayer) */}
              <div className="pt-8 pb-8 border-b border-white/[0.06] space-y-5">
                <div>
                  <h4 className="text-[15px] font-semibold text-white settings-display">
                    Caption Customization
                  </h4>
                  <p className="text-[12.5px] text-white/45 mt-0.5">
                    Synced live with the watch page — changes apply instantly in both directions.
                  </p>
                </div>

                <CaptionCustomizationPanel
                  onSyncSettings={(next) => updateSetting('playerPrefs', next)}
                />
              </div>

              {/* Playback Automations */}
              <div className="pt-8 pb-8 border-b border-white/[0.06] space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Playback Automations & Flow
                </h4>
                <div className="divide-y divide-white/[0.04]">
                  <ToggleItem
                    title="Auto-Play Next Episode"
                    desc="Automatically advance to the next episode when current episode credits conclude."
                    checked={settings.autoNext ?? true}
                    onChange={(v) => updateSetting('autoNext', v)}
                  />
                  <ToggleItem
                    title="Auto-Skip Intro (OP)"
                    desc="Automatically jump past opening themes when skip markers are detected."
                    checked={settings.autoSkipOpEd ?? true}
                    onChange={(v) => updateSetting('autoSkipOpEd', v)}
                  />
                  <ToggleItem
                    title="Auto-Skip Outro (ED)"
                    desc="Automatically jump past ending themes straight to the post-credits preview."
                    checked={settings.autoSkipOutro ?? true}
                    onChange={(v) => updateSetting('autoSkipOutro', v)}
                  />
                  <ToggleItem
                    title="Resume Playback"
                    desc="Pick up playback exactly at your last watched timestamp."
                    checked={settings.resumePlayback ?? true}
                    onChange={(v) => updateSetting('resumePlayback', v)}
                  />
                  <ToggleItem
                    title="Mobile Tap Play/Pause"
                    desc="Tapping the player center toggles play and pause immediately."
                    checked={settings.tapPlayPauseWithControls ?? true}
                    onChange={(v) => updateSetting('tapPlayPauseWithControls', v)}
                  />
                  <ToggleItem
                    title="Theater Dim Mode"
                    desc="Dim surrounding page lights when video player is active."
                    checked={settings.dimMode ?? false}
                    onChange={(v) => updateSetting('dimMode', v)}
                  />
                  <ToggleItem
                    title="Auto-Track Watchlist"
                    desc="Automatically update your watchlist: mark series as Watching when you finish an episode, and mark as Completed only after finishing the final episode of an aired series."
                    checked={settings.autoWatchlistTracking ?? true}
                    onChange={(v) => updateSetting('autoWatchlistTracking', v)}
                  />
                </div>
              </div>

              {/* Stream Defaults */}
              <div className="pt-8 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Default Preferences
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                      Preferred Audio Track
                    </label>
                    <select
                      value={settings.defaultAudio || 'jp'}
                      onChange={(e) => updateSetting('defaultAudio', e.target.value as any)}
                      className="w-full h-10 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-white text-xs outline-none cursor-pointer"
                    >
                      <option value="jp" className="bg-zinc-900">Japanese (Original Sub)</option>
                      <option value="en" className="bg-zinc-900">English (Dub)</option>
                      <option value="hi" className="bg-zinc-900">Hindi (Official Dub)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                      Target Resolution
                    </label>
                    <select
                      value={settings.defaultQuality || '1080p'}
                      onChange={(e) => updateSetting('defaultQuality', e.target.value as any)}
                      className="w-full h-10 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-white text-xs outline-none cursor-pointer"
                    >
                      <option value="1080p" className="bg-zinc-900">1080p Full HD</option>
                      <option value="720p" className="bg-zinc-900">720p HD</option>
                      <option value="480p" className="bg-zinc-900">480p SD</option>
                      <option value="Auto" className="bg-zinc-900">Adaptive (Auto)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                      Primary Server
                    </label>
                    <select
                      value={settings.defaultServer || 'hd-1'}
                      onChange={(e) => updateSetting('defaultServer', e.target.value as any)}
                      className="w-full h-10 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-white text-xs outline-none cursor-pointer"
                    >
                      <option value="hd-1" className="bg-zinc-900">MegaCloud (HD-1)</option>
                      <option value="hd-2" className="bg-zinc-900">Vidcloud (HD-2)</option>
                    </select>
                  </div>
                </div>
              </div>
            </SectionBlock>
          )}

          {(activeTab === 'media' || activeTab === 'mangvels' || activeTab === 'flixverse' || activeTab === 'donghua') && (
            <SectionBlock
              title="Media"
              desc="Customize streaming, audio, subtitles, and reading for each realm."
            >
              {/* Clean Borderless 4-Realm Segmented Switcher */}
              <div
                className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-full"
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.055)' }}
              >
                {([
                  { id: 'anime', label: 'Anime', icon: 'tv' },
                  { id: 'cinema', label: 'Cinema', icon: 'cinema' },
                  { id: 'manga', label: 'Manga', icon: 'manga' },
                ] as const).map((item) => {
                  const active = mediaRealm === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        playSquishyJelly(0.24);
                        setMediaRealm(item.id);
                        if (typeof window !== 'undefined') {
                          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                          window.dispatchEvent(new Event('kagemi-reset-scroll'));
                        }
                      }}
                      className={cn(
                        "h-11 px-5 rounded-full inline-flex items-center gap-2 text-[15px] font-semibold transition-all cursor-pointer select-none settings-display ios-tap",
                        active
                          ? "bg-white text-[#09090b] shadow-sm"
                          : "text-zinc-300 hover:text-white hover:bg-white/[0.07]"
                      )}
                    >
                      <KagemiIcon
                        name={item.icon}
                        size={19}
                        active={active}
                        cutoutColor={active ? '#ffffff' : '#18181d'}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Focused Single-Realm Stage (Smooth iOS Glide Between Realms) */}
              <AnimatePresence mode="wait">
                {mediaRealm === 'anime' && (
                  <motion.div
                    key="realm-anime"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                    className="space-y-8"
                  >
                    {/* Title Language */}
                    <div className="space-y-4">
                      <div>
                        <h4>Title Language</h4>
                        <p className="text-[14px] text-zinc-400">
                          Choose how anime titles display across cards, search, and playback.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {[
                          { id: 'en', label: 'English', sub: 'Localized', example: 'Attack on Titan', badge: 'EN' },
                          { id: 'romaji', label: 'Romaji', sub: 'Romanized', example: 'Shingeki no Kyojin', badge: 'RO' },
                          { id: 'jp', label: 'Japanese', sub: 'Original', example: '進撃の巨人', badge: 'JP' },
                        ].map((option) => {
                          const isSelected = (settings.animeTitleLanguage || 'en') === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() => {
                                playSquishyJelly(0.32);
                                updateSetting('animeTitleLanguage', option.id as any);
                                localStorage.setItem('shadow_anime_title_language', option.id);
                                if (typeof window !== 'undefined') {
                                  window.dispatchEvent(new Event('shadow_settings_changed'));
                                }
                              }}
                              className={cn(
                                "p-5 rounded-[26px] text-left transition-all flex flex-col justify-between gap-4 cursor-pointer select-none ios-tap",
                                isSelected
                                  ? "bg-white text-[#09090b]"
                                  : "bg-white/[0.045] hover:bg-white/[0.09] text-zinc-200"
                              )}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="text-[17px] font-semibold settings-display">{option.label}</span>
                                <span
                                  className={cn(
                                    "text-[12px] font-semibold px-2.5 py-0.5 rounded-full",
                                    isSelected ? "bg-[#09090b]/10 text-[#09090b]" : "bg-white/10 text-zinc-300"
                                  )}
                                >
                                  {option.badge}
                                </span>
                              </div>
                              <div>
                                <div className={cn("text-[12.5px] font-medium", isSelected ? "text-zinc-600" : "text-zinc-400")}>
                                  {option.sub}
                                </div>
                                <div className={cn("text-[15px] font-semibold mt-0.5", isSelected ? "text-[#09090b]" : "text-white")}>
                                  {option.example}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Server & Video Quality */}
                    <div className="rounded-[30px] p-6 sm:p-7 space-y-6" style={{ backgroundColor: 'rgba(255, 255, 255, 0.038)' }}>
                      <div>
                        <h4>Stream & Quality</h4>
                        <p className="text-[14px] text-zinc-400">Pick your default server route, audio track, and resolution.</p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                          { id: 'hd-1', label: 'MegaCloud', sub: 'HD-1' },
                          { id: 'hd-2', label: 'Vidcloud', sub: 'HD-2' },
                          { id: 'mirror-1', label: 'StreamSB', sub: 'Mirror 1' },
                          { id: 'mirror-2', label: 'StreamTape', sub: 'Mirror 2' },
                        ].map((srv) => {
                          const isSelected = (settings.defaultServer || 'hd-1') === srv.id;
                          return (
                            <button
                              key={srv.id}
                              type="button"
                              onClick={() => {
                                playSquishyJelly(0.2);
                                updateSetting('defaultServer', srv.id as any);
                              }}
                              className={cn(
                                "p-4 rounded-[22px] text-left transition-all flex flex-col gap-0.5 cursor-pointer select-none ios-tap",
                                isSelected
                                  ? "bg-white text-[#09090b]"
                                  : "bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200"
                              )}
                            >
                              <span className="text-[15px] font-semibold settings-display">{srv.label}</span>
                              <span className={cn("text-[12.5px] font-medium", isSelected ? "text-zinc-600" : "text-zinc-400")}>
                                {srv.sub}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                        <div className="space-y-2">
                          <label className="pl-1 block text-zinc-300 text-[12.5px] font-semibold settings-display">
                            Default Audio (Anime · Donghua · Hindi)
                          </label>
                          <FrostedSelect
                            ariaLabel="Default audio language"
                            value={settings.defaultAudio || 'jp'}
                            options={[
                              { value: 'jp', label: 'Japanese (Sub)', hint: 'Original anime audio' },
                              { value: 'en', label: 'English (Dub)', hint: 'English localized track' },
                              { value: 'hi', label: 'Hindi (Dub)', hint: 'Blakite & AnimeSalt' },
                              { value: 'cn', label: 'Mandarin (Donghua)', hint: 'Original Chinese audio' },
                            ]}
                            onChange={(val) => {
                              updateSetting('defaultAudio', val as any);
                              updateSetting('audio', val);
                              updateSetting('preferredAudio', val as any);
                              updateMediaPref(
                                'donghua',
                                'audioPriority',
                                val === 'hi' ? 'hindi' : val === 'en' ? 'english' : 'mandarin'
                              );
                            }}
                          />
                        </div>

                        <div className="space-y-2">
                          <label className="pl-1 block text-zinc-300 text-[12.5px] font-semibold settings-display">
                            Resolution
                          </label>
                          <FrostedSelect
                            ariaLabel="Default resolution"
                            value={settings.defaultQuality || '1080p'}
                            options={[
                              { value: '1080p', label: '1080p Full HD', hint: 'Crispest quality' },
                              { value: '720p', label: '720p HD', hint: 'Balanced bandwidth' },
                              { value: '480p', label: '480p SD', hint: 'Data saver' },
                              { value: 'Auto', label: 'Auto (Adaptive)', hint: 'Matches connection' },
                            ]}
                            onChange={(val) => updateSetting('defaultQuality', val as any)}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Subtitles & Captions (Unified & Synced Live Two-Way) */}
                    <div className="rounded-[30px] p-6 sm:p-7 space-y-5" style={{ backgroundColor: 'rgba(255, 255, 255, 0.038)' }}>
                      <div>
                        <h4>Subtitles & Captions</h4>
                        <p className="text-[14px] text-zinc-400">
                          Unified across Anime, Donghua & Hindi — updates live with the watch page.
                        </p>
                      </div>

                      <CaptionCustomizationPanel
                        onSyncSettings={(next) => updateSetting('playerPrefs', next)}
                      />
                    </div>

                    {/* Playback Automations */}
                    <div className="space-y-3">
                      <h4 className="pl-1">Automations</h4>
                      <div className="divide-y divide-white/[0.04]">
                        <ToggleItem
                          title="Auto-Skip Intro"
                          desc="Skip opening sequences automatically when markers are detected."
                          checked={settings.autoSkipOpEd ?? true}
                          onChange={(v) => updateSetting('autoSkipOpEd', v)}
                        />
                        <ToggleItem
                          title="Auto-Skip Outro"
                          desc="Jump past ending credits directly to the next episode."
                          checked={settings.autoSkipOutro ?? true}
                          onChange={(v) => updateSetting('autoSkipOutro', v)}
                        />
                        <ToggleItem
                          title="Auto-Play Next"
                          desc="Start the next episode automatically when playback ends."
                          checked={settings.autoNext ?? true}
                          onChange={(v) => updateSetting('autoNext', v)}
                        />
                        <ToggleItem
                          title="Resume Playback"
                          desc="Remember your exact timestamp across episodes."
                          checked={settings.resumePlayback ?? true}
                          onChange={(v) => updateSetting('resumePlayback', v)}
                        />
                        <ToggleItem
                          title="Theater Dim"
                          desc="Dim surrounding page surfaces while watching."
                          checked={settings.dimMode ?? false}
                          onChange={(v) => updateSetting('dimMode', v)}
                        />
                        <ToggleItem
                          title="Center Tap Play / Pause"
                          desc="Tap the middle of the video player to toggle playback."
                          checked={settings.tapPlayPauseWithControls ?? true}
                          onChange={(v) => updateSetting('tapPlayPauseWithControls', v)}
                        />
                        <ToggleItem
                          title="Ambient Theater Lighting"
                          desc="Cast a soft adaptive glow around the player stage."
                          checked={mediaPrefs.flixverse.ambientTheaterMode}
                          onChange={(v) => updateMediaPref('flixverse', 'ambientTheaterMode', v)}
                        />
                        <ToggleItem
                          title="Auto-Track Watchlist"
                          desc="Update series status automatically as you watch episodes."
                          checked={settings.autoWatchlistTracking ?? true}
                          onChange={(v) => updateSetting('autoWatchlistTracking', v)}
                        />
                      </div>
                    </div>

                    {/* Live Studio CTA Row */}
                    <div className="rounded-[28px] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4" style={{ backgroundColor: 'rgba(255, 255, 255, 0.04)' }}>
                      <div>
                        <h5 className="text-white">Omni Player Studio</h5>
                        <p className="text-[13.5px] text-zinc-400 mt-0.5">
                          Test live skip controls and subtitle styling on the calibration player.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playSquishyJelly(0.25);
                          setActiveTab('player');
                        }}
                        className="h-11 px-6 rounded-full bg-white hover:bg-zinc-200 text-[#09090b] font-semibold text-[14.5px] shrink-0 inline-flex items-center justify-center gap-2 cursor-pointer ios-tap settings-display"
                      >
                        <KagemiIcon name="play" size={18} active />
                        <span>Open Studio</span>
                      </button>
                    </div>
                  </motion.div>
                )}

                {mediaRealm === 'cinema' && (
                  <motion.div
                    key="realm-cinema"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                    className="space-y-8"
                  >
                    <div className="rounded-[30px] p-6 sm:p-7 grid grid-cols-1 sm:grid-cols-2 gap-6" style={{ backgroundColor: 'rgba(255, 255, 255, 0.038)' }}>
                      <div className="space-y-2.5">
                        <label className="pl-1 block text-zinc-200">Default Audio Track</label>
                        <select
                          value={mediaPrefs.flixverse.audioTrackLanguage}
                          onChange={(e) => updateMediaPref('flixverse', 'audioTrackLanguage', e.target.value)}
                          className="w-full h-12 px-4 rounded-[20px] outline-none cursor-pointer"
                        >
                          <option value="en" className="bg-zinc-900">English (Original / Dub)</option>
                          <option value="hi" className="bg-zinc-900">Hindi</option>
                          <option value="es" className="bg-zinc-900">Spanish</option>
                          <option value="fr" className="bg-zinc-900">French</option>
                          <option value="multi" className="bg-zinc-900">Multi-Audio</option>
                        </select>
                      </div>

                      <div className="space-y-2.5">
                        <label className="pl-1 block text-zinc-200">Aspect Ratio</label>
                        <div className="flex flex-wrap items-center gap-2">
                          {[
                            { id: '16:9', label: '16:9' },
                            { id: '21:9', label: '21:9' },
                            { id: 'fill', label: 'Fill' },
                          ].map((ar) => {
                            const isSelected = mediaPrefs.flixverse.aspectRatio === ar.id;
                            return (
                              <button
                                key={ar.id}
                                type="button"
                                onClick={() => {
                                  playSquishyJelly(0.2);
                                  updateMediaPref('flixverse', 'aspectRatio', ar.id as any);
                                }}
                                className={cn(
                                  "flex-1 h-12 px-4 rounded-full text-[14.5px] font-semibold transition-all cursor-pointer select-none ios-tap",
                                  isSelected ? "bg-white text-[#09090b]" : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-white"
                                )}
                              >
                                {ar.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h4 className="pl-1">Playback</h4>
                      <div className="divide-y divide-white/[0.04]">
                        <ToggleItem
                          title="Ambient Theater Lighting"
                          desc="Project a reactive glow behind movies and dramas."
                          checked={mediaPrefs.flixverse.ambientTheaterMode}
                          onChange={(v) => updateMediaPref('flixverse', 'ambientTheaterMode', v)}
                        />
                        <ToggleItem
                          title="Auto-Next Episode"
                          desc="Advance smoothly to the next drama or series episode."
                          checked={settings.autoNext ?? true}
                          onChange={(v) => updateSetting('autoNext', v)}
                        />
                        <ToggleItem
                          title="Resume Playback"
                          desc="Save watch progress across movies and series."
                          checked={settings.resumePlayback ?? true}
                          onChange={(v) => updateSetting('resumePlayback', v)}
                        />
                      </div>
                    </div>
                  </motion.div>
                )}

                {mediaRealm === 'manga' && (
                  <motion.div
                    key="realm-manga"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                    className="space-y-8"
                  >
                    <div className="space-y-4">
                      <div>
                        <h4>Reading Mode</h4>
                        <p className="text-[14px] text-zinc-400">Pick how pages flow across manga, manhwa, and comics.</p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {[
                          { id: 'webtoon', label: 'Webtoon', sub: 'Continuous vertical scroll' },
                          { id: 'rtl', label: 'Right-to-Left', sub: 'Classic Japanese manga' },
                          { id: 'ltr', label: 'Left-to-Right', sub: 'Standard comic flow' },
                        ].map((mode) => {
                          const isSelected = mediaPrefs.mangvels.readingDirection === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => {
                                playSquishyJelly(0.25);
                                updateMediaPref('mangvels', 'readingDirection', mode.id as any);
                              }}
                              className={cn(
                                "p-5 rounded-[26px] text-left transition-all flex flex-col gap-1.5 cursor-pointer select-none ios-tap",
                                isSelected
                                  ? "bg-white text-[#09090b]"
                                  : "bg-white/[0.045] hover:bg-white/[0.09] text-zinc-200"
                              )}
                            >
                              <span className="text-[17px] font-semibold settings-display">{mode.label}</span>
                              <span className={cn("text-[13px] font-medium", isSelected ? "text-zinc-600" : "text-zinc-400")}>
                                {mode.sub}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <h4>Reader Palette</h4>
                        <p className="text-[14px] text-zinc-400">Choose your background comfort tone for long sessions.</p>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                        {[
                          { id: 'oled-black', label: 'OLED Black', bg: '#000000', text: '#ffffff' },
                          { id: 'dark-slate', label: 'Deep Slate', bg: '#0f172a', text: '#cbd5e1' },
                          { id: 'sepia', label: 'Warm Sepia', bg: '#fbf0d9', text: '#5f4b32' },
                          { id: 'paper', label: 'Soft Paper', bg: '#f4f4f0', text: '#18181b' },
                        ].map((theme) => {
                          const isSelected = mediaPrefs.mangvels.readerTheme === theme.id;
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => {
                                playSquishyJelly(0.2);
                                updateMediaPref('mangvels', 'readerTheme', theme.id as any);
                              }}
                              className={cn(
                                "h-14 px-4 rounded-[22px] flex items-center gap-3 transition-all cursor-pointer select-none ios-tap",
                                isSelected ? "ring-2 ring-[#f3e6cc] scale-[1.02]" : "hover:scale-[1.02]"
                              )}
                              style={{ backgroundColor: theme.bg }}
                            >
                              <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: theme.text }} />
                              <span className="text-[14px] font-semibold truncate" style={{ color: theme.text }}>
                                {theme.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="divide-y divide-white/[0.04]">
                      <ToggleItem
                        title="Volume Button Page Turn"
                        desc="Use device volume buttons to flip chapters and pages on mobile."
                        checked={mediaPrefs.mangvels.volumePageTurn}
                        onChange={(v) => updateMediaPref('mangvels', 'volumePageTurn', v)}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </SectionBlock>
          )}

          {activeTab === 'shorts' && (
            <SectionBlock title="Shorts & Reels" desc="Configure vertical short-form playback, default audio, gesture controls, and subtitles.">
              {/* Playback & Sound */}
              <div className="pb-8 border-b border-white/[0.06] space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Playback & Sound
                </h4>
                <div className="divide-y divide-white/[0.04]">
                  <ToggleItem
                    title="Start Shorts Muted"
                    desc="Mute audio by default when launching or opening the shorts feed."
                    checked={settings.shortsMuted ?? false}
                    onChange={(v) => updateSetting('shortsMuted', v)}
                  />
                  <ToggleItem
                    title="Continuous Feed Auto-Advance"
                    desc="Automatically slide to the next short when current video ends instead of looping."
                    checked={settings.shortsAutoAdvance ?? false}
                    onChange={(v) => updateSetting('shortsAutoAdvance', v)}
                  />
                </div>
              </div>

              {/* Display & Gestures */}
              <div className="pt-8 pb-8 border-b border-white/[0.06] space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Display & Gestures
                </h4>
                <div className="divide-y divide-white/[0.04]">
                  <ToggleItem
                    title="Immersive Clear Mode"
                    desc="Auto-hide screen metadata, buttons, and badges after 3 seconds of inactivity."
                    checked={settings.shortsClearMode ?? false}
                    onChange={(v) => updateSetting('shortsClearMode', v)}
                  />
                  <ToggleItem
                    title="Single-Tap Screen Play / Pause"
                    desc="Tapping screen toggles video pause. When off, single tap toggles UI and double tap likes."
                    checked={settings.shortsTapPlayPause ?? true}
                    onChange={(v) => updateSetting('shortsTapPlayPause', v)}
                  />
                </div>

                <div className="pt-3 space-y-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block">
                    Screen Fill Mode
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: false, label: 'Cover (Fill Screen)' },
                      { id: true, label: 'Fit Video (No Cropping)' }
                    ].map((mode) => {
                      const isSelected = (settings.shortsAspectFit ?? false) === mode.id;
                      return (
                        <button
                          key={String(mode.id)}
                          type="button"
                          onClick={() => updateSetting('shortsAspectFit', mode.id)}
                          className={cn(
                            "px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer select-none",
                            isSelected ? "bg-white text-[#09090b] font-semibold shadow-none" : "bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/[0.12]"
                          )}
                        >
                          {mode.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Content Filter */}
              <div className="pt-8 pb-8 border-b border-white/[0.06] space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Content Filter
                </h4>
                <div className="divide-y divide-white/[0.04]">
                  <ToggleItem
                    title="Filter AI Drama"
                    desc="Hide AI-generated shorts and dramas across the entire shorts feed, browsing, search, and watch pages."
                    checked={Boolean(
                      typeof window !== 'undefined'
                        ? (settings as any).shortsFilterAi ?? localStorage.getItem(SHORTS_FILTER_AI_KEY) === '1'
                        : (settings as any).shortsFilterAi ?? false
                    )}
                    onChange={(v) => {
                      updateSetting('shortsFilterAi' as any, v);
                      try {
                        localStorage.setItem(SHORTS_FILTER_AI_KEY, v ? '1' : '0');
                        document.cookie = `${SHORTS_FILTER_AI_KEY}=${v ? '1' : '0'}; path=/; max-age=31536000; SameSite=Lax`;
                        window.dispatchEvent(new Event('kagemi-shorts-filter-ai-changed'));
                      } catch {}
                    }}
                  />
                </div>
              </div>

              {/* Subtitles & Captions */}
              <div className="pt-8 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Subtitles & Overlay
                </h4>
                <div className="divide-y divide-white/[0.04]">
                  <ToggleItem
                    title="Subtitles Background Pill"
                    desc="Render subtle dark backing behind vertical subtitles for high contrast."
                    checked={settings.shortsCcBg !== 'none'}
                    onChange={(v) => updateSetting('shortsCcBg', v ? 'blur' : 'none')}
                  />
                </div>

                <div className="pt-3">
                  <Link
                    href="/shorts"
                    className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-white hover:bg-zinc-200 text-[#09090b] font-semibold text-[13.5px] transition-all select-none ios-tap settings-display"
                  >
                    <KagemiIcon name="smartphone" size={19} />
                    <span>Open Shorts Feed</span>
                  </Link>
                </div>
              </div>
            </SectionBlock>
          )}

                    {activeTab === 'whisper' && (
            <SectionBlock title="Telepathy & Voice Packs" desc="Choose your personal companion spirit, listen to preview greetings, and calibrate volume.">
              {/* Telepathy Controls */}
              <div className="pb-8 border-b border-white/[0.06] space-y-4">
                <div className="divide-y divide-white/[0.04]">
                  <ToggleItem
                    title="Enable Telepathy System"
                    desc="Receive spoken whispers, greetings, and mission alerts from your active companion."
                    checked={settings.whisperEnabled ?? true}
                    onChange={(v) => updateSetting('whisperEnabled', v)}
                  />
                </div>

                <div className="pt-2 max-w-md">
                  <div className="flex items-center justify-between text-xs font-bold text-zinc-300 mb-2">
                    <span>Telepathy Volume</span>
                    <span className="font-mono text-primary">{Math.round((settings.whisperVolume ?? 0.8) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.whisperVolume ?? 0.8}
                    onChange={(e) => updateSetting('whisperVolume', parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-white/10 rounded-full appearance-none cursor-pointer accent-primary"
                  />
                </div>
              </div>

              {/* Companion Roster */}
              <div className="pt-8 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                      Companion Roster (16 Voice Personas)
                    </h4>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Select your companion and click to preview their voice.
                    </p>
                  </div>

                  {/* Language Switcher */}
                  <div className="flex items-center p-1 rounded-full bg-white/[0.05] border border-white/10">
                    <button
                      onClick={() => setVoiceLanguageTab('en')}
                      className={cn(
                        "px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ios-tap",
                        voiceLanguageTab === 'en' ? "bg-white text-[#09090b]" : "text-zinc-400 hover:text-white"
                      )}
                    >
                      English
                    </button>
                    <button
                      onClick={() => setVoiceLanguageTab('jp')}
                      className={cn(
                        "px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ios-tap",
                        voiceLanguageTab === 'jp' ? "bg-white text-[#09090b]" : "text-zinc-400 hover:text-white"
                      )}
                    >
                      Japanese
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  {Object.values(CHARACTER_META).map((char) => {
                    const isSelected = (settings.whisperVoice || 'alpha').toLowerCase() === char.id;
                    const isPreviewing = previewingVoice === char.id;
                    return (
                      <div
                        key={char.id}
                        className={cn(
                          "p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-3 relative group",
                          isSelected
                            ? "bg-primary/10 border-primary text-white"
                            : "bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06]"
                        )}
                      >
                        <div className="min-w-0">
                          <h5 className="text-xs font-bold text-white truncate">{char.name}</h5>
                          <p className="text-[10px] text-zinc-400 truncate mt-0.5">{char.title}</p>
                        </div>

                        <div className="flex items-center gap-2 pt-1 border-t border-white/[0.04]">
                          <Button
                            size="sm"
                            onClick={() => {
                              updateSetting('whisperVoice', char.id);
                              if (user?.id) {
                                saveAccountVoice(user.id, { pack: char.id, language: voiceLanguageTab });
                              }
                              toast.success(`${char.name} is now your active companion`);
                            }}
                            className={cn(
                              "flex-1 h-7 text-[10px] rounded-lg font-bold uppercase transition-all shadow-none",
                              isSelected ? "bg-white text-[#09090b]" : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                            )}
                          >
                            {isSelected ? "Active" : "Select"}
                          </Button>

                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handlePlayVoicePreview(char.id)}
                            className="h-7 px-2.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 shrink-0 text-[10px] font-bold uppercase tracking-wider"
                            title="Preview Voice"
                          >
                            {isPreviewing ? "Playing..." : "Preview"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </SectionBlock>
          )}

          {activeTab === 'mascot' && (() => {
            const activeChar = MASCOT_ROSTER.find(m => m.id === mascotConfig.characterId) || MASCOT_ROSTER[0];
            const activeStyleMeta = STYLE_OPTIONS.find(s => s.id === mascotConfig.styleId) || STYLE_OPTIONS[0];
            const previewFinish: PetFinish = activeStyleMeta.finish || 'noir';
            const getSpritePrefix = (c: typeof activeChar) => {
              if (c.supportedStyles && c.supportedStyles.includes(mascotConfig.styleId) && activeStyleMeta.suffix) {
                return `${c.id}${activeStyleMeta.suffix}`;
              }
              return c.id;
            };

            return (
              <SectionBlock title="Pet Companion" desc="Customize your interactive companion on the Top Nav island. Tap the preview to test reactions.">
                {/* Live Borderless Preview Hero */}
                <div
                  className="mb-8 p-5 rounded-[28px] flex items-center gap-5"
                  style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.04)',
                    fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif',
                  }}
                >
                  <div
                    className="w-20 h-20 rounded-[24px] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'rgba(255, 255, 255, 0.06)' }}
                  >
                    <PageMascot
                      directions={`/mascots/${getSpritePrefix(activeChar)}-directions.webp`}
                      reactions={`/mascots/${getSpritePrefix(activeChar)}-reactions.webp`}
                      finish={previewFinish}
                      size={60}
                      label={activeChar.name}
                      enableSound={mascotConfig.soundEnabled}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[20px] font-semibold text-white leading-tight">{activeChar.name}</div>
                    <div
                      className="text-[13px] font-medium text-zinc-400 mt-0.5"
                      style={{ fontFamily: 'var(--font-m3-body), var(--font-poppins), ui-rounded, sans-serif' }}
                    >
                      {activeChar.title} · {activeStyleMeta.label}
                    </div>
                  </div>
                </div>

                <div className="pb-6 border-b border-white/[0.06] space-y-2">
                  <ToggleItem
                    title="Show in Top Nav Island"
                    desc="Let your companion sit inside the search & notification pill."
                    checked={!mascotConfig.hidden}
                    onChange={(v) => updateMascot({ hidden: !v })}
                  />
                  <ToggleItem
                    title="Tap Sound Effects"
                    desc="Play soft audio feedback when tapped."
                    checked={mascotConfig.soundEnabled}
                    onChange={(v) => updateMascot({ soundEnabled: v })}
                  />
                </div>

                {/* Character Selection (Live Thumbnails, Zero Emojis, Borderless Tonal Cards) */}
                <div className="pt-7 pb-7 border-b border-white/[0.06] space-y-4">
                  <h4
                    className="text-[14px] font-semibold text-zinc-200 tracking-tight"
                    style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
                  >
                    Companion
                  </h4>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                    {MASCOT_ROSTER.map((char) => {
                      const isSelected = mascotConfig.characterId === char.id;
                      const prefix = getSpritePrefix(char);
                      return (
                        <button
                          key={char.id}
                          type="button"
                          onClick={() => updateMascot({ characterId: char.id })}
                          style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
                          className={cn(
                            "p-3 rounded-[22px] text-center transition-all flex flex-col items-center gap-2 ios-tap",
                            isSelected
                              ? "bg-white text-[#09090b]"
                              : "bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]"
                          )}
                        >
                          <div
                            className={cn(
                              "w-12 h-12 rounded-full flex items-center justify-center overflow-hidden pointer-events-none",
                              isSelected ? "bg-[#09090b]/10" : "bg-white/[0.06]"
                            )}
                          >
                            <PageMascot
                              directions={`/mascots/${prefix}-directions.webp`}
                              reactions={`/mascots/${prefix}-reactions.webp`}
                              finish={previewFinish}
                              size={40}
                              label={char.name}
                              enableSound={false}
                              staticPreview
                            />
                          </div>
                          <span className="text-[12.5px] font-semibold truncate w-full">{char.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Color Finish & Style */}
                <div className="pt-7 space-y-4">
                  <h4
                    className="text-[14px] font-semibold text-zinc-200 tracking-tight"
                    style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
                  >
                    Finish
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {STYLE_OPTIONS.map((style) => {
                      const isSelected = mascotConfig.styleId === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => updateMascot({ styleId: style.id })}
                          style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
                          className={cn(
                            "h-9 px-4 rounded-full text-[13px] font-medium transition-all ios-tap",
                            isSelected
                              ? "bg-white text-[#09090b]"
                              : "bg-white/[0.07] text-zinc-300 hover:bg-white/[0.13] hover:text-white"
                          )}
                        >
                          {style.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </SectionBlock>
            );
          })()}

          {activeTab === 'sound' && (
            <SectionBlock title="Sound & Haptics" desc="Choose tactile sound effects for clicks, sliders, and navigation taps.">
              {/* Browser Audio Permission Checker & Activation */}
              <div className="pb-6 border-b border-white/[0.06]">
                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "w-10 h-10 rounded-full flex items-center justify-center shrink-0",
                      audioPermission === 'granted'
                        ? "bg-[#f3e6cc]/15 text-[#f3e6cc]"
                        : "bg-white/[0.08] text-zinc-200"
                    )}>
                      {audioPermission === 'granted' ? <KagemiIcon name="volume" size={18} /> : <KagemiIcon name="volume-off" size={18} />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h5 className="text-[14px] font-semibold text-white">Browser Sound Permission</h5>
                        <span className={cn(
                          "text-[11px] font-semibold px-2.5 py-0.5 rounded-full",
                          audioPermission === 'granted' ? "bg-[#f3e6cc]/15 text-[#f3e6cc]" : "bg-white/[0.09] text-zinc-300"
                        )}>
                          {audioPermission === 'granted' ? 'Allowed' : 'Awaiting Interaction'}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        {audioPermission === 'granted'
                          ? "Web Audio engine is active and permitted by browser autoplay policy."
                          : "Browsers require initial user interaction before allowing synthesized audio feedback."}
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: "spring", stiffness: 450, damping: 18 }}
                    onClick={requestAndTestSoundPermission}
                    disabled={isCheckingAudio}
                    className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.12] border border-white/10 text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
                  >
                    {isCheckingAudio ? "Testing..." : (audioPermission === 'granted' ? "Test Audio Output" : "Grant Sound Permission")}
                  </motion.button>
                </div>
              </div>

              <div className="pt-6 pb-8 border-b border-white/[0.06] space-y-4">
                <div className="divide-y divide-white/[0.04]">
                  <ToggleItem
                    title="Master Tap Sounds"
                    desc="Auditory feedback for button presses, tabs, and toggles across Kagemi."
                    checked={settings.tapSound ?? true}
                    onChange={(v) => updateSetting('tapSound', v)}
                  />
                  <ToggleItem
                    title="Haptic Vibrations (Mobile)"
                    desc="Subtle haptic motor impulses on touch interactions."
                    checked={settings.haptics ?? true}
                    onChange={(v) => updateSetting('haptics', v)}
                  />
                </div>

                <div className="pt-2 max-w-md">
                  <div className="flex items-center justify-between text-xs font-bold text-zinc-300 mb-2">
                    <span>Tap Sound Volume</span>
                    <span className="font-mono text-primary">{Math.round((settings.tapSoundVolume ?? 0.35) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.tapSoundVolume ?? 0.35}
                    onChange={(e) => updateSetting('tapSoundVolume', parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-white/10 rounded-full appearance-none cursor-pointer accent-primary"
                  />
                </div>
              </div>

              {/* Sound Presets */}
              <div className="pt-8 space-y-4">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                    Audio Feedback Profiles (Click to test)
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Click any preset to hear its synthesized acoustic signature.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {SOUND_PRESETS.map((preset) => {
                    const isSelected = (settings.tapSoundEffect || 'jelly') === preset.id;
                    return (
                      <motion.button
                        key={preset.id}
                        whileTap={{ scale: 0.94 }}
                        whileHover={{ scale: 1.02 }}
                        transition={{ type: "spring", stiffness: 450, damping: 18 }}
                        onClick={() => {
                          updateSetting('tapSoundEffect', preset.id as any);
                          playTapSound(preset.id as any);
                        }}
                        className={cn(
                          "p-4 rounded-2xl text-left border transition-all flex flex-col gap-1.5 relative group",
                          isSelected
                            ? "bg-primary/10 border-primary text-white"
                            : "bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06]"
                        )}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-xs font-bold text-white">{preset.label}</span>
                          <KagemiIcon name="volume" size={20} className={isSelected ? "text-[#f3e6cc]" : "text-zinc-500 group-hover:text-white"} />
                        </div>
                        <p className="text-[10px] text-zinc-400">{preset.desc}</p>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </SectionBlock>
          )}

          {activeTab === 'notifications' && (
            <SectionBlock title="Missives & Alerts" desc="Configure alert channels for new episode releases, community activity, and system notices.">
              <div className="divide-y divide-white/[0.04]">
                <ToggleItem
                  title="Push Notifications"
                  desc="Browser notifications for new episode uploads and direct mentions."
                  checked={settings.pushNotifs}
                  onChange={(v) => {
                    updateSetting('pushNotifs', v);
                    if (v && typeof window !== 'undefined' && 'Notification' in window) {
                      Notification.requestPermission().then(permission => {
                        if (permission === 'granted') {
                          new Notification('Kagemi', { body: 'Push alerts initialized successfully!', icon: '/icon.png' });
                        }
                      });
                    }
                  }}
                />
                <ToggleItem
                  title="Episode Airing Releases"
                  desc="Instant notice when an anime on your watchlist drops a new episode."
                  checked={settings.newEpAlerts}
                  onChange={(v) => updateSetting('newEpAlerts', v)}
                />
                <ToggleItem
                  title="Guild & Social Activity"
                  desc="Alerts for replies, room invites, and community interactions."
                  checked={settings.communityAlerts}
                  onChange={(v) => updateSetting('communityAlerts', v)}
                />
                <ToggleItem
                  title="Email Weekly Digest"
                  desc="A curated weekend summary of top rated releases and recommendations."
                  checked={settings.emailNotifs}
                  onChange={(v) => updateSetting('emailNotifs', v)}
                />
                <ToggleItem
                  title="System Broadcasts"
                  desc="Important guild news, maintenance schedules, and server status."
                  checked={settings.systemAlerts}
                  onChange={(v) => updateSetting('systemAlerts', v)}
                />
              </div>
            </SectionBlock>
          )}

          {activeTab === 'integrations' && (
            <SectionBlock title="AniList & Cloud Sync" desc="Connect your AniList account to mirror episode progress and watch status in real time.">
              {/* AniList Connection */}
              <div className="pb-8 border-b border-white/[0.06] space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#02A9FF]/10 text-[#02A9FF] border border-[#02A9FF]/20 flex items-center justify-center">
                      <PuffedAnilist size={20} />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white">AniList Account Link</h4>
                      <p className="text-[11px] text-zinc-500">
                        {hasAnilistToken ? `Linked as @${anilistUsername}` : 'Connect your account to enable cloud library sync.'}
                      </p>
                    </div>
                  </div>

                  <div>
                    {hasAnilistToken ? (
                      <span className="text-[12px] font-semibold px-3 py-1 rounded-full bg-[#f3e6cc]/15 text-[#f3e6cc]">
                        Connected
                      </span>
                    ) : (
                      <Link
                        href="/settings/anilist"
                        className="h-8 px-4 rounded-full bg-[#02A9FF] hover:bg-[#02A9FF]/90 text-white text-xs font-bold inline-flex items-center shadow-md shadow-[#02A9FF]/20"
                      >
                        Connect AniList
                      </Link>
                    )}
                  </div>
                </div>

                <div className="pt-2">
                  <ToggleItem
                    title="Auto-Sync Library"
                    desc="Automatically update AniList watch counts whenever you complete an episode."
                    checked={settings.autoSyncAnilist ?? true}
                    onChange={(v) => updateSetting('autoSyncAnilist', v)}
                  />
                </div>
              </div>

              {/* Sync Protocols */}
              <div className="pt-8 space-y-4">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                    Sync & Override Actions
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Manual actions to synchronize or align your Kagemi Vault with AniList.
                  </p>
                </div>

                {syncStatusMsg && (
                  <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-zinc-300 flex items-center gap-2">
                    <KagemiIcon name="refresh" size={19} className="animate-spin text-[#f3e6cc]" />
                    <span>{syncStatusMsg}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col justify-between gap-3">
                    <div>
                      <h5 className="text-xs font-bold text-white mb-1">Two-Way Smart Sync</h5>
                      <p className="text-[10px] text-zinc-500 leading-relaxed">
                        Merges newer progress from both AniList and Kagemi without losing data.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      disabled={!!syncActionType}
                      onClick={handleTwoWaySync}
                      className="w-full h-9 rounded-full bg-white hover:bg-zinc-200 text-[#09090b] text-xs font-semibold border-0"
                    >
                      {syncActionType === 'two-way' ? 'Syncing...' : 'Run 2-Way Sync'}
                    </Button>
                  </div>

                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col justify-between gap-3">
                    <div>
                      <h5 className="text-xs font-bold text-white mb-1">Pull & Override Vault</h5>
                      <p className="text-[10px] text-zinc-500 leading-relaxed">
                        Replaces local Kagemi watch counts with your current AniList records.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!syncActionType}
                      onClick={handlePullOverride}
                      className="w-full h-8 rounded-lg border-white/10 text-xs font-bold hover:bg-white/10"
                    >
                      {syncActionType === 'pull-override' ? 'Pulling...' : 'Override Vault'}
                    </Button>
                  </div>

                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col justify-between gap-3">
                    <div>
                      <h5 className="text-xs font-bold text-white mb-1">Push & Override AniList</h5>
                      <p className="text-[10px] text-zinc-500 leading-relaxed">
                        Pushes Kagemi progress up to AniList, overwriting remote counts.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!syncActionType || !isAuthenticated}
                      className="w-full h-8 rounded-lg border-white/10 text-xs font-bold hover:bg-white/10"
                    >
                      Push to AniList
                    </Button>
                  </div>
                </div>
              </div>
            </SectionBlock>
          )}

          {activeTab === 'data' && (
            <SectionBlock title="Archive & Storage" desc="Inspect local browser storage, export vault backups, or clear watch history markers.">
              {/* Storage Meter Stats */}
              <div className="pb-8 border-b border-white/[0.06] grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Browser Cache</span>
                    <div className="text-xl font-black text-white mt-1 font-mono">{storageUsage || "32 KB"}</div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={clearCache}
                    className="h-7 text-[10px] rounded-full border-white/10 hover:bg-white/10"
                  >
                    Purge
                  </Button>
                </div>

                <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Watchlist Titles</span>
                  <div className="text-xl font-black text-white mt-1 font-mono">{watchlistCount}</div>
                </div>

                <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">History Episodes</span>
                  <div className="text-xl font-black text-white mt-1 font-mono">{historyCount}</div>
                </div>
              </div>

              {/* Import / Export Library & Account Migration (Android-style XML) */}
              <div className="pt-8 pb-8 border-b border-white/[0.06] space-y-4">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                    Import / Export Library & Account Migration
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Android-style portable XML archive. Backup or restore your watchlist, continue watching milestones, settings, companions, and profile.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    onClick={() => {
                      playSquishyJelly(0.25);
                      setIsBackupModalOpen(true);
                    }}
                    className="h-10 px-5 rounded-full bg-white hover:bg-zinc-200 text-[#09090b] text-xs font-semibold transition-all border-0"
                  >
                    <KagemiIcon name="download" size={19} className="mr-2" /> Create XML Backup
                  </Button>

                  <label className="h-10 px-5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold inline-flex items-center cursor-pointer transition-colors">
                    <KagemiIcon name="upload" size={19} className="mr-2" /> Restore from XML
                    <input
                      type="file"
                      accept=".xml"
                      onChange={handleFileSelectForRestore}
                      className="hidden"
                    />
                  </label>

                  <Button
                    variant="ghost"
                    onClick={handleExportWatchlist}
                    className="h-10 px-4 rounded-full text-zinc-400 hover:text-white text-xs font-medium"
                  >
                    Legacy JSON Export
                  </Button>
                </div>
              </div>

              {/* Reset Zone */}
              <div className="pt-8 space-y-4">
                <h4 className="text-rose-300 flex items-center gap-2">
                  <KagemiIcon name="alert" size={22} className="text-rose-400 shrink-0" /> <span>Clear Zone</span>
                </h4>
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <div>
                      <h5 className="text-xs font-bold text-white">Clear Watch History</h5>
                      <p className="text-[10px] text-zinc-500">Remove all continue watching markers and episode progress stamps.</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleClearWatchHistory}
                      className="h-8 rounded-full border-red-500/20 text-red-400 hover:bg-red-500/10 text-xs font-bold"
                    >
                      Clear History
                    </Button>
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                    <div>
                      <h5 className="text-xs font-bold text-white">Factory Reset Settings</h5>
                      <p className="text-[10px] text-zinc-500">Restore all player, appearance, and audio settings to default configuration.</p>
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        if (confirm('Reset all settings to default configuration?')) {
                          resetSettings();
                        }
                      }}
                      className="h-8 rounded-full text-xs font-bold"
                    >
                      Reset All
                    </Button>
                  </div>
                </div>
              </div>
            </SectionBlock>
          )}

          {activeTab === 'guide' && (
            <SectionBlock title="User Guide & Documentation" desc="Comprehensive guide for every setting, automation, and engine option across Kagemi.">
              {/* Search & Category Filter Toolbar */}
              <div className="pb-6 border-b border-white/[0.06] space-y-3">
                <div className="relative">
                  <KagemiIcon name="search" size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                  <input
                    type="text"
                    value={guideQuery}
                    onChange={(e) => setGuideQuery(e.target.value)}
                    placeholder="Search options, skip markers, voice, audio profiles..."
                    className="w-full h-11 pl-10 pr-10 rounded-full text-white text-[13.5px] placeholder:text-zinc-500 outline-none transition-all"
                  />
                  {guideQuery && (
                    <button
                      onClick={() => setGuideQuery('')}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    >
                      <KagemiIcon name="close" size={18} />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    { id: 'all', label: 'All Manuals' },
                    { id: 'identity', label: 'Identity & Card' },
                    { id: 'playback', label: 'Omni Playback' },
                    { id: 'sound', label: 'Sound & Haptics' },
                    { id: 'telepathy', label: 'Telepathy' },
                    { id: 'mascot', label: 'Pet Companion' },
                    { id: 'mangvels', label: 'Mangvels' },
                    { id: 'flixverse', label: 'Flixverse' },
                    { id: 'donghua', label: 'Donghua' },
                    { id: 'system', label: 'Sync & Backup' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setGuideCategory(cat.id)}
                      className={cn(
                        "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer",
                        guideCategory === cat.id
                          ? "bg-white text-[#09090b]"
                          : "bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/[0.12]"
                      )}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Guide Item Cards */}
              <div className="pt-6 space-y-3">
                {SITE_GUIDES.filter((g) => {
                  const matchesCat = guideCategory === 'all' || g.category === guideCategory;
                  const matchesQuery = !guideQuery || 
                    g.title.toLowerCase().includes(guideQuery.toLowerCase()) || 
                    g.desc.toLowerCase().includes(guideQuery.toLowerCase()) || 
                    g.proTip.toLowerCase().includes(guideQuery.toLowerCase());
                  return matchesCat && matchesQuery;
                }).map((item, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] hover:border-white/15 transition-all space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{item.title}</span>
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400 border border-white/10">
                          {item.badge}
                        </span>
                      </div>
                      <span className="text-[10px] text-zinc-500 font-mono">
                        Default: <span className="text-zinc-300 font-medium">{item.defaultValue}</span>
                      </span>
                    </div>

                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {item.desc}
                    </p>

                    <div className="pt-1.5 flex items-start gap-1.5 text-[11px] text-primary/90 font-medium">
                      <span className="text-[9px] font-black uppercase tracking-wider px-1 rounded bg-primary/10 border border-primary/20 shrink-0 mt-0.5">Tip</span>
                      <span>{item.proTip}</span>
                    </div>
                  </div>
                ))}
              </div>
            </SectionBlock>
          )}
    </div>
  );

  if (!mounted) {
    return (
      <div className="w-full min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-zinc-500">
          <KagemiIcon name="refresh" size={26} className="animate-spin text-[#f3e6cc]" />
          <span className="text-[13px] font-medium text-zinc-400 settings-display">Loading settings…</span>
        </div>
      </div>
    );
  }

  const currentMenuItem = MENU_ITEMS.find(m => m.id === activeTab) || MENU_ITEMS[0];

  const handleGoBack = () => {
    playSquishyJelly(0.22);
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/home');
    }
  };

  return (
    <div className="kagemi-settings w-full px-3 sm:px-5 pt-2 pb-2 min-h-0">
      {/* ── MOBILE EXPERIENCE (< md): Airy Rounded Pill Bar with iOS Back Button ── */}
      <div className="block md:hidden w-full mb-5">
        <div
          className="sticky top-[68px] z-30 mb-4 px-2.5 py-2 rounded-full flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'rgba(20, 20, 25, 0.74)',
            backdropFilter: 'blur(26px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(26px) saturate(1.5)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 14px 36px -10px rgba(0,0,0,0.6)',
          }}
        >
          <div className="flex items-center gap-1.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              transition={{ type: "spring", stiffness: 480, damping: 20 }}
              onClick={handleGoBack}
              className="w-10 h-10 rounded-full bg-white/[0.09] hover:bg-white/[0.16] flex items-center justify-center text-white transition-colors cursor-pointer shrink-0 ios-tap"
              aria-label="Go back"
              title="Back"
            >
              <KagemiIcon name="chevron-left" size={20} strokeWidth={3} className="-ml-0.5" />
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 450, damping: 18 }}
              onClick={() => {
                playSquishyJelly(0.3);
                setIsMobileMenuOpen(true);
              }}
              className="h-10 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] flex items-center gap-2 text-[14.5px] font-semibold text-white transition-colors cursor-pointer settings-display"
              aria-label="Open Settings Menu"
            >
              <KagemiIcon name="menu" size={19} className="text-zinc-100 shrink-0" />
              <span>Menu</span>
            </motion.button>
          </div>

          <div className="flex items-center gap-2 pr-2 min-w-0">
            <KagemiIcon name={currentMenuItem.icon} size={20} active className="text-zinc-100 shrink-0" cutoutColor="#141419" />
            <span className="text-[15px] font-semibold text-white truncate max-w-[180px] settings-display">
              {currentMenuItem.label}
            </span>
          </div>
        </div>

        {/* Mobile Direct Section Content */}
        <div className="settings-mobile-content kagemi-settings-surface w-full rounded-[34px] p-6">
          {renderSectionContent()}
        </div>
      </div>

      {/* ── TABLET & DESKTOP EXPERIENCE (>= md): Expressive Borderless Master-Detail ── */}
      <div className="hidden md:flex w-full gap-7 lg:gap-10 items-start">
        {/* Frosted Ultra-Rounded Navigation Sidebar (Pinned Header + Feathered Scroll List) */}
        <motion.aside
          initial={false}
          animate={{
            width: isSidebarCollapsed ? 80 : 300,
            paddingLeft: isSidebarCollapsed ? 12 : 16,
            paddingRight: isSidebarCollapsed ? 12 : 16,
          }}
          transition={{ duration: 0.34, ease: [0.32, 0.72, 0, 1] }}
          className="kagemi-settings-surface shrink-0 sticky top-[78px] max-h-[calc(100vh-118px)] flex flex-col overflow-hidden rounded-[34px] pt-4 pb-3 select-none will-change-[width]"
        >
          {/* Pinned Non-Scrolling Header: iOS Back Button + Settings / Collapse Toggle */}
          <div className={cn("shrink-0 flex flex-col gap-2 pb-1 z-10", isSidebarCollapsed && "items-center")}>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 460, damping: 22 }}
              onClick={handleGoBack}
              title="Back"
              aria-label="Go back"
              className={cn(
                "flex items-center rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-zinc-100 hover:text-white transition-colors cursor-pointer settings-display ios-tap",
                isSidebarCollapsed ? "w-12 h-12 justify-center p-0" : "h-10 pl-2.5 pr-4 gap-1.5 w-fit"
              )}
            >
              <KagemiIcon name="chevron-left" size={20} strokeWidth={3} className="-ml-0.5 shrink-0" />
              {!isSidebarCollapsed && (
                <span className="text-[14.5px] font-semibold leading-none">Back</span>
              )}
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={toggleSidebarCollapsed}
              className={cn(
                "flex items-center cursor-pointer group select-none overflow-hidden rounded-full transition-colors",
                isSidebarCollapsed
                  ? "w-12 h-12 justify-center p-0 bg-white/[0.07] hover:bg-white/[0.14]"
                  : "w-full justify-between px-3.5 py-2.5 hover:bg-white/[0.06]"
              )}
              title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isSidebarCollapsed ? (
                <KagemiIcon name="sidebar-open" size={21} cutoutColor="#18181d" className="text-zinc-100" />
              ) : (
                <>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-white/[0.08] group-hover:bg-white/[0.14] flex items-center justify-center shrink-0 transition-colors">
                      <KagemiIcon name="sliders" size={22} cutoutColor="#18181d" className="text-zinc-100" />
                    </div>
                    <span className="text-[23px] font-semibold tracking-tight text-white settings-display overflow-hidden whitespace-nowrap">
                      Settings
                    </span>
                  </div>
                  <KagemiIcon name="sidebar-close" size={20} cutoutColor="#18181d" className="text-zinc-400 group-hover:text-white shrink-0 transition-colors" />
                </>
              )}
            </motion.button>
          </div>

          {/* Scrollable Grouped Sidebar Items with Top & Bottom Feather Edge Blend */}
          <div
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar pt-4 pb-6 space-y-5"
            style={{
              maskImage: 'linear-gradient(to bottom, transparent 0px, black 24px, black calc(100% - 28px), transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0px, black 24px, black calc(100% - 28px), transparent 100%)',
            }}
          >
            {MENU_GROUPS.map((group) => {
              const groupItems = MENU_ITEMS.filter((item) => item.group === group.id);
              return (
                <div key={group.id} className="space-y-1.5">
                  <motion.div
                    initial={false}
                    animate={{
                      opacity: isSidebarCollapsed ? 0 : 1,
                      height: isSidebarCollapsed ? 0 : "auto"
                    }}
                    transition={{ duration: 0.18 }}
                    className="overflow-hidden"
                  >
                    <div className="px-4 pb-1 text-[12.5px] font-semibold text-zinc-500 whitespace-nowrap settings-display">
                      {group.title}
                    </div>
                  </motion.div>
                  <nav className={cn("flex flex-col gap-1.5", isSidebarCollapsed && "items-center")}>
                    {groupItems.map((item) => {
                      const isActive = activeTab === item.id;
                      return (
                        <motion.button
                          key={item.id}
                          whileTap={{ scale: 0.96 }}
                          transition={{ type: "spring", stiffness: 450, damping: 22 }}
                          onClick={() => changeTab(item.id)}
                          title={isSidebarCollapsed ? item.label : undefined}
                          className={cn(
                            "flex items-center rounded-full text-left text-[15.5px] font-medium group relative cursor-pointer overflow-hidden transition-colors settings-display",
                            isSidebarCollapsed
                              ? "w-12 h-12 justify-center p-0"
                              : "w-full px-3 py-2.5",
                            isActive
                              ? "bg-white text-[#09090b] font-semibold shadow-sm"
                              : isSidebarCollapsed
                                ? "bg-white/[0.04] text-zinc-300 hover:text-white hover:bg-white/[0.12]"
                                : "text-zinc-300 hover:text-white hover:bg-white/[0.06]"
                          )}
                        >
                          {isSidebarCollapsed ? (
                            <KagemiIcon
                              name={item.icon}
                              size={21}
                              active={isActive}
                              cutoutColor={isActive ? '#ffffff' : '#18181d'}
                            />
                          ) : (
                            <div className="flex items-center min-w-0 gap-3.5">
                              <div className={cn(
                                "w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors",
                                isActive
                                  ? "bg-black/[0.08] text-[#09090b]"
                                  : "bg-white/[0.06] text-zinc-200 group-hover:text-white"
                              )}>
                                <KagemiIcon
                                  name={item.icon}
                                  size={22}
                                  active={isActive}
                                  cutoutColor={isActive ? '#ffffff' : '#18181d'}
                                />
                              </div>
                              <span className="truncate overflow-hidden whitespace-nowrap">
                                {item.label}
                              </span>
                            </div>
                          )}
                        </motion.button>
                      );
                    })}
                  </nav>
                </div>
              );
            })}
          </div>
        </motion.aside>

        {/* Borderless Master-Detail Active Content Stage */}
        <main className="flex-1 w-full min-w-0 kagemi-settings-surface rounded-[38px] p-7 lg:p-11">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
            >
              {renderSectionContent()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Compact Minimal Settings Footer */}
      <footer className="w-full mt-6 pb-4 px-1 flex flex-col sm:flex-row items-center justify-between gap-3 text-[13.5px] text-zinc-500 select-none">
        <div className="flex items-center gap-2.5">
          <span className="settings-display font-semibold text-zinc-200 text-[15px]">Kagemi</span>
          <span className="text-zinc-600">·</span>
          <span>Changes save automatically</span>
        </div>

        <button
          type="button"
          onClick={() => {
            playSquishyJelly(0.2);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="h-9 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 hover:text-white inline-flex items-center gap-1.5 text-[13px] font-medium transition-colors settings-display ios-tap cursor-pointer"
        >
          <span>Top</span>
          <KagemiIcon name="chevron-up" size={17} strokeWidth={2.7} />
        </button>
      </footer>

      {/* Mobile Frosted Slide-Out Drawer Menu */}
      {mounted && typeof window !== 'undefined' && createPortal(
        <AnimatePresence>
          {isMobileMenuOpen && (
            <div
              className="fixed inset-0 z-[100020] flex md:hidden"
              style={{
                backgroundColor: 'rgba(6, 6, 9, 0.56)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
              }}
            >
              {/* Backdrop dismiss */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0"
                onClick={() => setIsMobileMenuOpen(false)}
              />

              {/* Borderless Frosted Drawer */}
              <motion.div
                initial={{ x: '-100%', opacity: 0.4 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: '-100%', opacity: 0.4 }}
                transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
                className="w-80 max-w-[84vw] h-full p-5 flex flex-col relative z-10 rounded-r-[32px] overflow-y-auto no-scrollbar"
                style={{
                  backgroundColor: 'rgba(18, 18, 22, 0.9)',
                  backdropFilter: 'blur(32px) saturate(1.5)',
                  WebkitBackdropFilter: 'blur(32px) saturate(1.5)',
                  boxShadow: '20px 0 60px rgba(0,0,0,0.72)',
                }}
              >
                <div className="space-y-5">
                  {/* Drawer Header */}
                  <div className="flex items-center justify-between pb-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-white/[0.08] flex items-center justify-center text-white">
                        <KagemiIcon name="sliders" size={18} cutoutColor="#141419" />
                      </div>
                      <span
                        className="font-semibold text-[20px] text-white tracking-tight"
                        style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
                      >
                        Settings
                      </span>
                    </div>
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      onClick={() => {
                        playSquishyJelly(0.25);
                        setIsMobileMenuOpen(false);
                      }}
                      className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
                      aria-label="Close Menu"
                    >
                      <KagemiIcon name="close" size={18} strokeWidth={2.6} />
                    </motion.button>
                  </div>

                  {/* Categorized Menu Groups */}
                  <div className="space-y-4">
                    {MENU_GROUPS.map((group) => {
                      const groupItems = MENU_ITEMS.filter((item) => item.group === group.id);
                      return (
                        <div key={group.id} className="space-y-1">
                          <div
                            className="px-3 text-[11px] font-semibold text-zinc-500"
                            style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
                          >
                            {group.title}
                          </div>
                          <div className="space-y-0.5">
                            {groupItems.map((item) => {
                              const isActive = activeTab === item.id;
                              return (
                                <motion.button
                                  key={item.id}
                                  whileTap={{ scale: 0.96 }}
                                  onClick={() => {
                                    playSquishyJelly(0.3);
                                    changeTab(item.id);
                                    setIsMobileMenuOpen(false);
                                  }}
                                  style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
                                  className={cn(
                                    "w-full flex items-center justify-between px-3.5 py-3 rounded-full text-left text-[15.5px] font-medium transition-all",
                                    isActive
                                      ? "bg-white text-[#09090b] font-semibold"
                                      : "text-zinc-300 hover:text-white hover:bg-white/[0.07]"
                                  )}
                                >
                                  <div className="flex items-center gap-3.5 min-w-0">
                                    <div className={cn(
                                      "w-9 h-9 rounded-full flex items-center justify-center shrink-0",
                                      isActive ? "bg-black/[0.08] text-[#09090b]" : "bg-white/[0.06] text-zinc-300"
                                    )}>
                                      <KagemiIcon
                                        name={item.icon}
                                        size={21}
                                        active={isActive}
                                        cutoutColor={isActive ? '#ffffff' : '#18181d'}
                                      />
                                    </div>
                                    <span className="truncate">{item.label}</span>
                                  </div>
                                </motion.button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Account Deletion Confirmation Modal (2D Monet UI) */}
      <AnimatePresence>
        {isDeleteModalOpen && (
          <div className="fixed inset-0 z-[99990] flex items-center justify-center pt-[66px] pb-[76px] sm:pt-[70px] sm:pb-[82px] px-2 sm:px-4 md:px-6 bg-black/80 backdrop-blur-md overflow-hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 450, damping: 25 }}
              className="w-full max-w-md max-h-full overflow-y-auto no-scrollbar rounded-[28px] p-6 space-y-5 text-white"
              style={{
                backgroundColor: 'rgba(20, 20, 25, 0.92)',
                backdropFilter: 'blur(32px) saturate(1.5)',
                WebkitBackdropFilter: 'blur(32px) saturate(1.5)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1), 0 30px 90px rgba(0,0,0,0.8)',
              }}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-500/15 flex items-center justify-center text-rose-400 shrink-0">
                  <KagemiIcon name="alert" size={20} active cutoutColor="#1f1115" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Delete Operative Account</h3>
                  <p className="text-xs text-red-400/90 font-medium">Irreversible vault purge</p>
                </div>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                Warning: Erasing your operative identity is permanent. All your bookmarked anime, watch progress stamps, account credentials, and comments will be completely destroyed.
              </p>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block">
                  Type <span className="text-red-400 font-mono font-black">DELETE</span> to confirm:
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.04] border border-red-500/30 text-white text-sm focus:border-red-500 outline-none font-mono"
                  autoFocus
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setIsDeleteModalOpen(false)}
                  disabled={isDeletingAccount}
                  className="h-9 px-4 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleDeleteAccount}
                  disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                  className="h-9 px-5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-40"
                >
                  {isDeletingAccount ? "Purging Vault..." : "Erase Identity"}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* XML Backup Modal (Android-style Granular Module Selection) */}
      <AnimatePresence>
        {isBackupModalOpen && (
          <div className="fixed inset-0 z-[99990] flex items-center justify-center pt-[66px] pb-[76px] sm:pt-[70px] sm:pb-[82px] px-2 sm:px-4 md:px-6 bg-black/80 backdrop-blur-md overflow-hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 450, damping: 25 }}
              className="w-full max-w-lg max-h-full overflow-y-auto no-scrollbar rounded-[28px] p-6 space-y-5 text-white"
              style={{
                backgroundColor: 'rgba(20, 20, 25, 0.92)',
                backdropFilter: 'blur(32px) saturate(1.5)',
                WebkitBackdropFilter: 'blur(32px) saturate(1.5)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1), 0 30px 90px rgba(0,0,0,0.8)',
              }}
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-white/[0.09] flex items-center justify-center text-white shrink-0">
                    <KagemiIcon name="download" size={18} />
                  </div>
                  <div>
                    <h3 className="text-[15.5px] font-semibold text-white">Create XML Backup</h3>
                    <p className="text-[12px] text-zinc-400">Portable granular archive</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsBackupModalOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-zinc-400 hover:text-white flex items-center justify-center transition-colors"
                >
                  <KagemiIcon name="close" size={19} strokeWidth={2.6} />
                </button>
              </div>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between text-xs font-mono">
                <span className="text-zinc-400">File:</span>
                <span className="text-primary truncate max-w-[280px]">
                  kagemi_backup_{username || travellerName || 'user'}_{new Date().toISOString().split('T')[0]}.xml
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1">
                  <span>Select Modules to Package</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setBackupModules({ library: true, history: true, settings: true, companion: true, profile: true, mediaPrefs: true })}
                      className="text-primary hover:underline"
                    >
                      All
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => setBackupModules({ library: false, history: false, settings: false, companion: false, profile: false, mediaPrefs: false })}
                      className="text-zinc-400 hover:underline"
                    >
                      None
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-white/[0.04] rounded-xl bg-white/[0.02] border border-white/[0.06] p-2">
                  {[
                    { id: 'library', label: 'Watchlist & Library', desc: `${watchlistCount} bookmarked titles & scores` },
                    { id: 'history', label: 'Continue Watching & History', desc: `${historyCount} episode progress markers` },
                    { id: 'settings', label: 'Core Preferences & Video Studio', desc: 'Audio profiles, caption styles, automations' },
                    { id: 'companion', label: 'Pet Companion & Telepathy Spirit', desc: 'Active mascot perch, voice pack & volume' },
                    { id: 'profile', label: 'Profile Configurations', desc: 'Bio, avatar, gender, socials (Username excluded)' },
                    { id: 'mediaPrefs', label: 'Media Preferences', desc: 'Mangvels reader, Flixverse cinema, Donghua' },
                  ].map((mod) => (
                    <label
                      key={mod.id}
                      className="flex items-center justify-between p-2.5 rounded-lg hover:bg-white/[0.04] cursor-pointer transition-colors"
                    >
                      <div className="pr-3 min-w-0">
                        <span className="text-xs font-bold text-white block truncate">{mod.label}</span>
                        <span className="text-[10px] text-zinc-400 block truncate">{mod.desc}</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={(backupModules as any)[mod.id]}
                        onChange={(e) => setBackupModules({ ...backupModules, [mod.id]: e.target.checked })}
                        className="w-4 h-4 rounded border-white/20 bg-white/5 text-primary accent-primary cursor-pointer shrink-0"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setIsBackupModalOpen(false)}
                  className="h-9 px-4 rounded-full text-zinc-400 hover:text-white text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleGenerateXmlBackup}
                  className="h-9 px-6 rounded-full bg-primary hover:bg-primary/90 text-white text-xs font-bold shadow-md"
                >
                  Download XML Backup
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* XML Restore Modal (Android-style Granular Restoration) */}
      <AnimatePresence>
        {isRestoreModalOpen && parsedBackupData && (
          <div className="fixed inset-0 z-[99990] flex items-center justify-center pt-[66px] pb-[76px] sm:pt-[70px] sm:pb-[82px] px-2 sm:px-4 md:px-6 bg-black/80 backdrop-blur-md overflow-hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 450, damping: 25 }}
              className="w-full max-w-lg max-h-full overflow-y-auto no-scrollbar rounded-[28px] p-6 space-y-5 text-white"
              style={{
                backgroundColor: 'rgba(20, 20, 25, 0.92)',
                backdropFilter: 'blur(32px) saturate(1.5)',
                WebkitBackdropFilter: 'blur(32px) saturate(1.5)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1), 0 30px 90px rgba(0,0,0,0.8)',
              }}
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#f3e6cc]/15 flex items-center justify-center text-[#f3e6cc] shrink-0">
                    <KagemiIcon name="upload" size={18} />
                  </div>
                  <div>
                    <h3 className="text-[15.5px] font-semibold text-white">Restore from XML Archive</h3>
                    <p className="text-[12px] text-zinc-400">
                      From @{parsedBackupData.metadata.sourceUser || 'Unknown'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setIsRestoreModalOpen(false);
                    setParsedBackupData(null);
                  }}
                  className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-zinc-400 hover:text-white flex items-center justify-center transition-colors"
                >
                  <KagemiIcon name="close" size={19} strokeWidth={2.6} />
                </button>
              </div>

              <div className="p-4 rounded-[22px] bg-[#f3e6cc]/10 text-[#f3e6cc] text-[13.5px] leading-relaxed">
                Account Protection: Your current username (<strong>@{username || travellerName || 'user'}</strong>) will remain untouched during this restoration.
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1 block">
                  Select Modules to Restore
                </span>

                <div className="divide-y divide-white/[0.04] rounded-xl bg-white/[0.02] border border-white/[0.06] p-2 max-h-60 overflow-y-auto">
                  {parsedBackupData.hasLibrary && (
                    <label className="flex items-center justify-between p-2.5 rounded-lg hover:bg-white/[0.04] cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">Watchlist & Library</span>
                        <span className="text-[10px] text-zinc-400 block">{parsedBackupData.library?.length || 0} titles</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={restoreModules.library}
                        onChange={(e) => setRestoreModules({ ...restoreModules, library: e.target.checked })}
                        className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                      />
                    </label>
                  )}

                  {parsedBackupData.hasHistory && (
                    <label className="flex items-center justify-between p-2.5 rounded-lg hover:bg-white/[0.04] cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">Continue Watching & History</span>
                        <span className="text-[10px] text-zinc-400 block">{parsedBackupData.history?.length || 0} progress markers</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={restoreModules.history}
                        onChange={(e) => setRestoreModules({ ...restoreModules, history: e.target.checked })}
                        className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                      />
                    </label>
                  )}

                  {parsedBackupData.hasSettings && (
                    <label className="flex items-center justify-between p-2.5 rounded-lg hover:bg-white/[0.04] cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">Core Preferences & Video Studio</span>
                        <span className="text-[10px] text-zinc-400 block">Player automations, audio profiles</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={restoreModules.settings}
                        onChange={(e) => setRestoreModules({ ...restoreModules, settings: e.target.checked })}
                        className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                      />
                    </label>
                  )}

                  {parsedBackupData.hasCompanion && (
                    <label className="flex items-center justify-between p-2.5 rounded-lg hover:bg-white/[0.04] cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">Pet Companion & Voice Spirit</span>
                        <span className="text-[10px] text-zinc-400 block">Mascot configuration & companion</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={restoreModules.companion}
                        onChange={(e) => setRestoreModules({ ...restoreModules, companion: e.target.checked })}
                        className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                      />
                    </label>
                  )}

                  {parsedBackupData.hasProfile && (
                    <label className="flex items-center justify-between p-2.5 rounded-lg hover:bg-white/[0.04] cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">Profile Identity & Social Connections</span>
                        <span className="text-[10px] text-zinc-400 block">Bio, avatar, gender, socials (Username preserved)</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={restoreModules.profile}
                        onChange={(e) => setRestoreModules({ ...restoreModules, profile: e.target.checked })}
                        className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                      />
                    </label>
                  )}

                  {parsedBackupData.hasMediaPrefs && (
                    <label className="flex items-center justify-between p-2.5 rounded-lg hover:bg-white/[0.04] cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">Media Preferences</span>
                        <span className="text-[10px] text-zinc-400 block">Mangvels, Flixverse, Donghua settings</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={restoreModules.mediaPrefs}
                        onChange={(e) => setRestoreModules({ ...restoreModules, mediaPrefs: e.target.checked })}
                        className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                      />
                    </label>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setIsRestoreModalOpen(false);
                    setParsedBackupData(null);
                  }}
                  disabled={isRestoring}
                  className="h-9 px-4 rounded-full text-zinc-400 hover:text-white text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleExecuteRestore}
                  disabled={isRestoring}
                  className="h-10 px-6 rounded-full bg-[#f3e6cc] hover:bg-[#faf3e5] text-[#161412] text-[13.5px] font-semibold"
                >
                  {isRestoring ? "Restoring..." : "Execute Restore"}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AvatarSelectorModal
        isOpen={avatarModalOpen}
        onClose={() => setAvatarModalOpen(false)}
        onSelect={(url) => {
          if (isAuthenticated) setAvatarUrl(url);
          else setTravellerAvatar(url);
          setAvatarModalOpen(false);
        }}
      />
    </div>
  );
}

// ── REUSABLE UI PRIMITIVES (Clean & Minimal, Anti-Container Compliant) ──────────────

function SectionBlock({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="space-y-9">
      <div className="space-y-2 pb-1">
        <h2
          className="text-[32px] sm:text-[38px] font-semibold tracking-tight text-white leading-[1.12]"
          style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
        >
          {title}
        </h2>
        <p
          className="text-[15.5px] sm:text-[16.5px] text-zinc-400 font-medium max-w-2xl leading-relaxed"
          style={{ fontFamily: 'var(--font-m3-body), var(--font-poppins), ui-rounded, sans-serif' }}
        >
          {desc}
        </p>
      </div>
      <div className="space-y-9">{children}</div>
    </div>
  );
}

function ToggleItem({ title, desc, checked, onChange }: { title: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <motion.div
      whileTap={{ scale: 0.99 }}
      transition={{ type: "spring", stiffness: 500, damping: 26 }}
      onClick={() => {
        playSquishyJelly(0.28);
        onChange(!checked);
      }}
      className="flex items-center justify-between py-4 sm:py-5 gap-5 group cursor-pointer select-none"
    >
      <div className="pr-3">
        <h5
          className="text-[16px] sm:text-[16.5px] font-semibold text-zinc-100 group-hover:text-white transition-colors"
          style={{ fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' }}
        >
          {title}
        </h5>
        <p
          className="text-[13.5px] sm:text-[14px] text-zinc-400 mt-1 leading-relaxed font-medium"
          style={{ fontFamily: 'var(--font-m3-body), var(--font-poppins), ui-rounded, sans-serif' }}
        >
          {desc}
        </p>
      </div>
      <div
        className={cn(
          "w-[58px] h-[34px] rounded-full p-[4px] transition-colors duration-200 shrink-0 flex items-center",
          checked ? "bg-white" : "bg-white/[0.15]"
        )}
      >
        <motion.div
          layout
          className={cn(
            "w-[26px] h-[26px] rounded-full shadow-sm transition-colors duration-200",
            checked ? "bg-[#09090b]" : "bg-zinc-200"
          )}
          animate={{
            x: checked ? 24 : 0,
            scaleX: [1, 1.18, 0.94, 1],
            scaleY: [1, 0.86, 1.06, 1],
          }}
          transition={{
            type: "spring",
            stiffness: 520,
            damping: 26,
          }}
        />
      </div>
    </motion.div>
  );
}
