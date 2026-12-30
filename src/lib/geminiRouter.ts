/**
 * Kagemi Multi-Model Gemini + Gemma 4 Free-Tier Rotation Router
 * Ported from Gintoki Bot's `geminiRouter.js` architecture for maximum free-tier quota,
 * resilience, and speed across Google AI Studio models.
 *
 * Free-tier pools:
 *   - chat:   gemma-4-26b-a4b-it, gemma-4-31b-it, gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemini-2.5-flash-lite
 *   - smart:  gemma-4-31b-it, gemini-3.5-flash-lite, gemma-4-26b-a4b-it, gemini-3.1-flash-lite, gemini-2.5-flash-lite
 *   - tools:  gemini-2.5-flash-lite, gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemini-2.5-flash, gemini-flash-lite-latest
 *   - pro:    gemini-4-hydrogen, gemini-helium, gemini-3.8-flash, gemini-3.6-flash, gemini-3-flash, gemma-4-31b-it
 *   - search: gemini-2.5-flash-lite, gemini-3.5-flash-lite
 */

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

export type RouterPool = 'chat' | 'smart' | 'tools' | 'pro' | 'search';

export const GEMINI_POOLS: Record<RouterPool, string[]> = {
  chat: [
    'gemma-4-26b-a4b-it',
    'gemma-4-31b-it',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-flash-lite-latest',
  ],
  smart: [
    'gemma-4-31b-it',
    'gemini-3.5-flash-lite',
    'gemma-4-26b-a4b-it',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-flash-lite-latest',
  ],
  // Function-calling capable models first (Gemma models don't always support tool declarations)
  tools: [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-flash-lite-latest',
    'gemma-4-31b-it',
    'gemma-4-26b-a4b-it',
  ],
  pro: [
    'gemini-4-hydrogen',
    'gemini-helium',
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3-flash',
    'gemma-4-31b-it',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite',
  ],
  search: [
    'gemini-2.5-flash-lite',
    'gemini-3.5-flash-lite',
  ],
};

const modelCooldownUntil = new Map<string, number>();
let keyCursor = 0;

export function getGeminiApiKeys(): string[] {
  const fromList = String(process.env.GEMINI_API_KEYS || '')
    .split(/[\n,]+/)
    .map((k) => k.trim())
    .filter(Boolean);

  const singles = [
    process.env.GEMINI_API_KEY,
    process.env.NEXT_PUBLIC_GEMINI_API_KEY,
  ]
    .map((k) => String(k || '').trim())
    .filter(Boolean);

  const unique = Array.from(new Set([...fromList, ...singles])).slice(0, 10);
  return unique;
}

function getRotatedKeyOrder(): string[] {
  const keys = getGeminiApiKeys();
  if (!keys.length) return [];
  const start = keyCursor % keys.length;
  keyCursor = (keyCursor + 1) % 1_000_000;
  return [...keys.slice(start), ...keys.slice(0, start)];
}

function isCoolingDown(modelId: string, keyTag = ''): boolean {
  const now = Date.now();
  if (keyTag && now < (modelCooldownUntil.get(`${keyTag}:${modelId}`) || 0)) {
    return true;
  }
  return now < (modelCooldownUntil.get(modelId) || 0);
}

function markCooldown(modelId: string, ms = 60_000, keyTag = ''): void {
  const until = Date.now() + ms;
  if (keyTag) {
    modelCooldownUntil.set(`${keyTag}:${modelId}`, until);
  } else {
    modelCooldownUntil.set(modelId, until);
  }
}

export function extractCleanModelText(data: any): string {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';

  // Never leak internal thinking parts (p.thought === true)
  let visible = parts
    .filter((p: any) => p && typeof p.text === 'string' && !p.thought)
    .map((p: any) => p.text)
    .join('')
    .trim();

  visible = visible
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .replace(/<\|thought\|>[\s\S]*?<\|\/thought\|>/gi, '')
    .trim();

  // Reject leaked chain-of-thought scratchpads
  if (/^\*\s*(User message|Context|Language|Target Personality|Analysis|Thinking Process)\s*:/i.test(visible)) {
    return '';
  }

  return visible;
}

export interface GeminiRouterRequest {
  pool?: RouterPool;
  systemInstruction?: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, any>> }>;
  tools?: Array<Record<string, any>>;
  toolConfig?: Record<string, any>;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface GeminiRouterResult {
  ok: boolean;
  data?: any;
  text: string;
  model: string;
  error?: string;
}

/**
 * Call Gemini / Gemma models with automatic key rotation, model rotation,
 * per-key/per-model cooldowns, thinking-token headroom, and tool-declaration fallback.
 */
export async function generateWithRotation(req: GeminiRouterRequest): Promise<GeminiRouterResult> {
  const keys = getRotatedKeyOrder();
  if (!keys.length) {
    return {
      ok: false,
      text: '',
      model: '',
      error: 'GEMINI_API_KEY / GEMINI_API_KEYS not configured.',
    };
  }

  const poolKey: RouterPool = req.pool || (req.tools?.length ? 'tools' : 'smart');
  const pool = GEMINI_POOLS[poolKey] || GEMINI_POOLS.smart;
  const timeoutMs = req.timeoutMs ?? 20_000;
  // Thinking models (Gemma 4 & Gemini 3.x) count thought tokens inside maxOutputTokens
  const effectiveMaxTokens = Math.max(Number(req.maxOutputTokens) || 1200, 1200);

  let lastError = 'All Gemini/Gemma models failed';

  for (const apiKey of keys) {
    const kTag = apiKey.slice(-6);
    const available = pool.filter((m) => !isCoolingDown(m, kTag));
    const order = available.length ? available : pool;

    for (const modelId of order) {
      const isGemma = modelId.startsWith('gemma-');
      const body: Record<string, any> = {
        contents: req.contents,
        generationConfig: {
          temperature: req.temperature ?? 0.8,
          maxOutputTokens: effectiveMaxTokens,
        },
      };

      if (req.systemInstruction) {
        body.systemInstruction = { parts: [{ text: req.systemInstruction }] };
      }

      // Only attach function declarations to Gemini models (Gemma 4 may reject tool schemas)
      if (!isGemma && req.tools && req.tools.length > 0) {
        body.tools = req.tools;
        if (req.toolConfig) body.toolConfig = req.toolConfig;
      }

      const url = `${GEMINI_BASE_URL}/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;

      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          lastError = `HTTP ${resp.status} (${modelId}): ${errText.slice(0, 160)}`;
          if (resp.status === 429) {
            markCooldown(modelId, 65_000, kTag);
            // Rotate to next model on this key first (separate per-model quota!),
            // only break out if key itself is invalid/unauthorized.
            continue;
          }
          if (resp.status === 500 || resp.status === 503) {
            markCooldown(modelId, 30_000);
            continue;
          }
          if (resp.status === 404 || resp.status === 400) {
            markCooldown(modelId, 180_000);
            continue;
          }
          if (resp.status === 401 || resp.status === 403) {
            break; // rotate to next API key immediately
          }
          continue;
        }

        const data = await resp.json();
        const hasFunctionCall = Boolean(
          data?.candidates?.[0]?.content?.parts?.some((p: any) => p?.functionCall)
        );
        const text = extractCleanModelText(data);

        if (!text && !hasFunctionCall) {
          lastError = `Empty response from ${modelId}`;
          continue;
        }

        return { ok: true, data, text, model: modelId };
      } catch (err: any) {
        lastError = `${modelId}: ${err?.message || 'request failed'}`;
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
          markCooldown(modelId, 20_000);
        }
      }
    }
  }

  return { ok: false, text: '', model: '', error: lastError };
}
