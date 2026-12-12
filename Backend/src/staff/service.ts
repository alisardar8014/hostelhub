import mongoose from 'mongoose';
import type { ClientSession, Connection, Types } from 'mongoose';
import type { Document } from 'mongodb';
import { STAFF_ROLE_DEFAULTS, type PermissionKey, type StaffRole } from '@hostelhub/contracts';
import type { AuthenticatedPrincipal } from '../auth/service.js';
import { createMongoAuthStore } from '../auth/mongo-store.js';
import type { MongoAuthStore } from '../auth/mongo-store.js';
import { createPasswordHasher } from '../auth/password.js';
import type { PasswordHasher } from '../auth/password.js';
import { validateNewPassword } from '../auth/password.js';
import { DuplicateEmailError } from '../auth/store.js';
import { runInTransaction } from '../db/transaction.js';
import { createHostelModel } from '../hostels/model.js';
import type { HostelDocument } from '../hostels/model.js';
import { createBranchModel, createTenantModel } from '../tenancy/models.js';
import {
  createStaffStores,
  generateStaffInvitationToken,
  hashStaffInvitationToken,
} from './models.js';
import type { StaffPermissionOverrides, StaffProfileRecord, StaffStatus } from './models.js';

interface StaffUserDoc {
  _id: Types.ObjectId;
  email: string;
  role: string;
  status: 'active' | 'disabled';
  permissions: PermissionKey[];
  tokenVersion: number;
}

export class StaffAccessDeniedError extends Error {
  constructor() {
    super('You are not allowed to manage staff for this hostel.');
    this.name = 'StaffAccessDeniedError';
  }
}

export class StaffInvitationInvalidError extends Error {
  constructor() {
    super('This staff invitation is invalid, expired or revoked.');
    this.name = 'StaffInvitationInvalidError';
  }
}

export class StaffConflictError extends Error {
  constructor(message = 'A staff account or invitation already exists for this email.') {
    super(message);
    this.name = 'StaffConflictError';
  }
}

export class StaffPasswordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StaffPasswordError';
  }
}

export interface StaffServiceOptions {
  connection: Connection;
  authStore?: MongoAuthStore;
  hasher?: PasswordHasher;
  clock?: () => Date;
}

function effectivePermissions(
  role: StaffRole,
  overrides: StaffPermissionOverrides,
): PermissionKey[] {
  const result = new Set<PermissionKey>(STAFF_ROLE_DEFAULTS[role]);

  for (const [key, effect] of Object.entries(overrides ?? {})) {
    const permission = key as PermissionKey;

    if (effect === 'deny') {
      result.delete(permission);
    } else if (effect === 'allow') {
      result.add(permission);
    }
  }

  return [...result].sort();
}

function objectId(value: string | null): Types.ObjectId | null {
  if (value === null || !mongoose.Types.ObjectId.isValid(value)) return null;
  return new mongoose.Types.ObjectId(value);
}

