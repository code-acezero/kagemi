'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { KagemiPlayerLoader } from '@/components/Player/AscendingOmniPlayerLoader';

export default function KagePlayClient() {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hideLoader, setHideLoader] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevHtmlHeight = html.style.height;
    const prevBodyHeight = body.style.height;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';
    html.style.height = '100dvh';
    body.style.height = '100dvh';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
      html.style.height = prevHtmlHeight;
      body.style.height = prevBodyHeight;
    };
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Graceful unmount of loader after smooth fade-out (saves idle GPU/rAF completely!)
  useEffect(() => {
    if (!isLoaded) {
      setHideLoader(false);
      return;
    }
    const timer = setTimeout(() => setHideLoader(true), 520);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  // Safety timeout so loader never gets stuck if an external texture stalls
  useEffect(() => {
    if (isLoaded) return;
    const fallback = setTimeout(() => setIsLoaded(true), 12000);
    return () => clearTimeout(fallback);
  }, [isLoaded, reloadKey]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await containerRef.current?.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {}
  }, []);

  const reloadScene = useCallback(() => {
    setIsLoaded(false);
    setHideLoader(false);
    setReloadKey((k) => k + 1);
  }, []);

  const handleIframeLoad = useCallback(() => {
    // Allow 1 short frame for WebGL canvas init before fading out the loader
    requestAnimationFrame(() => {
      setTimeout(() => setIsLoaded(true), 220);
    });
    try {
      iframeRef.current?.contentWindow?.focus();
    } catch {}
  }, []);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-10 h-dvh w-screen overflow-hidden overscroll-none bg-[#070709] font-sans"
    >
      {/* Clean Nholm Rounded-Bold Loading Overlay — unmounts completely once world is ready */}
      {!hideLoader && (
        <div
          aria-hidden={isLoaded}
          className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#070709] transition-opacity duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
            isLoaded ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <KagemiPlayerLoader text="Loading KagePlay..." />
          <p className="relative z-10 -mt-10 text-[13px] font-semibold tracking-tight text-white/40">
            Preparing 3D world for your device
          </p>
        </div>
      )}

      {/* Minimal Floating Controls */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex items-center justify-between px-3 pt-3 sm:px-5">
        <Link
          href="/"
          className="pointer-events-auto ios-tap inline-flex h-10 items-center gap-1.5 rounded-full bg-[#111115]/[0.88] px-4 text-[13.5px] font-bold text-white/90 shadow-[0_8px_28px_rgba(0,0,0,0.55)] transition-colors hover:bg-[#1a1a22] hover:text-white"
        >
          <KagemiIcon name="chevron-left" size={16} />
          <span>Back</span>
        </Link>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={reloadScene}
            title="Reload world"
            aria-label="Reload world"
            className="ios-tap inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#111115]/[0.88] text-white/80 shadow-[0_8px_28px_rgba(0,0,0,0.55)] transition-colors hover:bg-[#1a1a22] hover:text-white cursor-pointer"
          >
            <KagemiIcon name="refresh" size={16} />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="ios-tap inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#111115]/[0.88] text-white/80 shadow-[0_8px_28px_rgba(0,0,0,0.55)] transition-colors hover:bg-[#1a1a22] hover:text-white cursor-pointer"
          >
            <KagemiIcon name={isFullscreen ? 'exit-fullscreen' : 'fullscreen'} size={16} />
          </button>
        </div>
      </div>

      <iframe
        key={reloadKey}
        ref={iframeRef}
        src="/kageplay.html?directWorld=1"
        title="KagePlay — Kagemi 3D World"
        onLoad={handleIframeLoad}
        scrolling="no"
        className="block h-full w-full border-0"
        allow="autoplay; fullscreen; pointer-lock"
        allowFullScreen
      />
    </div>
  );
}
