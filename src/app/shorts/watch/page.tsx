import React from 'react';
import { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  getShortDramaById,
  CURATED_ENGLISH_DRAMAS,
  CURATED_HINDI_DRAMAS,
  isAiDrama,
  SHORTS_FILTER_AI_KEY,
} from '@/lib/shorts';
import WatchClientLoader from './WatchClientLoader';

interface WatchPageProps {
  searchParams: Promise<{ id?: string; ep?: string }>;
}

export async function generateMetadata({ searchParams }: WatchPageProps): Promise<Metadata> {
  const { id } = await searchParams;
  if (!id) return { title: 'Watch Shorts - Kagemi' };

  const drama = await getShortDramaById(id);
  if (!drama) return { title: 'Mini-Drama - Kagemi' };

  return {
    title: `${drama.title} - Watch Free Vertical Drama | Kagemi`,
    description: drama.description || 'Watch full unlocked vertical episodes in HD.',
    openGraph: {
      title: drama.title,
      description: drama.description,
      images: [drama.cover]
    }
  };
}

export default async function ShortsWatchPage({ searchParams }: WatchPageProps) {
  const { id, ep } = await searchParams;
  const initialEp = Math.max(1, parseInt(ep || '1', 10));

  if (!id) {
    notFound();
  }

  const drama = await getShortDramaById(id);

  if (!drama) {
    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center text-white p-4">
        <h1 className="text-xl font-bold mb-2">Short Drama Not Found</h1>
        <p className="text-xs text-slate-400 mb-4">
          This vertical drama may have been removed or the ID is invalid.
        </p>
        <a 
          href="/shorts" 
          className="px-5 py-2 rounded-full bg-primary text-white text-xs font-bold"
        >
          Back to Shorts Catalog
        </a>
      </div>
    );
  }

  const cookieStore = await cookies();
  const filterAi = cookieStore.get(SHORTS_FILTER_AI_KEY)?.value === '1';

  // Ensure Up Next suggestions rail always has rich, playable items with real artwork (respecting Filter AI Drama)
  const existingRecs = (drama.recommendations || []).filter(
    (r) =>
      r &&
      r.id !== drama.id &&
      r.cover &&
      !r.cover.includes('no-poster') &&
      !r.id.startsWith('hep_') &&
      !r.id.startsWith('narto_') &&
      !r.id.startsWith('dm_') &&
      (!filterAi || !isAiDrama(r))
  );
  if (existingRecs.length < 8) {
    const seen = new Set<string>([drama.id, ...existingRecs.map((r) => r.id)]);
    for (const c of [...CURATED_ENGLISH_DRAMAS, ...CURATED_HINDI_DRAMAS]) {
      if (existingRecs.length >= 10) break;
      if (seen.has(c.id)) continue;
      if (filterAi && isAiDrama(c)) continue;
      seen.add(c.id);
      existingRecs.push({
        id: c.id,
        source: c.source,
        sourceName: c.sourceName,
        title: c.title,
        cover: c.cover,
        banner: c.banner,
        description: c.description,
        totalEpisodes: c.totalEpisodes,
        language: c.language,
        tags: c.tags,
        status: c.status,
        isUnlocked: c.isUnlocked,
      });
    }
  }
  const enrichedDrama = { ...drama, recommendations: existingRecs.slice(0, 10) };

  return (
    <main className="w-full h-screen max-h-screen bg-[#09090b] text-white relative overflow-hidden">
      <WatchClientLoader key={`${enrichedDrama.id}-${initialEp}`} drama={enrichedDrama} initialEpisode={initialEp} />
    </main>
  );
}
