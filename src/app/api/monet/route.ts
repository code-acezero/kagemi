import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const ALLOWED_HOSTS = new Set([
  'image.tmdb.org',
  'media.themoviedb.org',
  'pbcdnw.aoneroom.com',
  's4.anilist.co',
  'uploads.mangadex.org',
  'fffgood.com',
  'web.feifeiacc.vip',
  'p.bfp261211.com',
  'ynztctv.com',
  's1.dmcdn.net',
  's2.dmcdn.net',
  'narto-drama.com',
]);

function normalizeToTinyThumb(rawUrl: string): string {
  // Rewrite TMDB original/w500 URLs to w92 (~2KB) for instant Monet extraction
  if (rawUrl.includes('image.tmdb.org/t/p/')) {
    return rawUrl.replace(/\/t\/p\/[^/]+\//, '/t/p/w92/');
  }
  return rawUrl;
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('u');
  if (!raw) {
    return NextResponse.json({ error: 'Missing u param' }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid url' }, { status: 400 });
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) {
    return NextResponse.json({ error: 'Host not allowed' }, { status: 403 });
  }

  const target = normalizeToTinyThumb(parsed.toString());

  try {
    const res = await fetch(target, {
      headers: { 'User-Agent': 'Kagemi-Monet/1.0' },
      next: { revalidate: 604800 },
    });
    if (!res.ok) {
      return NextResponse.json({ error: 'Upstream failed' }, { status: 502 });
    }
    const buffer = await res.arrayBuffer();
    const contentType = res.headers.get('content-type') || 'image/jpeg';

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=604800, immutable',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Fetch failed' }, { status: 502 });
  }
}
