import crypto from 'crypto';

if (typeof window !== 'undefined') {
  throw new Error('[nholmSign] Server-only module cannot be imported in client code.');
}

const NHOLM_SIGNATURE_HEADER = 'X-Nholm-Signature';
const NHOLM_TIMESTAMP_HEADER = 'X-Nholm-Timestamp';

/**
 * Generates HMAC-SHA256 signature headers for server-to-worker requests using
 * process.env.NHOLM_SECRET. Set NHOLM_SECRET in .env.local / VPS environment
 * and as a Cloudflare Worker secret so upstream endpoints stay protected.
 *
 * Returns an empty object when NHOLM_SECRET is unset (backward-compatible).
 */
export function getNholmAuthHeaders(targetPath: string, method = 'GET'): Record<string, string> {
  const secret = process.env.NHOLM_SECRET?.trim();
  if (!secret) return {};

  const timestamp = String(Math.floor(Date.now() / 1000));
  const payload = `${method.toUpperCase()}:${targetPath}:${timestamp}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  return {
    [NHOLM_TIMESTAMP_HEADER]: timestamp,
    [NHOLM_SIGNATURE_HEADER]: `nholm=${signature}`,
  };
}

/**
 * Verifies an incoming HMAC-SHA256 X-Nholm-Signature header with constant-time comparison.
 */
export function verifyNholmSignature(
  targetPath: string,
  method: string,
  timestamp: string | null,
  headerValue: string | null,
  maxSkewSeconds = 300
): boolean {
  const secret = process.env.NHOLM_SECRET?.trim();
  if (!secret || !timestamp || !headerValue) return false;

  const tsNum = Number(timestamp);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > maxSkewSeconds) return false;

  const provided = headerValue.replace(/^nholm=/, '').trim();
  const payload = `${method.toUpperCase()}:${targetPath}:${timestamp}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  const a = Buffer.from(provided, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || a.length === 0) return false;

  return crypto.timingSafeEqual(a, b);
}
