import type { AppLogger } from '../http/logger.js';
import type { AuthConfig } from './config.js';
import { createPasswordHasher } from './password.js';
import type { PasswordHasher } from './password.js';
import { createAuthService } from './service.js';
import type { AuthService } from './service.js';
import type { AuthStore } from './store.js';
import { createTokenService } from './tokens.js';

export interface AuthModule {
  service: AuthService;
  config: AuthConfig;
}

export interface CreateAuthModuleDeps {
  store: AuthStore;
  config: AuthConfig;
  logger: AppLogger;
  /** Defaults to production-strength Argon2id. Tests pass a cheap hasher. */
  hasher?: PasswordHasher;
  clock?: () => Date;
}

export function createAuthModule(deps: CreateAuthModuleDeps): AuthModule {
  const clock = deps.clock ?? ((): Date => new Date());
  const tokens = createTokenService({
    secret: deps.config.accessTokenSecret,
    ttlSeconds: deps.config.accessTokenTtlSeconds,
    clock,
  });
  const service = createAuthService({
    store: deps.store,
    hasher: deps.hasher ?? createPasswordHasher(),
    tokens,
    config: deps.config,
    logger: deps.logger,
    clock,
  });
  return { service, config: deps.config };
}
