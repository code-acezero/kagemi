export interface MonetSeed {
  h: number; // 0..360
  s: number; // 0..100
}

export interface MonetPalette {
  surface: string;
  surfaceLow: string;
  surfaceContainer: string;
  surfaceHigh: string;
  surfaceHighest: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSurface: string;
  onSurfaceVariant: string;
  ambientGlow: string;
  ambientGlowSoft: string;
  seedHue: number;
}

const DEFAULT_SEED: MonetSeed = { h: 352, s: 44 };
const CACHE_KEY = 'kagemi_monet_seeds_v1';
const memCache = new Map<string, MonetSeed>();

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) return { h: 0, s: 0, l: l * 100 };

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;

  return { h: h * 360, s: s * 100, l: l * 100 };
}

export function fallbackSeedFromString(input: string): MonetSeed {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  // Curated harmonious hues (avoid harsh neon greens/yellows)
  const paletteHues = [212, 232, 256, 282, 336, 14, 34, 188, 162, 224];
  const h = paletteHues[Math.abs(hash) % paletteHues.length];
  return { h, s: 46 };
}

/**
 * Generate a complete borderless Material You (M3 Expressive) dark tonal palette
 * from a single seed hue & saturation. Tonal elevation replaces all strokes/borders.
 */
export function buildMonetPalette(seed: MonetSeed = DEFAULT_SEED): MonetPalette {
  const h = Math.round(((seed.h % 360) + 360) % 360);
  const neutralSat = clamp(Math.round(seed.s * 0.24), 10, 20);
  const accentSat = clamp(Math.round(seed.s * 1.15), 48, 76);
  const containerSat = clamp(Math.round(seed.s * 0.65), 26, 52);

  return {
    surface: `hsl(${h}, ${neutralSat}%, 6%)`,
    surfaceLow: `hsl(${h}, ${neutralSat}%, 9%)`,
    surfaceContainer: `hsl(${h}, ${neutralSat}%, 12.5%)`,
    surfaceHigh: `hsl(${h}, ${Math.max(8, neutralSat - 2)}%, 16.5%)`,
    surfaceHighest: `hsl(${h}, ${Math.max(8, neutralSat - 3)}%, 21%)`,
    primary: `hsl(${h}, ${accentSat}%, 80%)`,
    onPrimary: `hsl(${h}, ${clamp(accentSat - 10, 34, 58)}%, 12%)`,
    primaryContainer: `hsl(${h}, ${containerSat}%, 23%)`,
    onPrimaryContainer: `hsl(${h}, ${clamp(accentSat + 4, 56, 86)}%, 91%)`,
    secondaryContainer: `hsl(${(h + 24) % 360}, ${Math.round(containerSat * 0.75)}%, 18%)`,
    onSurface: `hsl(${h}, 14%, 94%)`,
    onSurfaceVariant: `hsl(${h}, 10%, 69%)`,
    ambientGlow: `hsla(${h}, ${accentSat}%, 58%, 0.22)`,
    ambientGlowSoft: `hsla(${(h + 18) % 360}, ${containerSat}%, 46%, 0.10)`,
    seedHue: h,
  };
}

export function applyMonetToElement(el: HTMLElement | null, palette: MonetPalette): void {
  if (!el) return;
  const s = el.style;
  s.setProperty('--kagemi-accent', palette.primary);
  s.setProperty('--kagemi-accent-ink', palette.onPrimary);
  s.setProperty('--kagemi-accent-soft', palette.primaryContainer);
  s.setProperty('--kagemi-ambient', palette.ambientGlow);
  s.setProperty('--kagemi-ambient-soft', palette.ambientGlowSoft);
  s.setProperty('--exp-cream', palette.primary);
  s.setProperty('--exp-cream-ink', palette.onPrimary);
  s.setProperty('--exp-ambient', palette.ambientGlow);
  s.setProperty('--exp-ambient-soft', palette.ambientGlowSoft);
  s.setProperty('--m3-surface', palette.surface);
  s.setProperty('--m3-surface-low', palette.surfaceLow);
  s.setProperty('--m3-surface-container', palette.surfaceContainer);
  s.setProperty('--m3-surface-high', palette.surfaceHigh);
  s.setProperty('--m3-surface-highest', palette.surfaceHighest);
  s.setProperty('--m3-primary', palette.primary);
  s.setProperty('--m3-on-primary', palette.onPrimary);
  s.setProperty('--m3-primary-container', palette.primaryContainer);
  s.setProperty('--m3-on-primary-container', palette.onPrimaryContainer);
  s.setProperty('--m3-secondary-container', palette.secondaryContainer);
  s.setProperty('--m3-on-surface', palette.onSurface);
  s.setProperty('--m3-on-surface-variant', palette.onSurfaceVariant);
  s.setProperty('--m3-ambient', palette.ambientGlow);
  s.setProperty('--m3-ambient-soft', palette.ambientGlowSoft);
}

const SCOPED_MONET_VARS = [
  '--kagemi-accent',
  '--kagemi-accent-ink',
  '--kagemi-accent-soft',
  '--kagemi-ambient',
  '--kagemi-ambient-soft',
  '--exp-cream',
  '--exp-cream-ink',
  '--exp-ambient',
  '--exp-ambient-soft',
  '--m3-primary',
  '--m3-on-primary',
  '--m3-primary-container',
  '--m3-on-primary-container',
  '--m3-ambient',
  '--m3-ambient-soft',
];

