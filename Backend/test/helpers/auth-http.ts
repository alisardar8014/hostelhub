import request from 'supertest';
import type { Response } from 'supertest';
import type { Express } from 'express';
import { expect } from 'vitest';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE, loginResponseSchema } from '@hostelhub/contracts';
import { TEST_ORIGIN } from './test-app.js';

export const LOGIN_PATH = '/api/v1/auth/login';
export const REFRESH_PATH = '/api/v1/auth/refresh';
export const LOGOUT_PATH = '/api/v1/auth/logout';
export const ME_PATH = '/api/v1/me';
export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;

/** Headers a legitimate browser client sends to the cookie endpoints. */
export const csrfHeaders: Record<string, string> = {
  Origin: TEST_ORIGIN,
  [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
};

export const bearer = (token: string): string => `Bearer ${token}`;
export const cookieHeader = (token: string): string => `hh_refresh=${token}`;

export function setCookieLines(res: Response): string[] {
  const raw: unknown = res.headers['set-cookie'];
  const items: unknown[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return items.filter((item): item is string => typeof item === 'string');
}

/** The refresh cookie line of a response (or undefined). */
export function refreshCookieLine(res: Response): string | undefined {
  return setCookieLines(res).find((line) => line.startsWith('hh_refresh='));
}

/** The raw refresh token set by a response (or undefined). */
export function refreshCookieValue(res: Response): string | undefined {
  const line = refreshCookieLine(res);
  if (line === undefined) return undefined;
  const value = line.slice('hh_refresh='.length).split(';')[0];
  return value === undefined || value.length === 0 ? undefined : value;
}

export interface LoggedIn {
  accessToken: string;
  refreshToken: string;
  res: Response;
}

export async function loginAs(app: Express, email: string, password: string): Promise<LoggedIn> {
  const res = await request(app).post(LOGIN_PATH).set(csrfHeaders).send({ email, password });
  expect(res.status).toBe(200);
  const parsed = loginResponseSchema.parse(res.body);
  const refreshToken = refreshCookieValue(res);
  if (refreshToken === undefined) throw new Error('login did not set the refresh cookie');
  return { accessToken: parsed.data.accessToken, refreshToken, res };
}

export async function refreshWith(
  app: Express,
  refreshToken: string | undefined,
  headers: Record<string, string> = csrfHeaders,
): Promise<Response> {
  const req = request(app).post(REFRESH_PATH).set(headers);
  const res = await (refreshToken === undefined
    ? req
    : req.set('Cookie', cookieHeader(refreshToken)));
  return res;
}

export async function logoutWith(
  app: Express,
  refreshToken: string | undefined,
  headers: Record<string, string> = csrfHeaders,
): Promise<Response> {
  const req = request(app).post(LOGOUT_PATH).set(headers);
  const res = await (refreshToken === undefined
    ? req
    : req.set('Cookie', cookieHeader(refreshToken)));
  return res;
}

export async function getMe(app: Express, authorization?: string): Promise<Response> {
  const req = request(app).get(ME_PATH);
  const res = await (authorization === undefined ? req : req.set('Authorization', authorization));
  return res;
}

/** Decodes the claims of a JWT WITHOUT verifying it (tests only). */
export function claimsOf(token: string): Record<string, unknown> {
  const body = token.split('.')[1];
  if (body === undefined) throw new Error('not a JWT');
  return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
}

/** The session-family id (`sid` claim) of an access token, read WITHOUT verifying it (tests only). */
export function familyIdOf(token: string): string {
  const sid = claimsOf(token)['sid'];
  if (typeof sid !== 'string') throw new Error('token has no sid claim');
  return sid;
}
