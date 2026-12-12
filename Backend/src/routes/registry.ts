import type { RequestHandler, Router } from 'express';
import { USER_ROLES } from '@hostelhub/contracts';
import type { UserRole } from '@hostelhub/contracts';
import { requireRoles } from '../auth/middleware.js';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';
export type RouteAccess = 'public' | { roles: readonly UserRole[] };

export interface RouteRecord {
  method: HttpMethod;
  path: string;
  access: RouteAccess;
}

export const ALL_ROLES: readonly UserRole[] = USER_ROLES;

export interface PublicRouteRegistrar {
  get(path: string, ...handlers: RequestHandler[]): void;
  post(path: string, ...handlers: RequestHandler[]): void;
  put(path: string, ...handlers: RequestHandler[]): void;
  patch(path: string, ...handlers: RequestHandler[]): void;
  delete(path: string, ...handlers: RequestHandler[]): void;
}

export interface ProtectedRouteRegistrar {
  get(path: string, roles: readonly UserRole[], ...handlers: RequestHandler[]): void;
  post(path: string, roles: readonly UserRole[], ...handlers: RequestHandler[]): void;
  put(path: string, roles: readonly UserRole[], ...handlers: RequestHandler[]): void;
  patch(path: string, roles: readonly UserRole[], ...handlers: RequestHandler[]): void;
  delete(path: string, roles: readonly UserRole[], ...handlers: RequestHandler[]): void;
}

function mount(router: Router, method: HttpMethod, path: string, handlers: RequestHandler[]): void {
  if (handlers.length === 0) {
    throw new Error(`Route ${method.toUpperCase()} ${path} has no handler`);
  }
  switch (method) {
    case 'get':
      router.get(path, ...handlers);
      break;
    case 'post':
      router.post(path, ...handlers);
      break;
    case 'put':
      router.put(path, ...handlers);
      break;
    case 'patch':
      router.patch(path, ...handlers);
      break;
    case 'delete':
      router.delete(path, ...handlers);
      break;
  }
}

/** Routes that anyone may call (health, login). Every one is recorded for review. */
export function createPublicRegistrar(
  router: Router,
  records: RouteRecord[],
): PublicRouteRegistrar {
  const add = (method: HttpMethod, path: string, handlers: RequestHandler[]): void => {
    mount(router, method, path, handlers);
    records.push({ method, path, access: 'public' });
  };
  return {
    get: (path, ...handlers) => {
      add('get', path, handlers);
    },
    post: (path, ...handlers) => {
      add('post', path, handlers);
    },
    put: (path, ...handlers) => {
      add('put', path, handlers);
    },
    patch: (path, ...handlers) => {
      add('patch', path, handlers);
    },
    delete: (path, ...handlers) => {
      add('delete', path, handlers);
    },
  };
}

/**
 * Routes that need a valid access token AND one of the listed roles. Roles are mandatory: an
 * empty or invalid list throws while the app is being built, so the server refuses to start.
 */
export function createProtectedRegistrar(
  router: Router,
  authenticate: RequestHandler,
  records: RouteRecord[],
): ProtectedRouteRegistrar {
  const add = (
    method: HttpMethod,
    path: string,
    roles: readonly UserRole[],
    handlers: RequestHandler[],
  ): void => {
    if (roles.length === 0) {
      throw new Error(`Route ${method.toUpperCase()} ${path} must declare at least one role`);
    }
    for (const role of roles) {
      if (!USER_ROLES.includes(role)) {
        throw new Error(`Route ${method.toUpperCase()} ${path} declares an unknown role`);
      }
    }
    if (handlers.length === 0) {
      throw new Error(`Route ${method.toUpperCase()} ${path} has no handler`);
    }
    mount(router, method, path, [authenticate, requireRoles(roles), ...handlers]);
    records.push({ method, path, access: { roles: [...roles] } });
  };
  return {
    get: (path, roles, ...handlers) => {
      add('get', path, roles, handlers);
    },
    post: (path, roles, ...handlers) => {
      add('post', path, roles, handlers);
    },
    put: (path, roles, ...handlers) => {
      add('put', path, roles, handlers);
    },
    patch: (path, roles, ...handlers) => {
      add('patch', path, roles, handlers);
    },
    delete: (path, roles, ...handlers) => {
      add('delete', path, roles, handlers);
    },
  };
}
