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

type Env = { ANTHROPIC_API_KEY: string; APP_TOKEN: string };

const MAX_FILE_BASE64 = 10_000_000; // about 7.5 MB; the app sends a 300 KB photo or a small PDF

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function sameToken(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/scan') return json({ error: 'Not found' }, 404);
    if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);

    const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!sameToken(token, env.APP_TOKEN ?? '')) return json({ error: 'Not allowed', kind: 'auth' }, 401);

    const body = (await request.json().catch(() => null)) as { kind?: unknown; file?: unknown; mediaType?: unknown } | null;
    const kind = SCAN_KINDS.find((k) => k === (body?.kind ?? 'receipt'));
    const mediaType = SCAN_MEDIA_TYPES.find((m) => m === body?.mediaType);
    if (!body || !kind || typeof body.file !== 'string' || !body.file || !mediaType)
      return json({ error: 'Send { kind, file: base64, mediaType }', kind: 'unreadable' }, 400);
    if (body.file.length > MAX_FILE_BASE64) return json({ error: 'That file is too large.', kind: 'unreadable' }, 413);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
    try {
      const message = await client.beta.messages.create(requestFor(kind, { base64: body.file, mediaType }));
      // The app checks the answer itself, so it reads the same way with a key or through the server.
      return json({ message: { content: message.content, stop_reason: message.stop_reason } });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) return json({ error: 'Too many scans right now. Try again in a minute.', kind: 'limit' }, 429);
      if (e instanceof Anthropic.APIError) {
        console.error('Anthropic error', e.status, e.message);
        return json({ error: 'The scanner had a problem. Try again.', kind: 'server' }, 502);
      }
      console.error(e);
      return json({ error: 'The scanner had a problem. Try again.', kind: 'server' }, 500);
    }
  },
};
