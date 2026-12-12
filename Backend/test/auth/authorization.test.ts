import { Router } from 'express';
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { USER_ROLES, apiErrorEnvelopeSchema, meResponseSchema } from '@hostelhub/contracts';
import type { UserRole } from '@hostelhub/contracts';
import { ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER } from '../../src/auth/tokens.js';
import { sendOk } from '../../src/http/respond.js';
import { createProtectedRegistrar, createPublicRegistrar } from '../../src/routes/registry.js';
import type { RouteRecord } from '../../src/routes/registry.js';
import {
  MINUTE_MS,
  bearer,
  claimsOf,
  familyIdOf,
  getMe,
  loginAs,
  logoutWith,
} from '../helpers/auth-http.js';
import { must } from '../helpers/must.js';
import { TEST_ACCESS_SECRET, buildTestApp } from '../helpers/test-app.js';
import request from 'supertest';

function buildAuthorizationApp() {
  const calls = { adminOnly: 0 };
  const routeRecords: RouteRecord[] = [];
  const built = buildTestApp({
    routeRecords,
    extendProtected: (api) => {
      api.get('/__test/admin-only', ['super_admin'], (_req, res) => {
        calls.adminOnly += 1;
        sendOk(res, { ok: true });
      });
      api.get('/__test/owner-or-staff', ['owner', 'staff'], (_req, res) => {
        sendOk(res, { ok: true });
      });
    },
  });
  return { ...built, calls, routeRecords };
}

const key = new TextEncoder().encode(TEST_ACCESS_SECRET);

describe('unauthenticated access is denied by default', () => {
  it('returns 401 with a Bearer challenge when no token is sent', async () => {
    const { app } = buildAuthorizationApp();

    const res = await getMe(app);

    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects malformed Authorization headers', async () => {
    const { app } = buildAuthorizationApp();
    const headers = [
      '',
      'Bearer',
      'Bearer ',
      'Bearer  two-spaces',
      'bearer lowercase.scheme.token',
      'Basic dXNlcjpwYXNz',
      'Bearer not-a-jwt',
      'Bearer a.b.c',
      `Bearer ${'x'.repeat(5000)}`,
    ];
    for (const header of headers) {
      expect((await getMe(app, header)).status).toBe(401);
    }
  });

  it('never runs a protected handler for an unauthenticated caller', async () => {
    const { app, calls } = buildAuthorizationApp();

    expect((await request(app).get('/api/v1/__test/admin-only')).status).toBe(401);

    expect(calls.adminOnly).toBe(0);
  });

  it('keeps health public and unknown routes at 404', async () => {
    const { app } = buildAuthorizationApp();

    expect((await request(app).get('/api/v1/health')).status).toBe(200);
    expect((await request(app).get('/api/v1/does-not-exist')).status).toBe(404);
  });

  it('mounts no auth routes at all when the app is built without an auth module', async () => {
    const { app } = buildTestApp({ auth: false });

    expect((await request(app).get('/api/v1/me')).status).toBe(404);
    expect((await request(app).post('/api/v1/auth/login').send({})).status).toBe(404);
  });
});

