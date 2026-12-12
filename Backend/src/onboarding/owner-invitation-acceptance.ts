import { Types } from 'mongoose';
import type { ClientSession, Connection } from 'mongoose';
import { runInTransaction } from '../db/transaction.js';
import { createHostelModel } from '../hostels/model.js';
import { createTenantModel, createBranchModel } from '../tenancy/models.js';
import { createMongoAuthStore } from '../auth/mongo-store.js';
import type { MongoAuthStore } from '../auth/mongo-store.js';
import { createPasswordHasher } from '../auth/password.js';
import type { PasswordHasher } from '../auth/password.js';
import { validateNewPassword } from '../auth/password.js';
import { DuplicateEmailError } from '../auth/store.js';
import { createOwnerInvitationStore, hashOwnerInvitationToken } from './owner-invitations.js';

export class OwnerInvitationInvalidError extends Error {
  constructor() {
    super('This invitation is invalid or expired.');
    this.name = 'OwnerInvitationInvalidError';
  }
}

export class OwnerInvitationConflictError extends Error {
  constructor() {
    super('An account already exists for this owner email.');
    this.name = 'OwnerInvitationConflictError';
  }
}

export class OwnerInvitationPasswordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OwnerInvitationPasswordError';
  }
}

export interface AcceptOwnerInvitationInput {
  token: string;
  password: string;
}

export interface OwnerInvitationAcceptanceOptions {
  connection: Connection;
  authStore: MongoAuthStore;
  hasher: PasswordHasher;
  clock?: () => Date;
}

export function createOwnerInvitationAcceptanceService(options: OwnerInvitationAcceptanceOptions) {
  const { connection, authStore, hasher } = options;
  const clock = options.clock ?? (() => new Date());

  const Hostel = createHostelModel(connection);
  const Tenant = createTenantModel(connection);
  const Branch = createBranchModel(connection);
  const invitations = createOwnerInvitationStore(connection);

  return {
    async initialize(): Promise<void> {
      await Promise.all([Hostel.init(), Tenant.init(), Branch.init(), invitations.initialize()]);
    },

    async accept(input: AcceptOwnerInvitationInput) {
      if (typeof input.token !== 'string' || input.token.length < 20 || input.token.length > 200) {
        throw new OwnerInvitationInvalidError();
      }

      if (typeof input.password !== 'string' || input.password.length > 128) {
        throw new OwnerInvitationPasswordError(
          'Password must contain between 12 and 128 characters.',
        );
      }

      const tokenHash = hashOwnerInvitationToken(input.token);
      const now = clock();

      try {
        return await runInTransaction(connection, async (session: ClientSession) => {
          const invitation = await invitations.consume(tokenHash, now, session);

          if (invitation === null) {
            throw new OwnerInvitationInvalidError();
          }

          const email = invitation.email.trim().toLowerCase();
          const passwordError = validateNewPassword(input.password, email);

          if (passwordError !== null) {
            throw new OwnerInvitationPasswordError(passwordError);
          }

          if (
            !(invitation.tenantId instanceof Types.ObjectId) ||
            !(invitation.branchId instanceof Types.ObjectId) ||
            !(invitation.hostelId instanceof Types.ObjectId)
          ) {
            throw new OwnerInvitationInvalidError();
          }

          const tenant = await Tenant.findById(invitation.tenantId).session(session).lean().exec();

          const branch = await Branch.findOne({
            _id: invitation.branchId,
            tenantId: invitation.tenantId,
            status: 'active',
          })
            .session(session)
            .lean()
            .exec();

          if (tenant === null || branch === null || tenant.status !== 'trial') {
            throw new OwnerInvitationInvalidError();
          }

          const passwordHash = await hasher.hash(input.password);

          const user = await authStore.createUserInSession(
            {
              email,
              passwordHash,
              role: 'owner',
              tenantId: invitation.tenantId.toHexString(),
              branchId: invitation.branchId.toHexString(),
              branchIds: [invitation.branchId.toHexString()],
            },
            session,
          );

          const linkedHostel = await Hostel.findOneAndUpdate(
            {
              _id: invitation.hostelId,
              status: 'active',
              ownerUserId: null,
              ownerEmail: email,
            },
            {
              $set: {
                ownerUserId: new Types.ObjectId(user.id),
                tenantId: invitation.tenantId,
                branchId: invitation.branchId,
              },
            },
            {
              session,
              returnDocument: 'after',
              runValidators: true,
            },
          )
            .lean()
            .exec();

          if (linkedHostel === null) {
            throw new OwnerInvitationInvalidError();
          }

          return {
            accepted: true as const,
            email,
            userId: user.id,
          };
        });
      } catch (error) {
        if (error instanceof DuplicateEmailError) {
          throw new OwnerInvitationConflictError();
        }
        throw error;
      }
    },
  };
}

export type OwnerInvitationAcceptanceService = ReturnType<
  typeof createOwnerInvitationAcceptanceService
>;

/** Convenience factory for production wiring. */
export function createDefaultOwnerInvitationAcceptanceService(
  connection: Connection,
  authStore: MongoAuthStore = createMongoAuthStore(connection),
  hasher: PasswordHasher = createPasswordHasher(),
  clock?: () => Date,
): OwnerInvitationAcceptanceService {
  return createOwnerInvitationAcceptanceService({
    connection,
    authStore,
    hasher,
    ...(clock === undefined ? {} : { clock }),
  });
}
