import mongoose from 'mongoose';
import type { Connection } from 'mongoose';

/** The only database capability the HTTP layer needs. Easy to fake in unit tests. */
export interface DatabaseHealth {
  ping(): Promise<boolean>;
}

export interface Database extends DatabaseHealth {
  readonly connection: Connection;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
}

export interface DatabaseOptions {
  serverSelectionTimeoutMS?: number;
}

/** Mongoose `readyState` value meaning "connected" (`ConnectionStates.connected`). */
const CONNECTED_STATE = 1;

/**
 * Creates an isolated (non-global) Mongoose connection. Nothing connects until connect() is
 * called, and the URI is never logged.
 */
export function createDatabase(uri: string, options: DatabaseOptions = {}): Database {
  const connection = mongoose.createConnection();
  return {
    connection,
    async connect() {
      await connection.openUri(uri, {
        serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 5000,
      });
    },
    async disconnect() {
      await connection.close();
    },
    async ping() {
      // `readyState` is a numeric enum; compare it as a plain number against the number constant.
      const readyState: number = connection.readyState;
      if (readyState !== CONNECTED_STATE) return false;
      const db = connection.db;
      if (db === undefined) return false;
      try {
        await db.command({ ping: 1 });
        return true;
      } catch {
        return false;
      }
    },
  };
}
