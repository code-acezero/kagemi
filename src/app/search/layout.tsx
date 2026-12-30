import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Search',
  description:
    'Search across anime, movies, series, dramas, donghua, Hindi dubs, manga, and shorts on Kagemi.',
  path: '/explore',
  noIndex: true,
});

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
