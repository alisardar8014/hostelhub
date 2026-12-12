import { argon2Sync, randomBytes } from 'node:crypto';
import { parseCookie } from 'cookie';
import { SignJWT, errors, jwtVerify } from 'jose';
import { describe, expect, it } from 'vitest';

/**
 * Toolchain smoke test. It proves, on THIS machine and Node version, the three library
 * capabilities the authentication code will rely on: Node's built-in Argon2id, jose (HS256 JWT)
 * and the cookie package's v2 parseCookie(). If one of these fails, stop and report it.
 */
const key = new TextEncoder().encode('x'.repeat(64));
const audience = 'hostelhub';
const issuer = 'hostelhub-api';

async function signToken(alg: 'HS256' | 'HS512', expiresAt: string | number): Promise<string> {
  return new SignJWT({ role: 'owner' })
    .setProtectedHeader({ alg })
    .setSubject('user-1')
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(key);
}

const verifyOptions = { algorithms: ['HS256'], issuer, audience };

describe('Node built-in Argon2id', () => {
  const params = {
    message: Buffer.from('correct horse battery staple'),
    nonce: randomBytes(16),
    parallelism: 1,
    tagLength: 32,
    memory: 64,
    passes: 1,
  };

  it('is deterministic for the same inputs and differs for a different nonce', () => {
    const first = argon2Sync('argon2id', params);
    const second = argon2Sync('argon2id', params);
    const other = argon2Sync('argon2id', { ...params, nonce: randomBytes(16) });

    expect(first.length).toBe(32);
    expect(first.equals(second)).toBe(true);
    expect(first.equals(other)).toBe(false);
  });
});

describe('jose (HS256 access tokens)', () => {
  it('signs and verifies a token, returning the claims', async () => {
    const token = await signToken('HS256', '15m');
    const { payload } = await jwtVerify(token, key, verifyOptions);

    expect(payload.sub).toBe('user-1');
    expect(payload['role']).toBe('owner');
  });

  it('rejects a token whose payload was changed after signing', async () => {
    const token = await signToken('HS256', '15m');
    const [header, body, signature] = token.split('.') as [string, string, string];
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
    const forgedBody = Buffer.from(JSON.stringify({ ...claims, role: 'super_admin' })).toString(
      'base64url',
    );

    await expect(
      jwtVerify(`${header}.${forgedBody}.${signature}`, key, verifyOptions),
    ).rejects.toBeInstanceOf(errors.JWSSignatureVerificationFailed);
  });

  it('rejects an expired token', async () => {
    const expired = await signToken('HS256', Math.floor(Date.now() / 1000) - 60);

    await expect(jwtVerify(expired, key, verifyOptions)).rejects.toBeInstanceOf(errors.JWTExpired);
  });

  it('rejects a token signed with an algorithm outside the allow-list', async () => {
    const token = await signToken('HS512', '15m');

    await expect(jwtVerify(token, key, verifyOptions)).rejects.toBeInstanceOf(
      errors.JOSEAlgNotAllowed,
    );
  });

  it('rejects an unsigned token that claims alg "none"', async () => {
    const encode = (value: unknown): string =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
      sub: 'user-1',
      iss: issuer,
      aud: audience,
      exp: Math.floor(Date.now() / 1000) + 600,
    })}.`;

    await expect(jwtVerify(unsigned, key, verifyOptions)).rejects.toBeInstanceOf(errors.JOSEError);
  });

  it('rejects a token with the wrong audience', async () => {
    const token = await signToken('HS256', '15m');

    await expect(
      jwtVerify(token, key, { ...verifyOptions, audience: 'someone-else' }),
    ).rejects.toBeInstanceOf(errors.JWTClaimValidationFailed);
  });
});

describe('cookie v2 parseCookie', () => {
  it('reads one cookie out of a Cookie header', () => {
    const parsed = parseCookie('theme=dark; hh_refresh=abc123; other=1');

    expect(parsed['hh_refresh']).toBe('abc123');
  });

  it('returns nothing for a header without the cookie or a malformed header', () => {
    expect(parseCookie('theme=dark')['hh_refresh']).toBeUndefined();
    expect(parseCookie('garbage-without-equals')['hh_refresh']).toBeUndefined();
  });
});
