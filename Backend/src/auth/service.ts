import { randomUUID } from 'node:crypto';
import type { AuthUser, PermissionKey, UserRole } from '@hostelhub/contracts';
import type { AppLogger } from '../http/logger.js';
import type { AuthConfig } from './config.js';
import type { PasswordHasher } from './password.js';
import type { AuthStore, UserRecord } from './store.js';
import { generateRefreshToken, hashRefreshToken, isWellFormedRefreshToken } from './tokens.js';
import type { TokenService } from './tokens.js';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export interface AuthServiceDeps {
  store: AuthStore;
  hasher: PasswordHasher;
  tokens: TokenService;
  config: AuthConfig;
  logger: AppLogger;
  clock?: () => Date;
}

/** Result of a successful login or refresh. The refresh token goes into the cookie ONLY. */
export interface IssuedSession {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string;
  refreshTokenMaxAgeMs: number;
  user: AuthUser;
}

/** The authenticated caller, re-read from the database on every request (never from the token). */
export interface AuthenticatedPrincipal {
  userId: string;
  email: string;
  role: UserRole;
  sessionFamilyId: string;
  tenantId: string | null;
  branchId: string | null;
  branchIds: string[];
  permissions: PermissionKey[];
}

export interface AuthService {
  /** Returns null for EVERY kind of failure (unknown, disabled, locked, wrong password). */
  login(email: string, password: string): Promise<IssuedSession | null>;
  /** Returns null if the token is missing, unknown, expired, revoked or reused. */
  refresh(refreshToken: string | undefined): Promise<IssuedSession | null>;
  logout(refreshToken: string | undefined): Promise<void>;
  authenticate(accessToken: string): Promise<AuthenticatedPrincipal | null>;
}

export function createAuthService(deps: AuthServiceDeps): AuthService {
  const { store, hasher, tokens, config, logger } = deps;
  const clock = deps.clock ?? ((): Date => new Date());
  const lockoutPolicy = {
    maxFailures: config.lockout.maxFailures,
    windowMs: config.lockout.windowMinutes * MINUTE_MS,
    lockMs: config.lockout.durationMinutes * MINUTE_MS,
  };
  const refreshTtlMs = config.refreshTokenTtlDays * DAY_MS;
  const sessionMaxMs = config.sessionMaxDays * DAY_MS;

  async function buildIssued(
    user: UserRecord,
    familyId: string,
    refreshToken: string,
    refreshTokenMaxAgeMs: number,
  ): Promise<IssuedSession> {
    const { token, expiresInSeconds } = await tokens.signAccessToken({
      userId: user.id,
      role: user.role,
      sessionFamilyId: familyId,
      tokenVersion: user.tokenVersion,
    });
    return {
      accessToken: token,
      expiresInSeconds,
      refreshToken,
      refreshTokenMaxAgeMs,
      user: { id: user.id, email: user.email, role: user.role },
    };
  }

  return {
    async login(email, password) {
      const now = clock();
      const user = await store.findUserByEmail(email);
      // Always run one password verification, so timing does not reveal whether the account exists.
      const passwordMatches =
        user === null
          ? await hasher.verifyDummy(password)
          : await hasher.verify(password, user.passwordHash);

      if (user === null) {
        logger.warn({ event: 'auth.login.failed', reason: 'unknown_account' }, 'login failed');
        return null;
      }
      if (user.status !== 'active') {
        logger.warn(
          { event: 'auth.login.failed', reason: 'disabled', userId: user.id },
          'login failed',
        );
        return null;
      }
      if (user.lockedUntil !== null && user.lockedUntil.getTime() > now.getTime()) {
        logger.warn(
          { event: 'auth.login.failed', reason: 'locked', userId: user.id },
          'login failed',
        );
        return null;
      }
      if (!passwordMatches) {
        const outcome = await store.recordFailedLogin(user.id, now, lockoutPolicy);
        logger.warn(
          {
            event: outcome.locked ? 'auth.account.locked' : 'auth.login.failed',
            reason: 'bad_password',
            userId: user.id,
            failedLoginCount: outcome.failedLoginCount,
          },
          outcome.locked ? 'account locked after repeated failures' : 'login failed',
        );
        return null;
      }

      await store.recordSuccessfulLogin(user.id, now);
      const familyId = randomUUID();
      const refreshToken = generateRefreshToken();
      const expiresAt = new Date(now.getTime() + Math.min(refreshTtlMs, sessionMaxMs));
      await store.createSession({
        familyId,
        userId: user.id,
        refreshTokenHash: hashRefreshToken(refreshToken),
        expiresAt,
        familyExpiresAt: new Date(now.getTime() + sessionMaxMs),
      });
      logger.info({ event: 'auth.login.succeeded', userId: user.id }, 'login succeeded');
      return buildIssued(user, familyId, refreshToken, expiresAt.getTime() - now.getTime());
    },

    async refresh(refreshToken) {
      if (refreshToken === undefined || !isWellFormedRefreshToken(refreshToken)) return null;
      const now = clock();
      const nextToken = generateRefreshToken();
      const result = await store.rotateSession({
        currentHash: hashRefreshToken(refreshToken),
        nextHash: hashRefreshToken(nextToken),
        now,
        refreshTtlMs,
      });

      if (result.kind === 'invalid') return null;
      if (result.kind === 'reuse_detected') {
        // The family has already been revoked by the store; this is only the audit trail.
        logger.warn(
          {
            event: 'auth.refresh.reuse_detected',
            userId: result.userId,
            familyId: result.familyId,
          },
          'refresh token reuse detected; session family revoked',
        );
        return null;
      }

      const user = await store.findUserById(result.session.userId);
      if (user === null || user.status !== 'active') {
        await store.revokeFamily(result.session.familyId, 'inactive', now);
        logger.warn(
          {
            event: 'auth.refresh.rejected',
            reason: 'inactive_user',
            familyId: result.session.familyId,
          },
          'refresh rejected',
        );
        return null;
      }
      return buildIssued(
        user,
        result.session.familyId,
        nextToken,
        result.session.expiresAt.getTime() - now.getTime(),
      );
    },

    async logout(refreshToken) {
      if (refreshToken === undefined || !isWellFormedRefreshToken(refreshToken)) return;
      const revoked = await store.revokeFamilyByTokenHash(
        hashRefreshToken(refreshToken),
        'logout',
        clock(),
      );
      if (revoked) logger.info({ event: 'auth.logout' }, 'session revoked on logout');
    },

    async authenticate(accessToken) {
      const claims = await tokens.verifyAccessToken(accessToken);
      if (claims === null) return null;
      const user = await store.findUserById(claims.userId);
      if (user === null || user.status !== 'active' || user.tokenVersion !== claims.tokenVersion) {
        return null;
      }
      // A logged-out or revoked session must stop working immediately, not at token expiry.
      if (!(await store.isFamilyActive(claims.sessionFamilyId, clock()))) return null;
      return {
        userId: user.id,
        email: user.email,
        role: user.role,
        sessionFamilyId: claims.sessionFamilyId,
        tenantId: user.tenantId,
        branchId: user.branchId,
        branchIds: user.branchIds,
        permissions: user.permissions,
      };
    },
  };
}
