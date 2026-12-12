import { DuplicateEmailError } from '../../src/auth/store.js';
import type {
  AuthStore,
  FailedLoginOutcome,
  LockoutPolicy,
  NewSession,
  NewUser,
  RevocationReason,
  RotateInput,
  RotationResult,
  SessionRecord,
  UserRecord,
  UserStatus,
} from '../../src/auth/store.js';
import type { UserRole } from '@hostelhub/contracts';

export interface MemoryAuthSnapshot {
  users: UserRecord[];
  sessions: SessionRecord[];
}

export type MemoryAuthStore = AuthStore & { snapshot(): MemoryAuthSnapshot };

const done = <T>(value: T): Promise<T> => Promise.resolve(value);

/**
 * In-memory AuthStore for fast HTTP-level tests. It follows exactly the same rules as the
 * Mongo store; the shared contract test (store-contract.ts) runs against both.
 */
export function createMemoryAuthStore(): MemoryAuthStore {
  const users = new Map<string, UserRecord>();
  const sessions = new Map<string, SessionRecord>();
  let counter = 0;
  const nextId = (): string => {
    counter += 1;
    return counter.toString(16).padStart(24, '0');
  };
  const copyUser = (user: UserRecord): UserRecord => ({ ...user });
  const copySession = (session: SessionRecord): SessionRecord => ({ ...session });
  const findSessionByHash = (hash: string): SessionRecord | undefined =>
    [...sessions.values()].find((session) => session.refreshTokenHash === hash);
  const revokeFamilySync = (familyId: string, reason: RevocationReason, now: Date): void => {
    for (const session of sessions.values()) {
      if (session.familyId === familyId && session.revokedAt === null) {
        session.revokedAt = now;
        session.revokedReason = reason;
      }
    }
  };

  return {
    snapshot: () => ({
      users: [...users.values()].map(copyUser),
      sessions: [...sessions.values()].map(copySession),
    }),

    findUserByEmail(email) {
      const found = [...users.values()].find((user) => user.email === email.toLowerCase());
      return done(found === undefined ? null : copyUser(found));
    },

    findUserById(id) {
      const found = users.get(id);
      return done(found === undefined ? null : copyUser(found));
    },

    createUser(input: NewUser) {
      const email = input.email.toLowerCase();
      if ([...users.values()].some((user) => user.email === email)) {
        return Promise.reject(new DuplicateEmailError());
      }
      const user: UserRecord = {
        id: nextId(),
        email,
        passwordHash: input.passwordHash,
        role: input.role,
        status: 'active',
        feeSuspendedAt: null,
        tokenVersion: 0,
        failedLoginCount: 0,
        firstFailedLoginAt: null,
        lockedUntil: null,
        lastLoginAt: null,
        phone: input.phone ?? null,
        tenantId: input.tenantId ?? null,
        branchId: input.branchId ?? null,
        branchIds: [...(input.branchIds ?? [])],
        permissions: [...(input.permissions ?? [])],
      };
      users.set(user.id, user);
      return done(copyUser(user));
    },

    countUsersByRole(role: UserRole) {
      return done([...users.values()].filter((user) => user.role === role).length);
    },

    setUserStatus(userId: string, status: UserStatus) {
      const user = users.get(userId);

      if (user !== undefined && user.status !== status) {
        user.status = status;
        user.tokenVersion += 1;
      }

      return done(undefined);
    },
    suspendStudentForFees(userId, now) {
      const user = users.get(userId);

      if (
        user === undefined ||
        user.role !== 'student' ||
        user.status !== 'active' ||
        user.feeSuspendedAt !== null
      ) {
        return done(false);
      }

      user.status = 'disabled';
      user.feeSuspendedAt = now;
      user.tokenVersion += 1;

      return done(true);
    },

    reactivateStudentAfterFees(userId) {
      const user = users.get(userId);

      if (
        user === undefined ||
        user.role !== 'student' ||
        user.status !== 'disabled' ||
        user.feeSuspendedAt === null
      ) {
        return done(false);
      }

      user.status = 'active';
      user.feeSuspendedAt = null;
      user.tokenVersion += 1;

      return done(true);
    },

    updateUserPermissions(userId, permissions) {
      const user = users.get(userId);
      if (user !== undefined) {
        user.permissions = [...permissions];
        user.tokenVersion += 1;
      }
      return done(undefined);
    },

    incrementTokenVersion(userId: string) {
      const user = users.get(userId);
      if (user !== undefined) user.tokenVersion += 1;
      return done(undefined);
    },

    recordFailedLogin(userId: string, now: Date, policy: LockoutPolicy) {
      const user = users.get(userId);
      if (user === undefined) {
        return done<FailedLoginOutcome>({ failedLoginCount: 0, locked: false });
      }
      const windowStart = now.getTime() - policy.windowMs;
      if (user.firstFailedLoginAt === null || user.firstFailedLoginAt.getTime() <= windowStart) {
        user.failedLoginCount = 0;
        user.firstFailedLoginAt = now;
      }
      user.failedLoginCount += 1;
      const locked = user.failedLoginCount >= policy.maxFailures;
      if (locked && (user.lockedUntil === null || user.lockedUntil.getTime() <= now.getTime())) {
        user.lockedUntil = new Date(now.getTime() + policy.lockMs);
      }
      return done<FailedLoginOutcome>({ failedLoginCount: user.failedLoginCount, locked });
    },

    recordSuccessfulLogin(userId: string, now: Date) {
      const user = users.get(userId);
      if (user !== undefined) {
        user.failedLoginCount = 0;
        user.firstFailedLoginAt = null;
        user.lockedUntil = null;
        user.lastLoginAt = now;
      }
      return done(undefined);
    },

    createSession(input: NewSession) {
      const session: SessionRecord = {
        id: nextId(),
        familyId: input.familyId,
        userId: input.userId,
        refreshTokenHash: input.refreshTokenHash,
        parentId: null,
        usedAt: null,
        revokedAt: null,
        revokedReason: null,
        expiresAt: input.expiresAt,
        familyExpiresAt: input.familyExpiresAt,
      };
      sessions.set(session.id, session);
      return done(copySession(session));
    },

    rotateSession(input: RotateInput) {
      const { currentHash, nextHash, now, refreshTtlMs } = input;
      const current = findSessionByHash(currentHash);
      if (current === undefined) return done<RotationResult>({ kind: 'invalid' });
      if (current.expiresAt.getTime() <= now.getTime())
        return done<RotationResult>({ kind: 'invalid' });
      if (current.familyExpiresAt.getTime() <= now.getTime()) {
        return done<RotationResult>({ kind: 'invalid' });
      }
      if (current.usedAt !== null) {
        revokeFamilySync(current.familyId, 'reuse', now);
        return done<RotationResult>({
          kind: 'reuse_detected',
          familyId: current.familyId,
          userId: current.userId,
        });
      }
      if (current.revokedAt !== null) return done<RotationResult>({ kind: 'invalid' });

      current.usedAt = now;
      const successor: SessionRecord = {
        id: nextId(),
        familyId: current.familyId,
        userId: current.userId,
        refreshTokenHash: nextHash,
        parentId: current.id,
        usedAt: null,
        revokedAt: null,
        revokedReason: null,
        expiresAt: new Date(
          Math.min(now.getTime() + refreshTtlMs, current.familyExpiresAt.getTime()),
        ),
        familyExpiresAt: current.familyExpiresAt,
      };
      sessions.set(successor.id, successor);
      return done<RotationResult>({ kind: 'rotated', session: copySession(successor) });
    },

    revokeFamily(familyId: string, reason: RevocationReason, now: Date) {
      revokeFamilySync(familyId, reason, now);
      return done(undefined);
    },

    revokeFamilyByTokenHash(tokenHash: string, reason: RevocationReason, now: Date) {
      const session = findSessionByHash(tokenHash);
      if (session === undefined) return done(false);
      revokeFamilySync(session.familyId, reason, now);
      return done(true);
    },

    isFamilyActive(familyId: string, now: Date) {
      return done(
        [...sessions.values()].some(
          (session) =>
            session.familyId === familyId &&
            session.revokedAt === null &&
            session.usedAt === null &&
            session.expiresAt.getTime() > now.getTime(),
        ),
      );
    },
  };
}
