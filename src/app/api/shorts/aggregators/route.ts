import { NextRequest, NextResponse } from 'next/server';
import {
  getDramaFrenFeed,
  getDramaFrenDetail,
  searchDramaFren,
} from '@/lib/shorts/sources/dramafren';
import {
  getDailymotionShortsFeed,
  getDailymotionShortDetail,
  searchDailymotionShorts,
} from '@/lib/shorts/sources/dailymotion';
import { getNartoDramaFeed } from '@/lib/shorts/sources/narto';
import { isAiDrama, SHORTS_FILTER_AI_KEY } from '@/lib/shorts/aiFilter';

export const dynamic = 'force-dynamic';

/**
 * GET /api/shorts/aggregators
 * Unified REST API for reachable free web aggregators:
 *  - dramafren (v2.dramafren.org WP-JSON REST API)
 *  - dailymotion (api.dailymotion.com public API)
 *  - narto (narto-drama.com /home/providers/sections)
 *  - status of chartdrama (client-only SPA with anti-devtools, skipped cleanly)
 *
 * Query params:
 *  - source: all | dramafren | dailymotion | narto
 *  - q: optional search query
 *  - id: optional detail ID (df_... or dm_...)
 *  - page: number (default 1)
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const source = (searchParams.get('source') || 'all').toLowerCase();
    const id = searchParams.get('id');
    const q = searchParams.get('q') || searchParams.get('query');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const filterAi =
      searchParams.get('filterAi') === '1' ||
      request.cookies.get(SHORTS_FILTER_AI_KEY)?.value === '1';

    if (id) {
      if (id.startsWith('df_')) {
        const detail = await getDramaFrenDetail(id);
        return detail
          ? NextResponse.json({ success: true, data: detail })
          : NextResponse.json({ success: false, error: 'DramaFren item not found' }, { status: 404 });
      }
      if (id.startsWith('dm_')) {
        const detail = await getDailymotionShortDetail(id);
        return detail
          ? NextResponse.json({ success: true, data: detail })
          : NextResponse.json({ success: false, error: 'Dailymotion item not found' }, { status: 404 });
      }
      return NextResponse.json({ success: false, error: 'Unsupported aggregator ID prefix' }, { status: 400 });
    }

    if (q && q.trim()) {
      const term = q.trim();
      const [df, dm] = await Promise.allSettled([
        source === 'all' || source === 'dramafren' ? searchDramaFren(term, page) : Promise.resolve([]),
        source === 'all' || source === 'dailymotion' ? searchDailymotionShorts(term, page) : Promise.resolve([]),
      ]);
      const dfItems = df.status === 'fulfilled' ? df.value : [];
      const dmItems = dm.status === 'fulfilled' ? dm.value : [];
      const combined = [...dfItems, ...dmItems];
      const items = filterAi ? combined.filter((it) => !isAiDrama(it)) : combined;
      return NextResponse.json({
        success: true,
        query: term,
        page,
        count: items.length,
        sources: { dramafren: dfItems.length, dailymotion: dmItems.length },
        items,
      });
    }

    if (source === 'dramafren') {
      const res = await getDramaFrenFeed(page, 20);
      return NextResponse.json({ success: true, source: 'dramafren', page, ...res });
    }
    if (source === 'dailymotion') {
      const res = await getDailymotionShortsFeed('short drama full episodes english sub', page, 20);
      return NextResponse.json({ success: true, source: 'dailymotion', page, ...res });
    }
    if (source === 'narto') {
      const res = await getNartoDramaFeed(undefined, page);
      return NextResponse.json({ success: true, source: 'narto', page, ...res });
    }

    const [dfRes, dmRes, nartoRes] = await Promise.allSettled([
      getDramaFrenFeed(page, 16),
      getDailymotionShortsFeed('short drama full episodes english sub', page, 16),
      getNartoDramaFeed(undefined, page),
    ]);

    const dfItems = dfRes.status === 'fulfilled' ? dfRes.value.items : [];
    const dmItems = dmRes.status === 'fulfilled' ? dmRes.value.items : [];
    const nartoItems = nartoRes.status === 'fulfilled' ? nartoRes.value.items : [];

    // Interleave sources so every aggregator is represented evenly
    const items = [];
    const maxLen = Math.max(dfItems.length, dmItems.length, nartoItems.length);
    for (let i = 0; i < maxLen; i++) {
      if (dfItems[i]) items.push(dfItems[i]);
      if (dmItems[i]) items.push(dmItems[i]);
      if (nartoItems[i]) items.push(nartoItems[i]);
    }

    return NextResponse.json({
      success: true,
      source: 'all',
      page,
      count: items.length,
      sources: {
        dramafren: { status: dfItems.length > 0 ? 'live' : 'degraded', count: dfItems.length, total: dfRes.status === 'fulfilled' ? dfRes.value.total : 0 },
        dailymotion: { status: dmItems.length > 0 ? 'catalog-only' : 'degraded', count: dmItems.length, total: dmRes.status === 'fulfilled' ? dmRes.value.total : 0, note: 'Catalog live; embed & manifest return HTTP 403 on localhost (external watch link provided)' },
        narto: { status: nartoItems.length > 0 ? 'live' : 'degraded', count: nartoItems.length, note: 'Catalog API live (59 providers); watch page is client SPA' },
        chartdrama: { status: 'spa-only', count: 0, note: 'Client-only SPA with anti-devtools script; skipped cleanly' },
      },
      items,
    });
  } catch (err: any) {
    console.error('[API /shorts/aggregators Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Aggregator API error' },
      { status: 500 }
    );
  }
}
