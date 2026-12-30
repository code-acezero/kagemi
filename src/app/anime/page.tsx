import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import AnimeHubClient from '@/components/Anime/AnimeHubClient';
import '../explore/explore-nholm.css';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Anime',
  description:
    'Browse seasonal, ongoing, and top-rated anime series with sub, dub, and multi-server HD playback.',
  path: '/anime',
});

export default function AnimePage() {
  return (
    <Suspense fallback={<div className="exp-scope min-h-screen w-full bg-[#09090b]" />}>
      <AnimeHubClient />
    </Suspense>
  );
}
