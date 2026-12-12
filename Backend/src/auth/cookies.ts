import { parseCookie } from 'cookie';
import type { Response } from 'express';

export const REFRESH_COOKIE_NAME = 'hh_refresh';
/** The cookie is only sent to the auth endpoints, never to the rest of the API. */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export interface RefreshCookieOptions {
  /** True in production. Plain HTTP is only allowed for local development and tests. */
  secure: boolean;
}

export function readRefreshCookie(header: string | undefined): string | undefined {
  if (header === undefined || header.length === 0) return undefined;
  const value = parseCookie(header)[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function setRefreshCookie(
  res: Response,
  token: string,
  maxAgeMs: number,
  options: RefreshCookieOptions,
): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: options.secure,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    maxAge: maxAgeMs,
  });
}

export function clearRefreshCookie(res: Response, options: RefreshCookieOptions): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: options.secure,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
  });
}
