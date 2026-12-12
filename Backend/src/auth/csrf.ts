import type { RequestHandler } from 'express';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '@hostelhub/contracts';
import { AppError } from '../http/errors.js';

/**
 * CSRF guard for endpoints that set or use the refresh cookie (login, refresh, logout).
 * A request is accepted only if ALL of these hold:
 *  - an `Origin` header is present and is in the CORS allow-list (a missing Origin is rejected),
 *  - the `X-Requested-With: hostelhub-web` header is present with exactly that value,
 *  - the browser did not label the request `Sec-Fetch-Site: cross-site`.
 * SameSite=Strict on the cookie is an additional layer, not a replacement.
 */
export function createCsrfGuard(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    const origin = req.header('Origin');
    const marker = req.header(CSRF_HEADER_NAME);
    const fetchSite = req.header('Sec-Fetch-Site');
    const acceptable =
      origin !== undefined &&
      allowed.has(origin) &&
      marker === CSRF_HEADER_VALUE &&
      fetchSite !== 'cross-site';
    if (!acceptable) {
      next(new AppError('FORBIDDEN', 403, 'Request rejected'));
      return;
    }
    next();
  };
}
