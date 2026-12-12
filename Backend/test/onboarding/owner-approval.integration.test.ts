import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createHostelModel, type HostelDocument } from '../../src/hostels/model.js';
import { createTenantModel, createBranchModel } from '../../src/tenancy/models.js';
import {
  createOwnerApprovalService,
  createTenantSlug,
  OwnerApprovalConflictError,
} from '../../src/onboarding/owner-approval.js';
import {
  createOwnerInvitationModel,
  hashOwnerInvitationToken,
} from '../../src/onboarding/owner-invitations.js';
import { startReplSet } from '../helpers/mongo-replset.js';

describe('Owner approval transaction integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Hostel: Model<HostelDocument>;
  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Invitation: ReturnType<typeof createOwnerInvitationModel>;
  let service: ReturnType<typeof createOwnerApprovalService>;

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_owner_approval_integration'));
    await database.connect();

    Hostel = createHostelModel(database.connection);
    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Invitation = createOwnerInvitationModel(database.connection);

    service = createOwnerApprovalService(database.connection);
    await service.initialize();
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createPendingHostel(name: string) {
    return Hostel.create({
      name,
      type: 'boys',
      ownerName: 'Integration Owner',
      ownerEmail: `owner-${new Types.ObjectId().toHexString()}@example.com`,
      ownerPhone: '03001234567',
      ownerUserId: null,
      address: {
        addressLine: 'Integration Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 50,
      status: 'pending',
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
    });
  }

  it('creates tenant, Main Branch and hashed owner invitation while approving the hostel', async () => {
    const hostel = await createPendingHostel('Approval Success Hostel');
    const reviewerId = new Types.ObjectId();

    const result = await service.approve(hostel._id.toHexString(), reviewerId.toHexString());

    const updatedHostel = await Hostel.findById(hostel._id).lean().exec();
    const tenant = await Tenant.findById(result.tenantId).lean().exec();
    const branch = await Branch.findById(result.branchId).lean().exec();
    const invitation = await Invitation.findOne({
      hostelId: hostel._id,
    })
      .lean()
      .exec();

    expect(updatedHostel?.status).toBe('active');
    expect(updatedHostel?.ownerUserId).toBeNull();
    expect(updatedHostel?.reviewedBy?.toString()).toBe(reviewerId.toHexString());

    expect(tenant).toMatchObject({
      name: hostel.name,
      status: 'trial',
      trialEndsAt: null,
    });

    expect(branch).toMatchObject({
      tenantId: tenant?._id,
      name: 'Main Branch',
      code: 'MAIN',
      status: 'active',
      addressLine: 'Integration Road',
      city: 'Lahore',
      province: 'Punjab',
    });

    expect(invitation).not.toBeNull();

    const invitationToken = result.invitationToken;
    if (invitationToken === null) {
      throw new Error('Expected the isolated approval service to return its invitation token.');
    }

    expect(invitation?.tokenHash).toBe(hashOwnerInvitationToken(invitationToken));
    expect(invitation).not.toHaveProperty('invitationToken');
    expect(invitation).not.toHaveProperty('token');
    expect(result.expiresAt.getTime() - Date.now()).toBeGreaterThan(47 * 60 * 60 * 1000);
    expect(result.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(48 * 60 * 60 * 1000);
    expect(result.ownerEmail).toBe(hostel.ownerEmail);
  });

  it('rejects a second approval without creating duplicate tenant, branch or invitation records', async () => {
    const hostel = await createPendingHostel('Duplicate Approval Hostel');
    const reviewerId = new Types.ObjectId();

    await service.approve(hostel._id.toHexString(), reviewerId.toHexString());

    await expect(
      service.approve(hostel._id.toHexString(), reviewerId.toHexString()),
    ).rejects.toBeInstanceOf(OwnerApprovalConflictError);

    expect(
      await Tenant.countDocuments({
        slug: createTenantSlug(hostel.name, hostel._id.toHexString()),
      }),
    ).toBe(1);
    expect(await Branch.countDocuments({ tenantId: { $exists: true } })).toBeGreaterThanOrEqual(1);
    expect(await Invitation.countDocuments({ hostelId: hostel._id })).toBe(1);
  });

  it('rolls back the hostel approval and all new records when tenant creation fails', async () => {
    const hostel = await createPendingHostel('Rollback Approval Hostel');
    const reviewerId = new Types.ObjectId();
    const slug = createTenantSlug(hostel.name, hostel._id.toHexString());

    // Force the tenant insert to fail on its unique slug index.
    const existingTenant = await Tenant.create({
      name: 'Existing Tenant',
      slug,
      status: 'trial',
      trialEndsAt: null,
    });

    await expect(
      service.approve(hostel._id.toHexString(), reviewerId.toHexString()),
    ).rejects.toThrow();

    const unchangedHostel = await Hostel.findById(hostel._id).lean().exec();

    expect(unchangedHostel?.status).toBe('pending');
    expect(unchangedHostel?.reviewedBy).toBeNull();
    expect(await Branch.countDocuments({ tenantId: existingTenant._id })).toBe(0);
    expect(await Invitation.countDocuments({ hostelId: hostel._id })).toBe(0);
    expect(await Tenant.countDocuments({ slug })).toBe(1);
  });
});
