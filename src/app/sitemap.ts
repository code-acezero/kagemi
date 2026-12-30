import type { MetadataRoute } from 'next';
import { AnimeService } from '@/lib/api';
import { SITE_URL } from '@/lib/seo';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${SITE_URL}/home`, lastModified: now, changeFrequency: 'hourly', priority: 0.95 },
    { url: `${SITE_URL}/explore`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE_URL}/anime`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE_URL}/cinema`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE_URL}/manga`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE_URL}/shorts`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/hindi`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/donghua`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/movies`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/drama`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE_URL}/schedule`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/social`, lastModified: now, changeFrequency: 'hourly', priority: 0.75 },
    { url: `${SITE_URL}/kageplay`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
  ];

  // Clean genre discovery URLs pointing at canonical /explore
  const genres = [
    'action',
    'adventure',
    'comedy',
    'drama',
    'fantasy',
    'isekai',
    'romance',
    'sci-fi',
    'mystery',
    'psychological',
    'sports',
    'thriller',
  ];
  for (const genre of genres) {
    staticRoutes.push({
      url: `${SITE_URL}/explore?genre=${genre}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.65,
    });
  }

  const dynamicMap = new Map<string, MetadataRoute.Sitemap[number]>();
  const addAnime = (id: string, priority = 0.7) => {
    const clean = String(id || '').trim();
    if (!clean || dynamicMap.has(clean)) return;
    dynamicMap.set(clean, {
      url: `${SITE_URL}/play/${encodeURIComponent(clean)}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority,
    });
  };

  try {
    const results = await Promise.allSettled([
      AnimeService.getTopSearch(),
      AnimeService.getRecentlyUpdated(1),
      AnimeService.getRecentlyUpdated(2),
      AnimeService.getByType('tv', 1),
      AnimeService.getByType('movie', 1),
    ]);

    const priorities = [0.85, 0.78, 0.74, 0.7, 0.68];
    results.forEach((res, idx) => {
      if (res.status === 'fulfilled' && Array.isArray(res.value)) {
        res.value.forEach((item: any) => {
          if (item?.id) addAnime(item.id, priorities[idx]);
        });
      }
    });
  } catch {
    // Gracefully return static canonical routes if upstream APIs time out
  }

  return [...staticRoutes, ...Array.from(dynamicMap.values())];
}
