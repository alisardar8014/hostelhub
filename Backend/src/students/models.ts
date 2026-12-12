import mongoose from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import type { ClientSession, Connection, Model, Types } from 'mongoose';

export const STUDENT_INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

export interface StudentInvitationDocument {
  residentId: Types.ObjectId;
  hostelId: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  revokedAt: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewStudentInvitation {
  residentId: Types.ObjectId;
  hostelId: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  createdBy: Types.ObjectId;
}

export interface StudentInvitationRecord extends StudentInvitationDocument {
  _id: Types.ObjectId;
}

export function generateStudentInvitationToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashStudentInvitationToken(token: string): string {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) {
    throw new Error('Invalid student invitation token.');
  }

  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function createStudentInvitationModel(
  connection: Connection,
): Model<StudentInvitationDocument> {
  const existing = connection.models['StudentInvitation'] as
    Model<StudentInvitationDocument> | undefined;

  if (existing) return existing;

  const schema = new mongoose.Schema<StudentInvitationDocument>(
    {
      residentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Resident',
        required: true,
      },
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
      revokedAt: {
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
      collection: 'student_invitations',
      strict: 'throw',
    },
  );

  schema.index({ tokenHash: 1 }, { unique: true, name: 'student_invitation_token_hash_unique' });

  schema.index({ residentId: 1, createdAt: -1 }, { name: 'student_invitation_resident_created' });

  schema.index(
    { tenantId: 1, branchId: 1, hostelId: 1, expiresAt: 1 },
    { name: 'student_invitation_scope_expiry' },
  );

  // No TTL index: expired and revoked invitations remain available for audit.
  return connection.model<StudentInvitationDocument>('StudentInvitation', schema);
}

export function createStudentInvitationStores(connection: Connection) {
  const Invitation = createStudentInvitationModel(connection);

  return {
    async initialize(): Promise<void> {
      await Invitation.init();
    },

    async revokeUnusedInvitations(
      residentId: Types.ObjectId,
      now: Date,
      session: ClientSession,
    ): Promise<void> {
      await Invitation.updateMany(
        {
          residentId,
          consumedAt: null,
          revokedAt: null,
        },
        {
          $set: { revokedAt: now },
        },
        { session },
      ).exec();
    },

    async createInvitation(
      input: NewStudentInvitation,
      session: ClientSession,
    ): Promise<StudentInvitationRecord> {
      const [created] = await Invitation.create([input], { session });

      if (!created) {
        throw new Error('Student invitation creation returned no record.');
      }

      return created.toObject();
    },

    async consumeInvitation(
      tokenHash: string,
      now: Date,
      session: ClientSession,
    ): Promise<StudentInvitationRecord | null> {
      const invitation = await Invitation.findOneAndUpdate(
        {
          tokenHash,
          consumedAt: null,
          revokedAt: null,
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

export type StudentInvitationStores = ReturnType<typeof createStudentInvitationStores>;
