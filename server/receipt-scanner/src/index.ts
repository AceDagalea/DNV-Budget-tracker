/**
 * Receipt scanning server: a Cloudflare Worker that holds the Anthropic API key, so the
 * public app never contains it. The app sends a photo, this sends it to Claude with the same
 * request the app uses in maker mode (src/lib/receipts/receipt.ts), and returns the receipt.
 *
 * Secrets (set with `npx wrangler secret put <NAME>`):
 *   ANTHROPIC_API_KEY  the Anthropic key that pays for scans
 *   APP_TOKEN          a long random string; the app sends it so strangers can't use the server
 */
import Anthropic from '@anthropic-ai/sdk';

import { ReceiptError, receiptFromMessage, receiptRequest } from '../../../src/lib/receipts/receipt';

type Env = { ANTHROPIC_API_KEY: string; APP_TOKEN: string };

const MAX_IMAGE_BASE64 = 6_000_000; // about 4.5 MB of JPEG; the app sends about 300 KB
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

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

    const body = (await request.json().catch(() => null)) as { image?: unknown; mediaType?: unknown } | null;
    const mediaType = MEDIA_TYPES.find((m) => m === body?.mediaType);
    if (!body || typeof body.image !== 'string' || !body.image || !mediaType)
      return json({ error: 'Send { image: base64, mediaType }', kind: 'unreadable' }, 400);
    if (body.image.length > MAX_IMAGE_BASE64) return json({ error: 'That photo is too large.', kind: 'unreadable' }, 413);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
    try {
      const message = await client.beta.messages.create(receiptRequest({ base64: body.image, mediaType }));
      return json({ receipt: receiptFromMessage(message) });
    } catch (e) {
      if (e instanceof ReceiptError) return json({ error: e.message, kind: e.kind }, 422);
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
