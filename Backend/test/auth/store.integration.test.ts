import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMongoAuthStore } from '../../src/auth/mongo-store.js';
import type { MongoAuthStore } from '../../src/auth/mongo-store.js';
import { createPasswordHasher } from '../../src/auth/password.js';
import { createInitialSuperAdmin } from '../../src/cli/bootstrap.js';
import { createDatabase } from '../../src/db/connection.js';
import { runInTransaction } from '../../src/db/transaction.js';
import type { Database } from '../../src/db/connection.js';
import { must } from '../helpers/must.js';
import { startReplSet } from '../helpers/mongo-replset.js';
import { defineAuthStoreContract } from './store-contract.js';

describe('Mongo auth store (real replica set)', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let store: MongoAuthStore;

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_auth_store'));
    await database.connect();
    store = createMongoAuthStore(database.connection);
    await store.initialize();
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  // The same rules as the in-memory store, now against a real MongoDB with real transactions.
  defineAuthStoreContract('mongo auth store', () => store);

  it('creates the unique indexes and the session TTL index', async () => {
    const users = await database.connection.collection('users').indexes();
    const sessions = await database.connection.collection('sessions').indexes();

    expect(users.some((index) => index.key['email'] === 1 && index.unique === true)).toBe(true);
    expect(
      sessions.some((index) => index.key['refreshTokenHash'] === 1 && index.unique === true),
    ).toBe(true);
    expect(
      sessions.some((index) => index.key['expiresAt'] === 1 && index.expireAfterSeconds === 0),
    ).toBe(true);
  });

  it('rolls back user creation when the caller transaction fails', async () => {
    const email = 'transaction-rollback-owner@example.com';

    await expect(
      runInTransaction(database.connection, async (session) => {
        await store.createUserInSession(
          {
            email,
            passwordHash: 'test-only-hash',
            role: 'owner',
          },
          session,
        );

        throw new Error('force transaction rollback');
      }),
    ).rejects.toThrow('force transaction rollback');

    expect(await store.findUserByEmail(email)).toBeNull();
  });

  it('creates the first Super Admin once, and never stores the plain password', async () => {
    const hasher = createPasswordHasher({ memoryKiB: 64, passes: 1, parallelism: 1 });
    const credentials = {
      email: 'bootstrap-admin@example.com',
      password: 'a-strong-passphrase-123',
    };

    const first = await createInitialSuperAdmin({ store, hasher }, credentials);
    const second = await createInitialSuperAdmin({ store, hasher }, credentials);

    expect(first.status).toBe('created');
    expect(second.status).toBe('already_exists');
    const stored = must(await store.findUserByEmail(credentials.email));
    expect(stored.role).toBe('super_admin');
    expect(await hasher.verify(credentials.password, stored.passwordHash)).toBe(true);
    const raw = JSON.stringify(await database.connection.collection('users').find({}).toArray());
    expect(raw).not.toContain(credentials.password);
  });
});
