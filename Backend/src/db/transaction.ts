import type { ClientSession, Connection } from 'mongoose';

/**
 * Runs `work` inside a MongoDB transaction (retried on transient errors) and returns its
 * result. If `work` throws, every write made with the session is rolled back.
 * Transactions require a replica set (or sharded cluster), including in tests.
 */
export function runInTransaction<T>(
  connection: Connection,
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  return connection.transaction(work);
}
