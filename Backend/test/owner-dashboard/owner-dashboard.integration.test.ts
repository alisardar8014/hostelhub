import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createTenantModel } from '../../src/tenancy/models.js';
import { createBranchModel } from '../../src/tenancy/models.js';
import { createHostelModel } from '../../src/hostels/model.js';
import type { HostelDocument } from '../../src/hostels/model.js';
import { createOwnerDashboardService } from '../../src/owner-dashboard/service.js';
import { startReplSet } from '../helpers/mongo-replset.js';

describe('Owner dashboard MongoDB integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Hostel: Model<HostelDocument>;
  let service: ReturnType<typeof createOwnerDashboardService>;

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_owner_dashboard_integration'));
    await database.connect();

    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Hostel = createHostelModel(database.connection);

    await Promise.all([Tenant.init(), Branch.init(), Hostel.init()]);
    service = createOwnerDashboardService(database.connection);
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createWorkspace(ownerId: Types.ObjectId) {
    const tenant = await Tenant.create({
      name: 'Dashboard Test Tenant',
      slug: `dashboard-${new Types.ObjectId().toString()}`,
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
      name: 'Owner Test Hostel',
      type: 'boys',
      ownerName: 'Test Owner',
      ownerEmail: 'owner-dashboard@example.com',
      ownerPhone: '03001234567',
      ownerUserId: ownerId,
      tenantId: tenant._id,
      branchId: branch._id,
      address: {
        addressLine: 'Test Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 80,
      status: 'active',
    });

    return { tenant, branch, hostel };
  }

  it('returns only the hostel linked to the authenticated owner and safe dashboard fields', async () => {
    const ownerId = new Types.ObjectId();
    const { tenant, branch, hostel } = await createWorkspace(ownerId);

    const result = await service.getDashboard({
      userId: ownerId.toString(),
      tenantId: tenant._id.toString(),
      branchId: branch._id.toString(),
    });

    expect(result.tenant).toMatchObject({
      name: 'Dashboard Test Tenant',
      status: 'trial',
    });
    expect(result.branch).toMatchObject({
      name: 'Main Branch',
      code: 'MAIN',
      city: 'Lahore',
      province: 'Punjab',
    });
    expect(result.hostel).toMatchObject({
      name: 'Owner Test Hostel',
      type: 'boys',
      status: 'active',
      city: 'Lahore',
      province: 'Punjab',
      totalCapacity: 80,
    });
    expect(result.hostel).not.toHaveProperty('ownerCnic');
    expect(result.hostel).not.toHaveProperty('ownerCnicEncrypted');
    expect(JSON.stringify(result)).not.toContain('ownerCnicEncrypted');
    expect(hostel.ownerUserId?.toString()).toBe(ownerId.toString());
  });

  it('does not return another owner account hostel', async () => {
    const ownerId = new Types.ObjectId();
    const otherOwnerId = new Types.ObjectId();
    const { tenant, branch } = await createWorkspace(otherOwnerId);

    const result = await service.getDashboard({
      userId: ownerId.toString(),
      tenantId: tenant._id.toString(),
      branchId: branch._id.toString(),
    });

    expect(result.hostel).toBeNull();
  });

  it('rejects a branch belonging to a different tenant', async () => {
    const ownerId = new Types.ObjectId();
    const first = await createWorkspace(ownerId);
    const second = await createWorkspace(new Types.ObjectId());

    await expect(
      service.getDashboard({
        userId: ownerId.toString(),
        tenantId: first.tenant._id.toString(),
        branchId: second.branch._id.toString(),
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects suspended tenants', async () => {
    const ownerId = new Types.ObjectId();
    const { tenant, branch } = await createWorkspace(ownerId);
    await Tenant.updateOne({ _id: tenant._id }, { $set: { status: 'suspended' } });

    await expect(
      service.getDashboard({
        userId: ownerId.toString(),
        tenantId: tenant._id.toString(),
        branchId: branch._id.toString(),
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects missing or malformed principal tenancy identifiers', async () => {
    await expect(
      service.getDashboard({
        userId: new Types.ObjectId().toString(),
        tenantId: null,
        branchId: null,
      }),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      service.getDashboard({
        userId: new Types.ObjectId().toString(),
        tenantId: 'not-an-object-id',
        branchId: new Types.ObjectId().toString(),
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
