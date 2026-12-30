import { NextResponse } from 'next/server';

const FISH_TTS_URL = 'https://api.fish.audio/v1/tts';
const FISH_MODEL_FALLBACKS = ['s2.1-pro-free', 's3-pro-free'];
const FISH_KEY_COOLDOWN = new Map<string, number>();
let fishKeyCursor = 0;

function getFishApiKeys(): string[] {
  const fromList = String(process.env.FISH_AUDIO_API_KEYS || process.env.FISH_API_KEYS || '')
    .split(/[\n,]+/)
    .map((k) => k.trim())
    .filter(Boolean);

  const singles = [process.env.FISH_AUDIO_API_KEY, process.env.FISH_API_KEY]
    .map((k) => String(k || '').trim())
    .filter(Boolean);

  return Array.from(new Set([...fromList, ...singles])).slice(0, 5);
}

function getRotatedFishKeys(): string[] {
  const all = getFishApiKeys();
  if (!all.length) return [];
  const now = Date.now();
  const ordered: string[] = [];
  for (let i = 0; i < all.length; i++) {
    ordered.push(all[(fishKeyCursor + i) % all.length]);
  }
  fishKeyCursor = (fishKeyCursor + 1) % all.length;
  const fresh = ordered.filter((k) => (FISH_KEY_COOLDOWN.get(k) || 0) <= now);
  return fresh.length ? fresh : ordered;
}

function markFishKeyCooldown(key: string, ms = 180_000) {
  if (key) FISH_KEY_COOLDOWN.set(key, Date.now() + ms);
}

const VALID_FISH_TAG_RE =
  /\[(excited|laughing|sighing|whispering|break|chuckle|groaning|yawning|gasping|clearing throat|sarcastic)\]/gi;

/**
 * Clean text for natural Fish Audio S3 speech while preserving valid emotion tags.
 */
function prepareTextForSpeech(text: string): string {
  // Temporarily shield valid Fish Audio emotion tags
  const savedTags: string[] = [];
  let speechText = String(text || '').replace(VALID_FISH_TAG_RE, (tag) => {
    const token = `__FISHTAG_${savedTags.length}__`;
    savedTags.push(tag.toLowerCase());
    return token;
  });

  // Strip code blocks, URLs, markdown symbols, and emojis
  speechText = speechText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\n\n+/g, ' ... ')
    .replace(/\n/g, ' ')
    .replace(/\[state:[^\]]*\]/gi, '')
    .replace(/\[(?:gif|sticker|image|voice|audio):[^\]]*\]/gi, '')
    .replace(/[*_~#>|]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?])/g, '$1')
    .trim();

  // Restore saved Fish Audio emotion tags
  savedTags.forEach((tag, i) => {
    speechText = speechText.replace(`__FISHTAG_${i}__`, tag);
  });

  if (speechText.length > 500) {
    speechText = speechText.slice(0, 497).trimEnd() + '...';
  }
  return speechText;
}

async function handleTTS(text: string, overrideVoiceId?: string) {
  if (!text || typeof text !== 'string') {
    return NextResponse.json({ error: 'Text is required' }, { status: 400 });
  }

  const keys = getRotatedFishKeys();
  if (!keys.length) {
    console.warn('FISH_AUDIO_API_KEY is not configured');
    return NextResponse.json({ error: 'TTS API not configured' }, { status: 500 });
  }

  const voiceId = String(
    overrideVoiceId ||
      process.env.FISH_AUDIO_ALPHA_MODEL_ID ||
      process.env.FISH_AUDIO_MODEL_ID ||
      process.env.FISH_VOICE_ID ||
      ''
  ).trim();

  const preferredModel = String(process.env.FISH_AUDIO_MODEL || process.env.FISH_MODEL || 's2.1-pro-free').trim();
  const modelOrder = Array.from(new Set([preferredModel, ...FISH_MODEL_FALLBACKS]));

  const processedText = prepareTextForSpeech(text);
  if (!processedText) {
    return NextResponse.json({ error: 'No speakable text provided' }, { status: 400 });
  }

  let lastStatus = 500;
  let lastError = 'Fish Audio TTS failed';

  for (const apiKey of keys) {
    for (const model of modelOrder) {
      const payload: Record<string, any> = {
        text: processedText,
        format: 'mp3',
      };
      if (voiceId) payload.reference_id = voiceId;

      try {
        let response = await fetch(FISH_TTS_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            model,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(25_000),
        });

        // If custom reference_id was rejected (400/404), retry once with default voice on same key & model
        if (!response.ok && (response.status === 400 || response.status === 404) && voiceId) {
          const fallbackPayload = { text: processedText, format: 'mp3' };
          response = await fetch(FISH_TTS_URL, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              model,
            },
            body: JSON.stringify(fallbackPayload),
            signal: AbortSignal.timeout(25_000),
          });
        }

        if (response.ok && response.body) {
          return new NextResponse(response.body, {
            headers: {
              'Content-Type': 'audio/mpeg',
              'X-Fish-Model': model,
              'Cache-Control': 'public, max-age=86400',
            },
          });
        }

        lastStatus = response.status;
        lastError = (await response.text().catch(() => '')).slice(0, 200) || `HTTP ${response.status}`;

        if (response.status === 429 || response.status === 402 || response.status === 401 || response.status === 403) {
          markFishKeyCooldown(apiKey, response.status === 429 ? 180_000 : 600_000);
          break; // move to next key immediately
        }
      } catch (err: any) {
        lastError = err?.message || 'Fish Audio request error';
      }
    }
  }

  console.error(`Fish Audio API Error (${lastStatus}): ${lastError}`);
  return NextResponse.json({ error: `Fish Audio API Error: ${lastStatus}`, detail: lastError }, { status: lastStatus });
}

export async function POST(req: Request) {
  try {
    const { text, voiceId } = await req.json();
    return await handleTTS(text, voiceId);
  } catch (error: any) {
    console.error('TTS Route Error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const text = searchParams.get('text') || '';
    const voiceId = searchParams.get('voiceId') || undefined;
    return await handleTTS(text, voiceId);
  } catch (error: any) {
    console.error('TTS Route Error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
