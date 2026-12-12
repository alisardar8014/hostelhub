import mongoose from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import type { ClientSession, Connection, Model, Types } from 'mongoose';
import type { PermissionKey, StaffRole } from '@hostelhub/contracts';

export const STAFF_INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

export type StaffStatus = 'active' | 'suspended' | 'deactivated';
export type PermissionEffect = 'allow' | 'deny';
export type StaffPermissionOverrides = Partial<Record<PermissionKey, PermissionEffect>>;

export interface StaffProfileDocument {
  userId: Types.ObjectId;
  hostelId: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  role: StaffRole;
  permissionOverrides: StaffPermissionOverrides;
  status: StaffStatus;
  invitedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewStaffProfile {
  userId: Types.ObjectId;
  hostelId: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  role: StaffRole;
  permissionOverrides: StaffPermissionOverrides;
  status?: StaffStatus;
  invitedBy: Types.ObjectId;
}

export interface StaffInvitationDocument {
  hostelId: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  email: string;
  name: string;
  phone: string | null;
  role: StaffRole;
  permissionOverrides: StaffPermissionOverrides;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  revokedAt: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewStaffInvitation {
  hostelId: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  email: string;
  name: string;
  phone?: string | null;
  role: StaffRole;
  permissionOverrides: StaffPermissionOverrides;
  tokenHash: string;
  expiresAt: Date;
  createdBy: Types.ObjectId;
}

export interface StaffProfileRecord extends StaffProfileDocument {
  _id: Types.ObjectId;
}

export interface StaffInvitationRecord extends StaffInvitationDocument {
  _id: Types.ObjectId;
}

/** Generate a 256-bit URL-safe invitation token. Never persist or log it. */
export function generateStaffInvitationToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Only the SHA-256 hash of the invitation token may be stored. */
export function hashStaffInvitationToken(token: string): string {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) {
    throw new Error('Invalid staff invitation token.');
  }

  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function createStaffProfileModel(connection: Connection): Model<StaffProfileDocument> {
  const existing = connection.models['StaffProfile'] as Model<StaffProfileDocument> | undefined;

  if (existing) return existing;

  const schema = new mongoose.Schema<StaffProfileDocument>(
    {
      userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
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
      role: {
        type: String,
        enum: ['manager', 'accountant', 'warden', 'custom'],
        required: true,
      },
      permissionOverrides: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
      status: {
        type: String,
        enum: ['active', 'suspended', 'deactivated'],
        default: 'active',
        required: true,
      },
      invitedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
    },
    {
      timestamps: true,
      collection: 'staff_profiles',
      strict: 'throw',
    },
  );

  schema.index({ userId: 1 }, { unique: true, name: 'staff_profile_user_unique' });
  schema.index({ tenantId: 1, branchId: 1, status: 1 }, { name: 'staff_profile_branch_status' });
  schema.index({ hostelId: 1, status: 1 }, { name: 'staff_profile_hostel_status' });

  return connection.model<StaffProfileDocument>('StaffProfile', schema);
}

export function createStaffInvitationModel(connection: Connection): Model<StaffInvitationDocument> {
  const existing = connection.models['StaffInvitation'] as
    Model<StaffInvitationDocument> | undefined;

  if (existing) return existing;

  const schema = new mongoose.Schema<StaffInvitationDocument>(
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
      name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
      },
      phone: {
        type: String,
        default: null,
        maxlength: 30,
      },
      role: {
        type: String,
        enum: ['manager', 'accountant', 'warden', 'custom'],
        required: true,
      },
      permissionOverrides: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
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
      collection: 'staff_invitations',
      strict: 'throw',
    },
  );

  schema.index({ tokenHash: 1 }, { unique: true, name: 'staff_invitation_token_hash_unique' });
  schema.index(
    { tenantId: 1, branchId: 1, email: 1, createdAt: -1 },
    { name: 'staff_invitation_branch_email' },
  );
  schema.index(
    { hostelId: 1, consumedAt: 1, revokedAt: 1, expiresAt: 1 },
    { name: 'staff_invitation_hostel_state' },
  );

