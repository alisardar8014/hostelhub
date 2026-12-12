import { describe, expect, it } from 'vitest';
import {
  CSRF_HEADER_NAME,
  CSRF_HEADER_VALUE,
  LOGIN_PASSWORD_CAP,
  USER_ROLES,
  loginRequestSchema,
  loginResponseSchema,
  meResponseSchema,
  refreshResponseSchema,
} from '../src/index.js';

const meta = { requestId: 'req-12345678' };
const user = { id: 'u1', email: 'admin@example.com', role: 'super_admin' };

describe('roles and constants', () => {
  it('defines the four roles from the project plan', () => {
    expect([...USER_ROLES]).toEqual(['super_admin', 'owner', 'staff', 'student']);
  });

  it('defines the CSRF header contract', () => {
    expect(CSRF_HEADER_NAME).toBe('X-Requested-With');
    expect(CSRF_HEADER_VALUE).toBe('hostelhub-web');
  });
});

describe('loginRequestSchema', () => {
  it('trims and lower-cases the email', () => {
    const parsed = loginRequestSchema.parse({ email: '  Admin@Example.COM ', password: 'x' });
    expect(parsed.email).toBe('admin@example.com');
  });

  it('rejects an invalid email', () => {
    expect(loginRequestSchema.safeParse({ email: 'not-an-email', password: 'x' }).success).toBe(
      false,
    );
  });

  it('rejects an empty or oversized password but accepts one at the cap', () => {
    expect(loginRequestSchema.safeParse({ email: 'a@example.com', password: '' }).success).toBe(
      false,
    );
    const tooLong = 'p'.repeat(LOGIN_PASSWORD_CAP + 1);
    expect(
      loginRequestSchema.safeParse({ email: 'a@example.com', password: tooLong }).success,
    ).toBe(false);
    const atCap = 'p'.repeat(LOGIN_PASSWORD_CAP);
    expect(loginRequestSchema.safeParse({ email: 'a@example.com', password: atCap }).success).toBe(
      true,
    );
  });

  it('strips unknown fields such as role or tenantId', () => {
    const parsed = loginRequestSchema.parse({
      email: 'a@example.com',
      password: 'x',
      role: 'super_admin',
      tenantId: 't1',
    });
    expect(Object.keys(parsed).sort()).toEqual(['email', 'password']);
  });
});

describe('auth response schemas', () => {
  const data = { accessToken: 'token', tokenType: 'Bearer', expiresInSeconds: 900, user };

  it('accepts a valid login and refresh response', () => {
    expect(loginResponseSchema.safeParse({ data, meta }).success).toBe(true);
    expect(refreshResponseSchema.safeParse({ data, meta }).success).toBe(true);
  });

  it('rejects a response with the wrong token type or an unknown role', () => {
    expect(
      loginResponseSchema.safeParse({ data: { ...data, tokenType: 'Basic' }, meta }).success,
    ).toBe(false);
    expect(
      loginResponseSchema.safeParse({ data: { ...data, user: { ...user, role: 'root' } }, meta })
        .success,
    ).toBe(false);
  });

  it('accepts a me response', () => {
    expect(meResponseSchema.safeParse({ data: user, meta }).success).toBe(true);
  });
});
