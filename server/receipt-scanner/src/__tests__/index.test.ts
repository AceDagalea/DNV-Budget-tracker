/**
 * @jest-environment node
 */
import worker from '../index';

const TOKEN = 'x'.repeat(40);
const env = (extra: Record<string, unknown> = {}) => ({ ANTHROPIC_API_KEY: 'test-key', APP_TOKEN: TOKEN, ...extra }) as never;

const post = (body: unknown, headers: Record<string, string> = {}) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request('https://scanner.example/scan', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      'Content-Length': String(text.length),
      ...headers,
    },
    body: text,
  });
};

describe('scanning server', () => {
  beforeAll(() => jest.spyOn(console, 'error').mockImplementation(() => {}));

  it('only answers POST /scan', async () => {
    expect((await worker.fetch(new Request('https://scanner.example/'), env())).status).toBe(404);
    expect((await worker.fetch(new Request('https://scanner.example/scan'), env())).status).toBe(405);
  });

  it('refuses to run with a short or missing APP_TOKEN', async () => {
    const res = await worker.fetch(post({}), env({ APP_TOKEN: 'short' }));
    expect(res.status).toBe(503);
    expect((await worker.fetch(post({}), env({ APP_TOKEN: undefined }))).status).toBe(503);
  });

  it('rejects a wrong or missing token', async () => {
    expect((await worker.fetch(post({}, { Authorization: 'Bearer nope' }), env())).status).toBe(401);
    expect((await worker.fetch(post({}, { Authorization: `Bearer ${TOKEN}x` }), env())).status).toBe(401);
    expect((await worker.fetch(post({}, { Authorization: '' }), env())).status).toBe(401);
  });

  it('applies the rate limit before checking anything else', async () => {
    const limit = jest.fn(async () => ({ success: false }));
    const res = await worker.fetch(post({}, { 'CF-Connecting-IP': '203.0.113.9' }), env({ SCAN_LIMITER: { limit } }));
    expect(res.status).toBe(429);
    expect(limit).toHaveBeenCalledWith({ key: '203.0.113.9' });
  });

  it('refuses big uploads from the Content-Length, before reading the body', async () => {
    const res = await worker.fetch(post({ kind: 'receipt', file: 'AAAA', mediaType: 'image/jpeg' }, { 'Content-Length': '20000000' }), env());
    expect(res.status).toBe(413);
  });

  it('only takes JSON with a known kind, media type and base64 file', async () => {
    expect((await worker.fetch(post('x', { 'Content-Type': 'text/plain' }), env())).status).toBe(415);
    expect((await worker.fetch(post({ kind: 'other', file: 'AAAA', mediaType: 'image/jpeg' }), env())).status).toBe(400);
    expect((await worker.fetch(post({ kind: 'receipt', file: 'AAAA', mediaType: 'text/html' }), env())).status).toBe(400);
    expect((await worker.fetch(post({ kind: 'receipt', file: '<script>', mediaType: 'image/jpeg' }), env())).status).toBe(400);
  });

  it('never lets results be cached', async () => {
    const res = await worker.fetch(post({}, { Authorization: 'Bearer nope' }), env());
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });
});
