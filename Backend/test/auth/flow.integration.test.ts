import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { parseAuthConfig } from '../../src/auth/config.js';
import { createAuthModule } from '../../src/auth/module.js';
import { createMongoAuthStore } from '../../src/auth/mongo-store.js';
import type { MongoAuthStore } from '../../src/auth/mongo-store.js';
import { createPasswordHasher } from '../../src/auth/password.js';
import { createApp } from '../../src/app.js';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createLogger } from '../../src/http/logger.js';
import { bearer, getMe, loginAs, refreshCookieValue, refreshWith } from '../helpers/auth-http.js';
import { must } from '../helpers/must.js';
import { startReplSet } from '../helpers/mongo-replset.js';
import { TEST_ACCESS_SECRET, TEST_ORIGIN, makeEnv } from '../helpers/test-app.js';

describe('authentication end to end on a real replica set', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let store: MongoAuthStore;
  let app: Express;
  const hasher = createPasswordHasher({ memoryKiB: 64, passes: 1, parallelism: 1 });

  async function createUser(): Promise<{ id: string; email: string; password: string }> {
    const email = `flow-${Math.random().toString(36).slice(2)}@example.com`;
    const password = 'correct-horse-battery-staple';
    const user = await store.createUser({
      email,
      passwordHash: await hasher.hash(password),
      role: 'owner',
    });
    return { id: user.id, email, password };
  }

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_auth_flow'));
    await database.connect();
    store = createMongoAuthStore(database.connection);
    await store.initialize();
    const logger = createLogger('silent');
    const auth = createAuthModule({
      store,
      logger,
      hasher,
      config: parseAuthConfig({
        NODE_ENV: 'test',
        AUTH_ACCESS_TOKEN_SECRET: TEST_ACCESS_SECRET,
        AUTH_LOGIN_RATE_LIMIT_MAX: '1000',
      }),
    });
    app = createApp(
      { env: makeEnv({ CORS_ALLOWED_ORIGINS: TEST_ORIGIN }), logger, db: database, auth },
      {},
    );
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  it('logs in, rotates, and detects reuse against MongoDB', async () => {
    const user = await createUser();
    const first = await loginAs(app, user.email, user.password);
    expect((await getMe(app, bearer(first.accessToken))).status).toBe(200);

    const rotated = await refreshWith(app, first.refreshToken);
    expect(rotated.status).toBe(200);
    const second = must(refreshCookieValue(rotated));

    expect((await refreshWith(app, first.refreshToken)).status).toBe(401);
    expect((await refreshWith(app, second)).status).toBe(401);

    const sessions = await database.connection
      .collection('sessions')
      .find({ userId: { $exists: true } })
      .toArray();
    const stored = JSON.stringify(sessions);
    expect(stored).not.toContain(first.refreshToken);
    expect(stored).not.toContain(second);
    for (const session of sessions) {
      expect(String(session['refreshTokenHash'])).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('lets exactly one of 10 parallel refreshes with the same cookie succeed', async () => {
    const user = await createUser();
    const { refreshToken } = await loginAs(app, user.email, user.password);

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => refreshWith(app, refreshToken)),
    );

    const statuses = responses.map((res) => res.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 401)).toHaveLength(9);

    // Reuse detection revoked the family, so even the winner's new token no longer works.
    const winner = must(responses.find((res) => res.status === 200));
    const winnerToken = must(refreshCookieValue(winner));
    expect((await refreshWith(app, winnerToken)).status).toBe(401);
  });

  it('rejects the access token of a logged-in user after their account is disabled', async () => {
    const user = await createUser();
    const { accessToken } = await loginAs(app, user.email, user.password);

    await store.setUserStatus(user.id, 'disabled');

    expect((await getMe(app, bearer(accessToken))).status).toBe(401);
  });
});
