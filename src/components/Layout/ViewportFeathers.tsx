'use client';

import React from 'react';
import { useSettings } from '@/hooks/useSettings';

/**
 * Seamless Top & Bottom Viewport Edge Feathers (zero live backdrop-blur smear on fast scroll).
 * Content dissolves smoothly behind the Top Nav and floating LiquidDock on every scroll.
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
          background: isLight
            ? 'linear-gradient(to bottom, rgba(250,250,250,0.96) 0%, rgba(250,250,250,0.72) 42%, rgba(250,250,250,0.22) 76%, transparent 100%)'
            : 'linear-gradient(to bottom, rgba(9,9,11,0.96) 0%, rgba(9,9,11,0.72) 42%, rgba(9,9,11,0.22) 76%, transparent 100%)',
        }}
      />

      {/* Bottom Edge Feather (sits cleanly beneath floating LiquidDock z-[99999]) */}
      <div
        aria-hidden="true"
        className="fixed bottom-0 inset-x-0 pointer-events-none select-none overflow-hidden"
        style={{
          height: '96px',
          zIndex: 99992,
          contain: 'strict',
          transform: 'translateZ(0)',
          background: isLight
            ? 'linear-gradient(to top, rgba(250,250,250,0.98) 0%, rgba(250,250,250,0.76) 40%, rgba(250,250,250,0.24) 76%, transparent 100%)'
            : 'linear-gradient(to top, rgba(9,9,11,0.98) 0%, rgba(9,9,11,0.76) 40%, rgba(9,9,11,0.24) 76%, transparent 100%)',
        }}
      />
    </>
  );
}
