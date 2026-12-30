'use client';

import React from 'react';
import { useSettings } from '@/hooks/useSettings';

/**
 * Seamless Top & Bottom Viewport Edge Feathers with subtle progressive blur.
 * Content melts gently behind the Top Nav and floating LiquidDock on every scroll.
 */
export default function ViewportFeathers() {
  const { settings } = useSettings();
  const isLight = settings?.themeMode === 'light';

  return (
    <>
      {/* Top Edge Feather (sits cleanly beneath TopNav z-[100000]) */}
      <div
        aria-hidden="true"
        className="fixed top-0 inset-x-0 pointer-events-none select-none overflow-hidden"
        style={{
          height: '80px',
          zIndex: 99992,
          contain: 'strict',
          transform: 'translateZ(0)',
          willChange: 'transform',
          background: isLight
            ? 'linear-gradient(to bottom, rgba(250,250,250,0.92) 0%, rgba(250,250,250,0.58) 44%, rgba(250,250,250,0.16) 78%, transparent 100%)'
            : 'linear-gradient(to bottom, rgba(9,9,11,0.92) 0%, rgba(9,9,11,0.58) 44%, rgba(9,9,11,0.16) 78%, transparent 100%)',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
          maskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.68) 45%, rgba(0,0,0,0) 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.68) 45%, rgba(0,0,0,0) 100%)',
          borderBottomLeftRadius: '28px',
          borderBottomRightRadius: '28px',
        }}
      />

      {/* Bottom Edge Feather (sits cleanly beneath floating LiquidDock z-[99999]) */}
      <div
        aria-hidden="true"
        className="fixed bottom-0 inset-x-0 pointer-events-none select-none overflow-hidden"
        style={{
          height: '92px',
          zIndex: 99992,
          contain: 'strict',
          transform: 'translateZ(0)',
          willChange: 'transform',
          background: isLight
            ? 'linear-gradient(to top, rgba(250,250,250,0.94) 0%, rgba(250,250,250,0.6) 44%, rgba(250,250,250,0.16) 78%, transparent 100%)'
            : 'linear-gradient(to top, rgba(9,9,11,0.94) 0%, rgba(9,9,11,0.6) 42%, rgba(9,9,11,0.16) 76%, transparent 100%)',
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
          maskImage: 'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.72) 42%, rgba(0,0,0,0) 100%)',
          WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.72) 42%, rgba(0,0,0,0) 100%)',
          borderTopLeftRadius: '32px',
          borderTopRightRadius: '32px',
        }}
      />
    </>
  );
}
