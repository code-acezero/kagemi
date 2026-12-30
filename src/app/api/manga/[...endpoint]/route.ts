import { NextRequest, NextResponse } from 'next/server';
import { mangaService, novelService, ReadingMediaType } from '@/lib/manga';

export const runtime = 'nodejs';

interface SwrEntry {
  body: any;
  freshUntil: number;
  staleUntil: number;
}

const MAX_CACHE_ENTRIES = 600;
const apiCache = new Map<string, SwrEntry>();
const apiInFlight = new Map<string, Promise<any>>();

function pruneCache() {
  if (apiCache.size <= MAX_CACHE_ENTRIES) return;
  const oldestKey = apiCache.keys().next().value;
  if (oldestKey) apiCache.delete(oldestKey);
}

async function cachedJson(
  key: string,
  freshSec: number,
  staleSec: number,
  fetcher: () => Promise<any>,
  startedAt: number
) {
  const now = Date.now();
  const hit = apiCache.get(key);
  const ccHeader = `public, s-maxage=${freshSec}, stale-while-revalidate=${staleSec}`;

  // Fresh cache hit (<1ms)
  if (hit && now <= hit.freshUntil) {
    return NextResponse.json(hit.body, {
      headers: {
        'Cache-Control': ccHeader,
        'X-Kagemi-Cache': 'HIT',
        'X-Latency-Ms': String(Date.now() - startedAt),
      },
    });
  }

  const runFetch = () => {
    let pending = apiInFlight.get(key);
    if (!pending) {
      pending = fetcher()
        .then((body) => {
          const ts = Date.now();
          if (body && body.ok !== false) {
            pruneCache();
            apiCache.set(key, {
              body,
              freshUntil: ts + freshSec * 1000,
              staleUntil: ts + staleSec * 1000,
            });
          }
          return body;
        })
        .finally(() => apiInFlight.delete(key));
      apiInFlight.set(key, pending);
    }
    return pending;
  };

  // Serve stale immediately while refreshing in background (<1ms)
  if (hit && now <= hit.staleUntil) {
    runFetch().catch(() => {});
    return NextResponse.json(hit.body, {
      headers: {
        'Cache-Control': ccHeader,
        'X-Kagemi-Cache': 'STALE',
        'X-Latency-Ms': String(Date.now() - startedAt),
      },
    });
  }

  const body = await runFetch();
  const status = body?.__status || 200;
  const cleanBody = { ...body };
  delete cleanBody.__status;

  return NextResponse.json(cleanBody, {
    status,
    headers: {
      'Cache-Control': status === 200 ? ccHeader : 'no-store',
      'X-Kagemi-Cache': 'MISS',
      'X-Latency-Ms': String(Date.now() - startedAt),
    },
  });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ endpoint: string[] }> }
) {
  const startedAt = Date.now();
  try {
    const { endpoint } = await params;
    const path = endpoint ? endpoint.join('/') : '';
    const searchParams = req.nextUrl.searchParams;

    // 1. Trending & Recent (3m fresh / 15m SWR)
    if (path === 'trending' || path === 'recent' || path === 'updates') {
      const type = (searchParams.get('type') ||
        (path === 'recent' || path === 'updates' ? 'recent' : 'all')) as ReadingMediaType;
      const lang = searchParams.get('lang') || '';
      const page = parseInt(searchParams.get('page') || '1', 10) || 1;
      const limit = Math.min(48, Math.max(1, parseInt(searchParams.get('limit') || '18', 10) || 18));
      const key = `list:${path}:${type}:${lang}:${page}:${limit}`;

      return cachedJson(
        key,
        180,
        900,
        async () => {
          if (type === 'recent' || path === 'recent' || path === 'updates') {
            const res = await mangaService.getRecentUpdates(page, limit, lang || undefined);
            return { ok: true, data: res, total: 1000 };
          }
          if (type === 'light_novel' || type === 'web_novel') {
            const novels = await novelService.getTrending(page, limit);
            return { ok: true, data: novels, total: 100 };
          }
          const res = await mangaService.getTrending(type, page, limit, lang || undefined);
          return { ok: true, data: res, total: 1000 };
        },
        startedAt
      );
    }

    // 2. Search (2m fresh / 10m SWR)
    if (path === 'search') {
      const q = (searchParams.get('q') || '').trim();
      const type = (searchParams.get('type') || 'all') as ReadingMediaType;
      const lang = searchParams.get('lang') || '';
      const page = parseInt(searchParams.get('page') || '1', 10) || 1;
      const limit = Math.min(48, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20));
      const key = `search:${q.toLowerCase()}:${type}:${lang}:${page}:${limit}`;

      return cachedJson(
        key,
        120,
        600,
        async () => {
          if (type === 'light_novel' || type === 'web_novel') {
            const novels = await novelService.search(q, page, limit);
            return { ok: true, data: novels, total: novels.length };
          }
          const res = await mangaService.search({
            query: q,
            type,
            language: lang || undefined,
            page,
            limit,
          });
          return { ok: true, data: res.items, total: res.total };
        },
        startedAt
      );
    }

    // 3. Details (15m fresh / 1h SWR)
    if (path === 'details') {
      const id = searchParams.get('id');
      if (!id) {
        return NextResponse.json({ ok: false, error: 'id parameter is required' }, { status: 400 });
      }
      const key = `details:${id}`;

      return cachedJson(
        key,
        900,
        3600,
        async () => {
          if (id.startsWith('novel-')) {
            const novelDetail = await novelService.getDetails(id);
            if (novelDetail) return { ok: true, data: novelDetail };
            return {
              ok: true,
              data: {
                id,
                slug: id,
                title: 'Light Novel Archive',
                description: 'Archived Light Novel from the Kagemi Library.',
                cover: '/images/placeholder.jpg',
                type: 'light_novel',
                status: 'ongoing',
                score: '8.8',
                genres: ['Fantasy', 'Action'],
                availableLanguages: ['en', 'hi', 'bn', 'es', 'fr', 'ja'],
                totalChapters: 'Ongoing',
                isNovel: true,
              },
            };
          }
          const item = await mangaService.getDetails(id);
          if (!item) return { ok: false, error: 'Manga not found', __status: 404 };
          return { ok: true, data: item };
        },
        startedAt
      );
    }

    // 4. Chapters (5m fresh / 20m SWR)
    if (path === 'chapters') {
      const id = searchParams.get('id');
      if (!id) {
        return NextResponse.json({ ok: false, error: 'id parameter is required' }, { status: 400 });
      }
      const lang = searchParams.get('lang') || '';
      const order = (searchParams.get('order') || 'asc') as 'asc' | 'desc';
      const key = `chapters:${id}:${lang}:${order}`;

      return cachedJson(
        key,
        300,
        1200,
        async () => {
          if (id.startsWith('novel-')) {
            const chapters = novelService.getNovelChapters(id, 60);
            return { ok: true, data: chapters };
          }
          const chapters = await mangaService.getChapters(id, lang || undefined, order);
          return { ok: true, data: chapters };
        },
        startedAt
      );
    }

    // 5. Pages (20m fresh / 1h SWR)
    if (path === 'pages') {
      const chapterId = searchParams.get('chapterId');
      if (!chapterId) {
        return NextResponse.json(
          { ok: false, error: 'chapterId parameter is required' },
          { status: 400 }
        );
      }
      const key = `pages:${chapterId}`;

      return cachedJson(
        key,
        1200,
        3600,
        async () => {
          const pagesResult = await mangaService.getChapterPages(chapterId);
          if (!pagesResult) {
            return { ok: false, error: 'Failed to load chapter pages', __status: 500 };
          }
          return { ok: true, data: pagesResult };
        },
        startedAt
      );
    }

    // 6. Novel chapter content with translation (30m fresh / 2h SWR)
    if (path === 'novel-chapter') {
      const id = searchParams.get('id') || 'novel-1';
      const chapter = searchParams.get('chapter') || '1';
      const lang = searchParams.get('lang') || 'en';
      const key = `novel-chap:${id}:${chapter}:${lang}`;

      return cachedJson(
        key,
        1800,
        7200,
        async () => {
          const contentResult = await novelService.getChapterContent(id, chapter, lang);
          return { ok: true, data: contentResult };
        },
        startedAt
      );
    }

    return NextResponse.json({ ok: false, error: `Unknown endpoint: ${path}` }, { status: 404 });
  } catch (error: any) {
    console.error('Manga API error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
