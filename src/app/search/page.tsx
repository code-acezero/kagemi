import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import ExploreClient from '@/components/Explore/ExploreClient';
import '../explore/explore-nholm.css';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Explore',
  description:
    'Smart cross-realm discovery across anime, movies, dramas, donghua, manga, Hindi dubs, and shorts.',
  path: '/explore',
  noIndex: true,
});

export default function LegacySearchRedirectPage() {
  return (
    <Suspense fallback={<div className="exp-scope min-h-screen w-full bg-[#09090b]" />}>
      <ExploreClient />
    </Suspense>
  );
}
