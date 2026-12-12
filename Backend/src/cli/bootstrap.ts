import { z } from 'zod';
import { EnvValidationError } from '../config/env.js';
import { validateNewPassword } from '../auth/password.js';
import type { PasswordHasher } from '../auth/password.js';
import { DuplicateEmailError } from '../auth/store.js';
import type { AuthStore } from '../auth/store.js';

const bootstrapEnvSchema = z.object({
  BOOTSTRAP_ADMIN_EMAIL: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(1).max(1024),
});

export interface BootstrapCredentials {
  email: string;
  password: string;
}

/** Throws EnvValidationError listing variable NAMES only. There are no default credentials. */
export function parseBootstrapEnv(
  source: Record<string, string | undefined>,
): BootstrapCredentials {
  const result = bootstrapEnvSchema.safeParse(source);
  if (!result.success) {
    const fields: string[] = [
      ...new Set<string>(
        result.error.issues.map((issue) => issue.path.map(String).join('.') || '(root)'),
      ),
    ];
    throw new EnvValidationError(fields);
  }
  return {
    email: result.data.BOOTSTRAP_ADMIN_EMAIL,
    password: result.data.BOOTSTRAP_ADMIN_PASSWORD,
  };
}

/** The message describes the policy only; it never contains the password. */
export class WeakPasswordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WeakPasswordError';
  }
}

export type BootstrapResult =
  { status: 'created'; email: string } | { status: 'already_exists' } | { status: 'email_in_use' };

export interface BootstrapDeps {
  store: AuthStore;
  hasher: PasswordHasher;
}

/** Creates the first Super Admin. Does nothing if a Super Admin already exists. */
export async function createInitialSuperAdmin(
  deps: BootstrapDeps,
  credentials: BootstrapCredentials,
): Promise<BootstrapResult> {
  const problem = validateNewPassword(credentials.password, credentials.email);
  if (problem !== null) throw new WeakPasswordError(problem);

  if ((await deps.store.countUsersByRole('super_admin')) > 0) {
    return { status: 'already_exists' };
  }
  const passwordHash = await deps.hasher.hash(credentials.password);
  try {
    await deps.store.createUser({
      email: credentials.email,
      passwordHash,
      role: 'super_admin',
    });
  } catch (error) {
    if (error instanceof DuplicateEmailError) return { status: 'email_in_use' };
    throw error;
  }
  return { status: 'created', email: credentials.email };
}
