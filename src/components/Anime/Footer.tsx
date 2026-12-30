"use client";

import React, { memo } from 'react';
import Link from 'next/link';
import ShadowLogo from '@/components/UIx/ShadowLogo';
import AdsterraNativeBanner from '@/components/Ads/AdsterraNativeBanner';
import { playGummyTap } from '@/lib/audioManager';
import { useSettings } from '@/hooks/useSettings';
import { cn } from '@/lib/utils';
import KagemiIcon from '@/components/UIx/KagemiIcons';

const FOOTER_GROUPS = [
  {
    title: 'Discover',
    links: [
      { label: 'Anime', href: '/explore?library=anime' },
      { label: 'Manga & Novels', href: '/manga' },
      { label: 'Flixverse', href: '/cinema' },
      { label: 'Donghua', href: '/donghua' },
      { label: 'Hindi Vault', href: '/hindi' },
    ],
  },
  {
    title: 'Community',
    links: [
      { label: 'Schedule', href: '/schedule' },
      { label: 'Watch Parties', href: '/rooms' },
      { label: 'Social', href: '/social' },
      { label: 'Visual Search', href: '/ai/imagesearch' },
      { label: 'Watchlist', href: '/watchlist' },
    ],
  },
  {
    title: 'Info',
    links: [
      { label: 'DMCA', href: '/settings' },
      { label: 'Terms', href: '/settings' },
      { label: 'Privacy', href: '/settings' },
      { label: 'Disclaimer', href: '/settings' },
      { label: 'Settings', href: '/settings' },
    ],
  },
];

function FooterComponent({
  hideAds = false,
  compact = false,
}: {
  hideAds?: boolean;
  compact?: boolean;
} = {}) {
  const { settings } = useSettings();
  const isLight = settings?.themeMode === 'light';
  const currentYear = new Date().getFullYear();

  const displayFont = {
    fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif',
  };
  const bodyFont = {
    fontFamily: 'var(--font-m3-body), var(--font-poppins), ui-rounded, sans-serif',
  };

  if (compact) {
    const compactLinks = [
      { label: 'Home', href: '/home' },
      { label: 'Explore', href: '/explore' },
      { label: 'Manga', href: '/manga' },
      { label: 'Schedule', href: '/schedule' },
      { label: 'Shorts', href: '/shorts' },
      { label: 'Settings', href: '/settings' },
    ];

    return (
      <footer
        className={cn(
          'relative w-full pb-24 pt-6 sm:pb-8 select-none',
          isLight ? 'text-zinc-500' : 'text-white/40'
        )}
        style={bodyFont}
      >
        <div className="flex w-full flex-col items-center justify-between gap-3 border-t border-white/[0.05] px-3 pt-5 sm:flex-row sm:px-5">
          <Link
            href="/home"
            onClick={() => playGummyTap()}
            className="inline-flex items-center gap-2 text-[13px] font-medium text-white/75 transition-colors hover:text-white"
          >
            <ShadowLogo size="w-5 h-5" />
            <span style={displayFont} className="font-semibold">
              Kagemi
            </span>
            <span className="text-white/30">·</span>
            <span className="text-[12px] text-white/40">© {currentYear}</span>
          </Link>

          <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[12.5px] font-medium">
            {compactLinks.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => playGummyTap()}
                className={cn(
                  'transition-colors',
                  isLight ? 'hover:text-[#09090b]' : 'hover:text-white'
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    );
  }

  const scrollToTop = () => {
    playGummyTap();
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.documentElement?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <footer
      className={cn(
        'relative w-full mt-8 md:mt-10 pb-5 md:pb-6 select-none overflow-hidden',
        isLight ? 'text-zinc-600' : 'text-zinc-400'
      )}
      style={{
        background: isLight
          ? 'linear-gradient(to bottom, transparent 0%, rgba(244,244,245,0.92) 22%, #f4f4f5 100%)'
          : 'linear-gradient(to bottom, transparent 0%, rgba(16,16,20,0.86) 24%, #0c0c0f 100%)',
      }}
    >
      {/* Subtle monochrome-mint atmospheric wash (zero hard edges) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 left-6 w-[380px] h-[180px] rounded-full blur-[90px] opacity-30"
        style={{
          background: isLight
            ? 'radial-gradient(circle, rgba(20,184,166,0.16) 0%, transparent 72%)'
            : 'radial-gradient(circle, rgba(20,184,166,0.18) 0%, transparent 72%)',
        }}
      />

      {/* Full-width container aligned strictly with TopNav (w-full px-3 sm:px-5) */}
      <div className="relative z-10 w-full px-3 sm:px-5 pt-10 md:pt-12">
        {/* Borderless Sponsored Slot (transition zone above footer) */}
        {!hideAds && (
          <div className="mb-10 md:mb-12">
            <AdsterraNativeBanner location="general" format="native" />
          </div>
        )}

        {/* Main Editorial Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 md:gap-8">
          {/* Brand Column */}
          <div className="md:col-span-5 flex flex-col items-start gap-4">
            <Link
              href="/home"
              onClick={() => playGummyTap()}
              className="inline-flex items-center gap-3 outline-none ios-tap"
            >
              <ShadowLogo size="w-9 h-9" />
              <span
                style={displayFont}
                className={cn(
                  'text-[22px] font-semibold tracking-tight leading-none',
                  isLight ? 'text-[#09090b]' : 'text-white'
                )}
              >
                Kagemi
              </span>
            </Link>

            <p
              style={bodyFont}
              className={cn(
                'text-[14px] leading-relaxed max-w-sm font-medium',
                isLight ? 'text-zinc-600' : 'text-zinc-400'
              )}
            >
              Anime, manga, dramas, and cinema gathered in one calm, fluid space.
            </p>

            <button
              type="button"
              onClick={scrollToTop}
              style={displayFont}
              className={cn(
                'mt-1 h-9 px-4 rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium ios-tap transition-colors',
                isLight
                  ? 'bg-black/[0.06] hover:bg-black/[0.11] text-[#09090b]'
                  : 'bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100'
              )}
              title="Back to top"
            >
              <span>Back to top</span>
              <KagemiIcon name="chevron-up" size={14} strokeWidth={2.7} />
            </button>
          </div>

          {/* 3 Clean Typography-First Columns */}
          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8">
            {FOOTER_GROUPS.map((group) => (
              <div key={group.title} className="flex flex-col gap-3">
                <h4
                  style={displayFont}
                  className={cn(
                    'text-[14.5px] font-semibold tracking-tight leading-none',
                    isLight ? 'text-[#09090b]' : 'text-white'
                  )}
                >
                  {group.title}
                </h4>
                <ul className="flex flex-col gap-2">
                  {group.links.map((item) => (
                    <li key={item.label}>
                      <Link
                        href={item.href}
                        onClick={() => playGummyTap()}
                        style={bodyFont}
                        className={cn(
                          'text-[13.5px] font-medium transition-colors leading-snug inline-block',
                          isLight
                            ? 'text-zinc-600 hover:text-[#09090b]'
                            : 'text-zinc-400 hover:text-white'
                        )}
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Quiet Bottom Line (zero border box, zero status dots) */}
        <div
          style={bodyFont}
          className={cn(
            'mt-12 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12.5px] font-medium',
            isLight ? 'text-zinc-500' : 'text-zinc-500'
          )}
          >
          <span>© {currentYear} Kagemi</span>
          <span>Kagemi does not own, host, or store any media files on its servers.</span>
        </div>
      </div>
    </footer>
  );
}

const Footer = memo(FooterComponent);
export default Footer;
