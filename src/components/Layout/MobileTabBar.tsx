"use client";

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import LiquidDock from './LiquidDock';

export default function MobileTabBar() {
  const pathname = usePathname();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    handleFsChange();
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, [pathname]);

  const isReader = pathname?.startsWith('/manga/read') || pathname?.startsWith('/novel/read');
  const isKagePlay = pathname?.startsWith('/kageplay');
  if (pathname === '/' || isFullscreen || pathname?.startsWith('/shorts/watch') || isReader || isKagePlay) return null;

  return (
    <div
      className="md:hidden fixed bottom-0 inset-x-0 w-full z-[99999] pointer-events-none px-3 sm:px-6 pb-safe"
      style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom, 0px))' }}
    >
      <nav aria-label="Mobile Navigation" className="pointer-events-auto mx-auto w-full max-w-[560px]">
        <LiquidDock variant="mobile" />
      </nav>
    </div>
  );
}
