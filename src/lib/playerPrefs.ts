// src/lib/playerPrefs.ts
// Single source of truth for OmniPlayer & Settings caption/playback preferences.
// Provides real-time two-way sync across same-tab components (CustomEvent)
// and across browser tabs (BroadcastChannel + storage event).

export const PLAYER_PREFS_STORAGE_KEY = 'shadow_player_prefs';
export const PLAYER_PREFS_EVENT = 'update_player_prefs';
export const PLAYER_PREFS_CHANNEL = 'kagemi_player_prefs_v1';

export type SubColorKey = 'White' | 'Yellow' | 'Cyan' | 'Red' | 'Green' | 'Purple' | 'Black';
export type SubSizeKey = 'Small' | 'Medium' | 'Large' | 'Huge';
export type SubBgKey = 'None' | 'Outline' | 'Box' | 'Blur' | 'Bar';
export type SubFontKey = 'Anime' | 'Manga' | 'Sans' | 'Serif' | 'Mono' | 'Hand';
export type SubLiftKey = 'Bottom' | 'Middle' | 'High';

export interface SubStylePrefs {
  color: SubColorKey;
  size: SubSizeKey;
  bg: SubBgKey;
  font: SubFontKey;
  lift: SubLiftKey;
  opacity: number;
}

export interface UnifiedPlayerPrefs {
  subStyle: SubStylePrefs;
  doubleTapMode: 'seek' | 'playpause' | 'fullscreen';
  verticalGesture: 'vol_bright' | 'fullscreen' | 'none';
  horizontalGesture: 'seek' | 'nav' | 'volume' | 'none';
  autoSkip: boolean;
  autoSkipOutro: boolean;
  autoPlay: boolean;
}

export const SUB_COLOR_MAP: Record<SubColorKey, string> = {
  White: '#ffffff',
  Yellow: '#fbbf24',
  Cyan: '#22d3ee',
  Red: '#f87171',
  Green: '#4ade80',
  Purple: '#c084fc',
  Black: '#000000',
};

export const SUB_FONT_OPTIONS: Array<{ id: SubFontKey; label: string; hint: string }> = [
  { id: 'Anime', label: 'Anime', hint: 'Rounded Display' },
  { id: 'Manga', label: 'Manga', hint: 'Stylized Print' },
  { id: 'Sans', label: 'Sans', hint: 'Clean Modern' },
  { id: 'Serif', label: 'Serif', hint: 'Classic Literary' },
  { id: 'Mono', label: 'Mono', hint: 'Fixed Width' },
  { id: 'Hand', label: 'Hand', hint: 'Brush Script' },
];

export const SUB_BG_OPTIONS: Array<{ id: SubBgKey; label: string; hint: string }> = [
  { id: 'None', label: 'None', hint: 'Pure text' },
  { id: 'Outline', label: 'Outline', hint: 'Soft shadow' },
  { id: 'Box', label: 'Box', hint: 'Tinted backing' },
  { id: 'Blur', label: 'Blur', hint: 'Frosted glass' },
  { id: 'Bar', label: 'Bar', hint: 'Full-width strip' },
];

export const SUB_SIZE_OPTIONS: SubSizeKey[] = ['Small', 'Medium', 'Large', 'Huge'];
export const SUB_LIFT_OPTIONS: SubLiftKey[] = ['Bottom', 'Middle', 'High'];

export const DEFAULT_UNIFIED_SUB_STYLE: SubStylePrefs = {
  color: 'White',
  size: 'Medium',
  bg: 'Outline',
  font: 'Anime',
  lift: 'Middle',
  opacity: 75,
};

export const DEFAULT_UNIFIED_PLAYER_PREFS: UnifiedPlayerPrefs = {
  subStyle: DEFAULT_UNIFIED_SUB_STYLE,
  doubleTapMode: 'seek',
  verticalGesture: 'vol_bright',
  horizontalGesture: 'seek',
  autoSkip: true,
  autoSkipOutro: true,
  autoPlay: true,
};

function normalizeFont(raw: unknown): SubFontKey {
  if (raw === 'Rounded') return 'Anime';
  if (typeof raw === 'string' && SUB_FONT_OPTIONS.some((o) => o.id === raw)) {
    return raw as SubFontKey;
  }
  return 'Anime';
}

