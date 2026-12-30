import type { Metadata } from 'next';
import './cinema-m3.css';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Flixverse',
  description:
    'Stream movies, TV series, and Asian dramas with fast multi-language servers including Hindi dubs and subtitles.',
  path: '/cinema',
});

export default function CinemaLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
