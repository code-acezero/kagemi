import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/lib/site-config';

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : '') ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
  'https://kagemigo.vercel.app'
).replace(/\/+$/, '');

export interface SmartPageSeoOptions {
  /** Short page title WITHOUT "| Kagemi" (root template appends it once) */
  title: string;
  /** Concise description (recommended 110–160 chars) */
  description: string;
  /** Canonical path starting with "/", e.g. "/anime" */
  path: string;
  /** Optional focused keywords (kept lean, no stuffing) */
  keywords?: string[];
  /** Optional custom OG image path or absolute URL */
  image?: string;
  /** Set true on private/utility/duplicate routes */
  noIndex?: boolean;
  /** Optional absolute title override (bypasses root "%s | Kagemi" template) */
  absoluteTitle?: boolean;
  /** Open Graph type */
  type?: 'website' | 'article' | 'video.movie' | 'video.episode';
}

/**
 * Strips any accidental trailing "| Kagemi" / "- Kagemi" suffixes so the root
 * template never emits duplicate "Page | Kagemi | Kagemi" titles.
 */
export function cleanSeoTitle(raw: string): string {
  return (raw || SITE_CONFIG.name)
    .replace(/\s*[|—–,-]\s*Kagemi\s*$/i, '')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCanonical(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return cleanPath === '/' ? SITE_URL : `${SITE_URL}${cleanPath.replace(/\/+$/, '')}`;
}

export function buildPageMetadata(opts: SmartPageSeoOptions): Metadata {
  const cleanTitle = cleanSeoTitle(opts.title);
  const fullTitle = opts.absoluteTitle
    ? cleanTitle
    : `${cleanTitle}, ${SITE_CONFIG.name}`;
  const canonical = normalizeCanonical(opts.path);
  const ogImage = opts.image
    ? opts.image.startsWith('http')
      ? opts.image
      : `${SITE_URL}${opts.image.startsWith('/') ? '' : '/'}${opts.image}`
    : `${SITE_URL}${SITE_CONFIG.ogImage}`;

  return {
    title: opts.absoluteTitle ? { absolute: cleanTitle } : cleanTitle,
    description: opts.description,
    ...(opts.keywords && opts.keywords.length > 0 ? { keywords: opts.keywords } : {}),
    alternates: {
      canonical,
    },
    robots: opts.noIndex
      ? { index: false, follow: false, nocache: true }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            'max-video-preview': -1,
            'max-image-preview': 'large',
            'max-snippet': -1,
          },
        },
    openGraph: {
      type: opts.type || 'website',
      url: canonical,
      siteName: SITE_CONFIG.name,
      title: fullTitle,
      description: opts.description,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          type: ogImage.endsWith('.png') ? 'image/png' : 'image/jpeg',
          alt: fullTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description: opts.description,
      images: [ogImage],
    },
  };
}

export interface SeoAuditResult {
  ok: boolean;
  warnings: string[];
}

/**
 * Lightweight self-audit helper for route metadata hygiene.
 */
export function auditPageSeo(opts: SmartPageSeoOptions): SeoAuditResult {
  const warnings: string[] = [];
  const t = cleanSeoTitle(opts.title);
  if (t.length < 4 || t.length > 62) {
    warnings.push(`Title length ${t.length} outside optimal 4-62 chars: "${t}"`);
  }
  if (/kagemi\s*\|\s*kagemi/i.test(opts.title)) {
    warnings.push(`Duplicate brand suffix in title: "${opts.title}"`);
  }
  if (opts.description.length < 50 || opts.description.length > 170) {
    warnings.push(`Description length ${opts.description.length} outside optimal 50-170 chars`);
  }
  if (!opts.path.startsWith('/')) {
    warnings.push(`Canonical path should start with "/": "${opts.path}"`);
  }
  return { ok: warnings.length === 0, warnings };
}
