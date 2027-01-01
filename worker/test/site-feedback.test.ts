import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import worker from '../src/index';

const ORIGIN = 'https://ultraqueue.benjaminwild.co.uk';

let ipN = 0;
function req(body: unknown, origin = ORIGIN): Request {
  const ip = `10.0.0.${++ipN}`;
  return new Request('https://play.benjaminwild.co.uk/api/site-feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, 'cf-connecting-ip': ip },
    body: JSON.stringify(body),
  });
}

function env(overrides: Record<string, unknown> = {}) {
  return {
    ALLOWED_ORIGINS: ORIGIN,
    RECAPTCHA_SECRET: 'secret',
    GITHUB_TOKEN: 'ghtoken',
    RESEND_API_KEY: 'resendkey',
    ROOM: {} as never,
    CARDS: {} as never,
    CARD_COUNT: {} as never,
    ...overrides,
  } as never;
}

const VALID = {
  type: 'feature',
  title: 'Dark mode for the TV',
  description: 'Please add a dark mode toggle to the stage TV view.',
  email: 'fan@example.com',
  page: 'https://ultraqueue.benjaminwild.co.uk/roadmap.html',
  captcha: 'tok',
};

function mockFetch(opts: { captchaOk?: boolean; ghOk?: boolean; resendOk?: boolean } = {}) {
  const { captchaOk = true, ghOk = true, resendOk = true } = opts;
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('siteverify')) {
      return new Response(JSON.stringify({ success: captchaOk, score: 0.9, action: 'site_feedback' }), { status: 200 });
    }
    if (url.includes('api.github.com')) {
      return new Response('{}', { status: ghOk ? 201 : 500 });
    }
    if (url.includes('resend.com')) {
      return new Response('{}', { status: resendOk ? 200 : 500 });
    }
    return new Response('not found', { status: 404 });
  }) as never;
}

describe('POST /api/site-feedback', () => {
  beforeEach(() => { vi.stubGlobal('fetch', mockFetch()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('accepts a valid submission and fans out to github + resend', async () => {
    const res = await worker.fetch(req(VALID), env(), {} as never);
    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean; channels: string[] };
    expect(body.ok).toBe(true);
    expect(body.channels).toContain('github');
    expect(body.channels).toContain('email');
    const calls = (globalThis.fetch as never as ReturnType<typeof vi.fn>).mock.calls.map(c => String(c[0]));
    expect(calls.some(u => u.includes('api.github.com'))).toBe(true);
    expect(calls.some(u => u.includes('resend.com'))).toBe(true);
  });

  it('echoes cors headers for the allowed origin', async () => {
    const res = await worker.fetch(req(VALID), env(), {} as never);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
  });

  it('rejects a failed captcha with 403', async () => {
    vi.stubGlobal('fetch', mockFetch({ captchaOk: false }));
    const res = await worker.fetch(req(VALID), env(), {} as never);
    expect(res.status).toBe(403);
  });

  it('rejects short descriptions with 400', async () => {
    const res = await worker.fetch(req({ ...VALID, description: 'short' }), env(), {} as never);
    expect(res.status).toBe(400);
  });

  it('rejects invalid emails with 400', async () => {
    const res = await worker.fetch(req({ ...VALID, email: 'not-an-email' }), env(), {} as never);
    expect(res.status).toBe(400);
  });

  it('503s when neither github nor resend is configured', async () => {
    const res = await worker.fetch(req(VALID), env({ GITHUB_TOKEN: undefined, RESEND_API_KEY: undefined }), {} as never);
    expect(res.status).toBe(503);
  });

  it('still ok when github fails but email succeeds', async () => {
    vi.stubGlobal('fetch', mockFetch({ ghOk: false }));
    const res = await worker.fetch(req(VALID), env(), {} as never);
    expect(res.status).toBe(200);
    const body = await res.json() as { channels: string[] };
    expect(body.channels).toEqual(['email']);
  });
});