export function createStaffService(options: StaffServiceOptions) {
  const { connection } = options;
  const authStore = options.authStore ?? createMongoAuthStore(connection);
  const hasher = options.hasher ?? createPasswordHasher();
  const clock = options.clock ?? (() => new Date());

  const Hostel = createHostelModel(connection);
  const Tenant = createTenantModel(connection);
  const Branch = createBranchModel(connection);
  const stores = createStaffStores(connection);
  const User = connection.model<StaffUserDoc>('User');

  async function ownerHostel(principal: AuthenticatedPrincipal, session?: ClientSession) {
    if (
      principal.role !== 'owner' ||
      objectId(principal.userId) === null ||
      objectId(principal.tenantId) === null
    ) {
      throw new StaffAccessDeniedError();
    }

    const filter = {
      ownerUserId: objectId(principal.userId),
      tenantId: objectId(principal.tenantId),
      status: 'active' as const,
    };

    const query = Hostel.findOne(filter);
    if (session) query.session(session);

    const hostel = await query.lean<HostelDocument & { _id: Types.ObjectId }>().exec();

    if (hostel === null || hostel.branchId === null || hostel.branchId === undefined) {
      throw new StaffAccessDeniedError();
    }

    const branchId = hostel.branchId.toHexString();
    const allowedBranches = new Set([
      ...(principal.branchId ? [principal.branchId] : []),
      ...principal.branchIds,
    ]);

    if (!allowedBranches.has(branchId)) {
      throw new StaffAccessDeniedError();
    }

    return {
      hostel,
      hostelId: hostel._id,
      tenantId: objectId(principal.tenantId)!,
      branchId: hostel.branchId,
      ownerId: objectId(principal.userId)!,
    };
  }

  async function validateActiveScope(
    tenantId: Types.ObjectId,
    branchId: Types.ObjectId,
    session: ClientSession,
  ): Promise<boolean> {
    const tenant = await Tenant.findOne({
      _id: tenantId,
      status: { $in: ['trial', 'active'] },
    })
      .session(session)
      .lean()
      .exec();

    if (tenant === null) return false;

    const branch = await Branch.findOne({
      _id: branchId,
      tenantId,
      status: 'active' as const,
    })
      .session(session)
      .lean()
      .exec();

    return branch !== null;
  }

  return {
    async initialize(): Promise<void> {
      await Promise.all([Hostel.init(), Tenant.init(), Branch.init(), stores.initialize()]);
    },

    /**
     * Owner can invite staff only into their own active hostel and branch.
     * The raw token is returned once; only its hash is persisted.
     */
    async createInvitation(
      principal: AuthenticatedPrincipal,
      input: {
        email: string;
        name: string;
        phone?: string;
        branchId: string;
        role: StaffRole;
        permissionOverrides: StaffPermissionOverrides;
      },
    ) {
      const context = await ownerHostel(principal);

      if (
        !mongoose.Types.ObjectId.isValid(input.branchId) ||
        input.branchId !== context.branchId.toHexString()
      ) {
        throw new StaffAccessDeniedError();
      }

      const email = input.email.trim().toLowerCase();

      if (await authStore.findUserByEmail(email)) {
        throw new StaffConflictError();
      }

      const rawToken = generateStaffInvitationToken();
      const now = clock();

      const invitation = await runInTransaction(connection, async (session) => {
        if (!(await validateActiveScope(context.tenantId, context.branchId, session))) {
          throw new StaffAccessDeniedError();
        }

        await stores.revokeUnusedInvitations(
          {
            hostelId: context.hostelId,
            branchId: context.branchId,
            email,
          },
          now,
          session,
        );

        return stores.createInvitation(
          {
            hostelId: context.hostelId,
            tenantId: context.tenantId,
            branchId: context.branchId,
            email,
            name: input.name.trim(),
            phone: input.phone?.trim() || null,
            role: input.role,
            permissionOverrides: input.permissionOverrides,
            tokenHash: hashStaffInvitationToken(rawToken),
            expiresAt: new Date(now.getTime() + 48 * 60 * 60 * 1000),
            createdBy: context.ownerId,
          },
          session,
        );
      });

      return {
        invitationId: invitation._id.toHexString(),
        email,
        expiresAt: invitation.expiresAt,
        token: rawToken,
      };
    },

    /** Accepts an invitation and creates the existing-system staff User account. */
    async acceptInvitation(input: { token: string; password: string }) {
      if (typeof input.token !== 'string' || input.token.length < 20 || input.token.length > 200) {
        throw new StaffInvitationInvalidError();
      }

      if (
        typeof input.password !== 'string' ||
        input.password.length < 12 ||
        input.password.length > 128
      ) {
        throw new StaffPasswordError('Password must contain between 12 and 128 characters.');
      }

      const tokenHash = hashStaffInvitationToken(input.token);
      const now = clock();

      try {
        return await runInTransaction(connection, async (session) => {
          const invitation = await stores.consumeInvitation(tokenHash, now, session);

          if (invitation === null) {
            throw new StaffInvitationInvalidError();
          }

          const email = invitation.email.trim().toLowerCase();
          const passwordError = validateNewPassword(input.password, email);

          if (passwordError !== null) {
            throw new StaffPasswordError(passwordError);
          }

          const validIds = [
            invitation.hostelId,
            invitation.tenantId,
            invitation.branchId,
            invitation.createdBy,
          ].every((id) => id instanceof mongoose.Types.ObjectId);

          if (!validIds) throw new StaffInvitationInvalidError();

          if (!(await validateActiveScope(invitation.tenantId, invitation.branchId, session))) {
            throw new StaffInvitationInvalidError();
          }

          const hostel = await Hostel.findOne({
            _id: invitation.hostelId,
            tenantId: invitation.tenantId,
            branchId: invitation.branchId,
            ownerUserId: invitation.createdBy,
            status: 'active' as const,
          })
            .session(session)
            .lean()
            .exec();

          if (hostel === null) throw new StaffInvitationInvalidError();

          const passwordHash = await hasher.hash(input.password);
          const permissions = effectivePermissions(invitation.role, invitation.permissionOverrides);

          const user = await authStore.createUserInSession(
            {
              email,
              passwordHash,
              role: 'staff',
              phone: invitation.phone,
              tenantId: invitation.tenantId.toHexString(),
              branchId: invitation.branchId.toHexString(),
              branchIds: [invitation.branchId.toHexString()],
              permissions,
            },
            session,
          );

          await stores.createProfile(
            {
              userId: new mongoose.Types.ObjectId(user.id),
              hostelId: invitation.hostelId,
              tenantId: invitation.tenantId,
              branchId: invitation.branchId,
              role: invitation.role,
              permissionOverrides: invitation.permissionOverrides,
              status: 'active' as const,
              invitedBy: invitation.createdBy,
            },
            session,
          );

          return {
            accepted: true as const,
            email,
            userId: user.id,
          };
        });
      } catch (error) {
        if (error instanceof DuplicateEmailError) {
          throw new StaffConflictError();
        }
        throw error;
      }
    },

    async listStaff(principal: AuthenticatedPrincipal) {
      const context = await ownerHostel(principal);

      const profiles = await connection
        .collection<StaffProfileRecord & Document>('staff_profiles')
        .find({
          hostelId: context.hostelId,
          tenantId: context.tenantId,
          branchId: context.branchId,
        })
        .sort({ createdAt: -1 })
        .toArray();

      const staff = await Promise.all(
        profiles.map(async (profile) => {
          const userId = profile['userId'];
          if (!(userId instanceof mongoose.Types.ObjectId)) return null;

          const user = await authStore.findUserById(userId.toHexString());
          if (user === null || user.role !== 'staff') return null;

          return {
            id: user.id,
            email: user.email,
            phone: user.phone,
            role: profile['role'],
            status: profile['status'],
            permissions: user.permissions,
            permissionOverrides: profile['permissionOverrides'] ?? {},
            branchId: context.branchId.toHexString(),
          };
        }),
      );

      return staff.filter((item) => item !== null);
    },

    /** Updates role and effective permissions. A user cannot edit their own access. */
    async updateAccess(
      principal: AuthenticatedPrincipal,
      input: {
        userId: string;
        role: StaffRole;
        permissionOverrides: StaffPermissionOverrides;
      },
    ) {
      const context = await ownerHostel(principal);

      if (!mongoose.Types.ObjectId.isValid(input.userId) || input.userId === principal.userId) {
        throw new StaffAccessDeniedError();
      }

      const targetId = new mongoose.Types.ObjectId(input.userId);
      const permissions = effectivePermissions(input.role, input.permissionOverrides);

      return runInTransaction(connection, async (session) => {
        if (!(await validateActiveScope(context.tenantId, context.branchId, session))) {
          throw new StaffAccessDeniedError();
        }

        const profile = await stores.updateProfileAccess(
          {
            userId: targetId,
            tenantId: context.tenantId,
            branchId: context.branchId,
            role: input.role,
            permissionOverrides: input.permissionOverrides,
          },
          session,
        );

        if (profile === null || profile.hostelId.toHexString() !== context.hostelId.toHexString()) {
          throw new StaffAccessDeniedError();
        }

        const result = await User.updateOne(
          { _id: targetId, role: 'staff' },
          {
            $set: { permissions },
            $inc: { tokenVersion: 1 },
          },
          { session },
        ).exec();

        if (result.matchedCount !== 1) {
          throw new StaffAccessDeniedError();
        }

        return {
          updated: true as const,
          userId: input.userId,
          role: input.role,
          permissions,
        };
      });
    },

    /** Suspends, reactivates or deactivates a staff account. */
    async updateStatus(
      principal: AuthenticatedPrincipal,
      input: { userId: string; status: StaffStatus },
    ) {
      const context = await ownerHostel(principal);

      if (!mongoose.Types.ObjectId.isValid(input.userId) || input.userId === principal.userId) {
        throw new StaffAccessDeniedError();
      }

      const targetId = new mongoose.Types.ObjectId(input.userId);

      return runInTransaction(connection, async (session) => {
        if (!(await validateActiveScope(context.tenantId, context.branchId, session))) {
          throw new StaffAccessDeniedError();
        }

        const profile = await stores.updateProfileStatus(
          {
            userId: targetId,
            tenantId: context.tenantId,
            branchId: context.branchId,
            status: input.status,
          },
          session,
        );

        if (profile === null || profile.hostelId.toHexString() !== context.hostelId.toHexString()) {
          throw new StaffAccessDeniedError();
        }

        const userStatus = input.status === 'active' ? 'active' : 'disabled';

        const result = await User.updateOne(
          { _id: targetId, role: 'staff' },
          {
            $set: { status: userStatus },
            $inc: { tokenVersion: 1 },
          },
          { session },
        ).exec();

        if (result.matchedCount !== 1) {
          throw new StaffAccessDeniedError();
        }

        return {
          updated: true as const,
          userId: input.userId,
          status: input.status,
        };
      });
    },
  };
}

export type StaffService = ReturnType<typeof createStaffService>;
