import React, { Suspense } from 'react';
import ExploreClient from '@/components/Explore/ExploreClient';
import '../explore-nholm.css';

export const metadata = {
  title: 'Search | Explore Kagemi',
  description:
    'Fuzzy cross-realm search across Anime, Cinema, Dramas, Donghua, Manga, Hindi Dubs, and Shorts.',
};

export default function ExploreSearchPage() {
  return (
    <Suspense fallback={<div className="exp-scope min-h-screen w-full bg-[#09090b]" />}>
      <ExploreClient />
    </Suspense>
  );
}
