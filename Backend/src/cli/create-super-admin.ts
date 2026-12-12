import { createPasswordHasher } from '../auth/password.js';
import { createMongoAuthStore } from '../auth/mongo-store.js';
import { EnvValidationError, parseEnv } from '../config/env.js';
import type { Env } from '../config/env.js';
import { createDatabase } from '../db/connection.js';
import { createInitialSuperAdmin, parseBootstrapEnv, WeakPasswordError } from './bootstrap.js';
import type { BootstrapCredentials } from './bootstrap.js';

/**
 * Creates the initial Super Admin from environment variables (never hard-coded):
 *   BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD, MONGODB_URI
 * It never prints the password. After it succeeds, remove BOOTSTRAP_ADMIN_PASSWORD from your .env.
 */
function readConfiguration(): { env: Env; credentials: BootstrapCredentials } | null {
  try {
    return { env: parseEnv(process.env), credentials: parseBootstrapEnv(process.env) };
  } catch (error) {
    if (error instanceof EnvValidationError) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
      return null;
    }
    throw error;
  }
}

async function main(): Promise<void> {
  const configuration = readConfiguration();
  if (configuration === null) return;

  const database = createDatabase(configuration.env.MONGODB_URI);
  await database.connect();
  try {
    const store = createMongoAuthStore(database.connection);
    await store.initialize();
    const result = await createInitialSuperAdmin(
      { store, hasher: createPasswordHasher() },
      configuration.credentials,
    );
    if (result.status === 'created') {
      process.stdout.write(`Super Admin created for ${result.email}.\n`);
      process.stdout.write('Remove BOOTSTRAP_ADMIN_PASSWORD from your .env file now.\n');
    } else if (result.status === 'already_exists') {
      process.stdout.write('A Super Admin already exists. Nothing was changed.\n');
    } else {
      process.stderr.write('That email address is already used by another account.\n');
      process.exitCode = 1;
    }
  } catch (error) {
    if (error instanceof WeakPasswordError) {
      process.stderr.write(`Password rejected: ${error.message}\n`);
      process.exitCode = 1;
    } else {
      throw error;
    }
  } finally {
    await database.disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Bootstrap failed: ${error instanceof Error ? error.name : 'unknown'}\n`);
  process.exitCode = 1;
});
