import { z } from 'zod';
import { EnvValidationError } from '../config/env.js';

/**
 * Authentication settings. They live in their own schema so the base environment schema
 * (and its tests) stay unchanged; server.ts parses both.
 */
const authEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    /** Required, at least 32 characters. Never logged or echoed in error messages. */
    AUTH_ACCESS_TOKEN_SECRET: z.string().min(32),
    AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    AUTH_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    AUTH_SESSION_MAX_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    AUTH_LOCKOUT_MAX_FAILURES: z.coerce.number().int().min(1).max(100).default(5),
    AUTH_LOCKOUT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    AUTH_LOCKOUT_DURATION_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    AUTH_LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    AUTH_LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
  })
  .refine((env) => env.AUTH_SESSION_MAX_DAYS >= env.AUTH_REFRESH_TOKEN_TTL_DAYS, {
    path: ['AUTH_SESSION_MAX_DAYS'],
    message: 'must be at least AUTH_REFRESH_TOKEN_TTL_DAYS',
  });

export interface AuthConfig {
  accessTokenSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  sessionMaxDays: number;
  lockout: { maxFailures: number; windowMinutes: number; durationMinutes: number };
  loginRateLimit: { limit: number; windowMs: number };
  /** The refresh cookie gets the Secure flag in production. */
  cookieSecure: boolean;
}

/** Throws EnvValidationError listing variable NAMES only, never values. */
export function parseAuthConfig(source: Record<string, string | undefined>): AuthConfig {
  const result = authEnvSchema.safeParse(source);
  if (!result.success) {
    const fields: string[] = [
      ...new Set<string>(
        result.error.issues.map((issue) => issue.path.map(String).join('.') || '(root)'),
      ),
    ];
    throw new EnvValidationError(fields);
  }
  const env = result.data;
  return {
    accessTokenSecret: env.AUTH_ACCESS_TOKEN_SECRET,
    accessTokenTtlSeconds: env.AUTH_ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: env.AUTH_REFRESH_TOKEN_TTL_DAYS,
    sessionMaxDays: env.AUTH_SESSION_MAX_DAYS,
    lockout: {
      maxFailures: env.AUTH_LOCKOUT_MAX_FAILURES,
      windowMinutes: env.AUTH_LOCKOUT_WINDOW_MINUTES,
      durationMinutes: env.AUTH_LOCKOUT_DURATION_MINUTES,
    },
    loginRateLimit: {
      limit: env.AUTH_LOGIN_RATE_LIMIT_MAX,
      windowMs: env.AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
    },
    cookieSecure: env.NODE_ENV === 'production',
  };
}
