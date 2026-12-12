import type { PermissionKey, UserRole } from '@hostelhub/contracts';

export type UserStatus = 'active' | 'disabled';
export type RevocationReason = 'logout' | 'reuse' | 'inactive';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  feeSuspendedAt: Date | null;
  tokenVersion: number;
  failedLoginCount: number;
  firstFailedLoginAt: Date | null;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  phone: string | null;
  tenantId: string | null;
  branchId: string | null;
  branchIds: string[];
  permissions: PermissionKey[];
}

export interface NewUser {
  email: string;
  passwordHash: string;
  role: UserRole;
  phone?: string | null;
  tenantId?: string | null;
  branchId?: string | null;
  branchIds?: string[];
  permissions?: PermissionKey[];
}

export interface SessionRecord {
  id: string;
  familyId: string;
  userId: string;
  /** SHA-256 of the refresh token. The raw token is never stored. */
  refreshTokenHash: string;
  parentId: string | null;
  usedAt: Date | null;
  revokedAt: Date | null;
  revokedReason: RevocationReason | null;
  expiresAt: Date;
  familyExpiresAt: Date;
}

export interface NewSession {
  familyId: string;
  userId: string;
  refreshTokenHash: string;
  expiresAt: Date;
  familyExpiresAt: Date;
}

export interface LockoutPolicy {
  maxFailures: number;
  windowMs: number;
  lockMs: number;
}

export interface FailedLoginOutcome {
  failedLoginCount: number;
  locked: boolean;
}

export interface RotateInput {
  currentHash: string;
  nextHash: string;
  now: Date;
  refreshTtlMs: number;
}

export type RotationResult =
  | { kind: 'rotated'; session: SessionRecord }
  /** The presented token had already been used: its whole family has been revoked. */
  | { kind: 'reuse_detected'; familyId: string; userId: string }
  | { kind: 'invalid' };

export class DuplicateEmailError extends Error {
  constructor() {
    super('A user with this email already exists');
    this.name = 'DuplicateEmailError';
  }
}

export interface AuthStore {
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  /** Throws DuplicateEmailError if the email is taken. */
  createUser(input: NewUser): Promise<UserRecord>;
  countUsersByRole(role: UserRole): Promise<number>;
  setUserStatus(userId: string, status: UserStatus): Promise<void>;
  /** Suspends an active student because of overdue fees. */
  suspendStudentForFees(userId: string, now: Date): Promise<boolean>;

  /** Reactivates only a student previously suspended for fees. */
  reactivateStudentAfterFees(userId: string): Promise<boolean>;
  /** Updates effective permissions and invalidates previously issued access tokens atomically. */
  updateUserPermissions(userId: string, permissions: PermissionKey[]): Promise<void>;
  /** Invalidates every access token already issued to the user. */
  incrementTokenVersion(userId: string): Promise<void>;

  recordFailedLogin(userId: string, now: Date, policy: LockoutPolicy): Promise<FailedLoginOutcome>;
  recordSuccessfulLogin(userId: string, now: Date): Promise<void>;

  createSession(input: NewSession): Promise<SessionRecord>;
  /**
   * Atomically consumes the presented refresh token and issues its successor. A token that was
   * already used revokes its whole family BEFORE reuse_detected is returned. Safe against
   * concurrent calls: exactly one caller can rotate a given token.
   */
  rotateSession(input: RotateInput): Promise<RotationResult>;
  revokeFamily(familyId: string, reason: RevocationReason, now: Date): Promise<void>;
  /** Returns false if no session has that hash. */
  revokeFamilyByTokenHash(tokenHash: string, reason: RevocationReason, now: Date): Promise<boolean>;
  /** True while the family still has an unused, unrevoked, unexpired refresh token. */
  isFamilyActive(familyId: string, now: Date): Promise<boolean>;
}
