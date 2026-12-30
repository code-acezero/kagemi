import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { translateBatchToEnglish } from '@/lib/shorts/translate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const execFileAsync = promisify(execFile);

const CACHE_DIR = path.join(os.tmpdir(), 'kagemi-auto-captions');
const memoryCache = new Map<string, string>();
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// Cap extracted audio to 120s for solid vertical-episode coverage (cached permanently on disk)
const MAX_AUDIO_SECONDS = 120;
const SEGMENT_CONCURRENCY = 8;

function isAllowedStreamUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function getCacheKey(streamUrl: string, mode: string): string {
  return crypto.createHash('sha1').update(`${mode}::${streamUrl}`).digest('hex');
}

async function readDiskCache(key: string): Promise<string | null> {
  if (memoryCache.has(key)) return memoryCache.get(key)!;
  try {
    const vtt = await fs.readFile(path.join(CACHE_DIR, `${key}.vtt`), 'utf8');
    if (vtt.trim().startsWith('WEBVTT')) {
      memoryCache.set(key, vtt);
      return vtt;
    }
  } catch {}
  return null;
}

async function writeDiskCache(key: string, vtt: string): Promise<void> {
  memoryCache.set(key, vtt);
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(path.join(CACHE_DIR, `${key}.vtt`), vtt, 'utf8');
  } catch {}
}

function vttResponse(vtt: string, cacheStatus: 'HIT' | 'MISS') {
  return new NextResponse(vtt, {
    status: 200,
    headers: {
      'Content-Type': 'text/vtt; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
      'X-Captions-Cache': cacheStatus,
      'Access-Control-Allow-Origin': '*',
    },
  });
}

function formatVttTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(Math.min(999, ms)).padStart(3, '0')}`;
}

async function segmentsToEnglishVtt(data: any): Promise<string> {
  const rawSegments: any[] = Array.isArray(data?.segments) ? data.segments : [];
  const items = rawSegments
    .map((seg) => ({
      start: Number(seg?.start ?? 0),
      end: Number(seg?.end ?? Number(seg?.start ?? 0) + 3),
      text: String(seg?.text || '').trim(),
    }))
    .filter((s) => s.text.length > 0);

  if (items.length === 0) {
    const fallback = String(data?.text || '').trim();
    if (!fallback) return 'WEBVTT\n\n';
    items.push({ start: 0, end: 8, text: fallback });
  }

  // Ensure English output even when Whisper emits original CJK text
  const needsTranslation = items.some((s) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(s.text));
  if (needsTranslation) {
    try {
      const translated = await translateBatchToEnglish(items.map((s) => s.text));
      for (let i = 0; i < items.length; i++) {
        if (translated[i]) items[i].text = translated[i].trim();
      }
    } catch {}
  }

  const cues = items.map((s, i) => {
    return `${i + 1}\n${formatVttTimestamp(s.start)} --> ${formatVttTimestamp(s.end)}\n${s.text}`;
  });
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}

async function fetchMediaBytes(url: string, referer?: string, retries = 2): Promise<Buffer> {
  let lastErr: any;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          ...(referer ? { Referer: referer } : {}),
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        throw new Error(`Upstream HTTP ${res.status} for ${url}`);
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

/**
 * Resolves an HLS master/media playlist using Node's DoH-resilient fetch,
 * downloads segments up to MAX_AUDIO_SECONDS, and concatenates them locally.
 */
async function downloadHlsToTempTs(m3u8Url: string, outPath: string): Promise<void> {
  const referer = new URL(m3u8Url).origin + '/';
  let currentUrl = m3u8Url;
  let playlistText = (await fetchMediaBytes(currentUrl, referer)).toString('utf8');

  // Follow nested master playlist (1 level)
  if (playlistText.includes('#EXT-X-STREAM-INF')) {
    const lines = playlistText.split('\n').map((l) => l.trim()).filter(Boolean);
    const variantLine = lines.find((l) => !l.startsWith('#'));
    if (!variantLine) throw new Error('No variant playlist found in master M3U8');
    currentUrl = new URL(variantLine, currentUrl).toString();
    playlistText = (await fetchMediaBytes(currentUrl, referer)).toString('utf8');
  }

  const lines = playlistText.split('\n').map((l) => l.trim()).filter(Boolean);
  const segments: string[] = [];
  let totalSec = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXTINF:')) {
      const dur = parseFloat(line.slice(8).split(',')[0]) || 4;
      const next = lines[i + 1];
      if (next && !next.startsWith('#')) {
        segments.push(new URL(next, currentUrl).toString());
        totalSec += dur;
        i++;
        if (totalSec >= MAX_AUDIO_SECONDS) break;
      }
    } else if (!line.startsWith('#')) {
      segments.push(new URL(line, currentUrl).toString());
      totalSec += 4;
      if (totalSec >= MAX_AUDIO_SECONDS) break;
    }
  }

  if (segments.length === 0) {
    throw new Error('No media segments found in HLS playlist');
  }

  const buffers: Buffer[] = new Array(segments.length);
  let cursor = 0;

  const workers = Array.from(
    { length: Math.min(SEGMENT_CONCURRENCY, segments.length) },
    async () => {
      while (cursor < segments.length) {
        const idx = cursor++;
        buffers[idx] = await fetchMediaBytes(segments[idx], referer);
      }
    }
  );
  await Promise.all(workers);

  await fs.writeFile(outPath, Buffer.concat(buffers));
}

/**
 * GET /api/shorts/captions?url=<streamUrl>&mode=translate|transcribe
 * Downloads HLS segments via Node fetch (or uses local ffmpeg for direct MP4),
 * extracts mono 16kHz MP3, and generates timestamped WebVTT via Groq Whisper.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawUrl = searchParams.get('url') || '';
  const mode = searchParams.get('mode') === 'transcribe' ? 'transcribe' : 'translate';

  if (!rawUrl || !isAllowedStreamUrl(rawUrl)) {
    return NextResponse.json(
      { error: 'Valid http(s) stream url is required' },
      { status: 400 }
    );
  }

  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) {
    return NextResponse.json(
      { error: 'GROQ_API_KEY is not configured on the server' },
      { status: 503 }
    );
  }

  const cacheKey = getCacheKey(rawUrl, mode);
  const cached = await readDiskCache(cacheKey);
  if (cached) {
    return vttResponse(cached, 'HIT');
  }

  const stamp = `${cacheKey}-${Date.now()}`;
  const tempMediaPath = path.join(os.tmpdir(), `kagemi-cc-src-${stamp}.ts`);
  const tempAudioPath = path.join(os.tmpdir(), `kagemi-cc-aud-${stamp}.mp3`);

  try {
    // 1. Download HLS segments locally via Node's DoH-resilient fetch (avoids ffmpeg TLS EOF)
    const isHls = /\.m3u8(\?|$)/i.test(rawUrl);
    if (isHls) {
      await downloadHlsToTempTs(rawUrl, tempMediaPath);
    } else {
      const data = await fetchMediaBytes(rawUrl);
      await fs.writeFile(tempMediaPath, data);
    }

    // 2. Extract lightweight mono 16kHz MP3 audio from the local file
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-loglevel', 'error',
        '-i', tempMediaPath,
        '-t', String(MAX_AUDIO_SECONDS),
        '-vn',
        '-ac', '1',
        '-ar', '16000',
        '-b:a', '32k',
        tempAudioPath,
      ],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );

    const audioBuffer = await fs.readFile(tempAudioPath);
    if (audioBuffer.length < 1024) {
      return NextResponse.json(
        { error: 'No usable audio track found in stream' },
        { status: 422 }
      );
    }

    // 3. Transcribe or translate to English via Groq Whisper
    const endpoint =
      mode === 'translate'
        ? 'https://api.groq.com/openai/v1/audio/translations'
        : 'https://api.groq.com/openai/v1/audio/transcriptions';

    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(audioBuffer)], { type: 'audio/mpeg' }),
      'audio.mp3'
    );
    form.append('model', 'whisper-large-v3');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');

    const groqRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
      },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text().catch(() => '');
      console.error('[API /shorts/captions] Groq error:', groqRes.status, errText.slice(0, 300));
      return NextResponse.json(
        { error: `Transcription failed (${groqRes.status})` },
        { status: 502 }
      );
    }

    const json = await groqRes.json();
    const vtt = await segmentsToEnglishVtt(json);
    await writeDiskCache(cacheKey, vtt);

    return vttResponse(vtt, 'MISS');
  } catch (err: any) {
    console.error('[API /shorts/captions] Error:', err?.message || err);
    return NextResponse.json(
      { error: err?.message || 'Failed to generate captions' },
      { status: 500 }
    );
  } finally {
    await fs.unlink(tempMediaPath).catch(() => {});
    await fs.unlink(tempAudioPath).catch(() => {});
  }
}