describe('access token validation at the HTTP layer', () => {
  it('accepts a valid token and returns only id, email and role', async () => {
    const { app, auth } = buildAuthorizationApp();
    const user = await auth.createUser({ role: 'staff' });
    const { accessToken } = await loginAs(app, user.email, user.password);

    const res = await getMe(app, bearer(accessToken));

    expect(res.status).toBe(200);
    expect(meResponseSchema.parse(res.body).data).toEqual({
      id: user.id,
      email: user.email,
      role: 'staff',
    });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion|failedLogin/);
  });

  it('rejects a tampered token, a foreign-secret token and an expired token', async () => {
    const { app, auth } = buildAuthorizationApp();
    const user = await auth.createUser();
    const { accessToken } = await loginAs(app, user.email, user.password);
    const [header, _body, signature] = accessToken.split('.') as [string, string, string];
    const forgedBody = Buffer.from(
      JSON.stringify({ ...claimsOf(accessToken), role: 'super_admin' }),
    ).toString('base64url');

    expect((await getMe(app, bearer(`${header}.${forgedBody}.${signature}`))).status).toBe(401);

    const foreign = await new SignJWT({ role: 'owner', sid: 'x', tv: 0 })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuer(ACCESS_TOKEN_ISSUER)
      .setAudience(ACCESS_TOKEN_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode('a-different-secret-that-is-at-least-32-chars'));
    expect((await getMe(app, bearer(foreign))).status).toBe(401);

    auth.clock.advance(16 * MINUTE_MS);
    expect((await getMe(app, bearer(accessToken))).status).toBe(401);
  });

  it('rejects tokens with the wrong algorithm, issuer or audience', async () => {
    const { app, auth } = buildAuthorizationApp();
    const user = await auth.createUser();
    const { accessToken } = await loginAs(app, user.email, user.password);
    const sid = familyIdOf(accessToken);
    const base = (alg: 'HS256' | 'HS512', iss: string, aud: string) =>
      new SignJWT({ role: 'owner', sid, tv: 0 })
        .setProtectedHeader({ alg })
        .setSubject(user.id)
        .setIssuer(iss)
        .setAudience(aud)
        .setIssuedAt(Math.floor(auth.clock.now().getTime() / 1000))
        .setExpirationTime(Math.floor(auth.clock.now().getTime() / 1000) + 900);

    const wrongIssuer = await base('HS256', 'someone-else', ACCESS_TOKEN_AUDIENCE).sign(key);
    const wrongAudience = await base('HS256', ACCESS_TOKEN_ISSUER, 'someone-else').sign(key);
    const wrongAlg = await base('HS512', ACCESS_TOKEN_ISSUER, ACCESS_TOKEN_AUDIENCE).sign(
      new TextEncoder().encode('x'.repeat(64)),
    );
    const good = await base('HS256', ACCESS_TOKEN_ISSUER, ACCESS_TOKEN_AUDIENCE).sign(key);

    expect((await getMe(app, bearer(wrongIssuer))).status).toBe(401);
    expect((await getMe(app, bearer(wrongAudience))).status).toBe(401);
    expect((await getMe(app, bearer(wrongAlg))).status).toBe(401);
    expect((await getMe(app, bearer(good))).status).toBe(200);
  });

  it('rejects a handcrafted unsigned token (alg "none")', async () => {
    const { app, auth } = buildAuthorizationApp();
    const user = await auth.createUser();
    const { accessToken } = await loginAs(app, user.email, user.password);
    const encode = (value: unknown): string =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claimsOf(accessToken))}.`;

    expect((await getMe(app, bearer(unsigned))).status).toBe(401);
  });

  it('rejects tokens for users or sessions that no longer exist or were revoked', async () => {
    const { app, auth } = buildAuthorizationApp();
    const user = await auth.createUser();
    const { accessToken } = await loginAs(app, user.email, user.password);
    const sid = familyIdOf(accessToken);
    const forge = async (overrides: Partial<{ userId: string; family: string; tv: number }>) =>
      (
        await auth.tokens.signAccessToken({
          userId: overrides.userId ?? user.id,
          role: 'owner',
          sessionFamilyId: overrides.family ?? sid,
          tokenVersion: overrides.tv ?? 0,
        })
      ).token;

    expect((await getMe(app, bearer(await forge({})))).status).toBe(200);
    expect((await getMe(app, bearer(await forge({ userId: '0'.repeat(24) })))).status).toBe(401);
    expect((await getMe(app, bearer(await forge({ family: 'never-created' })))).status).toBe(401);
    expect((await getMe(app, bearer(await forge({ tv: 5 })))).status).toBe(401);
  });

  it('stops honouring a token as soon as the user is disabled or their tokens are invalidated', async () => {
    const { app, auth } = buildAuthorizationApp();
    const disabled = await auth.createUser();
    const rotated = await auth.createUser();
    const disabledLogin = await loginAs(app, disabled.email, disabled.password);
    const rotatedLogin = await loginAs(app, rotated.email, rotated.password);

    await auth.store.setUserStatus(disabled.id, 'disabled');
    await auth.store.incrementTokenVersion(rotated.id);

    expect((await getMe(app, bearer(disabledLogin.accessToken))).status).toBe(401);
    expect((await getMe(app, bearer(rotatedLogin.accessToken))).status).toBe(401);
  });

  it('stops honouring the access token after logout', async () => {
    const { app, auth } = buildAuthorizationApp();
    const user = await auth.createUser();
    const { accessToken, refreshToken } = await loginAs(app, user.email, user.password);

    await logoutWith(app, refreshToken);

    expect((await getMe(app, bearer(accessToken))).status).toBe(401);
  });

  it('takes the role from the database, never from the token claims', async () => {
    const { app, auth } = buildAuthorizationApp();
    const staff = await auth.createUser({ role: 'staff' });
    const { accessToken } = await loginAs(app, staff.email, staff.password);
    const sid = familyIdOf(accessToken);
    const { token } = await auth.tokens.signAccessToken({
      userId: staff.id,
      role: 'super_admin',
      sessionFamilyId: sid,
      tokenVersion: 0,
    });

    const me = await getMe(app, bearer(token));
    const admin = await request(app)
      .get('/api/v1/__test/admin-only')
      .set('Authorization', bearer(token));

    expect(me.status).toBe(200);
    expect(meResponseSchema.parse(me.body).data.role).toBe('staff');
    expect(admin.status).toBe(403);
  });
});

describe('role-based authorization', () => {
  it('allows each role only on the routes that list it', async () => {
    const { app, auth, calls } = buildAuthorizationApp();
    const allowedFor: Record<string, UserRole[]> = {
      '/api/v1/me': [...USER_ROLES],
      '/api/v1/__test/admin-only': ['super_admin'],
      '/api/v1/__test/owner-or-staff': ['owner', 'staff'],
    };

    for (const role of USER_ROLES) {
      const user = await auth.createUser({ role });
      const { accessToken } = await loginAs(app, user.email, user.password);
      for (const [path, roles] of Object.entries(allowedFor)) {
        const res = await request(app).get(path).set('Authorization', bearer(accessToken));
        expect(res.status, `${role} on ${path}`).toBe(roles.includes(role) ? 200 : 403);
        if (res.status === 403) {
          expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('FORBIDDEN');
        }
      }
    }
    expect(calls.adminOnly).toBe(1);
  });
});

describe('route registry (deny by default)', () => {
  const handler = (): void => undefined;
  const passthrough = (): void => undefined;

  it('refuses to register a protected route without roles, with unknown roles, or without a handler', () => {
    const records: RouteRecord[] = [];
    const api = createProtectedRegistrar(Router(), passthrough, records);

    expect(() => {
      api.get('/x', [], handler);
    }).toThrow(/at least one role/);
    expect(() => {
      api.get('/x', ['hacker'] as unknown as UserRole[], handler);
    }).toThrow(/unknown role/);
    expect(() => {
      api.get('/x', ['owner']);
    }).toThrow(/no handler/);
    expect(records).toEqual([]);
  });

  it('refuses to register a public route without a handler', () => {
    const api = createPublicRegistrar(Router(), []);

    expect(() => {
      api.get('/x');
    }).toThrow(/no handler/);
  });

  it('records every route of the real app, and every non-public route declares roles', () => {
    const { routeRecords } = buildAuthorizationApp();
    const label = (record: RouteRecord): string => `${record.method.toUpperCase()} ${record.path}`;

    const publicRoutes = routeRecords.filter((r) => r.access === 'public').map(label);
    expect(publicRoutes).toEqual(
      expect.arrayContaining([
        'GET /health',
        'GET /ready',
        'POST /auth/login',
        'POST /auth/refresh',
        'POST /auth/logout',
      ]),
    );
    const me = must(routeRecords.find((r) => r.path === '/me'));
    expect(me.access).toEqual({ roles: [...USER_ROLES] });
    for (const record of routeRecords) {
      if (record.access !== 'public') expect(record.access.roles.length).toBeGreaterThan(0);
    }
  });
});
