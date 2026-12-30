'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import ProfileShell, { ProfileBundle } from '@/components/User/profile/ProfileShell';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ProfileSkeleton from '@/components/User/profile/ProfileSkeleton';
import Footer from '@/components/Anime/Footer';

export default function ProfilePage() {
  const { user, isLoading: authLoading } = useAuth();
  const [bundle, setBundle] = useState<ProfileBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    try {
      const headers: Record<string, string> = {};
      if (supabase) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }
      }
      const res = await fetch(`/api/profile/${encodeURIComponent(user.id)}`, {
        cache: 'no-store',
        headers,
      });
      if (!res.ok) throw new Error('Could not load your profile');
      const data = await res.json();
      setBundle(data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load profile');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (authLoading) return;
    loadProfile();
  }, [authLoading, loadProfile]);

  if (authLoading || loading) {
    return <ProfileSkeleton />;
  }

  if (!user) {
    return (
      <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans safe-top">
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
          <KagemiIcon name="user" size={52} className="mb-4 text-[#f3e6cc]/80" />
          <h1 className="text-[26px] font-semibold tracking-tight text-white">Your Profile</h1>
          <p className="mt-2 max-w-xs text-[14px] text-white/48">
            Sign in to customize your avatar, frame, titles, watchlist, and community posts.
          </p>
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }))
            }
            className="mt-6 h-11 rounded-full bg-white px-7 text-[13.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
          >
            Sign In
          </button>
        </div>
        <Footer compact hideAds />
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[#09090b] px-6 text-center text-white font-sans">
        <KagemiIcon name="alert" size={38} className="mb-3 text-rose-400" />
        <p className="text-[15px] text-white/75">{error || 'Profile unavailable.'}</p>
        <button
          type="button"
          onClick={loadProfile}
          className="mt-4 h-10 rounded-full bg-white px-5 text-[13px] font-semibold text-[#09090b] cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return <ProfileShell bundle={bundle} onRefresh={loadProfile} />;
}
