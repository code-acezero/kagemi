"use client";

import React, { useState, useEffect, memo } from 'react';
import { usePathname } from 'next/navigation';
import TopNav from '@/components/Layout/TopNav';
import AuthModal from '@/components/Auth/AuthModal';
import LiquidDock from '@/components/Layout/LiquidDock';
import ViewportFeathers from '@/components/Layout/ViewportFeathers';
import MobileTabBar from './MobileTabBar';

const MemoizedTopNav = memo(TopNav);

export default function Navigation() {
  const pathname = usePathname();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authView, setAuthView] = useState('ENTER');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const shouldShowAccounts = sessionStorage.getItem('shadow_show_accounts');
      if (shouldShowAccounts) {
        setAuthView('ACCOUNTS');
        setShowAuthModal(true);
        sessionStorage.removeItem('shadow_show_accounts');
      }
    }

    const handleOpenAuth = (e: any) => {
      if (e.detail?.view) setAuthView(e.detail.view);
      else setAuthView('ENTER');
      setShowAuthModal(true);
    };

    const handleForceReload = () => {
      if (typeof window !== 'undefined') {
        window.location.href = '/home';
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('shadow-open-auth', handleOpenAuth);
      window.addEventListener('shadow-force-reload', handleForceReload);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('shadow-open-auth', handleOpenAuth);
        window.removeEventListener('shadow-force-reload', handleForceReload);
      }
    };
  }, []);

  const isReader = pathname?.startsWith('/manga/read') || pathname?.startsWith('/novel/read');
  const isExperiment = pathname?.startsWith('/experiments');
  const isShortsWatch = pathname?.startsWith('/shorts/watch');
  const isKagePlay = pathname?.startsWith('/kageplay');
  if (
    pathname === '/' ||
    pathname?.startsWith('/master') ||
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/manager') ||
    isReader ||
    isExperiment ||
    isShortsWatch ||
    isKagePlay
  ) return null;

  return (
    <>
      <ViewportFeathers />

      <MemoizedTopNav />

      {/* Desktop iOS Liquid Glass Floating Dock */}
      <nav
        aria-label="Primary Navigation"
        className="hidden md:block fixed bottom-5 left-1/2 -translate-x-1/2 z-[99999] w-auto pointer-events-auto"
      >
        <LiquidDock variant="desktop" />
      </nav>

      {/* Mobile iOS Liquid Glass Bottom Dock */}
      <MobileTabBar />

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onAuthSuccess={() => setShowAuthModal(false)}
        initialView={authView}
      />
    </>
  );
}
