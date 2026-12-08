/**
 * Scanning server: a Cloudflare Worker that holds the Anthropic API key, so the public app never
 * contains it. The app sends a receipt photo or a Modelo 130 (photo or PDF), this sends it to
 * Claude with the same request the app uses in maker mode (src/lib/scan/requests.ts), and returns
 * Claude's answer for the app to check and show.
 *
 * Secrets (set with `npx wrangler secret put <NAME>`):
 *   ANTHROPIC_API_KEY  the Anthropic key that pays for scans
 *   APP_TOKEN          a long random string; the app sends it so strangers can't use the server
 */
import Anthropic from '@anthropic-ai/sdk';

import { SCAN_MEDIA_TYPES } from '../../../src/lib/scan/common';
import { SCAN_KINDS, requestFor } from '../../../src/lib/scan/requests';

/** Cloudflare's rate limiting binding (see wrangler.toml). Optional, so `wrangler dev` works without it. */
type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

type Env = { ANTHROPIC_API_KEY: string; APP_TOKEN: string; SCAN_LIMITER?: RateLimiter };

const MAX_FILE_BASE64 = 10_000_000; // about 7.5 MB; the app sends a 300 KB photo or a small PDF
/** The whole request body: the file plus a little JSON around it. Checked before the body is read. */
const MAX_BODY_BYTES = MAX_FILE_BASE64 + 4_096;
/** A shorter APP_TOKEN is too easy to guess, so the server refuses to run with one. */
const MIN_TOKEN_LENGTH = 32;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      // Scan results hold someone's spending: never cache them anywhere.
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });

/**
 * Compare tokens in constant time. Both are hashed first, so neither the content nor the length
 * of the real token can be learned from how long the check takes.
 */
async function sameToken(given: string, expected: string): Promise<boolean> {
  if (!given || !expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/scan') return json({ error: 'Not found' }, 404);
    if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);

    if (!env.ANTHROPIC_API_KEY || (env.APP_TOKEN ?? '').length < MIN_TOKEN_LENGTH) {
      console.error(`Server not set up: set ANTHROPIC_API_KEY and an APP_TOKEN of at least ${MIN_TOKEN_LENGTH} characters.`);
      return json({ error: 'The scanner is not set up yet.', kind: 'server' }, 503);
    }

    // Slow down anyone hammering the server, before any other work (each scan costs money).
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    if (env.SCAN_LIMITER && !(await env.SCAN_LIMITER.limit({ key: ip })).success)
      return json({ error: 'Too many scans right now. Try again in a minute.', kind: 'limit' }, 429, { 'Retry-After': '60' });

    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!(await sameToken(token, env.APP_TOKEN))) return json({ error: 'Not allowed', kind: 'auth' }, 401);

    if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json'))
      return json({ error: 'Send JSON', kind: 'unreadable' }, 415);
    // Refuse big uploads up front, so a huge body is never read into memory.
    const length = Number(request.headers.get('Content-Length') ?? NaN);
    if (!Number.isFinite(length) || length > MAX_BODY_BYTES)
      return json({ error: 'That file is too large.', kind: 'unreadable' }, 413);

    const body = (await request.json().catch(() => null)) as { kind?: unknown; file?: unknown; mediaType?: unknown } | null;
    const kind = SCAN_KINDS.find((k) => k === (body?.kind ?? 'receipt'));
    const mediaType = SCAN_MEDIA_TYPES.find((m) => m === body?.mediaType);
    if (!body || !kind || typeof body.file !== 'string' || !body.file || !mediaType)
      return json({ error: 'Send { kind, file: base64, mediaType }', kind: 'unreadable' }, 400);
    if (body.file.length > MAX_FILE_BASE64) return json({ error: 'That file is too large.', kind: 'unreadable' }, 413);
    if (!BASE64.test(body.file)) return json({ error: 'The file must be base64.', kind: 'unreadable' }, 400);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
    try {
      const message = await client.beta.messages.create(requestFor(kind, { base64: body.file, mediaType }));
      // The app checks the answer itself, so it reads the same way with a key or through the server.
      return json({ message: { content: message.content, stop_reason: message.stop_reason } });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) return json({ error: 'Too many scans right now. Try again in a minute.', kind: 'limit' }, 429);
      // Log only the error type and status: never the file, the answer or anything read from them.
      if (e instanceof Anthropic.APIError) {
        console.error('Anthropic error', e.status, e.name);
        return json({ error: 'The scanner had a problem. Try again.', kind: 'server' }, 502);
      }
      console.error('Scan failed', e instanceof Error ? e.name : typeof e);
      return json({ error: 'The scanner had a problem. Try again.', kind: 'server' }, 500);
    }
  },
};
