import { Types } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createMongoAuthStore } from '../../src/auth/mongo-store.js';
import { createPasswordHasher } from '../../src/auth/password.js';
import type { AuthenticatedPrincipal } from '../../src/auth/service.js';
import { createTenantModel, createBranchModel } from '../../src/tenancy/models.js';
import { createHostelModel } from '../../src/hostels/model.js';
import {
  createStaffService,
  StaffAccessDeniedError,
  StaffInvitationInvalidError,
  StaffPasswordError,
} from '../../src/staff/service.js';
import { hashStaffInvitationToken, STAFF_INVITATION_TTL_MS } from '../../src/staff/models.js';
import type { StaffRole } from '@hostelhub/contracts';
import { startReplSet } from '../helpers/mongo-replset.js';

describe('Staff management MongoDB integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Hostel: ReturnType<typeof createHostelModel>;
  let authStore: ReturnType<typeof createMongoAuthStore>;
  let service: ReturnType<typeof createStaffService>;

  const now = new Date('2026-12-04T10:00:00.000Z');

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_staff_integration'));
    await database.connect();

    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Hostel = createHostelModel(database.connection);

    authStore = createMongoAuthStore(database.connection);

    const hasher = createPasswordHasher({
      memoryKiB: 8192,
      passes: 1,
      parallelism: 1,
    });

    service = createStaffService({
      connection: database.connection,
      authStore,
      hasher,
      clock: () => new Date(now),
    });

    await Promise.all([authStore.initialize(), service.initialize()]);
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createWorkspace() {
    const ownerId = new Types.ObjectId();

    const tenant = await Tenant.create({
      name: 'Staff Test Tenant',
      slug: `staff-${new Types.ObjectId().toString()}`,
      status: 'trial',
      trialEndsAt: new Date('2027-01-01T00:00:00.000Z'),
    });

    const branch = await Branch.create({
      tenantId: tenant._id,
      name: 'Main Branch',
      code: 'MAIN',
      status: 'active',
      city: 'Lahore',
      province: 'Punjab',
    });

    const hostel = await Hostel.create({
      name: 'Staff Test Hostel',
      type: 'boys',
      ownerName: 'Test Owner',
      ownerEmail: `owner-${ownerId.toString()}@example.com`,
      ownerPhone: '03001234567',
      ownerUserId: ownerId,
      tenantId: tenant._id,
      branchId: branch._id,
      address: {
        addressLine: 'Test Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 100,
      allocatedBeds: 0,
      status: 'active',
    });

    const principal = {
      userId: ownerId.toString(),
      email: `owner-${ownerId.toString()}@example.com`,
      role: 'owner',
      sessionFamilyId: new Types.ObjectId().toString(),
      tenantId: tenant._id.toString(),
      branchId: branch._id.toString(),
      branchIds: [branch._id.toString()],
      permissions: [],
    } as AuthenticatedPrincipal;

    return { ownerId, tenant, branch, hostel, principal };
  }

  function invitationInput(
    branchId: string,
    email = `staff-${new Types.ObjectId().toString()}@example.com`,
    role: StaffRole = 'accountant',
    permissionOverrides: Record<string, 'allow' | 'deny'> = {},
  ) {
    return {
      email,
      name: 'Test Staff Member',
      phone: '03001234567',
      branchId,
      role,
      permissionOverrides,
    };
  }

  async function inviteStaff(
    workspace: Awaited<ReturnType<typeof createWorkspace>>,
    email?: string,
    role: StaffRole = 'accountant',
    permissionOverrides: Record<string, 'allow' | 'deny'> = {},
  ) {
    return service.createInvitation(
      workspace.principal,
      invitationInput(workspace.branch._id.toString(), email, role, permissionOverrides),
    );
  }

  async function acceptInvitation(token: string) {
    return service.acceptInvitation({
      token,
      password: 'Strong-Password-2026!',
    });
  }

  it('stores only the invitation token hash, never the raw token', async () => {
    const workspace = await createWorkspace();
    const invitation = await inviteStaff(workspace);

    const stored = await database.connection
      .collection('staff_invitations')
      .findOne({ email: invitation.email });

    expect(stored).not.toBeNull();
    expect(stored?.['tokenHash']).toBe(hashStaffInvitationToken(invitation.token));
    expect(stored).not.toHaveProperty('token');
    expect(invitation.expiresAt.getTime() - now.getTime()).toBe(STAFF_INVITATION_TTL_MS);
  });

  it('accepts an invitation and creates a staff account with role permissions', async () => {
    const workspace = await createWorkspace();
    const invitation = await inviteStaff(workspace, undefined, 'accountant');

    const accepted = await acceptInvitation(invitation.token);

    expect(accepted).toMatchObject({
      accepted: true,
      email: invitation.email,
    });

    const user = await authStore.findUserById(accepted.userId);

    expect(user).not.toBeNull();
    expect(user).toMatchObject({
      role: 'staff',
      status: 'active',
      tenantId: workspace.tenant._id.toString(),
      branchId: workspace.branch._id.toString(),
    });
    expect(user?.permissions).toContain('fees.write');
    expect(user?.permissions).toContain('payments.write');

    const staff = await service.listStaff(workspace.principal);

    expect(staff).toHaveLength(1);
    expect(staff[0]).toMatchObject({
      id: accepted.userId,
      email: invitation.email,
      role: 'accountant',
      status: 'active',
    });

    const storedInvitation = await database.connection
      .collection('staff_invitations')
      .findOne({ email: invitation.email });

    expect(storedInvitation?.['consumedAt']).toBeInstanceOf(Date);
  });

  it('rejects an expired invitation', async () => {
    const workspace = await createWorkspace();
    const invitation = await inviteStaff(workspace);

    await database.connection
      .collection('staff_invitations')
      .updateOne(
        { tokenHash: hashStaffInvitationToken(invitation.token) },
        { $set: { expiresAt: new Date(now.getTime() - 1000) } },
      );

    await expect(acceptInvitation(invitation.token)).rejects.toBeInstanceOf(
      StaffInvitationInvalidError,
    );

    expect(await authStore.findUserByEmail(invitation.email)).toBeNull();
  });

  it('revokes an older unused invitation when a replacement is created', async () => {
    const workspace = await createWorkspace();
    const email = `replacement-${new Types.ObjectId().toString()}@example.com`;

    const first = await inviteStaff(workspace, email);
    const second = await inviteStaff(workspace, email);

    expect(second.token).not.toBe(first.token);

    await expect(acceptInvitation(first.token)).rejects.toBeInstanceOf(StaffInvitationInvalidError);

    const accepted = await acceptInvitation(second.token);
    expect(accepted.accepted).toBe(true);
  });

  it('does not consume an invitation when password validation fails', async () => {
    const workspace = await createWorkspace();
    const invitation = await inviteStaff(workspace);

    await expect(
      service.acceptInvitation({
        token: invitation.token,
        password: 'weak',
      }),
    ).rejects.toBeInstanceOf(StaffPasswordError);

    const stored = await database.connection
      .collection('staff_invitations')
      .findOne({ tokenHash: hashStaffInvitationToken(invitation.token) });

    expect(stored?.['consumedAt']).toBeNull();
    expect(await authStore.findUserByEmail(invitation.email)).toBeNull();

    const accepted = await acceptInvitation(invitation.token);
    expect(accepted.accepted).toBe(true);
  });

  it('rejects invitation token reuse after successful acceptance', async () => {
    const workspace = await createWorkspace();
    const invitation = await inviteStaff(workspace);

    await acceptInvitation(invitation.token);

    await expect(acceptInvitation(invitation.token)).rejects.toBeInstanceOf(
      StaffInvitationInvalidError,
    );
  });

  it('applies explicit deny and allow permission overrides', async () => {
    const workspace = await createWorkspace();

    const invitation = await inviteStaff(workspace, undefined, 'manager', {
      'fees.read': 'deny',
      'fees.write': 'allow',
    });

    const accepted = await acceptInvitation(invitation.token);
    const user = await authStore.findUserById(accepted.userId);

    expect(user?.permissions).not.toContain('fees.read');
    expect(user?.permissions).toContain('fees.write');
    expect(user?.permissions).toContain('rooms.read');
  });

  it('does not expose another hostel staff records or allow cross-hostel updates', async () => {
    const first = await createWorkspace();
    const second = await createWorkspace();

    const invitation = await inviteStaff(first);
    const accepted = await acceptInvitation(invitation.token);

    expect(await service.listStaff(second.principal)).toHaveLength(0);

    await expect(
      service.updateStatus(second.principal, {
        userId: accepted.userId,
        status: 'suspended',
      }),
    ).rejects.toBeInstanceOf(StaffAccessDeniedError);
  });

  it('prevents an owner from editing their own staff access', async () => {
    const workspace = await createWorkspace();

    await expect(
      service.updateAccess(workspace.principal, {
        userId: workspace.ownerId.toString(),
        role: 'manager',
        permissionOverrides: {},
      }),
    ).rejects.toBeInstanceOf(StaffAccessDeniedError);

    await expect(
      service.updateStatus(workspace.principal, {
        userId: workspace.ownerId.toString(),
        status: 'suspended',
      }),
    ).rejects.toBeInstanceOf(StaffAccessDeniedError);
  });

  it('updates staff permissions and increments the user token version', async () => {
    const workspace = await createWorkspace();
    const invitation = await inviteStaff(workspace);
    const accepted = await acceptInvitation(invitation.token);

    const before = await authStore.findUserById(accepted.userId);
    expect(before).not.toBeNull();

    const updated = await service.updateAccess(workspace.principal, {
      userId: accepted.userId,
      role: 'manager',
      permissionOverrides: {
        'fees.read': 'deny',
      },
    });

    expect(updated).toMatchObject({
      updated: true,
      role: 'manager',
    });
    expect(updated.permissions).not.toContain('fees.read');

    const after = await authStore.findUserById(accepted.userId);

    expect(after?.permissions).not.toContain('fees.read');
    expect(after?.permissions).toContain('rooms.write');
    expect(after?.tokenVersion).toBe((before?.tokenVersion ?? 0) + 1);
  });

  it('suspends and reactivates staff without overwriting their permissions', async () => {
    const workspace = await createWorkspace();
    const invitation = await inviteStaff(workspace);
    const accepted = await acceptInvitation(invitation.token);

    await service.updateAccess(workspace.principal, {
      userId: accepted.userId,
      role: 'manager',
      permissionOverrides: {
        'fees.read': 'deny',
      },
    });

    const before = await authStore.findUserById(accepted.userId);
    expect(before).not.toBeNull();

    await service.updateStatus(workspace.principal, {
      userId: accepted.userId,
      status: 'suspended',
    });

    const suspended = await authStore.findUserById(accepted.userId);

    expect(suspended?.status).toBe('disabled');
    expect(suspended?.permissions).not.toContain('fees.read');
    expect(suspended?.tokenVersion).toBe((before?.tokenVersion ?? 0) + 1);

    await service.updateStatus(workspace.principal, {
      userId: accepted.userId,
      status: 'active',
    });

    const reactivated = await authStore.findUserById(accepted.userId);

    expect(reactivated?.status).toBe('active');
    expect(reactivated?.permissions).not.toContain('fees.read');
  });

  it('blocks staff management when the tenant is suspended', async () => {
    const workspace = await createWorkspace();

    await Tenant.updateOne({ _id: workspace.tenant._id }, { $set: { status: 'suspended' } });

    await expect(inviteStaff(workspace)).rejects.toBeInstanceOf(StaffAccessDeniedError);
  });

  it('blocks staff management when the branch is inactive', async () => {
    const workspace = await createWorkspace();

    await Branch.updateOne({ _id: workspace.branch._id }, { $set: { status: 'inactive' } });

    await expect(inviteStaff(workspace)).rejects.toBeInstanceOf(StaffAccessDeniedError);
  });

  it('rejects an owner principal whose branch does not match the hostel', async () => {
    const workspace = await createWorkspace();

    const wrongBranchPrincipal = {
      ...workspace.principal,
      branchId: new Types.ObjectId().toString(),
      branchIds: [new Types.ObjectId().toString()],
    };

    await expect(service.listStaff(wrongBranchPrincipal)).rejects.toBeInstanceOf(
      StaffAccessDeniedError,
    );
  });
});
