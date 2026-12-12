import mongoose from 'mongoose';
import type { ClientSession, Connection, HydratedDocument, Model, Types } from 'mongoose';
import { PERMISSION_KEYS, USER_ROLES } from '@hostelhub/contracts';
import type { PermissionKey, UserRole } from '@hostelhub/contracts';
import { runInTransaction } from '../db/transaction.js';
import { DuplicateEmailError } from './store.js';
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
} from './store.js';

interface UserDoc {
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
  phone?: string | null;
  tenantId?: Types.ObjectId | null;
  branchId?: Types.ObjectId | null;
  branchIds?: Types.ObjectId[];
  permissions?: PermissionKey[];
}

interface SessionDoc {
  familyId: string;
  userId: Types.ObjectId;
  refreshTokenHash: string;
  parentId: Types.ObjectId | null;
  usedAt: Date | null;
  revokedAt: Date | null;
  revokedReason: RevocationReason | null;
  expiresAt: Date;
  familyExpiresAt: Date;
}

const DUPLICATE_KEY_ERROR_CODE = 11000;

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === DUPLICATE_KEY_ERROR_CODE;

const isSet = (value: Date | null | undefined): value is Date =>
  value !== null && value !== undefined;

function toUser(doc: HydratedDocument<UserDoc>): UserRecord {
  return {
    id: doc._id.toHexString(),
    email: doc.email,
    passwordHash: doc.passwordHash,
    role: doc.role,
    status: doc.status,
    feeSuspendedAt: doc.feeSuspendedAt ?? null,
    tokenVersion: doc.tokenVersion,
    failedLoginCount: doc.failedLoginCount,
    firstFailedLoginAt: doc.firstFailedLoginAt ?? null,
    lockedUntil: doc.lockedUntil ?? null,
    lastLoginAt: doc.lastLoginAt ?? null,
    phone: doc.phone ?? null,
    tenantId: doc.tenantId?.toHexString() ?? null,
    branchId: doc.branchId?.toHexString() ?? null,
    branchIds: (doc.branchIds ?? []).map((id) => id.toHexString()),
    permissions: doc.permissions ?? [],
  };
}

function toSession(doc: HydratedDocument<SessionDoc>): SessionRecord {
  return {
    id: doc._id.toHexString(),
    familyId: doc.familyId,
    userId: doc.userId.toHexString(),
    refreshTokenHash: doc.refreshTokenHash,
    parentId:
      doc.parentId === null || doc.parentId === undefined ? null : doc.parentId.toHexString(),
    usedAt: doc.usedAt ?? null,
    revokedAt: doc.revokedAt ?? null,
    revokedReason: doc.revokedReason ?? null,
    expiresAt: doc.expiresAt,
    familyExpiresAt: doc.familyExpiresAt,
  };
}

export type MongoAuthStore = AuthStore & {
  /** Waits until the unique and TTL indexes exist. Call once at startup. */
  initialize(): Promise<void>;
  /** Creates a user using a caller-owned MongoDB transaction. */
  createUserInSession(input: NewUser, session: ClientSession): Promise<UserRecord>;
};

