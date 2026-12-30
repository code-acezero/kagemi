import React, { Suspense } from 'react';
import AnimeHubClient from '@/components/Anime/AnimeHubClient';
import '../explore/explore-nholm.css';

export default function HindiPage() {
  return (
    <Suspense fallback={<div className="exp-scope min-h-screen w-full bg-[#09090b]" />}>
      <AnimeHubClient realm="hindi" />
    </Suspense>
  );
}
