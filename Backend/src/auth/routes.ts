import type { RequestHandler } from 'express';
import { loginRequestSchema } from '@hostelhub/contracts';
import type { AuthTokensData, AuthUser, LoginRequest } from '@hostelhub/contracts';
import { AppError } from '../http/errors.js';
import { sendOk } from '../http/respond.js';
import { createRateLimiter } from '../http/security.js';
import { getValidated, validate } from '../http/validate.js';
import { ALL_ROLES } from '../routes/registry.js';
import type { ProtectedRouteRegistrar, PublicRouteRegistrar } from '../routes/registry.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './cookies.js';
import { createCsrfGuard } from './csrf.js';
import { getPrincipal } from './middleware.js';
import type { AuthModule } from './module.js';
import type { IssuedSession } from './service.js';

/** Responses that carry tokens must never be cached. */
const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
};

export function toTokensData(issued: IssuedSession): AuthTokensData {
  return {
    accessToken: issued.accessToken,
    tokenType: 'Bearer',
    expiresInSeconds: issued.expiresInSeconds,
    user: issued.user,
  };
}

export interface AuthRoutesDeps {
  auth: AuthModule;
  allowedOrigins: readonly string[];
}

/** POST /auth/login, /auth/refresh, /auth/logout (mounted under /api/v1). */
export function registerAuthRoutes(api: PublicRouteRegistrar, deps: AuthRoutesDeps): void {
  const { service, config } = deps.auth;
  const csrf = createCsrfGuard(deps.allowedOrigins);
  const cookieOptions = { secure: config.cookieSecure };
  const loginLimiter = createRateLimiter({
    windowMs: config.loginRateLimit.windowMs,
    limit: config.loginRateLimit.limit,
  });

  api.post(
    '/auth/login',
    noStore,
    loginLimiter,
    csrf,
    validate({ body: loginRequestSchema }),
    async (_req, res) => {
      const { email, password } = getValidated<LoginRequest>(res, 'body');
      const issued = await service.login(email, password);
      if (issued === null) {
        // One message for every failure: unknown, disabled, locked or wrong password.
        throw new AppError('UNAUTHENTICATED', 401, 'Invalid email or password');
      }
      setRefreshCookie(res, issued.refreshToken, issued.refreshTokenMaxAgeMs, cookieOptions);
      sendOk(res, toTokensData(issued));
    },
  );

  api.post('/auth/refresh', noStore, csrf, async (req, res) => {
    const issued = await service.refresh(readRefreshCookie(req.headers.cookie));
    if (issued === null) {
      clearRefreshCookie(res, cookieOptions);
      throw new AppError('UNAUTHENTICATED', 401, 'Session is no longer valid');
    }
    setRefreshCookie(res, issued.refreshToken, issued.refreshTokenMaxAgeMs, cookieOptions);
    sendOk(res, toTokensData(issued));
  });

  api.post('/auth/logout', noStore, csrf, async (req, res) => {
    await service.logout(readRefreshCookie(req.headers.cookie));
    clearRefreshCookie(res, cookieOptions);
    res.status(204).end();
  });
}

/** GET /me: any authenticated role. The principal was re-read from the database. */
export function registerMeRoute(api: ProtectedRouteRegistrar): void {
  api.get('/me', ALL_ROLES, noStore, (_req, res) => {
    const principal = getPrincipal(res);
    const data: AuthUser = { id: principal.userId, email: principal.email, role: principal.role };
    sendOk(res, data);
  });
}
