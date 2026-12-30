import { NextRequest, NextResponse } from 'next/server';
import { getShortDramaFeed, ShortsCategoryTab, isAiDrama, SHORTS_FILTER_AI_KEY } from '@/lib/shorts';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = (searchParams.get('category') || searchParams.get('tab') || 'trending') as ShortsCategoryTab;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const filterAi =
      searchParams.get('filterAi') === '1' ||
      request.cookies.get(SHORTS_FILTER_AI_KEY)?.value === '1';

    const feed = await getShortDramaFeed(category, page);
    const items = filterAi ? feed.items.filter((it) => !isAiDrama(it)) : feed.items;
    return NextResponse.json({
      success: true,
      category,
      ...feed,
      items,
      total: filterAi ? items.length : feed.total,
    });
  } catch (error: any) {
    console.error('API Shorts Feed Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch shorts feed' },
      { status: 500 }
    );
  }
}
