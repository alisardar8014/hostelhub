import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import type { ClientSession, Connection, Model, Types } from 'mongoose';

export const OWNER_INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

export interface OwnerInvitationDocument {
  hostelId: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewOwnerInvitation {
  hostelId: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  createdBy: Types.ObjectId;
}

export interface OwnerInvitationRecord extends OwnerInvitationDocument {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Generates a 256-bit URL-safe token.
 * The caller may return the raw token once to the authorized Super Admin.
 * Never persist or log this raw value.
 */
export function generateOwnerInvitationToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Stores and looks up only the SHA-256 hash of an invitation token. */
export function hashOwnerInvitationToken(token: string): string {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) {
    throw new Error('Invalid owner invitation token.');
  }

  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function createOwnerInvitationModel(connection: Connection): Model<OwnerInvitationDocument> {
  const existing = connection.models['OwnerInvitation'] as
    Model<OwnerInvitationDocument> | undefined;

  if (existing) return existing;

  const schema = new mongoose.Schema<OwnerInvitationDocument>(
    {
      hostelId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Hostel',
        required: true,
      },
      tenantId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Tenant',
        required: true,
      },
      branchId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Branch',
        required: true,
      },
      email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        maxlength: 254,
      },
      tokenHash: {
        type: String,
        required: true,
        minlength: 64,
        maxlength: 64,
        match: /^[a-f0-9]{64}$/,
      },
      expiresAt: {
        type: Date,
        required: true,
      },
      consumedAt: {
        type: Date,
        default: null,
      },
      createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
    },
    {
      timestamps: true,
      collection: 'owner_invitations',
      strict: 'throw',
    },
  );

  // A token hash can identify only one invitation.
  schema.index({ tokenHash: 1 }, { unique: true, name: 'owner_invitation_token_hash_unique' });

  // Supports administrative lookup by hostel and invitation state.
  schema.index(
    { hostelId: 1, consumedAt: 1, expiresAt: 1 },
    { name: 'owner_invitation_hostel_state' },
  );

  // Deliberately no TTL index: expired invitations remain available for audit.
  return connection.model<OwnerInvitationDocument>('OwnerInvitation', schema);
}

export function createOwnerInvitationStore(connection: Connection) {
  const OwnerInvitation = createOwnerInvitationModel(connection);

  return {
    async initialize(): Promise<void> {
      await OwnerInvitation.init();
    },

    /**
     * Invitation creation must participate in the approval transaction.
     */
    async create(
      input: NewOwnerInvitation,
      session: ClientSession,
    ): Promise<OwnerInvitationRecord> {
      const [created] = await OwnerInvitation.create([input], { session });

      if (!created) {
        throw new Error('Owner invitation creation returned no record.');
      }

      return created.toObject();
    },

    async findLatestForHostel(
      hostelId: Types.ObjectId,
      session: ClientSession,
    ): Promise<OwnerInvitationRecord | null> {
      const invitation = await OwnerInvitation.findOne({ hostelId })
        .sort({ createdAt: -1 })
        .session(session)
        .exec();

      return invitation ? invitation.toObject() : null;
    },

    async revokeUnusedForHostel(
      hostelId: Types.ObjectId,
      now: Date,
      session: ClientSession,
    ): Promise<void> {
      await OwnerInvitation.updateMany(
        { hostelId, consumedAt: null },
        { $set: { consumedAt: now } },
        { session },
      ).exec();
    },

    /**
     * Atomically consumes an invitation only if it is unused and unexpired.
     * This operation must run in the same transaction as account creation.
     */
    async consume(
      tokenHash: string,
      now: Date,
      session: ClientSession,
    ): Promise<OwnerInvitationRecord | null> {
      const invitation = await OwnerInvitation.findOneAndUpdate(
        {
          tokenHash,
          consumedAt: null,
          expiresAt: { $gt: now },
        },
        {
          $set: { consumedAt: now },
        },
        {
          returnDocument: 'after',
          runValidators: true,
          session,
        },
      ).exec();

      return invitation ? invitation.toObject() : null;
    },
  };
}

export type OwnerInvitationStore = ReturnType<typeof createOwnerInvitationStore>;
