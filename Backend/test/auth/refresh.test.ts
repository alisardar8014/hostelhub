import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  apiErrorEnvelopeSchema,
  meResponseSchema,
  refreshResponseSchema,
} from '@hostelhub/contracts';
import { generateRefreshToken } from '../../src/auth/tokens.js';
import {
  DAY_MS,
  REFRESH_PATH,
  bearer,
  csrfHeaders,
  getMe,
  loginAs,
  refreshCookieLine,
  refreshCookieValue,
  refreshWith,
  setCookieLines,
} from '../helpers/auth-http.js';
import { must } from '../helpers/must.js';
import { buildTestApp, settle } from '../helpers/test-app.js';

const EXPIRED_COOKIE = /Expires=Thu, 01 Jan 1970/;

describe('POST /api/v1/auth/refresh — rotation', () => {
  it('issues a new access token and a NEW refresh token, and retires the old one', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const first = await loginAs(app, user.email, user.password);

    const res = await refreshWith(app, first.refreshToken);

    expect(res.status).toBe(200);
    const body = refreshResponseSchema.parse(res.body);
    expect(body.data.user.id).toBe(user.id);
    expect(res.headers['cache-control']).toBe('no-store');
    const rotated = must(refreshCookieValue(res), 'new refresh cookie');
    expect(rotated).not.toBe(first.refreshToken);
    expect(JSON.stringify(res.body)).not.toContain(rotated);
    const cookie = must(refreshCookieLine(res));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');

    const { sessions } = auth.store.snapshot();
    expect(sessions).toHaveLength(2);
    const [old, next] = sessions;
    expect(must(old).usedAt).not.toBeNull();
    expect(must(next).parentId).toBe(must(old).id);
    expect(must(next).familyId).toBe(must(old).familyId);
    expect(JSON.stringify(sessions)).not.toContain(rotated);

    expect(
      meResponseSchema.parse((await getMe(app, bearer(body.data.accessToken))).body).data.id,
    ).toBe(user.id);
  });

  it('can be chained: each new token works exactly once', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    let token = (await loginAs(app, user.email, user.password)).refreshToken;

    for (let i = 0; i < 3; i += 1) {
      const res = await refreshWith(app, token);
      expect(res.status).toBe(200);
      token = must(refreshCookieValue(res));
    }
  });
});

describe('refresh token reuse detection', () => {
  it('revokes the whole session family and clears the cookie when a used token is replayed', async () => {
    const { app, auth, logs } = buildTestApp({ captureLogs: true });
    const user = await auth.createUser();
    const first = await loginAs(app, user.email, user.password);
    const rotated = await refreshWith(app, first.refreshToken);
    const second = must(refreshCookieValue(rotated));
    const secondAccess = refreshResponseSchema.parse(rotated.body).data.accessToken;

    const replay = await refreshWith(app, first.refreshToken);

    expect(replay.status).toBe(401);
    expect(apiErrorEnvelopeSchema.parse(replay.body).error.code).toBe('UNAUTHENTICATED');
    expect(must(refreshCookieLine(replay))).toMatch(EXPIRED_COOKIE);

    // The legitimate, newest token is dead too, and so is its access token.
    expect((await refreshWith(app, second)).status).toBe(401);
    expect((await getMe(app, bearer(secondAccess))).status).toBe(401);

    const { sessions } = auth.store.snapshot();
    expect(sessions).toHaveLength(2);
    for (const session of sessions) {
      expect(session.revokedAt).not.toBeNull();
      expect(session.revokedReason).toBe('reuse');
    }

    await settle();
    const output = logs.text();
    expect(output).toContain('auth.refresh.reuse_detected');
    expect(output).not.toContain(first.refreshToken);
    expect(output).not.toContain(second);
  });

  it('does not affect other sessions of the same user', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const laptop = await loginAs(app, user.email, user.password);
    const phone = await loginAs(app, user.email, user.password);
    await refreshWith(app, laptop.refreshToken);

    await refreshWith(app, laptop.refreshToken);

    expect((await refreshWith(app, phone.refreshToken)).status).toBe(200);
  });
});

describe('POST /api/v1/auth/refresh — rejections', () => {
  it('rejects a missing, malformed, unknown or body/header-supplied token with 401', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const { refreshToken } = await loginAs(app, user.email, user.password);

    expect((await refreshWith(app, undefined)).status).toBe(401);
    expect((await refreshWith(app, 'garbage')).status).toBe(401);
    expect((await refreshWith(app, generateRefreshToken())).status).toBe(401);

    const viaBody = await request(app)
      .post(REFRESH_PATH)
      .set(csrfHeaders)
      .set('Authorization', bearer(refreshToken))
      .send({ refreshToken });
    expect(viaBody.status).toBe(401);

    // None of the failed attempts consumed the real token.
    expect((await refreshWith(app, refreshToken)).status).toBe(200);
  });

  it('requires the CSRF headers, and a rejected request does not consume the token', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const { refreshToken } = await loginAs(app, user.email, user.password);
    const variants: Array<Record<string, string>> = [
      {},
      { 'X-Requested-With': 'hostelhub-web' },
      { Origin: 'http://localhost:5173' },
      { ...csrfHeaders, Origin: 'https://evil.example' },
    ];

    for (const headers of variants) {
      const res = await refreshWith(app, refreshToken, headers);
      expect(res.status).toBe(403);
      expect(setCookieLines(res)).toEqual([]);
    }
    expect((await refreshWith(app, refreshToken)).status).toBe(200);
  });

  it('rejects an expired refresh token (7 days)', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const { refreshToken } = await loginAs(app, user.email, user.password);

    auth.clock.advance(7 * DAY_MS + 1000);

    const res = await refreshWith(app, refreshToken);
    expect(res.status).toBe(401);
    expect(must(refreshCookieLine(res))).toMatch(EXPIRED_COOKIE);
  });

  it('rejects the refresh of a user who was disabled after login, and revokes the family', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const { refreshToken } = await loginAs(app, user.email, user.password);

    await auth.store.setUserStatus(user.id, 'disabled');

    expect((await refreshWith(app, refreshToken)).status).toBe(401);
    for (const session of auth.store.snapshot().sessions) {
      expect(session.revokedAt).not.toBeNull();
      expect(session.revokedReason).toBe('inactive');
    }
  });
});

describe('absolute session limit', () => {
  it('stops refreshing at the 30-day-style absolute cap and shortens the cookie lifetime near it', async () => {
    const { app, auth } = buildTestApp({
      authEnv: { AUTH_REFRESH_TOKEN_TTL_DAYS: '7', AUTH_SESSION_MAX_DAYS: '10' },
    });
    const user = await auth.createUser();
    const login = await loginAs(app, user.email, user.password);

    auth.clock.advance(5 * DAY_MS);
    const day5 = await refreshWith(app, login.refreshToken);
    expect(day5.status).toBe(200);
    expect(must(refreshCookieLine(day5))).toContain('Max-Age=432000');

    auth.clock.advance(4 * DAY_MS);
    const day9 = await refreshWith(app, must(refreshCookieValue(day5)));
    expect(day9.status).toBe(200);
    expect(must(refreshCookieLine(day9))).toContain('Max-Age=86400');

    auth.clock.advance(2 * DAY_MS);
    const day11 = await refreshWith(app, must(refreshCookieValue(day9)));
    expect(day11.status).toBe(401);
  });
});
