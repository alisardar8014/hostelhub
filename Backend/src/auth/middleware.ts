import type { RequestHandler, Response } from 'express';
import type { PermissionKey, UserRole } from '@hostelhub/contracts';
import { AppError } from '../http/errors.js';
import type { AuthService, AuthenticatedPrincipal } from './service.js';

const BEARER_PATTERN = /^Bearer ([A-Za-z0-9\-._~+/]+=*)$/;
const MAX_AUTHORIZATION_HEADER_LENGTH = 4096;

/** Requires a valid access token and puts the principal on `res.locals`. Denies by default. */
export function createAuthenticate(service: Pick<AuthService, 'authenticate'>): RequestHandler {
  return async (req, res, next) => {
    const header = req.header('Authorization');
    const match =
      header === undefined || header.length > MAX_AUTHORIZATION_HEADER_LENGTH
        ? null
        : BEARER_PATTERN.exec(header);
    const token = match?.[1];
    const principal = token === undefined ? null : await service.authenticate(token);
    if (principal === null) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      next(new AppError('UNAUTHENTICATED', 401, 'Authentication required'));
      return;
    }
    res.locals['principal'] = principal;
    next();
  };
}

function isPrincipal(value: unknown): value is AuthenticatedPrincipal {
  return typeof value === 'object' && value !== null && 'userId' in value && 'role' in value;
}

/** Throws if no principal is present (a programming error: authenticate did not run first). */
export function getPrincipal(res: Response): AuthenticatedPrincipal {
  const value: unknown = res.locals['principal'];
  if (!isPrincipal(value)) {
    throw new Error('No authenticated principal: authenticate middleware did not run');
  }
  return value;
}

/** Allows only the listed roles. Fails closed if there is no principal. */
export function requireRoles(roles: readonly UserRole[]): RequestHandler {
  const allowed = new Set<UserRole>(roles);
  return (_req, res, next) => {
    const principal = getPrincipal(res);
    if (!allowed.has(principal.role)) {
      next(new AppError('FORBIDDEN', 403, 'You do not have permission to perform this action'));
      return;
    }
    next();
  };
}

/**
 * Requires every listed permission.
 * Owners bypass individual permission checks; all other roles fail closed.
 */
export function requirePermissions(...required: PermissionKey[]): RequestHandler {
  return (_req, res, next) => {
    const principal = getPrincipal(res);

    if (principal.role === 'owner') {
      next();
      return;
    }

    const granted = new Set(principal.permissions);
    if (!required.every((permission) => granted.has(permission))) {
      next(new AppError('FORBIDDEN', 403, 'You do not have permission to perform this action'));
      return;
    }

    next();
  };
}
