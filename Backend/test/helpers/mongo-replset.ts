import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

/**
 * MongoDB server version of the test binary. 8.2.6 is the default binary of
 * mongodb-memory-server 11.1.0 according to its release notes (checked from a search result,
 * NOT yet confirmed by running it). Override with MONGOMS_VERSION, for example to match the
 * MongoDB major you will run in production.
 */
export const MONGO_TEST_BINARY_VERSION = process.env['MONGOMS_VERSION'] ?? '8.2.6';

/** Starts a single-node replica set, which is the minimum needed for transactions. */
export function startReplSet(): Promise<MongoMemoryReplSet> {
  return MongoMemoryReplSet.create({
    binary: { version: MONGO_TEST_BINARY_VERSION },
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
}
