import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '@hostelhub/contracts';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from '../../src/auth/cookies.js';
import { createCsrfGuard } from '../../src/auth/csrf.js';
import { createErrorHandler } from '../../src/http/error-handler.js';
import { createLogger } from '../../src/http/logger.js';
import { TEST_ORIGIN } from '../helpers/test-app.js';
import { setCookieLines } from '../helpers/auth-http.js';

function csrfApp() {
  const app = express();
  app.post('/guarded', createCsrfGuard([TEST_ORIGIN]), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(createErrorHandler(createLogger('silent')));
  return app;
}

const good = { Origin: TEST_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE };

describe('CSRF guard', () => {
  it('accepts an allowed Origin with the marker header', async () => {
    const res = await request(csrfApp()).post('/guarded').set(good);

    expect(res.status).toBe(200);
  });

  it('accepts same-origin and same-site fetch metadata', async () => {
    for (const site of ['same-origin', 'same-site', 'none']) {
      const res = await request(csrfApp()).post('/guarded').set(good).set('Sec-Fetch-Site', site);
      expect(res.status).toBe(200);
    }
  });

  it('rejects a missing Origin header', async () => {
    const res = await request(csrfApp()).post('/guarded').set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE);

    expect(res.status).toBe(403);
  });

  it('rejects an Origin that is not allow-listed (including a trailing-slash variant)', async () => {
    for (const origin of [
      'https://evil.example',
      `${TEST_ORIGIN}/`,
      'null',
      'http://localhost:5174',
    ]) {
      const res = await request(csrfApp())
        .post('/guarded')
        .set({ ...good, Origin: origin });
      expect(res.status).toBe(403);
    }
  });

  it('rejects a missing or wrong marker header', async () => {
    const missing = await request(csrfApp()).post('/guarded').set('Origin', TEST_ORIGIN);
    const wrong = await request(csrfApp())
      .post('/guarded')
      .set({ ...good, [CSRF_HEADER_NAME]: 'XMLHttpRequest' });

    expect(missing.status).toBe(403);
    expect(wrong.status).toBe(403);
  });

  it('rejects a request the browser labelled cross-site', async () => {
    const res = await request(csrfApp())
      .post('/guarded')
      .set(good)
      .set('Sec-Fetch-Site', 'cross-site');

    expect(res.status).toBe(403);
    expect((res.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');
  });
});

describe('refresh cookie', () => {
  it('reads only the hh_refresh cookie', () => {
    expect(readRefreshCookie('theme=dark; hh_refresh=abc123; other=1')).toBe('abc123');
    expect(readRefreshCookie('theme=dark')).toBeUndefined();
    expect(readRefreshCookie('hh_refresh=')).toBeUndefined();
    expect(readRefreshCookie('garbage-without-equals')).toBeUndefined();
    expect(readRefreshCookie(undefined)).toBeUndefined();
    expect(readRefreshCookie('')).toBeUndefined();
  });

  function cookieApp(secure: boolean) {
    const app = express();
    app.get('/set', (_req, res) => {
      setRefreshCookie(res, 'token-value', 604_800_000, { secure });
      res.end();
    });
    app.get('/clear', (_req, res) => {
      clearRefreshCookie(res, { secure });
      res.end();
    });
    return app;
  }

  it('sets an HttpOnly, SameSite=Strict, path-scoped cookie with the right lifetime', async () => {
    const res = await request(cookieApp(false)).get('/set');
    const line = setCookieLines(res).find((value) => value.startsWith('hh_refresh='));

    expect(line).toBeDefined();
    expect(line).toContain('HttpOnly');
    expect(line).toContain('SameSite=Strict');
    expect(line).toContain('Path=/api/v1/auth');
    expect(line).toContain('Max-Age=604800');
    expect(line).not.toContain('Domain=');
    expect(line).not.toContain('Secure');
  });

  it('adds Secure when requested', async () => {
    const res = await request(cookieApp(true)).get('/set');

    expect(setCookieLines(res).join(';')).toContain('Secure');
  });

  it('clears the cookie with the same path and flags', async () => {
    const res = await request(cookieApp(true)).get('/clear');
    const line = setCookieLines(res).find((value) => value.startsWith('hh_refresh='));

    expect(line).toContain('hh_refresh=;');
    expect(line).toContain('Path=/api/v1/auth');
    expect(line).toContain('HttpOnly');
    expect(line).toContain('SameSite=Strict');
    expect(line).toContain('Secure');
    expect(line).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});
