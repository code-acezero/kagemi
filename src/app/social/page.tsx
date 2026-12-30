"use client";

import React, { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import OtakuVerse from '@/components/Social/OtakuVerse';
import AuthModal from '@/components/Auth/AuthModal';
import Footer from '@/components/Anime/Footer';
import { useAuth } from '@/context/AuthContext';
import '@/app/explore/explore-nholm.css';

function SocialContent() {
  const { user } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const searchParams = useSearchParams();
  const newsId = searchParams.get('news');
  const postId = searchParams.get('post');
  const tabParam = searchParams.get('tab');

  return (
    <div
      className="exp-scope flex min-h-screen w-full flex-col overflow-visible bg-[#09090b] text-white"
      style={{ fontFamily: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif' }}
    >
      {/* Main Social Interface */}
      <div className="relative z-10 flex-1 w-full">
        <OtakuVerse
          user={user}
          onAuthRequired={() => setShowAuthModal(true)}
          highlightId={postId || undefined}
          initialNewsId={newsId || undefined}
          initialTab={tabParam || undefined}
        />
      </div>

      {/* Compact Secondary Footer (no ads) */}
      <div className="relative z-10 mt-auto w-full">
        <Footer compact hideAds />
      </div>

      {/* Auth Modal for Guests interacting with features */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onAuthSuccess={() => setShowAuthModal(false)}
      />
    </div>
  );
}

export default function SocialPage() {
  return (
    <Suspense fallback={<div className="min-h-screen w-full bg-[#09090b]" />}>
      <SocialContent />
    </Suspense>
  );
}