/** Clears scoped Monet variables on an element so it falls back to the main site default accent. */
export function resetMonetOnElement(el: HTMLElement | null): void {
  if (!el) return;
  const s = el.style;
  for (const v of SCOPED_MONET_VARS) s.removeProperty(v);
}

const GLOBAL_MONET_VARS = [
  '--kagemi-accent',
  '--kagemi-accent-ink',
  '--kagemi-accent-soft',
  '--kagemi-ambient',
  '--kagemi-ambient-soft',
  '--m3-primary',
  '--m3-on-primary',
  '--m3-primary-container',
  '--m3-on-primary-container',
  '--m3-ambient',
  '--m3-ambient-soft',
];

/**
 * Apply media-derived Monet accent colors globally on `:root` so
 * pages, pills, buttons, and ambient washes adapt together smoothly.
 */
export function applyGlobalMonet(palette: MonetPalette): void {
  if (typeof document === 'undefined') return;
  const s = document.documentElement.style;
  s.setProperty('--kagemi-accent', palette.primary);
  s.setProperty('--kagemi-accent-ink', palette.onPrimary);
  s.setProperty('--kagemi-accent-soft', palette.primaryContainer);
  s.setProperty('--kagemi-ambient', palette.ambientGlow);
  s.setProperty('--kagemi-ambient-soft', palette.ambientGlowSoft);
  s.setProperty('--m3-primary', palette.primary);
  s.setProperty('--m3-on-primary', palette.onPrimary);
  s.setProperty('--m3-primary-container', palette.primaryContainer);
  s.setProperty('--m3-on-primary-container', palette.onPrimaryContainer);
  s.setProperty('--m3-ambient', palette.ambientGlow);
  s.setProperty('--m3-ambient-soft', palette.ambientGlowSoft);
}

/** Restore default monochrome/cream accents when leaving a Monet-driven page. */
export function resetGlobalMonet(): void {
  if (typeof document === 'undefined') return;
  const s = document.documentElement.style;
  for (const v of GLOBAL_MONET_VARS) s.removeProperty(v);
}

function readStoredCache(): Record<string, MonetSeed> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(CACHE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function persistSeed(key: string, seed: MonetSeed): void {
  memCache.set(key, seed);
  if (typeof window === 'undefined') return;
  try {
    const store = readStoredCache();
    store[key] = seed;
    const keys = Object.keys(store);
    if (keys.length > 60) {
      keys.slice(0, keys.length - 60).forEach((k) => delete store[k]);
    }
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

/**
 * Extract the dominant vibrant Monet seed hue/saturation from a media image URL
 * using a tiny (~2KB) allowlisted proxy thumbnail to stay CORS-safe and instant.
 */
export async function extractMonetSeed(
  imageUrl?: string,
  cacheKey?: string,
  fallbackLabel = 'flixverse'
): Promise<MonetSeed> {
  const key = cacheKey || imageUrl || fallbackLabel;
  const memHit = memCache.get(key);
  if (memHit) return memHit;

  if (typeof window !== 'undefined') {
    const stored = readStoredCache()[key];
    if (stored && Number.isFinite(stored.h) && Number.isFinite(stored.s)) {
      memCache.set(key, stored);
      return stored;
    }
  }

  if (!imageUrl || typeof window === 'undefined') {
    return fallbackSeedFromString(fallbackLabel);
  }

  const proxyUrl = `/api/monet?u=${encodeURIComponent(imageUrl)}`;

  try {
    const seed = await new Promise<MonetSeed>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => reject(new Error('timeout')), 3500);

      img.onload = () => {
        clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          const size = 28;
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return reject(new Error('no ctx'));

          ctx.drawImage(img, 0, 0, size, size);
          const { data } = ctx.getImageData(0, 0, size, size);

          // Bucket hue weighted by saturation & mid-luminance (Material You Monet scoring)
          const bins = new Float32Array(36);
          const satSums = new Float32Array(36);
          const counts = new Float32Array(36);

          for (let i = 0; i < data.length; i += 4) {
            const a = data[i + 3];
            if (a < 180) continue;
            const { h, s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2]);
            if (l < 12 || l > 90 || s < 14) continue;

            const bucket = Math.floor(h / 10) % 36;
            const lumWeight = 1 - Math.abs(l - 48) / 52;
            const weight = (s / 100) * (s / 100) * Math.max(0.15, lumWeight);
            bins[bucket] += weight;
            satSums[bucket] += s * weight;
            counts[bucket] += weight;
          }

          let bestBucket = -1;
          let bestWeight = 0;
          for (let b = 0; b < 36; b++) {
            // Smooth with adjacent buckets for hue stability
            const smoothed = bins[b] + 0.45 * bins[(b + 35) % 36] + 0.45 * bins[(b + 1) % 36];
            if (smoothed > bestWeight) {
              bestWeight = smoothed;
              bestBucket = b;
            }
          }

          if (bestBucket === -1 || counts[bestBucket] === 0) {
            return resolve(fallbackSeedFromString(fallbackLabel));
          }

          const h = bestBucket * 10 + 5;
          const avgSat = satSums[bestBucket] / counts[bestBucket];
          resolve({ h, s: clamp(Math.round(avgSat), 36, 72) });
        } catch (err) {
          reject(err);
        }
      };

      img.onerror = () => {
        clearTimeout(timer);
        reject(new Error('img error'));
      };

      img.src = proxyUrl;
    });

    persistSeed(key, seed);
    return seed;
  } catch {
    return fallbackSeedFromString(fallbackLabel);
  }
}