export function normalizePlayerPrefs(raw?: any): UnifiedPlayerPrefs {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawSub = src.subStyle && typeof src.subStyle === 'object' ? src.subStyle : {};

  // Support migrating legacy Settings keys (captionSize, captionColor, captionBg, captionFont)
  const legacySizeMap: Record<string, SubSizeKey> = {
    small: 'Small',
    medium: 'Medium',
    large: 'Large',
    'x-large': 'Huge',
  };
  const legacyBgMap: Record<string, SubBgKey> = {
    transparent: 'None',
    'semi-black': 'Box',
    'solid-black': 'Bar',
    blur: 'Blur',
  };
  const legacyFontMap: Record<string, SubFontKey> = {
    sans: 'Sans',
    serif: 'Serif',
    mono: 'Mono',
    anime: 'Anime',
    manga: 'Manga',
  };
  const legacyColorMap: Record<string, SubColorKey> = {
    '#ffffff': 'White',
    '#fbbf24': 'Yellow',
    '#22d3ee': 'Cyan',
    '#f87171': 'Red',
    '#4ade80': 'Green',
    '#c084fc': 'Purple',
    '#000000': 'Black',
  };

  const color: SubColorKey =
    rawSub.color && rawSub.color in SUB_COLOR_MAP
      ? rawSub.color
      : legacyColorMap[String(src.captionColor || '').toLowerCase()] || DEFAULT_UNIFIED_SUB_STYLE.color;

  const size: SubSizeKey =
    SUB_SIZE_OPTIONS.includes(rawSub.size)
      ? rawSub.size
      : legacySizeMap[String(src.captionSize || '').toLowerCase()] || DEFAULT_UNIFIED_SUB_STYLE.size;

  const bg: SubBgKey =
    SUB_BG_OPTIONS.some((o) => o.id === rawSub.bg)
      ? rawSub.bg
      : legacyBgMap[String(src.captionBg || '').toLowerCase()] || DEFAULT_UNIFIED_SUB_STYLE.bg;

  const font: SubFontKey = rawSub.font
    ? normalizeFont(rawSub.font)
    : legacyFontMap[String(src.captionFont || '').toLowerCase()] || DEFAULT_UNIFIED_SUB_STYLE.font;

  const lift: SubLiftKey = SUB_LIFT_OPTIONS.includes(rawSub.lift)
    ? rawSub.lift
    : DEFAULT_UNIFIED_SUB_STYLE.lift;

  const opacityNum = Number(rawSub.opacity);
  const opacity = Number.isFinite(opacityNum) ? Math.max(0, Math.min(100, Math.round(opacityNum))) : 75;

  return {
    subStyle: { color, size, bg, font, lift, opacity },
    doubleTapMode: src.doubleTapMode || DEFAULT_UNIFIED_PLAYER_PREFS.doubleTapMode,
    verticalGesture: src.verticalGesture || DEFAULT_UNIFIED_PLAYER_PREFS.verticalGesture,
    horizontalGesture: src.horizontalGesture || DEFAULT_UNIFIED_PLAYER_PREFS.horizontalGesture,
    autoSkip: typeof src.autoSkip === 'boolean' ? src.autoSkip : DEFAULT_UNIFIED_PLAYER_PREFS.autoSkip,
    autoSkipOutro:
      typeof src.autoSkipOutro === 'boolean' ? src.autoSkipOutro : DEFAULT_UNIFIED_PLAYER_PREFS.autoSkipOutro,
    autoPlay: typeof src.autoPlay === 'boolean' ? src.autoPlay : DEFAULT_UNIFIED_PLAYER_PREFS.autoPlay,
  };
}

export function readPlayerPrefs(): UnifiedPlayerPrefs {
  if (typeof window === 'undefined') return DEFAULT_UNIFIED_PLAYER_PREFS;
  try {
    const raw = localStorage.getItem(PLAYER_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_UNIFIED_PLAYER_PREFS;
    return normalizePlayerPrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_UNIFIED_PLAYER_PREFS;
  }
}

export function writePlayerPrefs(
  patch: Partial<Omit<UnifiedPlayerPrefs, 'subStyle'>> & { subStyle?: Partial<SubStylePrefs> }
): UnifiedPlayerPrefs {
  const current = readPlayerPrefs();
  const next: UnifiedPlayerPrefs = {
    ...current,
    ...patch,
    subStyle: {
      ...current.subStyle,
      ...(patch.subStyle || {}),
    },
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PLAYER_PREFS_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(PLAYER_PREFS_EVENT, { detail: { playerPrefs: next } }));
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(PLAYER_PREFS_CHANNEL);
        ch.postMessage({ type: 'PLAYER_PREFS_UPDATED', playerPrefs: next });
        ch.close();
      }
    } catch {}
  }

  return next;
}

export function subscribePlayerPrefs(callback: (prefs: UnifiedPlayerPrefs) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleLocalEvent = (e: Event) => {
    const detail = (e as CustomEvent)?.detail;
    if (detail?.playerPrefs) {
      callback(normalizePlayerPrefs(detail.playerPrefs));
    } else {
      callback(readPlayerPrefs());
    }
  };

  const handleStorage = (e: StorageEvent) => {
    if (e.key === PLAYER_PREFS_STORAGE_KEY) {
      callback(readPlayerPrefs());
    }
  };

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(PLAYER_PREFS_CHANNEL);
      channel.onmessage = (ev) => {
        if (ev.data?.type === 'PLAYER_PREFS_UPDATED' && ev.data?.playerPrefs) {
          callback(normalizePlayerPrefs(ev.data.playerPrefs));
        }
      };
    }
  } catch {}

  window.addEventListener(PLAYER_PREFS_EVENT, handleLocalEvent);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(PLAYER_PREFS_EVENT, handleLocalEvent);
    window.removeEventListener('storage', handleStorage);
    try {
      channel?.close();
    } catch {}
  };
}
