import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  createTokenService,
  generateRefreshToken,
  hashRefreshToken,
  isWellFormedRefreshToken,
} from '../../src/auth/tokens.js';
import { TEST_ACCESS_SECRET, createTestClock } from '../helpers/test-app.js';

const TTL = 900;
const claims = {
  userId: 'user-1',
  role: 'owner' as const,
  sessionFamilyId: 'family-1',
  tokenVersion: 0,
};

function setup(secret = TEST_ACCESS_SECRET) {
  const clock = createTestClock();
  const service = createTokenService({ secret, ttlSeconds: TTL, clock: () => clock.now() });
  return { clock, service };
}

const key = new TextEncoder().encode(TEST_ACCESS_SECRET);
const encodeSegment = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** Signs an arbitrary payload with the real secret so only ONE aspect of the token is wrong. */
async function forge(
  payload: Record<string, unknown>,
  options: { alg?: 'HS256' | 'HS512'; iss?: string; aud?: string; exp?: number | null } = {},
): Promise<string> {
  const iat = Math.floor(new Date('2026-01-01T00:00:00.000Z').getTime() / 1000);
  const jwt = new SignJWT(payload)
    .setProtectedHeader({ alg: options.alg ?? 'HS256' })
    .setSubject('user-1')
    .setIssuer(options.iss ?? ACCESS_TOKEN_ISSUER)
    .setAudience(options.aud ?? ACCESS_TOKEN_AUDIENCE)
    .setIssuedAt(iat);
  if (options.exp !== null) jwt.setExpirationTime(options.exp ?? iat + TTL);
  return jwt.sign(options.alg === 'HS512' ? new TextEncoder().encode('x'.repeat(64)) : key);
}

const validPayload = { role: 'owner', sid: 'family-1', tv: 0 };

describe('access tokens (HS256 JWT)', () => {
  it('signs and verifies, returning exactly the claims that went in', async () => {
    const { service } = setup();
    const { token, expiresInSeconds } = await service.signAccessToken(claims);

    expect(expiresInSeconds).toBe(TTL);
    expect(await service.verifyAccessToken(token)).toEqual(claims);
  });

  it('pins the algorithm in the token header', async () => {
    const { service } = setup();
    const { token } = await service.signAccessToken(claims);
    const header = JSON.parse(
      Buffer.from(token.split('.')[0] ?? '', 'base64url').toString('utf8'),
    ) as { alg: string };

    expect(header.alg).toBe('HS256');
  });

  it('is valid until it expires and rejected afterwards', async () => {
    const { service, clock } = setup();
    const { token } = await service.signAccessToken(claims);

    clock.advance((TTL - 10) * 1000);
    expect(await service.verifyAccessToken(token)).not.toBeNull();

    clock.advance(30 * 1000);
    expect(await service.verifyAccessToken(token)).toBeNull();
  });

  it('rejects a token signed with a different secret', async () => {
    const { service } = setup();
    const other = setup('another-secret-that-is-at-least-32-characters-long');
    const { token } = await other.service.signAccessToken(claims);

    expect(await service.verifyAccessToken(token)).toBeNull();
  });

  it('rejects a token whose payload was changed after signing', async () => {
    const { service } = setup();
    const { token } = await service.signAccessToken(claims);
    const [header, body, signature] = token.split('.') as [string, string, string];
    const original = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
    const forged = encodeSegment({ ...original, role: 'super_admin' });

    expect(await service.verifyAccessToken(`${header}.${forged}.${signature}`)).toBeNull();
  });

  it('rejects a token with its signature removed or corrupted', async () => {
    const { service } = setup();
    const { token } = await service.signAccessToken(claims);
    const [header, body, signature] = token.split('.') as [string, string, string];
    const corrupted = signature.slice(0, -2) + (signature.endsWith('AA') ? 'BB' : 'AA');

    expect(await service.verifyAccessToken(`${header}.${body}.`)).toBeNull();
    expect(await service.verifyAccessToken(`${header}.${body}.${corrupted}`)).toBeNull();
  });

  it('rejects an algorithm outside the allow-list (HS512) and alg "none"', async () => {
    const { service } = setup();
    expect(await service.verifyAccessToken(await forge(validPayload, { alg: 'HS512' }))).toBeNull();

    const none = `${encodeSegment({ alg: 'none', typ: 'JWT' })}.${encodeSegment({
      ...validPayload,
      sub: 'user-1',
      iss: ACCESS_TOKEN_ISSUER,
      aud: ACCESS_TOKEN_AUDIENCE,
      iat: 1_767_225_600,
      exp: 1_767_226_500,
    })}.`;
    expect(await service.verifyAccessToken(none)).toBeNull();
  });

  it('rejects a wrong issuer or a wrong audience', async () => {
    const { service } = setup();

    expect(
      await service.verifyAccessToken(await forge(validPayload, { iss: 'someone-else' })),
    ).toBeNull();
    expect(
      await service.verifyAccessToken(await forge(validPayload, { aud: 'someone-else' })),
    ).toBeNull();
    expect(await service.verifyAccessToken(await forge(validPayload))).not.toBeNull();
  });

  it('rejects a token with no expiry', async () => {
    const { service } = setup();

    expect(await service.verifyAccessToken(await forge(validPayload, { exp: null }))).toBeNull();
  });

  it('rejects tokens with a missing, unknown or malformed custom claim', async () => {
    const { service } = setup();
    const bad: Array<Record<string, unknown>> = [
      { sid: 'family-1', tv: 0 },
      { role: 'root', sid: 'family-1', tv: 0 },
      { role: 'owner', tv: 0 },
      { role: 'owner', sid: '', tv: 0 },
      { role: 'owner', sid: 'family-1' },
      { role: 'owner', sid: 'family-1', tv: 1.5 },
      { role: 'owner', sid: 'family-1', tv: -1 },
      { role: 'owner', sid: 'family-1', tv: '0' },
    ];
    for (const payload of bad) {
      expect(await service.verifyAccessToken(await forge(payload))).toBeNull();
    }
  });

  it('rejects garbage input without throwing', async () => {
    const { service } = setup();
    for (const value of ['', 'abc', 'a.b.c', '....', 'Bearer x', 'x'.repeat(5000)]) {
      expect(await service.verifyAccessToken(value)).toBeNull();
    }
  });
});

describe('refresh tokens', () => {
  it('generates 256-bit URL-safe tokens that are unique', () => {
    const tokens = new Set(Array.from({ length: 200 }, () => generateRefreshToken()));

    expect(tokens.size).toBe(200);
    for (const token of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(isWellFormedRefreshToken(token)).toBe(true);
    }
  });

  it('hashes deterministically to 64 hex characters and never equals the token', () => {
    const token = generateRefreshToken();
    const hash = hashRefreshToken(token);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
    expect(hashRefreshToken(generateRefreshToken())).not.toBe(hash);
  });

  it('rejects malformed refresh tokens', () => {
    for (const value of ['', 'short', 'x'.repeat(44), `${'a'.repeat(42)}!`, ' '.repeat(43)]) {
      expect(isWellFormedRefreshToken(value)).toBe(false);
    }
  });
});
