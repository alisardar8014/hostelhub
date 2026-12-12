import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { apiErrorEnvelopeSchema, loginResponseSchema } from '@hostelhub/contracts';
import {
  LOGIN_PATH,
  MINUTE_MS,
  csrfHeaders,
  loginAs,
  refreshCookieLine,
  refreshCookieValue,
  setCookieLines,
} from '../helpers/auth-http.js';
import { must } from '../helpers/must.js';
import { buildTestApp, settle } from '../helpers/test-app.js';

const HIGH_LIMIT = { AUTH_LOGIN_RATE_LIMIT_MAX: '1000' };

describe('POST /api/v1/auth/login — success', () => {
  it('returns an access token in the body and the refresh token only in an HttpOnly cookie', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser({ role: 'owner' });

    const res = await request(app)
      .post(LOGIN_PATH)
      .set(csrfHeaders)
      .send({ email: user.email, password: user.password });

    expect(res.status).toBe(200);
    const body = loginResponseSchema.parse(res.body);
    expect(body.data.user).toEqual({ id: user.id, email: user.email, role: 'owner' });
    expect(body.data.tokenType).toBe('Bearer');
    expect(body.data.expiresInSeconds).toBe(900);
    expect(res.headers['cache-control']).toBe('no-store');

    const refreshToken = must(refreshCookieValue(res), 'refresh cookie');
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain(refreshToken);
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('tokenVersion');

    const cookie = must(refreshCookieLine(res), 'refresh cookie line');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).toContain('Max-Age=604800');
    expect(cookie).not.toContain('Domain=');
  });

  it('sets the Secure cookie flag in production', async () => {
    const { app, auth } = buildTestApp({ authEnv: { NODE_ENV: 'production' } });
    const user = await auth.createUser();

    const res = await request(app)
      .post(LOGIN_PATH)
      .set(csrfHeaders)
      .send({ email: user.email, password: user.password });

    expect(res.status).toBe(200);
    expect(must(refreshCookieLine(res))).toContain('Secure');
  });

  it('normalizes the email (trim, any letter case)', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser({ email: 'Mixed.Case@Example.com' });

    const res = await request(app)
      .post(LOGIN_PATH)
      .set(csrfHeaders)
      .send({ email: '  MIXED.case@example.COM ', password: user.password });

    expect(res.status).toBe(200);
  });

  it('stores only a hash of the refresh token, never the token itself', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();

    const { refreshToken } = await loginAs(app, user.email, user.password);

    const snapshot = auth.store.snapshot();
    expect(snapshot.sessions).toHaveLength(1);
    expect(must(snapshot.sessions[0]).refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(snapshot)).not.toContain(refreshToken);
  });
});

describe('POST /api/v1/auth/login — generic failures', () => {
  async function failureOf(
    app: ReturnType<typeof buildTestApp>['app'],
    email: string,
    password: string,
  ) {
    const res = await request(app).post(LOGIN_PATH).set(csrfHeaders).send({ email, password });
    expect(res.status).toBe(401);
    expect(setCookieLines(res)).toEqual([]);
    const { code, message } = apiErrorEnvelopeSchema.parse(res.body).error;
    return { code, message };
  }

  it('returns the same response for unknown, wrong-password, disabled and locked accounts', async () => {
    const { app, auth } = buildTestApp({ authEnv: HIGH_LIMIT });
    const active = await auth.createUser();
    const disabled = await auth.createUser({ status: 'disabled' });
    const toLock = await auth.createUser();

    const unknown = await failureOf(app, 'nobody@example.com', 'whatever-password-1');
    const wrong = await failureOf(app, active.email, 'wrong-password-value');
    const disabledResult = await failureOf(app, disabled.email, disabled.password);
    for (let i = 0; i < 5; i += 1) await failureOf(app, toLock.email, 'wrong-password-value');
    const locked = await failureOf(app, toLock.email, toLock.password);

    expect(unknown).toEqual({ code: 'UNAUTHENTICATED', message: 'Invalid email or password' });
    expect(wrong).toEqual(unknown);
    expect(disabledResult).toEqual(unknown);
    expect(locked).toEqual(unknown);
  });
});

