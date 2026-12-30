'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import OtakuVerse from '@/components/Social/OtakuVerse';
import Footer from '@/components/Anime/Footer';
import { PageSkeleton } from '@/components/UIx/SkeletonLoaders';
import { playTapSound } from '@/lib/audioManager';

export default function SinglePostPage() {
  const params = useParams();
  const router = useRouter();
  const [post, setPost] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    async function getInitialData() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      setUser(session?.user ?? null);
      setIsReady(true);

      if (params.id) {
        try {
          const { data, error } = await supabase
            .from('social_posts')
            .select(
              `
              *,
              user:profiles(username, avatar_url, role, level, admin_title, title, frame_id, show_level)
            `
            )
            .eq('id', params.id)
            .single();

          if (error) {
            setPost(null);
          } else {
            setPost(data);
          }
        } catch {
          setPost(null);
        } finally {
          setIsLoading(false);
        }
      }
    }

    getInitialData();
  }, [params.id]);

  if (isLoading || !isReady) {
    return <PageSkeleton />;
  }

  if (!post) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[#09090b] px-4 text-center text-white font-sans">
        <KagemiIcon name="message" size={46} className="mb-3 text-white/25" />
        <h1 className="pb-1 text-[28px] font-semibold leading-[1.15] tracking-tight text-white">
          Post not found
        </h1>
        <p className="mt-1.5 max-w-sm text-[14px] leading-relaxed text-white/48">
          This post may have been deleted or the link is no longer valid.
        </p>
        <button
          type="button"
          onClick={() => {
            playTapSound();
            router.push('/social');
          }}
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[14px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
        >
          <KagemiIcon name="chevron-left" size={16} />
          <span>Back to Social</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans safe-top">
      {/* Slim Frosted Post Header */}
      <header className="sticky top-0 z-40 flex w-full items-center justify-between gap-3 bg-[#09090b]/82 px-3 py-3 backdrop-blur-2xl sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => {
              playTapSound();
              router.push('/social');
            }}
            aria-label="Back to Social"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white transition-colors hover:bg-white/[0.12] active:scale-95 cursor-pointer"
          >
            <KagemiIcon name="chevron-left" size={18} />
          </button>
          <div className="flex min-w-0 flex-col justify-center">
            <h1 className="truncate pb-0.5 text-[18px] sm:text-[20px] font-semibold leading-[1.1] text-white">
              Post
            </h1>
            <p className="truncate text-[12.5px] leading-none text-white/46">
              @{post.user?.username || 'member'}
            </p>
          </div>
        </div>
      </header>

      <main className="relative flex-1 w-full">
        <OtakuVerse
          user={user}
          onAuthRequired={() =>
            window.dispatchEvent(
              new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } })
            )
          }
          highlightId={params.id as string}
        />
      </main>
      <Footer compact hideAds />
    </div>
  );
}
