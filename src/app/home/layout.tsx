import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Home',
  description:
    'Your personalized hub for trending anime, movies, series, Hindi dubs, donghua, manga, shorts, and live community updates.',
  path: '/home',
});

export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
