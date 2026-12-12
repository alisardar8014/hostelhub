import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createPasswordHasher } from '../../src/auth/password.js';
import { createMongoAuthStore } from '../../src/auth/mongo-store.js';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { runInTransaction } from '../../src/db/transaction.js';
import { createHostelModel } from '../../src/hostels/model.js';
import type { HostelDocument } from '../../src/hostels/model.js';
import { createOwnerApprovalService } from '../../src/onboarding/owner-approval.js';
import {
  createOwnerInvitationAcceptanceService,
  OwnerInvitationConflictError,
  OwnerInvitationInvalidError,
  OwnerInvitationPasswordError,
} from '../../src/onboarding/owner-invitation-acceptance.js';
import {
  createOwnerInvitationModel,
  hashOwnerInvitationToken,
} from '../../src/onboarding/owner-invitations.js';
import { createBranchModel, createTenantModel } from '../../src/tenancy/models.js';
import { startReplSet } from '../helpers/mongo-replset.js';

describe('Owner invitation acceptance integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Hostel: Model<HostelDocument>;
  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Invitation: ReturnType<typeof createOwnerInvitationModel>;

  let authStore: ReturnType<typeof createMongoAuthStore>;
  let hasher: ReturnType<typeof createPasswordHasher>;

  let approvalService: ReturnType<typeof createOwnerApprovalService>;
  let acceptanceService: ReturnType<typeof createOwnerInvitationAcceptanceService>;

  const validPassword = 'S3cure-Owner-Pass-2026!';

  beforeAll(async () => {
    replSet = await startReplSet();

    database = createDatabase(replSet.getUri('hostelhub_owner_acceptance_integration'));

    await database.connect();

    Hostel = createHostelModel(database.connection);
    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Invitation = createOwnerInvitationModel(database.connection);

    authStore = createMongoAuthStore(database.connection);

    hasher = createPasswordHasher({
      memoryKiB: 8192,
      passes: 1,
      parallelism: 1,
    });

    approvalService = createOwnerApprovalService(database.connection);

    acceptanceService = createOwnerInvitationAcceptanceService({
      connection: database.connection,
      authStore,
      hasher,
    });

    await Promise.all([
      authStore.initialize(),
      approvalService.initialize(),
      acceptanceService.initialize(),
    ]);
  }, 180000);

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createApprovedInvitation(name: string) {
    const email = `owner-${new Types.ObjectId().toHexString()}@example.com`;

    const hostel = await Hostel.create({
      name,
      type: 'boys',
      ownerName: 'Integration Owner',
      ownerEmail: email,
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

    const approval = await approvalService.approve(
      hostel._id.toHexString(),
      new Types.ObjectId().toHexString(),
    );

    if (approval.invitationToken === null) {
      throw new Error('Expected the isolated approval service to return its invitation token.');
    }

    return {
      hostelId: hostel._id,
      email,
      token: approval.invitationToken,
      tenantId: approval.tenantId,
      branchId: approval.branchId,
    };
  }

  it('creates the owner account and links it to the approved hostel', async () => {
    const invitation = await createApprovedInvitation('Successful Acceptance Hostel');

    const result = await acceptanceService.accept({
      token: invitation.token,
      password: validPassword,
    });

    expect(result.accepted).toBe(true);
    expect(result.email).toBe(invitation.email);

    const user = await authStore.findUserByEmail(invitation.email);

    expect(user).not.toBeNull();
    expect(user?.role).toBe('owner');
    expect(user?.tenantId).toBe(invitation.tenantId);
    expect(user?.branchId).toBe(invitation.branchId);

    expect(await hasher.verify(validPassword, user!.passwordHash)).toBe(true);

    const hostel = await Hostel.findById(invitation.hostelId).lean().exec();

    expect(hostel?.ownerUserId?.toHexString()).toBe(result.userId);

    const storedInvitation = await Invitation.findOne({
      tokenHash: hashOwnerInvitationToken(invitation.token),
    })
      .lean()
      .exec();

    expect(storedInvitation?.consumedAt).toBeInstanceOf(Date);

    const tenant = await Tenant.findById(invitation.tenantId).lean().exec();
    const branch = await Branch.findById(invitation.branchId).lean().exec();

    expect(tenant?.status).toBe('trial');
    expect(branch?.status).toBe('active');
  });

  it('rejects an expired invitation without creating an account', async () => {
    const invitation = await createApprovedInvitation('Expired Invitation Hostel');

    await Invitation.updateOne(
      { tokenHash: hashOwnerInvitationToken(invitation.token) },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );

    await expect(
      acceptanceService.accept({
        token: invitation.token,
        password: validPassword,
      }),
    ).rejects.toBeInstanceOf(OwnerInvitationInvalidError);

    expect(await authStore.findUserByEmail(invitation.email)).toBeNull();

    const storedInvitation = await Invitation.findOne({
      tokenHash: hashOwnerInvitationToken(invitation.token),
    })
      .lean()
      .exec();

    expect(storedInvitation?.consumedAt).toBeNull();
  });

  it('rejects reuse of an invitation after successful acceptance', async () => {
    const invitation = await createApprovedInvitation('Reused Invitation Hostel');

    const first = await acceptanceService.accept({
      token: invitation.token,
      password: validPassword,
    });

    await expect(
      acceptanceService.accept({
        token: invitation.token,
        password: validPassword,
      }),
    ).rejects.toBeInstanceOf(OwnerInvitationInvalidError);

    const user = await authStore.findUserByEmail(invitation.email);

    expect(user?.id).toBe(first.userId);
  });

  it('rolls back invitation consumption when the password is invalid', async () => {
    const invitation = await createApprovedInvitation('Weak Password Hostel');

    await expect(
      acceptanceService.accept({
        token: invitation.token,
        password: 'weak',
      }),
    ).rejects.toBeInstanceOf(OwnerInvitationPasswordError);

    const storedInvitation = await Invitation.findOne({
      tokenHash: hashOwnerInvitationToken(invitation.token),
    })
      .lean()
      .exec();

    expect(storedInvitation?.consumedAt).toBeNull();
    expect(await authStore.findUserByEmail(invitation.email)).toBeNull();

    const result = await acceptanceService.accept({
      token: invitation.token,
      password: validPassword,
    });

    expect(result.accepted).toBe(true);
    expect(result.email).toBe(invitation.email);
  });

  it('rejects an existing account email and rolls back invitation consumption', async () => {
    const invitation = await createApprovedInvitation('Duplicate Email Hostel');

    const existingPasswordHash = await hasher.hash(validPassword);

    await runInTransaction(database.connection, async (session) => {
      await authStore.createUserInSession(
        {
          email: invitation.email,
          passwordHash: existingPasswordHash,
          role: 'super_admin',
        },
        session,
      );
    });

    await expect(
      acceptanceService.accept({
        token: invitation.token,
        password: validPassword,
      }),
    ).rejects.toBeInstanceOf(OwnerInvitationConflictError);

    const existingUser = await authStore.findUserByEmail(invitation.email);

    expect(existingUser?.role).toBe('super_admin');

    const storedInvitation = await Invitation.findOne({
      tokenHash: hashOwnerInvitationToken(invitation.token),
    })
      .lean()
      .exec();

    expect(storedInvitation?.consumedAt).toBeNull();

    const hostel = await Hostel.findById(invitation.hostelId).lean().exec();

    expect(hostel?.ownerUserId).toBeNull();
  });

  it('rolls back account creation and invitation consumption if the hostel no longer matches', async () => {
    const invitation = await createApprovedInvitation('Hostel Mismatch Rollback');

    await Hostel.updateOne(
      { _id: invitation.hostelId },
      { $set: { ownerEmail: 'changed-owner@example.com' } },
    );

    await expect(
      acceptanceService.accept({
        token: invitation.token,
        password: validPassword,
      }),
    ).rejects.toBeInstanceOf(OwnerInvitationInvalidError);

    expect(await authStore.findUserByEmail(invitation.email)).toBeNull();

    const storedInvitation = await Invitation.findOne({
      tokenHash: hashOwnerInvitationToken(invitation.token),
    })
      .lean()
      .exec();

    expect(storedInvitation?.consumedAt).toBeNull();

    const hostel = await Hostel.findById(invitation.hostelId).lean().exec();

    expect(hostel?.ownerUserId).toBeNull();
  });
});
