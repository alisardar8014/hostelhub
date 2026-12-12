import { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/connection.js';
import type { Database } from '../src/db/connection.js';
import { runInTransaction } from '../src/db/transaction.js';
import { startReplSet } from './helpers/mongo-replset.js';

interface LedgerEntry {
  label: string;
  amount: number;
}

describe('MongoDB replica set integration (real mongod, real transactions)', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Ledger: Model<LedgerEntry>;

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_integration'));
    await database.connect();
    Ledger = database.connection.model<LedgerEntry>(
      'LedgerEntry',
      new Schema<LedgerEntry>({ label: { type: String, required: true }, amount: Number }),
    );
    // Create the collection up front so transactions never race with implicit creation.
    await Ledger.createCollection();
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  it('reports a healthy database through ping()', async () => {
    expect(await database.ping()).toBe(true);
  });

  it('commits all writes made inside a transaction', async () => {
    await runInTransaction(database.connection, async (session) => {
      await Ledger.create(
        [
          { label: 'commit-a', amount: 1 },
          { label: 'commit-b', amount: 2 },
        ],
        { session, ordered: true },
      );
    });

    expect(await Ledger.countDocuments({ label: /^commit-/ })).toBe(2);
  });

  it('rolls back every write when the transaction callback throws', async () => {
    await expect(
      runInTransaction(database.connection, async (session) => {
        await Ledger.create([{ label: 'rollback-a', amount: 1 }], { session });
        await Ledger.create([{ label: 'rollback-b', amount: 2 }], { session });
        throw new Error('abort the transaction');
      }),
    ).rejects.toThrow('abort the transaction');

    expect(await Ledger.countDocuments({ label: /^rollback-/ })).toBe(0);
  });
});
