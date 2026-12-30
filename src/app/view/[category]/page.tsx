'use client';

import { useEffect, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import KagemiIcon from '@/components/UIx/KagemiIcons';

function RedirectSpinner() {
  return (
    <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-3 bg-[#09090b] text-white font-sans">
      <div className="relative flex h-12 w-12 items-center justify-center">
        <svg
          viewBox="0 0 48 48"
          className="h-12 w-12 animate-spin"
          style={{ animationDuration: '0.95s' }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="viewRedirectGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#c8102e" />
              <stop offset="100%" stopColor="#9333ea" />
            </linearGradient>
          </defs>
          <circle
            cx="24"
            cy="24"
            r="20"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="3.5"
          />
          <path
            d="M24 4 A20 20 0 0 1 44 24"
            fill="none"
            stroke="url(#viewRedirectGrad)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </svg>
        <KagemiIcon name="explore" size={18} active className="absolute text-white" />
      </div>
      <span className="text-[13.5px] font-medium text-white/55">
        Opening in Explore...
      </span>
    </div>
  );
}

function ViewCategoryRedirectContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const category = (params?.category as string) || '';
  const page = searchParams.get('page');

  useEffect(() => {
    if (!category) {
      router.replace('/explore');
      return;
    }

    const query = new URLSearchParams();
    if (page && page !== '1') query.set('page', page);

    if (category === 'donghua') {
      query.set('library', 'donghua');
    } else if (category === 'hindi') {
      query.set('library', 'hindi');
    } else if (category === 'drama') {
      query.set('library', 'drama');
    } else if (category === 'movies') {
      query.set('library', 'movies');
    } else if (category === 'manga') {
      query.set('library', 'manga');
    } else if (category === 'ongoing' || category === 'airing') {
      query.set('category', 'airing');
    } else {
      query.set('category', category);
    }

    router.replace(`/explore?${query.toString()}`);
  }, [category, page, router]);

  return <RedirectSpinner />;
}

export default function ViewCategoryRedirect() {
  return (
    <Suspense fallback={<RedirectSpinner />}>
      <ViewCategoryRedirectContent />
    </Suspense>
  );
}
