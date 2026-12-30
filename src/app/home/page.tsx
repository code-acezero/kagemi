import React, { Suspense } from 'react';
import HomeHubClient from '@/components/Home/v2/HomeHubClient';
import '../explore/explore-nholm.css';

export default function HomePage() {
  return (
    <Suspense fallback={<div className="exp-scope min-h-screen w-full bg-[#09090b]" />}>
      <HomeHubClient />
    </Suspense>
  );
}
