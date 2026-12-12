import { describe, expect, it } from 'vitest';
import { EnvValidationError } from '../../src/config/env.js';
import { parseAuthConfig } from '../../src/auth/config.js';

const SECRET = 'a-test-only-secret-with-at-least-32-characters';
const valid = { AUTH_ACCESS_TOKEN_SECRET: SECRET };

function fieldsOf(source: Record<string, string | undefined>): string[] {
  try {
    parseAuthConfig(source);
  } catch (error) {
    expect(error).toBeInstanceOf(EnvValidationError);
    return (error as EnvValidationError).fields;
  }
  throw new Error('parseAuthConfig should have thrown');
}

describe('parseAuthConfig', () => {
  it('applies the approved defaults', () => {
    const config = parseAuthConfig(valid);

    expect(config.accessTokenSecret).toBe(SECRET);
    expect(config.accessTokenTtlSeconds).toBe(900);
    expect(config.refreshTokenTtlDays).toBe(7);
    expect(config.sessionMaxDays).toBe(30);
    expect(config.lockout).toEqual({ maxFailures: 5, windowMinutes: 15, durationMinutes: 15 });
    expect(config.loginRateLimit).toEqual({ limit: 10, windowMs: 900_000 });
  });

  it('parses numeric strings', () => {
    const config = parseAuthConfig({
      ...valid,
      AUTH_ACCESS_TOKEN_TTL_SECONDS: '600',
      AUTH_REFRESH_TOKEN_TTL_DAYS: '3',
      AUTH_LOCKOUT_MAX_FAILURES: '4',
    });

    expect(config.accessTokenTtlSeconds).toBe(600);
    expect(config.refreshTokenTtlDays).toBe(3);
    expect(config.lockout.maxFailures).toBe(4);
  });

  it('requires the access-token secret', () => {
    expect(fieldsOf({})).toEqual(['AUTH_ACCESS_TOKEN_SECRET']);
  });

  it('rejects a secret shorter than 32 characters without echoing it', () => {
    const short = 'SENTINEL_SHORT_SECRET';
    expect(fieldsOf({ AUTH_ACCESS_TOKEN_SECRET: short })).toEqual(['AUTH_ACCESS_TOKEN_SECRET']);

    try {
      parseAuthConfig({ AUTH_ACCESS_TOKEN_SECRET: short, AUTH_LOCKOUT_MAX_FAILURES: 'SENTINEL_X' });
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain(short);
      expect(message).not.toContain('SENTINEL_X');
    }
  });

  it('rejects out-of-range values and reports names only', () => {
    expect(
      fieldsOf({
        ...valid,
        AUTH_ACCESS_TOKEN_TTL_SECONDS: '5',
        AUTH_LOCKOUT_MAX_FAILURES: '0',
        AUTH_LOGIN_RATE_LIMIT_WINDOW_MS: '10',
      }).sort(),
    ).toEqual([
      'AUTH_ACCESS_TOKEN_TTL_SECONDS',
      'AUTH_LOCKOUT_MAX_FAILURES',
      'AUTH_LOGIN_RATE_LIMIT_WINDOW_MS',
    ]);
  });

  it('rejects a session cap shorter than the refresh token lifetime', () => {
    expect(
      fieldsOf({ ...valid, AUTH_REFRESH_TOKEN_TTL_DAYS: '14', AUTH_SESSION_MAX_DAYS: '7' }),
    ).toEqual(['AUTH_SESSION_MAX_DAYS']);
  });

  it('sets the Secure cookie flag only in production', () => {
    expect(parseAuthConfig({ ...valid, NODE_ENV: 'production' }).cookieSecure).toBe(true);
    expect(parseAuthConfig({ ...valid, NODE_ENV: 'development' }).cookieSecure).toBe(false);
    expect(parseAuthConfig({ ...valid, NODE_ENV: 'test' }).cookieSecure).toBe(false);
    expect(parseAuthConfig(valid).cookieSecure).toBe(false);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(fieldsOf({ ...valid, NODE_ENV: 'staging' })).toEqual(['NODE_ENV']);
  });
});
