import { NextRequest, NextResponse } from 'next/server';
import {
  MACCMS_PROVIDERS,
  getMacCMSShorts,
  getAllMacCMSShorts,
  getMacCMSDetail,
  getMacCMSProviderByKey,
  searchMacCMS,
} from '@/lib/shorts/maccms';
import { isAiDrama, SHORTS_FILTER_AI_KEY } from '@/lib/shorts/aiFilter';

export const dynamic = 'force-dynamic';

/**
 * GET /api/shorts/maccms
 * Unified JSON API across all 13 unlocked, zero-subscription-lock MacCMS VOD APIs.
 *
 * Query params:
 *  - provider: ffzy | bfzy | ikun | wujin | modu | subo | lzi | snzy | jszy | tyyszy | hdzy | dyttzy | sdzy | all
 *  - page: number (default 1)
 *  - q: optional search query
 *  - id: optional item ID (e.g. wujin_12345) to fetch full episode list
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const q = searchParams.get('q') || searchParams.get('query');
    const providerParam = searchParams.get('provider') || 'all';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const filterAi =
      searchParams.get('filterAi') === '1' ||
      request.cookies.get(SHORTS_FILTER_AI_KEY)?.value === '1';

    if (id) {
      const detail = await getMacCMSDetail(id);
      if (!detail) {
        return NextResponse.json({ success: false, error: 'Short drama not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: detail });
    }

    if (q && q.trim()) {
      const rawItems = await searchMacCMS(q.trim(), page);
      const items = filterAi ? rawItems.filter((it) => !isAiDrama(it)) : rawItems;
      return NextResponse.json({
        success: true,
        query: q.trim(),
        page,
        count: items.length,
        providers: MACCMS_PROVIDERS.map(p => p.key),
        items,
      });
    }

    if (providerParam === 'all') {
      const result = await getAllMacCMSShorts(page);
      const items = filterAi ? result.items.filter((it) => !isAiDrama(it)) : result.items;
      return NextResponse.json({
        success: true,
        provider: 'all',
        page,
        count: items.length,
        total: result.total,
        providerStats: result.providerStats,
        items,
      });
    }

    const provider = getMacCMSProviderByKey(providerParam);
    if (!provider) {
      return NextResponse.json(
        {
          success: false,
          error: `Unknown provider "${providerParam}"`,
          availableProviders: MACCMS_PROVIDERS.map(p => ({ key: p.key, label: p.label, categoryId: p.categoryId })),
        },
        { status: 400 }
      );
    }

    const result = await getMacCMSShorts(page, provider.source);
    return NextResponse.json({
      success: true,
      provider: provider.key,
      label: provider.label,
      page,
      count: result.items.length,
      total: result.total,
      pageCount: result.pageCount,
      items: result.items,
    });
  } catch (err: any) {
    console.error('[API /shorts/maccms Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'MacCMS API error' },
      { status: 500 }
    );
  }
}
