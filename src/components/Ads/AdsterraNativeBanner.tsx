"use client";

import React, { useState, useEffect, useRef } from 'react';
import { adManager, AdsConfig } from '@/lib/adManager';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { playGummyTap } from '@/lib/audioManager';

interface AdsterraNativeBannerProps {
  location?: 'watch' | 'download' | 'otakuverse' | 'general';
  format?: '728x90' | '300x250' | 'native';
  className?: string;
}

/**
 * Symmetrical, non-intrusive Nholm UI Sponsored Strip.
 * - Sits cleanly in natural transition bands (e.g. above the footer).
 * - Never blocks playback, never uses popups/interstitials, and stays dismissible per session.
 * - Monet-adaptive accent CTA matches the active page's spotlight palette.
 */
export default function AdsterraNativeBanner({
  location = 'general',
  className = '',
}: AdsterraNativeBannerProps) {
  const [config, setConfig] = useState<AdsConfig>(adManager.getConfig());
  const [dismissed, setDismissed] = useState(false);
  const [hasAdsterraFilled, setHasAdsterraFilled] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const scriptInjectedRef = useRef(false);

  useEffect(() => {
    setConfig(adManager.getConfig());
    const handleConfigChange = (e: any) => {
      if (e.detail) setConfig(e.detail);
    };
    window.addEventListener('shadow-ads-config-changed', handleConfigChange);
    return () => window.removeEventListener('shadow-ads-config-changed', handleConfigChange);
  }, []);

  const bannerUnitId = config.nativeBannerUnitId || 'd0b85e11abfe70f8bf477f8ec122a128';
  const bannerScriptUrl =
    config.nativeBannerScriptUrl ||
    'https://divinglibrary.com/d0b85e11abfe70f8bf477f8ec122a128/invoke.js';

  useEffect(() => {
    if (!config.enabled || !config.nativeBannerEnabled || dismissed) return;
    if (adManager.isExempt()) return;
    if (typeof document === 'undefined') return;

    if (location === 'watch' && !config.showOnWatchPage) return;
    if (location === 'download' && !config.showOnDownloadPage) return;
    if (location === 'otakuverse' && !config.showOnOtakuVerse) return;

    const containerId = `container-${bannerUnitId}`;
    const targetElement = document.getElementById(containerId);

    let observer: MutationObserver | null = null;
    if (targetElement) {
      if (targetElement.children.length > 0) setHasAdsterraFilled(true);
      observer = new MutationObserver(() => {
        if (targetElement.children.length > 0) setHasAdsterraFilled(true);
      });
      observer.observe(targetElement, { childList: true, subtree: true });
    }

    if (
      !scriptInjectedRef.current &&
      !document.querySelector(`script[src="${bannerScriptUrl}"]`)
    ) {
      try {
        const script = document.createElement('script');
        script.src = bannerScriptUrl;
        script.async = true;
        script.setAttribute('data-cfasync', 'false');
        script.onerror = () => {
          console.warn('[Adsterra] Native banner script blocked or unreachable');
        };
        document.body.appendChild(script);
        scriptInjectedRef.current = true;
      } catch (e) {
        console.warn('[Adsterra] Error injecting native banner script:', e);
      }
    }

    return () => {
      if (observer) observer.disconnect();
    };
  }, [config, dismissed, location, bannerUnitId, bannerScriptUrl]);

  if (dismissed || !config.enabled || !config.nativeBannerEnabled) return null;
  if (adManager.isExempt()) return null;
  if (location === 'watch' && !config.showOnWatchPage) return null;
  if (location === 'download' && !config.showOnDownloadPage) return null;
  if (location === 'otakuverse' && !config.showOnOtakuVerse) return null;

  const handleSponsorClick = () => {
    playGummyTap();
    adManager.triggerSmartlink('native_banner');
  };

  const containerId = `container-${bannerUnitId}`;

  return (
    <aside
      aria-label="Sponsored partner"
      className={`relative w-full overflow-hidden rounded-[28px] transition-colors duration-300 ${className}`}
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.032)',
        fontFamily: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif',
      }}
    >
      {/* Live Adsterra native container (renders cleanly when filled) */}
      {hasAdsterraFilled && (
        <div className="flex items-center justify-between px-5 pt-3 sm:px-6">
          <span className="text-[11.5px] font-medium tracking-tight text-zinc-500">
            Sponsored
          </span>
          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setDismissed(true);
            }}
            aria-label="Hide ad"
            title="Hide for this session"
            className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-white/[0.08] hover:text-zinc-200"
          >
            <KagemiIcon name="close" size={14} strokeWidth={2.5} />
          </button>
        </div>
      )}

      <div
        id={containerId}
        ref={containerRef}
        className={`relative z-10 flex w-full items-center justify-center overflow-hidden ${
          hasAdsterraFilled ? 'min-h-[92px] px-5 pb-4 pt-2 sm:px-6' : 'empty:hidden'
        }`}
      />

      {/* Symmetrical single-row fallback / house sponsor card */}
      {!hasAdsterraFilled && (
        <div
          onClick={handleSponsorClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handleSponsorClick();
          }}
          className="group grid cursor-pointer grid-cols-1 items-center gap-4 px-5 py-4 select-none sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-5 sm:px-6 sm:py-4"
        >
          {/* Left: Symmetrical circular icon mark */}
          <div
            className="hidden h-11 w-11 items-center justify-center rounded-full transition-colors sm:flex"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              color: 'var(--kagemi-accent, #f3e6cc)',
            }}
          >
            <KagemiIcon name="globe" size={20} />
          </div>

          {/* Center: Clean balanced two-line copy */}
          <div className="min-w-0 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <p className="truncate text-[15px] font-semibold leading-snug text-white">
                Support Kagemi&apos;s free streaming servers
              </p>
              <span className="inline-flex h-5 items-center rounded-full bg-white/[0.07] px-2 text-[10.5px] font-medium text-zinc-400">
                Sponsored
              </span>
            </div>
            <p className="mt-0.5 truncate text-[13px] font-normal text-zinc-400">
              One quiet partner visit helps keep HD playback ad-free inside the player
            </p>
          </div>

          {/* Right: Equal-height action pill + dismiss circle */}
          <div className="flex items-center justify-center gap-2 sm:justify-end">
            <span
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-5 text-[13.5px] font-semibold whitespace-nowrap transition-all duration-200 active:scale-95 group-hover:brightness-105"
              style={{
                backgroundColor: 'var(--kagemi-accent, #f3e6cc)',
                color: 'var(--kagemi-accent-ink, #161412)',
              }}
            >
              <span>Visit</span>
              <KagemiIcon name="arrow-up-right" size={14} strokeWidth={2.5} />
            </span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                playGummyTap();
                setDismissed(true);
              }}
              aria-label="Hide ad"
              title="Hide for this session"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.05] text-zinc-400 transition-colors hover:bg-white/[0.1] hover:text-white active:scale-95"
            >
              <KagemiIcon name="close" size={15} strokeWidth={2.5} />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
