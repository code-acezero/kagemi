'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import ProfileShell, { ProfileBundle } from '@/components/User/profile/ProfileShell';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ProfileSkeleton from '@/components/User/profile/ProfileSkeleton';
import Footer from '@/components/Anime/Footer';

export default function PublicProfilePage() {
  const params = useParams();
  const identifier = String(params?.id || '');
  const [bundle, setBundle] = useState<ProfileBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!identifier) return;
    try {
      const headers: Record<string, string> = {};
      if (supabase) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }
      }
      const res = await fetch(`/api/profile/${encodeURIComponent(identifier)}`, {
        cache: 'no-store',
        headers,
      });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) throw new Error('Failed to load profile');
      const data = await res.json();
      setBundle(data);
      setNotFound(false);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [identifier]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  if (loading) {
    return <ProfileSkeleton />;
  }

  if (notFound || !bundle) {
    return (
      <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans safe-top">
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
          <KagemiIcon name="user" size={48} className="mb-4 text-white/25" />
          <h1 className="text-[24px] font-semibold tracking-tight text-white">Profile not found</h1>
          <p className="mt-1.5 max-w-xs text-[14px] text-white/45">
            This account may have changed its username or no longer exists.
          </p>
          <Link
            href="/social"
            className="mt-6 inline-flex h-10 items-center rounded-full bg-white px-6 text-[13px] font-semibold text-[#09090b]"
          >
            Back to OtakuVerse
          </Link>
        </div>
        <Footer compact hideAds />
      </div>
    );
  }

  return <ProfileShell bundle={bundle} onRefresh={loadProfile} />;
}
