import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import ExploreClient from '@/components/Explore/ExploreClient';
import './explore-nholm.css';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Explore',
  description:
    'Discover anime, movies, series, dramas, donghua, Hindi dubs, manga, and shorts with smart filters.',
  path: '/explore',
});

export default function ExplorePage() {
  return (
    <Suspense fallback={<div className="exp-scope min-h-screen w-full bg-[#09090b]" />}>
      <ExploreClient />
    </Suspense>
  );
}
