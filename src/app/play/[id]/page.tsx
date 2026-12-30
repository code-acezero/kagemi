import { Metadata } from 'next';
import { AnimeService } from '@/lib/api';
import { dpi } from '@/lib/dpi';
import { slugifyTitle } from '@/lib/utils';
import PlayClient from './PlayClient';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

async function resolveUnifiedMedia(rawId: string, source?: string | null) {
  if (source === 'donghua') {
    const dData = await dpi.getInfo(rawId).catch(() => null);
    if (dData?.detail) {
      return {
        id: rawId,
        title: dData.detail.title || 'Donghua',
        description: dData.detail.synopsis || '',
        poster: dData.detail.image || '/images/no-poster.png',
        countryOfOrigin: 'CN',
        type: 'Donghua',
        episodes: dData.episodes || [],
        isDonghua: true,
      } as any;
    }
  }

  const data = await AnimeService.getAnimeInfo(rawId).catch(() => null);
  if (data) return data;

  const dData = await dpi.getInfo(rawId).catch(() => null);
  if (dData?.detail) {
    return {
      id: rawId,
      title: dData.detail.title || 'Donghua',
      description: dData.detail.synopsis || '',
      poster: dData.detail.image || '/images/no-poster.png',
      countryOfOrigin: 'CN',
      type: 'Donghua',
      episodes: dData.episodes || [],
      isDonghua: true,
    } as any;
  }

  return null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const rawId = params.id;
  const ep = searchParams?.ep ? String(searchParams.ep) : null;
  const source = searchParams?.source ? String(searchParams.source) : null;

  const data = await resolveUnifiedMedia(rawId, source);
  if (!data) {
    return {
      title: 'Watch Anime Online Free in HD | Kagemi',
      description:
        'Stream anime, donghua, English dub, and Hindi dub in HD on Kagemi.',
    };
  }

  const cleanTitle = data.title || 'Anime';
  const epLabel = ep ? ` Episode ${ep}` : '';
  const cleanDesc = String(data.description || `Watch ${cleanTitle}${epLabel} in HD.`)
    .replace(/<[^>]*>?/gm, '')
    .slice(0, 180)
    .trim();

  const slug = slugifyTitle(cleanTitle);
  const canonicalId = slug ? `${data.id}-${slug}` : String(data.id);
  const canonicalUrl = `https://kagemi.site/play/${encodeURIComponent(canonicalId)}${ep ? `?ep=${ep}` : ''}`;
  const posterUrl = data.poster || 'https://kagemi.site/og-image.png';

  return {
    title: `Watch ${cleanTitle}${epLabel} | Kagemi`,
    description: cleanDesc,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: `Watch ${cleanTitle}${epLabel} - Kagemi`,
      description: cleanDesc,
      url: canonicalUrl,
      siteName: 'Kagemi',
      images: [{ url: posterUrl, width: 1200, height: 630, alt: cleanTitle }],
      type: 'video.other',
    },
    twitter: {
      card: 'summary_large_image',
      title: `Watch ${cleanTitle}${epLabel} | Kagemi`,
      description: cleanDesc,
      images: [posterUrl],
    },
  };
}

export default async function PlayPage(props: Props) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const rawId = params.id;
  const source = searchParams?.source ? String(searchParams.source) : null;

  const initialMedia = await resolveUnifiedMedia(rawId, source);

  return <PlayClient initialMedia={initialMedia} />;
}
