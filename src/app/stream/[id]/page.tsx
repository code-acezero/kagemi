import type { Metadata } from 'next';
import { omni } from '@/lib/omni';
import WatchClient from './WatchClient';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const sp = await searchParams;
  const type = typeof sp?.type === 'string' ? sp.type : undefined;
  const ep = typeof sp?.ep === 'string' ? sp.ep : undefined;

  const detail = await omni.drama.getDetail(id, type).catch(() => null);
  if (!detail) {
    return {
      title: 'Watch Movies, Series & Drama in HD | Kagemi',
      description: 'Stream movies, K-dramas, C-dramas, and global series unified on Kagemi FlixVerse.',
    };
  }

  const title = detail.title || 'FlixVerse';
  const epLabel = !detail.isMovie && ep ? ` Episode ${ep}` : '';
  const desc = String(detail.synopsis || detail.overview || `Watch ${title}${epLabel} in HD on Kagemi.`)
    .replace(/<[^>]*>?/gm, '')
    .slice(0, 180)
    .trim();
  const poster = detail.poster || detail.image || 'https://kagemi.site/og-image.png';

  return {
    title: `Watch ${title}${epLabel} | Kagemi`,
    description: desc,
    openGraph: {
      title: `Watch ${title}${epLabel} - Kagemi`,
      description: desc,
      siteName: 'Kagemi',
      images: [{ url: poster, width: 1200, height: 630, alt: title }],
      type: 'video.other',
    },
  };
}

export default async function StreamWatchPage({ params }: Props) {
  const { id } = await params;
  return <WatchClient key={id} />;
}
