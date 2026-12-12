import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { userRoleSchema } from '@hostelhub/contracts';
import type { UserRole } from '@hostelhub/contracts';

export const ACCESS_TOKEN_ISSUER = 'hostelhub-api';
export const ACCESS_TOKEN_AUDIENCE = 'hostelhub';
const CLOCK_TOLERANCE_SECONDS = 5;

export interface AccessTokenClaims {
  userId: string;
  role: UserRole;
  sessionFamilyId: string;
  tokenVersion: number;
}

export interface TokenService {
  signAccessToken(claims: AccessTokenClaims): Promise<{ token: string; expiresInSeconds: number }>;
  /** Returns the claims, or null for ANY problem (the reason is deliberately not exposed). */
  verifyAccessToken(token: string): Promise<AccessTokenClaims | null>;
}

export interface TokenServiceOptions {
  secret: string;
  ttlSeconds: number;
  clock?: () => Date;
}

export function createTokenService(options: TokenServiceOptions): TokenService {
  const key = new TextEncoder().encode(options.secret);
  const clock = options.clock ?? ((): Date => new Date());

  return {
    async signAccessToken(claims) {
      const issuedAt = Math.floor(clock().getTime() / 1000);
      const token = await new SignJWT({
        role: claims.role,
        sid: claims.sessionFamilyId,
        tv: claims.tokenVersion,
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(claims.userId)
        .setIssuer(ACCESS_TOKEN_ISSUER)
        .setAudience(ACCESS_TOKEN_AUDIENCE)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + options.ttlSeconds)
        .sign(key);
      return { token, expiresInSeconds: options.ttlSeconds };
    },

    async verifyAccessToken(token) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ['HS256'],
          issuer: ACCESS_TOKEN_ISSUER,
          audience: ACCESS_TOKEN_AUDIENCE,
          requiredClaims: ['exp', 'iat', 'sub'],
          clockTolerance: CLOCK_TOLERANCE_SECONDS,
          currentDate: clock(),
        });
        const role = userRoleSchema.safeParse(payload['role']);
        const sessionFamilyId = payload['sid'];
        const tokenVersion = payload['tv'];
        const userId = payload.sub;
        if (
          !role.success ||
          typeof userId !== 'string' ||
          userId.length === 0 ||
          typeof sessionFamilyId !== 'string' ||
          sessionFamilyId.length === 0 ||
          typeof tokenVersion !== 'number' ||
          !Number.isInteger(tokenVersion) ||
          tokenVersion < 0
        ) {
          return null;
        }
        return { userId, role: role.data, sessionFamilyId, tokenVersion };
      } catch {
        return null;
      }
    },
  };
}

// ---- Refresh tokens: 256 random bits, only a SHA-256 hash is ever stored ----

const REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const generateRefreshToken = (): string => randomBytes(32).toString('base64url');

export const isWellFormedRefreshToken = (value: string): boolean =>
  REFRESH_TOKEN_PATTERN.test(value);

/** SHA-256 is appropriate here because the input already has 256 bits of entropy. */
export const hashRefreshToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex');
