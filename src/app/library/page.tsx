import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import LibraryShell from '@/components/Library/LibraryShell';
import LibrarySkeleton from '@/components/Library/LibrarySkeleton';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Library',
  description:
    'Your personal watchlist, readlist, and continue watching hub across every Kagemi realm.',
  path: '/library',
  noIndex: true,
});

export default function LibraryPage() {
  return (
    <Suspense fallback={<LibrarySkeleton />}>
      <LibraryShell />
    </Suspense>
  );
}
