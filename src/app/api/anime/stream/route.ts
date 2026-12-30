// src/app/api/anime/stream/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { resolveUnifiedStreams } from '@/lib/extractors/streamExtractor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const { searchParams } = new URL(req.url);
    const malId = searchParams.get('malId') || searchParams.get('idMal');
    const title = searchParams.get('title') || '';
    const ep = searchParams.get('ep') || '1';
    const country = searchParams.get('country') || 'JP';
    const hasDub = searchParams.get('hasDub') === 'true';
    const requestedAudio = searchParams.get('audio') || '';
    const requestedServer = searchParams.get('server') || '';

    if (!malId && !title) {
      return NextResponse.json(
        { ok: false, error: 'Missing malId or title query parameter' },
        { status: 400 }
      );
    }

    const unifiedResult = await resolveUnifiedStreams({
      malId: malId ? parseInt(malId, 10) : undefined,
      title,
      episode: ep,
      countryOfOrigin: country,
      knownHasDub: hasDub,
      requestedAudio,
    });

    const nativeSubTrack = unifiedResult.audioTracks[0]?.id || 'jp';
    const activeAudio =
      requestedAudio === 'sub' || !requestedAudio
        ? nativeSubTrack
        : ['jp', 'cn', 'kr'].includes(requestedAudio)
          ? nativeSubTrack
          : requestedAudio;

    const availableForAudio = unifiedResult.servers[activeAudio] || [];
    const excludeServers = (searchParams.get('exclude') || '')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let selectedServer = availableForAudio.find(
      (s) =>
        s.serverName.toLowerCase() === requestedServer.toLowerCase() &&
        !excludeServers.includes(s.serverName.toLowerCase())
    );
    if (!selectedServer && availableForAudio.length > 0) {
      selectedServer =
        availableForAudio.find(
          (s) => !excludeServers.includes(s.serverName.toLowerCase())
        ) || availableForAudio[0];
    }

    return NextResponse.json(
      {
        ok: true,
        data: {
          ...unifiedResult,
          activeAudio,
          activeServer: selectedServer || null,
          url: selectedServer?.url || null,
          isM3U8: selectedServer ? selectedServer.type === 'm3u8' : false,
          referer: selectedServer?.referer || null,
        },
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800',
          'X-Kagemi-Cache': unifiedResult.cacheStatus || 'MISS',
          'X-Kagemi-Playable': String(unifiedResult.totalPlayableCount || 0),
          'X-Latency-Ms': String(Date.now() - startedAt),
        },
      }
    );
  } catch (error: any) {
    console.error('[API /api/anime/stream] Error:', error);
    return NextResponse.json(
      { ok: false, error: error?.message || 'Failed to extract stream' },
      { status: 500 }
    );
  }
}
