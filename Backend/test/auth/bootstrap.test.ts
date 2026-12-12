import { describe, expect, it } from 'vitest';
import { EnvValidationError } from '../../src/config/env.js';
import { createPasswordHasher } from '../../src/auth/password.js';
import {
  WeakPasswordError,
  createInitialSuperAdmin,
  parseBootstrapEnv,
} from '../../src/cli/bootstrap.js';
import { createMemoryAuthStore } from '../helpers/memory-auth-store.js';
import { must } from '../helpers/must.js';

const hasher = createPasswordHasher({ memoryKiB: 64, passes: 1, parallelism: 1 });
const credentials = { email: 'admin@example.com', password: 'a-strong-passphrase-123' };

function deps() {
  return { store: createMemoryAuthStore(), hasher };
}

describe('parseBootstrapEnv', () => {
  it('reads and normalizes the credentials from the environment', () => {
    expect(
      parseBootstrapEnv({
        BOOTSTRAP_ADMIN_EMAIL: '  Admin@Example.COM ',
        BOOTSTRAP_ADMIN_PASSWORD: 'a-strong-passphrase-123',
      }),
    ).toEqual({ email: 'admin@example.com', password: 'a-strong-passphrase-123' });
  });

  it('has no defaults: missing variables are reported by name only', () => {
    try {
      parseBootstrapEnv({});
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).fields.sort()).toEqual([
        'BOOTSTRAP_ADMIN_EMAIL',
        'BOOTSTRAP_ADMIN_PASSWORD',
      ]);
    }
  });

  it('never echoes values in the error message', () => {
    try {
      parseBootstrapEnv({
        BOOTSTRAP_ADMIN_EMAIL: 'SENTINEL_NOT_AN_EMAIL',
        BOOTSTRAP_ADMIN_PASSWORD: 'x',
      });
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as Error).message).not.toContain('SENTINEL_NOT_AN_EMAIL');
    }
  });
});

describe('createInitialSuperAdmin', () => {
  it('creates a super_admin whose password is stored only as an Argon2id hash', async () => {
    const d = deps();

    const result = await createInitialSuperAdmin(d, credentials);

    expect(result).toEqual({ status: 'created', email: 'admin@example.com' });
    const user = must(await d.store.findUserByEmail('admin@example.com'));
    expect(user.role).toBe('super_admin');
    expect(user.status).toBe('active');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(d.store.snapshot())).not.toContain(credentials.password);
    expect(await hasher.verify(credentials.password, user.passwordHash)).toBe(true);
  });

  it('is idempotent: a second run changes nothing', async () => {
    const d = deps();
    await createInitialSuperAdmin(d, credentials);

    const second = await createInitialSuperAdmin(d, {
      email: 'someone.else@example.com',
      password: 'another-strong-passphrase-1',
    });

    expect(second).toEqual({ status: 'already_exists' });
    expect(d.store.snapshot().users).toHaveLength(1);
  });

  it('rejects a weak password without echoing it', async () => {
    const d = deps();
    const weak = 'short';

    const failure = await createInitialSuperAdmin(d, { ...credentials, password: weak }).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(WeakPasswordError);
    expect((failure as Error).message).not.toContain(weak);
    expect(d.store.snapshot().users).toHaveLength(0);
  });

  it('rejects a password equal to the email address', async () => {
    const failure = await createInitialSuperAdmin(deps(), {
      email: 'administrator@example.com',
      password: 'administrator@example.com',
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(WeakPasswordError);
  });

  it('refuses to reuse the email of an existing non-admin account', async () => {
    const d = deps();
    await d.store.createUser({
      email: 'admin@example.com',
      passwordHash: 'hash',
      role: 'owner',
    });

    expect(await createInitialSuperAdmin(d, credentials)).toEqual({ status: 'email_in_use' });
    expect(await d.store.countUsersByRole('super_admin')).toBe(0);
  });
});
