import { Writable } from 'node:stream';
import type { Express, Router } from 'express';
import type { PermissionKey, UserRole } from '@hostelhub/contracts';
import { parseAuthConfig } from '../../src/auth/config.js';
import type { AuthConfig } from '../../src/auth/config.js';
import { createAuthModule } from '../../src/auth/module.js';
import type { AuthModule } from '../../src/auth/module.js';
import { createPasswordHasher } from '../../src/auth/password.js';
import type { PasswordHasher } from '../../src/auth/password.js';
import { createTokenService } from '../../src/auth/tokens.js';
import type { TokenService } from '../../src/auth/tokens.js';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import type { Env } from '../../src/config/env.js';
import { createLogger } from '../../src/http/logger.js';
import type { ProtectedRouteRegistrar, RouteRecord } from '../../src/routes/registry.js';
import { createMemoryAuthStore } from './memory-auth-store.js';
import type { MemoryAuthStore } from './memory-auth-store.js';

export interface LogCapture {
  stream: Writable;
  text(): string;
}

/** Collects everything the logger writes so tests can assert on it. */
export function createLogCapture(): LogCapture {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  return { stream, text: () => chunks.join('') };
}

export function makeEnv(overrides: Record<string, string> = {}): Env {
  return parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/hostelhub_unit_test',
    HOSTEL_PII_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    LOG_LEVEL: 'silent',
    ...overrides,
  });
}

/** The browser origin that is allowed by CORS and by the CSRF guard in tests. */
export const TEST_ORIGIN = 'http://localhost:5173';
/** Test-only secret (at least 32 characters). Never use a value like this outside tests. */
export const TEST_ACCESS_SECRET = 'test-only-access-token-secret-0123456789abcdef';

export interface TestClock {
  now(): Date;
  advance(ms: number): void;
}

export function createTestClock(start: Date = new Date('2026-01-01T00:00:00.000Z')): TestClock {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    advance: (ms: number) => {
      current += ms;
    },
  };
}

export interface TestUserInput {
  email?: string;
  password?: string;
  role?: UserRole;
  status?: 'active' | 'disabled';
  phone?: string | null;
  tenantId?: string | null;
  branchId?: string | null;
  branchIds?: string[];
  permissions?: PermissionKey[];
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
}

/** Everything a test needs to control authentication. */
export interface AuthTestKit {
  module: AuthModule;
  store: MemoryAuthStore;
  config: AuthConfig;
  clock: TestClock;
  hasher: PasswordHasher;
  /** A token service with the same secret and clock as the app, for forging test tokens. */
  tokens: TokenService;
  createUser(input?: TestUserInput): Promise<TestUser>;
}

export interface TestAppOptions {
  env?: Record<string, string>;
  /** Overrides for the AUTH_* settings, for example { AUTH_LOGIN_RATE_LIMIT_MAX: '3' }. */
  authEnv?: Record<string, string>;
  ping?: () => Promise<boolean>;
  /** Mounts extra PUBLIC routes (existing hook). */
  extend?: (router: Router) => void;
  /** Registers extra PROTECTED routes (roles mandatory). */
  extendProtected?: (api: ProtectedRouteRegistrar) => void;
  routeRecords?: RouteRecord[];
  captureLogs?: boolean;
  /** Set to false to build the app without any authentication routes. Default: true. */
  auth?: boolean;
}

export function buildTestApp(options: TestAppOptions = {}): {
  app: Express;
  logs: LogCapture;
  auth: AuthTestKit;
} {
  const logs = createLogCapture();
  const env = makeEnv({
    CORS_ALLOWED_ORIGINS: TEST_ORIGIN,
    ...(options.captureLogs === true ? { LOG_LEVEL: 'info' } : {}),
    ...options.env,
  });
  const logger = createLogger(env.LOG_LEVEL, logs.stream);

  const config = parseAuthConfig({
    NODE_ENV: 'test',
    AUTH_ACCESS_TOKEN_SECRET: TEST_ACCESS_SECRET,
    ...options.authEnv,
  });
  const clock = createTestClock();
  const store = createMemoryAuthStore();
  // Cheap Argon2id settings keep the tests fast; production uses the defaults.
  const hasher = createPasswordHasher({ memoryKiB: 64, passes: 1, parallelism: 1 });
  const now = (): Date => clock.now();
  const authModule = createAuthModule({ store, config, logger, hasher, clock: now });
  const tokens = createTokenService({
    secret: config.accessTokenSecret,
    ttlSeconds: config.accessTokenTtlSeconds,
    clock: now,
  });

  let userCounter = 0;
  const kit: AuthTestKit = {
    module: authModule,
    store,
    config,
    clock,
    hasher,
    tokens,
    async createUser(input: TestUserInput = {}) {
      userCounter += 1;
      const password = input.password ?? `correct-horse-battery-${userCounter}`;
      const created = await store.createUser({
        email: input.email ?? `user${userCounter}@example.com`,
        passwordHash: await hasher.hash(password),
        role: input.role ?? 'owner',
        ...(input.phone === undefined ? {} : { phone: input.phone }),
        ...(input.tenantId === undefined ? {} : { tenantId: input.tenantId }),
        ...(input.branchId === undefined ? {} : { branchId: input.branchId }),
        ...(input.branchIds === undefined ? {} : { branchIds: input.branchIds }),
        ...(input.permissions === undefined ? {} : { permissions: input.permissions }),
      });
      if (input.status === 'disabled') await store.setUserStatus(created.id, 'disabled');
      return { id: created.id, email: created.email, password };
    },
  };

  const app = createApp(
    {
      env,
      logger,
      db: { ping: options.ping ?? (() => Promise.resolve(true)) },
      auth: options.auth === false ? undefined : authModule,
    },
    {
      ...(options.extend === undefined ? {} : { extendV1Router: options.extend }),
      ...(options.extendProtected === undefined
        ? {}
        : { extendProtectedRoutes: options.extendProtected }),
      ...(options.routeRecords === undefined ? {} : { routeRecords: options.routeRecords }),
    },
  );
  return { app, logs, auth: kit };
}

/** Lets pending 'finish' events and log writes settle. */
export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 25));