  // No TTL index: retain expired/revoked invitations for audit.
  return connection.model<StaffInvitationDocument>('StaffInvitation', schema);
}

export function createStaffStores(connection: Connection) {
  const StaffProfile = createStaffProfileModel(connection);
  const StaffInvitation = createStaffInvitationModel(connection);

  return {
    async initialize(): Promise<void> {
      await Promise.all([StaffProfile.init(), StaffInvitation.init()]);
    },

    async createProfile(
      input: NewStaffProfile,
      session: ClientSession,
    ): Promise<StaffProfileRecord> {
      const [created] = await StaffProfile.create(
        [{ ...input, status: input.status ?? 'active' }],
        { session },
      );

      if (!created) {
        throw new Error('Staff profile creation returned no record.');
      }

      return created.toObject();
    },

    async findProfileByUserId(
      userId: Types.ObjectId,
      session?: ClientSession,
    ): Promise<StaffProfileRecord | null> {
      let query = StaffProfile.findOne({ userId });
      if (session) query = query.session(session);

      const profile = await query.exec();
      return profile ? profile.toObject() : null;
    },

    async updateProfileAccess(
      input: {
        userId: Types.ObjectId;
        tenantId: Types.ObjectId;
        branchId: Types.ObjectId;
        role: StaffRole;
        permissionOverrides: StaffPermissionOverrides;
        status?: StaffStatus;
      },
      session: ClientSession,
    ): Promise<StaffProfileRecord | null> {
      const update: Record<string, unknown> = {
        role: input.role,
        permissionOverrides: input.permissionOverrides,
      };

      if (input.status !== undefined) update['status'] = input.status;

      const profile = await StaffProfile.findOneAndUpdate(
        {
          userId: input.userId,
          tenantId: input.tenantId,
          branchId: input.branchId,
        },
        { $set: update },
        { returnDocument: 'after', runValidators: true, session },
      ).exec();

      return profile ? profile.toObject() : null;
    },

    async updateProfileStatus(
      input: {
        userId: Types.ObjectId;
        tenantId: Types.ObjectId;
        branchId: Types.ObjectId;
        status: StaffStatus;
      },
      session: ClientSession,
    ): Promise<StaffProfileRecord | null> {
      const profile = await StaffProfile.findOneAndUpdate(
        {
          userId: input.userId,
          tenantId: input.tenantId,
          branchId: input.branchId,
        },
        { $set: { status: input.status } },
        { returnDocument: 'after', runValidators: true, session },
      ).exec();

      return profile ? profile.toObject() : null;
    },
    async createInvitation(
      input: NewStaffInvitation,
      session: ClientSession,
    ): Promise<StaffInvitationRecord> {
      const [created] = await StaffInvitation.create([input], { session });

      if (!created) {
        throw new Error('Staff invitation creation returned no record.');
      }

      return created.toObject();
    },

    async findLatestInvitation(
      input: {
        hostelId: Types.ObjectId;
        branchId: Types.ObjectId;
        email: string;
      },
      session?: ClientSession,
    ): Promise<StaffInvitationRecord | null> {
      let query = StaffInvitation.findOne(input).sort({ createdAt: -1 });
      if (session) query = query.session(session);

      const invitation = await query.exec();
      return invitation ? invitation.toObject() : null;
    },

    async revokeUnusedInvitations(
      input: {
        hostelId: Types.ObjectId;
        branchId: Types.ObjectId;
        email: string;
      },
      now: Date,
      session: ClientSession,
    ): Promise<void> {
      await StaffInvitation.updateMany(
        { ...input, consumedAt: null, revokedAt: null },
        { $set: { revokedAt: now } },
        { session },
      ).exec();
    },

    /** Atomic one-time consumption; call inside the account-creation transaction. */
    async consumeInvitation(
      tokenHash: string,
      now: Date,
      session: ClientSession,
    ): Promise<StaffInvitationRecord | null> {
      const invitation = await StaffInvitation.findOneAndUpdate(
        {
          tokenHash,
          consumedAt: null,
          revokedAt: null,
          expiresAt: { $gt: now },
        },
        { $set: { consumedAt: now } },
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

export type StaffStores = ReturnType<typeof createStaffStores>;
