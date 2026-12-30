import { Metadata } from 'next';
import MangaHomeClient from '@/components/Manga/MangaHomeClient';
import '../explore/explore-nholm.css';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Mangvels',
  description:
    'Read manga, manhwa, manhua, webtoons, and light novels in a clean, distraction-free reader.',
  path: '/manga',
});

export default function MangaPage() {
  return <MangaHomeClient />;
}
