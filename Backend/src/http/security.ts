import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { RequestHandler } from 'express';
import { CSRF_HEADER_NAME } from '@hostelhub/contracts';
import { AppError } from './errors.js';

export const createHelmetMiddleware = (): RequestHandler => helmet();

/**
 * Allows only the configured browser origins (never a wildcard and never a reflected origin).
 * Requests without an Origin header (curl, server-to-server) get no CORS headers, which is fine
 * because CORS only restricts browsers. Credentials are allowed ONLY for the allow-listed
 * origins so the browser can send the HttpOnly refresh cookie; the cookie endpoints are
 * additionally protected by the CSRF guard in auth/csrf.ts.
 */
export function createCorsMiddleware(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return cors({
    origin: (origin, callback) => {
      callback(null, origin !== undefined && allowed.has(origin));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-Id',
      'Idempotency-Key',
      CSRF_HEADER_NAME,
    ],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
    credentials: true,
  });
}

export interface RateLimitSettings {
  windowMs: number;
  limit: number;
}

/** In-memory, per-process limiter. A shared store is a later-phase decision. */
export function createRateLimiter(settings: RateLimitSettings): RequestHandler {
  return rateLimit({
    windowMs: settings.windowMs,
    limit: settings.limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError('RATE_LIMITED', 429, 'Too many requests'));
    },
  });
}
