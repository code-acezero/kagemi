import { Metadata } from 'next';
import KagePlayClient from './KagePlayClient';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'KagePlay',
  description:
    'Explore Kagemi Island in an interactive 3D walkthrough experience with ambient music and real-time lighting.',
  path: '/kageplay',
});

export default function KagePlayPage() {
  return <KagePlayClient />;
}
