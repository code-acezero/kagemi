import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Movies',
  description:
    'Stream anime films and feature movies in HD with fast multi-server playback and multi-audio support.',
  path: '/movies',
});

export default function MoviesLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
