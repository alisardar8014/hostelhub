import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import { runInTransaction } from '../db/transaction.js';
import { createHostelModel } from '../hostels/model.js';
import { createTenantModel, createBranchModel } from '../tenancy/models.js';
import {
  OWNER_INVITATION_TTL_MS,
  createOwnerInvitationStore,
  generateOwnerInvitationToken,
  hashOwnerInvitationToken,
} from './owner-invitations.js';

export class OwnerApprovalConflictError extends Error {
  constructor() {
    super('This hostel is no longer pending approval.');
    this.name = 'OwnerApprovalConflictError';
  }
}

export type OwnerApprovalEmailStatus = 'sent' | 'failed' | 'not_configured';

export interface OwnerApprovalResult {
  hostelId: string;
  tenantId: string;
  branchId: string;
  tenantName: string;
  ownerEmail: string;
  expiresAt: Date;
  emailStatus: OwnerApprovalEmailStatus | null;
  invitationToken: string | null;
}
export function createTenantSlug(name: string, hostelId: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');

  const safeBase = base || 'hostel';
  return `${safeBase}-${hostelId.slice(-8).toLowerCase()}`;
}

export function createOwnerApprovalService(
  connection: Connection,
  clock: () => Date = () => new Date(),
  sendInvitationEmail?: (input: {
    to: string;
    token: string;
    expiresAt: Date;
  }) => Promise<'sent' | 'failed' | 'not_configured'>,
) {
  const Hostel = createHostelModel(connection);
  const Tenant = createTenantModel(connection);
  const Branch = createBranchModel(connection);
  const invitations = createOwnerInvitationStore(connection);

  return {
    async initialize(): Promise<void> {
      await Promise.all([Hostel.init(), Tenant.init(), Branch.init(), invitations.initialize()]);
    },

    async generateInvitation(hostelId: string, reviewerId: string) {
      if (!Types.ObjectId.isValid(hostelId) || !Types.ObjectId.isValid(reviewerId)) {
        throw new Error('Invalid hostel or reviewer ID.');
      }

      const hostelObjectId = new Types.ObjectId(hostelId);
      const reviewerObjectId = new Types.ObjectId(reviewerId);
      const invitationToken = generateOwnerInvitationToken();
      const tokenHash = hashOwnerInvitationToken(invitationToken);
      const now = clock();
      const expiresAt = new Date(now.getTime() + OWNER_INVITATION_TTL_MS);

      const result = await runInTransaction(connection, async (session) => {
        const hostel = await Hostel.findOne({
          _id: hostelObjectId,
          status: 'active',
          ownerUserId: null,
        })
          .session(session)
          .lean()
          .exec();

        if (!hostel) throw new OwnerApprovalConflictError();

        const previous = await invitations.findLatestForHostel(hostelObjectId, session);
        const tenantId = hostel.tenantId ?? previous?.tenantId;
        const branchId = hostel.branchId ?? previous?.branchId;

        if (!tenantId || !branchId) {
          throw new Error('Tenant or branch information is missing for this hostel.');
        }

        await invitations.revokeUnusedForHostel(hostelObjectId, now, session);

        await invitations.create(
          {
            hostelId: hostelObjectId,
            tenantId,
            branchId,
            email: hostel.ownerEmail,
            tokenHash,
            expiresAt,
            createdBy: reviewerObjectId,
          },
          session,
        );

        const updated = await Hostel.findOneAndUpdate(
          { _id: hostelObjectId, status: 'active', ownerUserId: null },
          { $set: { tenantId, branchId } },
          { session, returnDocument: 'after', runValidators: true },
        ).exec();

        if (!updated) throw new OwnerApprovalConflictError();

        return {
          hostelId: hostelObjectId.toHexString(),
          tenantId: tenantId.toString(),
          branchId: branchId.toString(),
          tenantName: hostel.name,
          ownerEmail: hostel.ownerEmail,
          expiresAt,
        };
      });

      let emailStatus: OwnerApprovalEmailStatus = 'not_configured';

      if (sendInvitationEmail) {
        try {
          emailStatus = await sendInvitationEmail({
            to: result.ownerEmail,
            token: invitationToken,
            expiresAt,
          });
        } catch {
          emailStatus = 'failed';
        }
      }

      return { ...result, emailStatus, invitationToken };
    },

    async approve(hostelId: string, reviewerId: string): Promise<OwnerApprovalResult> {
      if (!Types.ObjectId.isValid(hostelId) || !Types.ObjectId.isValid(reviewerId)) {
        throw new Error('Invalid hostel or reviewer ID.');
      }

      const hostelObjectId = new Types.ObjectId(hostelId);
      const reviewerObjectId = new Types.ObjectId(reviewerId);

      // The raw token exists only in memory and is returned once after commit.
      const invitationToken = generateOwnerInvitationToken();
      const tokenHash = hashOwnerInvitationToken(invitationToken);
      const now = clock();
      const expiresAt = new Date(now.getTime() + OWNER_INVITATION_TTL_MS);

      const result = await runInTransaction(connection, async (session) => {
        const hostel = await Hostel.findOne({
          _id: hostelObjectId,
          status: 'pending',
          ownerUserId: null,
        })
          .session(session)
          .lean()
          .exec();

        if (hostel === null) {
          throw new OwnerApprovalConflictError();
        }

        const tenantSlug = createTenantSlug(hostel.name, hostelObjectId.toHexString());

        const [tenant] = await Tenant.create(
          [
            {
              name: hostel.name,
              slug: tenantSlug,
              status: 'trial',
              trialEndsAt: null,
            },
          ],
          { session },
        );

        if (!tenant) {
          throw new Error('Tenant creation returned no record.');
        }

        const [branch] = await Branch.create(
          [
            {
              tenantId: tenant._id,
              name: 'Main Branch',
              code: 'MAIN',
              status: 'active',
              addressLine: hostel.address.addressLine,
              city: hostel.address.city,
              province: hostel.address.province,
            },
          ],
          { session },
        );

        if (!branch) {
          throw new Error('Main branch creation returned no record.');
        }

        await invitations.create(
          {
            hostelId: hostelObjectId,
            tenantId: tenant._id,
            branchId: branch._id,
            email: hostel.ownerEmail,
            tokenHash,
            expiresAt,
            createdBy: reviewerObjectId,
          },
          session,
        );

        // Conditional update prevents a second approval from changing the same hostel.
        const approved = await Hostel.findOneAndUpdate(
          {
            _id: hostelObjectId,
            status: 'pending',
            ownerUserId: null,
          },
          {
            $set: {
              status: 'active',
              tenantId: tenant._id,
              branchId: branch._id,
              reviewedBy: reviewerObjectId,
              reviewedAt: now,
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

        if (approved === null) {
          throw new OwnerApprovalConflictError();
        }

        return {
          hostelId: hostelObjectId.toHexString(),
          tenantId: tenant._id.toHexString(),
          branchId: branch._id.toHexString(),
          tenantName: tenant.name,
          ownerEmail: hostel.ownerEmail,
          expiresAt,
        };
      });

      if (sendInvitationEmail !== undefined) {
        let emailStatus: 'sent' | 'failed' | 'not_configured';

        try {
          emailStatus = await sendInvitationEmail({
            to: result.ownerEmail,
            token: invitationToken,
            expiresAt: result.expiresAt,
          });
        } catch {
          // Approval is already committed. Email failure must not undo it.
          emailStatus = 'failed';
        }

        return {
          ...result,
          emailStatus,
          invitationToken: null,
        };
      }

      // Kept for existing isolated service tests. Production injects the
      // email callback, so the raw token is never returned by the API.
      return {
        ...result,
        emailStatus: null,
        invitationToken,
      };
    },
  };
}

export type OwnerApprovalService = ReturnType<typeof createOwnerApprovalService>;