describe('POST /api/v1/auth/login — validation', () => {
  it('rejects malformed bodies with 400 and never reaches the credential check', async () => {
    const { app } = buildTestApp({ authEnv: HIGH_LIMIT });
    const bodies: unknown[] = [
      {},
      { email: 'a@example.com' },
      { password: 'x' },
      { email: 'not-an-email', password: 'x' },
      { email: 'a@example.com', password: '' },
      { email: 'a@example.com', password: 'p'.repeat(1025) },
      { email: ['a@example.com'], password: 'x' },
      { email: { $ne: null }, password: { $ne: null } },
    ];
    for (const payload of bodies) {
      const res = await request(app)
        .post(LOGIN_PATH)
        .set(csrfHeaders)
        .send(payload as object);
      expect(res.status).toBe(400);
      expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('rejects a request that is not JSON', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post(LOGIN_PATH)
      .set(csrfHeaders)
      .set('Content-Type', 'text/plain')
      .send('email=a@example.com&password=x');

    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/auth/login — CSRF protection', () => {
  it('rejects a missing or wrong Origin and a missing or wrong marker header', async () => {
    const { app, auth } = buildTestApp();
    const user = await auth.createUser();
    const credentials = { email: user.email, password: user.password };
    const variants: Array<Record<string, string>> = [
      {},
      { 'X-Requested-With': 'hostelhub-web' },
      { Origin: 'http://localhost:5173' },
      { ...csrfHeaders, Origin: 'https://evil.example' },
      { ...csrfHeaders, 'X-Requested-With': 'XMLHttpRequest' },
      { ...csrfHeaders, 'Sec-Fetch-Site': 'cross-site' },
    ];
    for (const headers of variants) {
      const res = await request(app).post(LOGIN_PATH).set(headers).send(credentials);
      expect(res.status).toBe(403);
      expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('FORBIDDEN');
      expect(setCookieLines(res)).toEqual([]);
    }
  });
});

describe('account lockout', () => {
  async function attempt(
    app: ReturnType<typeof buildTestApp>['app'],
    email: string,
    password: string,
  ): Promise<number> {
    const res = await request(app).post(LOGIN_PATH).set(csrfHeaders).send({ email, password });
    return res.status;
  }

  it('locks after 5 failures and refuses even the correct password until the lock expires', async () => {
    const { app, auth } = buildTestApp({ authEnv: HIGH_LIMIT });
    const user = await auth.createUser();

    for (let i = 0; i < 5; i += 1) {
      expect(await attempt(app, user.email, 'wrong-password-value')).toBe(401);
    }
    expect(must(auth.store.snapshot().users[0]).lockedUntil).not.toBeNull();

    expect(await attempt(app, user.email, user.password)).toBe(401);
    auth.clock.advance(14 * MINUTE_MS);
    expect(await attempt(app, user.email, user.password)).toBe(401);
    auth.clock.advance(2 * MINUTE_MS);
    expect(await attempt(app, user.email, user.password)).toBe(200);
  });

  it('does not lock after 4 failures, and a success resets the counter', async () => {
    const { app, auth } = buildTestApp({ authEnv: HIGH_LIMIT });
    const user = await auth.createUser();

    for (let i = 0; i < 4; i += 1) await attempt(app, user.email, 'wrong-password-value');
    expect(await attempt(app, user.email, user.password)).toBe(200);
    for (let i = 0; i < 4; i += 1) await attempt(app, user.email, 'wrong-password-value');
    expect(await attempt(app, user.email, user.password)).toBe(200);
  });

  it('counts failures only inside the 15-minute window', async () => {
    const { app, auth } = buildTestApp({ authEnv: HIGH_LIMIT });
    const user = await auth.createUser();

    for (let i = 0; i < 4; i += 1) await attempt(app, user.email, 'wrong-password-value');
    auth.clock.advance(16 * MINUTE_MS);
    for (let i = 0; i < 4; i += 1) await attempt(app, user.email, 'wrong-password-value');

    expect(await attempt(app, user.email, user.password)).toBe(200);
  });

  it('does not let one locked account affect another', async () => {
    const { app, auth } = buildTestApp({ authEnv: HIGH_LIMIT });
    const victim = await auth.createUser();
    const other = await auth.createUser();

    for (let i = 0; i < 5; i += 1) await attempt(app, victim.email, 'wrong-password-value');

    expect(await attempt(app, other.email, other.password)).toBe(200);
  });
});

describe('login rate limiting (per IP)', () => {
  it('returns 429 RATE_LIMITED after the configured number of attempts, even for bad credentials', async () => {
    const { app } = buildTestApp({ authEnv: { AUTH_LOGIN_RATE_LIMIT_MAX: '3' } });
    const attempt = () =>
      request(app)
        .post(LOGIN_PATH)
        .set(csrfHeaders)
        .send({ email: 'nobody@example.com', password: 'whatever-password-1' });

    expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(401);
    const limited = await attempt();

    expect(limited.status).toBe(429);
    expect(apiErrorEnvelopeSchema.parse(limited.body).error.code).toBe('RATE_LIMITED');
  });
});

describe('logging', () => {
  it('never logs passwords, tokens or the email, but does record the security events', async () => {
    const { app, auth, logs } = buildTestApp({ captureLogs: true, authEnv: HIGH_LIMIT });
    const user = await auth.createUser();
    const sentinel = 'SENTINEL_WRONG_PASSWORD_VALUE';

    await request(app)
      .post(LOGIN_PATH)
      .set(csrfHeaders)
      .send({ email: user.email, password: sentinel });
    const { accessToken, refreshToken } = await loginAs(app, user.email, user.password);
    await settle();
    const output = logs.text();

    expect(output).toContain('auth.login.failed');
    expect(output).toContain('auth.login.succeeded');
    for (const secret of [sentinel, user.password, accessToken, refreshToken, user.email]) {
      expect(output).not.toContain(secret);
    }
  });
});
