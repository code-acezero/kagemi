import type { Metadata } from 'next';
import LandingClient from '@/components/Landing/LandingClient';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Kagemi — Every Story, One Home',
  absoluteTitle: true,
  description:
    'Stream anime, donghua, Hindi dubs, movies, series, and shorts, and read manga & novels in one clean, fast home across every device.',
  path: '/',
  keywords: ['Kagemi', 'anime', 'cinema', 'manga', 'shorts', 'donghua', 'KagePlay'],
});

export default function LandingPage() {
  return <LandingClient />;
}
