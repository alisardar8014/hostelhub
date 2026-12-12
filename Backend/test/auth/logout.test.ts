import { describe, expect, it } from 'vitest';
import {
  bearer,
  csrfHeaders,
  getMe,
  loginAs,
  logoutWith,
  refreshCookieLine,
  refreshWith,
  setCookieLines,
} from '../helpers/auth-http.js';
import { must } from '../helpers/must.js';
import { buildTestApp } from '../helpers/test-app.js';

const EXPIRED_COOKIE = /Expires=Thu, 01 Jan 1970/;

describe('POST /api/v1/auth/logout', () => {
  it('revokes the session, clears the cookie, and kills the refresh and access tokens', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const { refreshToken, accessToken } = await loginAs(app, user.email, user.password);
    expect((await getMe(app, bearer(accessToken))).status).toBe(200);

    const res = await logoutWith(app, refreshToken);

    expect(res.status).toBe(204);
    const cookie = must(refreshCookieLine(res), 'clearing cookie');
    expect(cookie).toMatch(EXPIRED_COOKIE);
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');

    expect((await refreshWith(app, refreshToken)).status).toBe(401);
    expect((await getMe(app, bearer(accessToken))).status).toBe(401);
    for (const session of auth.store.snapshot().sessions) {
      expect(session.revokedReason).toBe('logout');
    }
  });

  it('is idempotent: logging out without a cookie or with an unknown token still returns 204', async () => {
    const { app } = buildTestApp();

    const noCookie = await logoutWith(app, undefined);
    const unknown = await logoutWith(app, 'A'.repeat(43));
    const garbage = await logoutWith(app, 'garbage');

    for (const res of [noCookie, unknown, garbage]) {
      expect(res.status).toBe(204);
      expect(must(refreshCookieLine(res))).toMatch(EXPIRED_COOKIE);
    }
  });

  it('requires the CSRF headers and does nothing when they are missing', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const { refreshToken } = await loginAs(app, user.email, user.password);
    const variants: Array<Record<string, string>> = [
      {},
      { Origin: 'http://localhost:5173' },
      { ...csrfHeaders, Origin: 'https://evil.example' },
      { ...csrfHeaders, 'X-Requested-With': 'XMLHttpRequest' },
    ];

    for (const headers of variants) {
      const res = await logoutWith(app, refreshToken, headers);
      expect(res.status).toBe(403);
      expect(setCookieLines(res)).toEqual([]);
    }
    expect((await refreshWith(app, refreshToken)).status).toBe(200);
  });

  it('ends only the session that logged out', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const laptop = await loginAs(app, user.email, user.password);
    const phone = await loginAs(app, user.email, user.password);

    await logoutWith(app, laptop.refreshToken);

    expect((await getMe(app, bearer(laptop.accessToken))).status).toBe(401);
    expect((await getMe(app, bearer(phone.accessToken))).status).toBe(200);
    expect((await refreshWith(app, phone.refreshToken)).status).toBe(200);
  });
});
