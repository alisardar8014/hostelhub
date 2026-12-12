import { z } from 'zod';

const parseCsv = (value: string): string[] =>
  value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Required. Never logged or echoed in error messages. */
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\/.+/),
  HOSTEL_PII_ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/),
  /** Comma-separated list of allowed browser origins. Empty = no cross-origin browser access. */
  CORS_ALLOWED_ORIGINS: z.string().default('').transform(parseCsv),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  JSON_BODY_LIMIT: z
    .string()
    .regex(/^\d+(b|kb|mb)$/i)
    .default('100kb'),
  RESEND_API_KEY: z.string().default(''),
  RESEND_FROM_EMAIL: z.string().email().default('onboarding@resend.dev'),
  APP_BASE_URL: z.string().url().default('http://localhost:5173'),
});

export type Env = z.infer<typeof envSchema>;

/** Thrown when the environment is invalid. Lists variable NAMES only, never values. */
export class EnvValidationError extends Error {
  readonly fields: string[];

  constructor(fields: string[]) {
    super(`Invalid environment configuration: ${fields.join(', ')}`);
    this.name = 'EnvValidationError';
    this.fields = fields;
  }
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields: string[] = [
      ...new Set<string>(
        result.error.issues.map((issue) => issue.path.map(String).join('.') || '(root)'),
      ),
    ];
    throw new EnvValidationError(fields);
  }
  return result.data;
}