export function createMongoAuthStore(connection: Connection): MongoAuthStore {
  const userSchema = new mongoose.Schema<UserDoc>(
    {
      email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
      passwordHash: { type: String, required: true },
      role: { type: String, enum: [...USER_ROLES], required: true },
      status: { type: String, enum: ['active', 'disabled'], default: 'active', required: true },
      feeSuspendedAt: { type: Date, default: null },
      tokenVersion: { type: Number, default: 0, required: true },
      failedLoginCount: { type: Number, default: 0, required: true },
      firstFailedLoginAt: { type: Date, default: null },
      lockedUntil: { type: Date, default: null },
      lastLoginAt: { type: Date, default: null },
      phone: { type: String, default: null, trim: true, maxlength: 30 },
      tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', default: null },
      branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
      branchIds: {
        type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }],
        default: [],
      },
      permissions: {
        type: [{ type: String, enum: [...PERMISSION_KEYS] }],
        default: [],
      },
    },
    { timestamps: true, collection: 'users' },
  );
  userSchema.index({ email: 1 }, { unique: true });

  const sessionSchema = new mongoose.Schema<SessionDoc>(
    {
      familyId: { type: String, required: true },
      userId: { type: mongoose.Schema.Types.ObjectId, required: true },
      refreshTokenHash: { type: String, required: true },
      parentId: { type: mongoose.Schema.Types.ObjectId, default: null },
      usedAt: { type: Date, default: null },
      revokedAt: { type: Date, default: null },
      revokedReason: { type: String, enum: ['logout', 'reuse', 'inactive'], default: null },
      expiresAt: { type: Date, required: true },
      familyExpiresAt: { type: Date, required: true },
    },
    { timestamps: true, collection: 'sessions' },
  );
  sessionSchema.index({ refreshTokenHash: 1 }, { unique: true });
  sessionSchema.index({ familyId: 1 });
  sessionSchema.index({ userId: 1 });
  // Expired sessions are removed by MongoDB itself; an expired token is "invalid" either way.
  sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  const User =
    (connection.models['User'] as Model<UserDoc> | undefined) ??
    connection.model<UserDoc>('User', userSchema);
  const Session =
    (connection.models['Session'] as Model<SessionDoc> | undefined) ??
    connection.model<SessionDoc>('Session', sessionSchema);

  const revokeFamily = async (
    familyId: string,
    reason: RevocationReason,
    now: Date,
  ): Promise<void> => {
    await Session.updateMany(
      { familyId, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: reason } },
    );
  };

  async function persistUser(input: NewUser, session?: ClientSession): Promise<UserRecord> {
    const payload = {
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role,
      phone: input.phone ?? null,
      tenantId:
        input.tenantId === undefined || input.tenantId === null
          ? null
          : new mongoose.Types.ObjectId(input.tenantId),
      branchId:
        input.branchId === undefined || input.branchId === null
          ? null
          : new mongoose.Types.ObjectId(input.branchId),
      branchIds: (input.branchIds ?? []).map((id) => new mongoose.Types.ObjectId(id)),
      permissions: input.permissions ?? [],
    };

    try {
      const doc =
        session === undefined
          ? await User.create(payload)
          : (await User.create([payload], { session }))[0];

      if (doc === undefined) {
        throw new Error('User creation returned no document');
      }

      return toUser(doc);
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new DuplicateEmailError();
      throw error;
    }
  }

  return {
    async initialize() {
      await Promise.all([User.init(), Session.init()]);
    },

    async findUserByEmail(email) {
      const doc = await User.findOne({ email: email.toLowerCase() });
      return doc === null ? null : toUser(doc);
    },

    async findUserById(id) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await User.findById(id);
      return doc === null ? null : toUser(doc);
    },

    async createUser(input: NewUser) {
      return persistUser(input);
    },

    async createUserInSession(input: NewUser, session: ClientSession) {
      return persistUser(input, session);
    },

    countUsersByRole(role) {
      return User.countDocuments({ role }).exec();
    },

    async setUserStatus(userId, status) {
      await User.updateOne(
        { _id: userId, status: { $ne: status } },
        {
          $set: { status },
          $inc: { tokenVersion: 1 },
        },
      );
    },
    async suspendStudentForFees(userId, now) {
      const result = await User.updateOne(
        {
          _id: userId,
          role: 'student',
          status: 'active',
          feeSuspendedAt: null,
        },
        {
          $set: {
            status: 'disabled',
            feeSuspendedAt: now,
          },
          $inc: { tokenVersion: 1 },
        },
      );

      return result.modifiedCount === 1;
    },

    async reactivateStudentAfterFees(userId) {
      const result = await User.updateOne(
        {
          _id: userId,
          role: 'student',
          status: 'disabled',
          feeSuspendedAt: { $ne: null },
        },
        {
          $set: {
            status: 'active',
            feeSuspendedAt: null,
          },
          $inc: { tokenVersion: 1 },
        },
      );

      return result.modifiedCount === 1;
    },

    async updateUserPermissions(userId, permissions) {
      await User.updateOne(
        { _id: userId },
        {
          $set: { permissions },
          $inc: { tokenVersion: 1 },
        },
      );
    },

    async incrementTokenVersion(userId) {
      await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
    },

    async recordFailedLogin(
      userId: string,
      now: Date,
      policy: LockoutPolicy,
    ): Promise<FailedLoginOutcome> {
      const windowStart = new Date(now.getTime() - policy.windowMs);
      // 1. Start a fresh counting window if the previous one has expired (atomic, conditional).
      await User.updateOne(
        {
          _id: userId,
          $or: [{ firstFailedLoginAt: null }, { firstFailedLoginAt: { $lte: windowStart } }],
        },
        { $set: { failedLoginCount: 0, firstFailedLoginAt: now } },
      );
      // 2. Count this failure (atomic increment).
      const updated = await User.findOneAndUpdate(
        { _id: userId },
        { $inc: { failedLoginCount: 1 } },
        { new: true },
      );
      if (updated === null) return { failedLoginCount: 0, locked: false };
      // 3. Lock the account once the limit is reached (only if not already locked).
      const locked = updated.failedLoginCount >= policy.maxFailures;
      if (locked) {
        await User.updateOne(
          { _id: userId, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
          { $set: { lockedUntil: new Date(now.getTime() + policy.lockMs) } },
        );
      }
      return { failedLoginCount: updated.failedLoginCount, locked };
    },

    async recordSuccessfulLogin(userId, now) {
      await User.updateOne(
        { _id: userId },
        {
          $set: {
            failedLoginCount: 0,
            firstFailedLoginAt: null,
            lockedUntil: null,
            lastLoginAt: now,
          },
        },
      );
    },

    async createSession(input: NewSession) {
      const doc = await Session.create({
        familyId: input.familyId,
        userId: new mongoose.Types.ObjectId(input.userId),
        refreshTokenHash: input.refreshTokenHash,
        parentId: null,
        usedAt: null,
        revokedAt: null,
        revokedReason: null,
        expiresAt: input.expiresAt,
        familyExpiresAt: input.familyExpiresAt,
      });
      return toSession(doc);
    },

    async rotateSession(input: RotateInput): Promise<RotationResult> {
      const { currentHash, nextHash, now, refreshTtlMs } = input;
      const current = await Session.findOne({ refreshTokenHash: currentHash });
      if (current === null) return { kind: 'invalid' };
      if (current.expiresAt.getTime() <= now.getTime()) return { kind: 'invalid' };
      if (current.familyExpiresAt.getTime() <= now.getTime()) return { kind: 'invalid' };

      const reuse = async (): Promise<RotationResult> => {
        // Commit the revocation first; the caller turns the result into a 401 afterwards.
        await revokeFamily(current.familyId, 'reuse', now);
        return {
          kind: 'reuse_detected',
          familyId: current.familyId,
          userId: current.userId.toHexString(),
        };
      };

      if (isSet(current.usedAt)) return reuse();
      if (isSet(current.revokedAt)) return { kind: 'invalid' };

      // Consume the old token and insert its successor in ONE transaction. The conditional
      // update only matches an unused, unrevoked token, so of several concurrent requests with
      // the same token exactly one succeeds; a conflicting transaction is retried by the
      // transaction helper and then finds the token already used.
      const successor = await runInTransaction(connection, async (session) => {
        const consumed = await Session.findOneAndUpdate(
          { _id: current._id, usedAt: null, revokedAt: null },
          { $set: { usedAt: now } },
          { session },
        );
        if (consumed === null) return null;
        const expiresAt = new Date(
          Math.min(now.getTime() + refreshTtlMs, current.familyExpiresAt.getTime()),
        );
        const [created] = await Session.create(
          [
            {
              familyId: current.familyId,
              userId: current.userId,
              refreshTokenHash: nextHash,
              parentId: current._id,
              usedAt: null,
              revokedAt: null,
              revokedReason: null,
              expiresAt,
              familyExpiresAt: current.familyExpiresAt,
            },
          ],
          { session, ordered: true },
        );
        return created ?? null;
      });

      if (successor === null) return reuse();
      return { kind: 'rotated', session: toSession(successor) };
    },

    revokeFamily,

    async revokeFamilyByTokenHash(tokenHash, reason, now) {
      const session = await Session.findOne({ refreshTokenHash: tokenHash });
      if (session === null) return false;
      await revokeFamily(session.familyId, reason, now);
      return true;
    },

    async isFamilyActive(familyId, now) {
      const found = await Session.exists({
        familyId,
        revokedAt: null,
        usedAt: null,
        expiresAt: { $gt: now },
      });
      return found !== null;
    },
  };
}
