import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from '../src/config/env.js';

const valid = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/hostelhub_test',
  HOSTEL_PII_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
};

describe('parseEnv', () => {
  it('applies safe defaults', () => {
    const env = parseEnv(valid);

    expect(env.NODE_ENV).toBe('development');
    expect(env.HOST).toBe('127.0.0.1');
    expect(env.PORT).toBe(4000);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.CORS_ALLOWED_ORIGINS).toEqual([]);
  });

  it('parses numbers, booleans and comma-separated origins', () => {
    const env = parseEnv({
      ...valid,
      PORT: '5000',
      TRUST_PROXY: 'true',
      CORS_ALLOWED_ORIGINS: 'http://a.example, http://b.example ,',
    });

    expect(env.PORT).toBe(5000);
    expect(env.TRUST_PROXY).toBe(true);
    expect(env.CORS_ALLOWED_ORIGINS).toEqual(['http://a.example', 'http://b.example']);
  });

  it('requires MONGODB_URI', () => {
    expect(() => parseEnv({})).toThrow(EnvValidationError);
    try {
      parseEnv({});
    } catch (error) {
      expect((error as EnvValidationError).fields).toContain('MONGODB_URI');
    }
  });

  it('rejects invalid values and reports the variable name only', () => {
    try {
      parseEnv({ ...valid, PORT: 'abc', LOG_LEVEL: 'loud' });
      expect.unreachable('parseEnv should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).fields.sort()).toEqual(['LOG_LEVEL', 'PORT']);
    }
  });

  it('never includes values in the error message', () => {
    try {
      parseEnv({
        MONGODB_URI: 'mongodb://user:SENTINEL_URI_PASSWORD@host/db',
        PORT: 'SENTINEL_PORT_VALUE',
      });
      expect.unreachable('parseEnv should have thrown');
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain('SENTINEL_URI_PASSWORD');
      expect(message).not.toContain('SENTINEL_PORT_VALUE');
      expect(message).toContain('PORT');
    }
  });

  it('rejects a non-mongodb URI', () => {
    expect(() => parseEnv({ MONGODB_URI: 'postgres://localhost/db' })).toThrow(EnvValidationError);
  });
});
