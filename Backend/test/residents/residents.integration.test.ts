import { Types } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createTenantModel, createBranchModel } from '../../src/tenancy/models.js';
import { createHostelModel } from '../../src/hostels/model.js';
import { createResidentModel } from '../../src/residents/resident-model.js';
import { createResidentsService } from '../../src/residents/service.js';
import { startReplSet } from '../helpers/mongo-replset.js';

const TEST_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Residents MongoDB integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Hostel: ReturnType<typeof createHostelModel>;
  let Resident: ReturnType<typeof createResidentModel>;
  let service: ReturnType<typeof createResidentsService>;

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_residents_integration'));
    await database.connect();

    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Hostel = createHostelModel(database.connection);
    Resident = createResidentModel(database.connection);

    await Promise.all([Tenant.init(), Branch.init(), Hostel.init(), Resident.init()]);
    service = createResidentsService(database.connection, TEST_ENCRYPTION_KEY);
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createWorkspace() {
    const ownerId = new Types.ObjectId();

    const tenant = await Tenant.create({
      name: 'Resident Test Tenant',
      slug: `residents-${new Types.ObjectId().toString()}`,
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
      name: 'Resident Test Hostel',
      type: 'boys',
      ownerName: 'Test Owner',
      ownerEmail: 'resident@example.com',
      ownerPhone: '03001234567',
      ownerUserId: ownerId,
      tenantId: tenant._id,
      branchId: branch._id,
      address: {
        addressLine: 'Test Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 20,
      allocatedBeds: 0,
      status: 'active',
    });

    return {
      ownerId,
      tenant,
      branch,
      hostel,
      principal: {
        userId: ownerId.toString(),
        role: 'owner' as const,
        tenantId: tenant._id.toString(),
        branchId: branch._id.toString(),
      },
    };
  }

  const residentInput = {
    fullName: 'Ali Ahmed',
    fatherName: 'Ahmed Ali',
    phone: '03001234567',
    email: 'ali@example.com',
    whatsapp: '03001234567',
    dateOfBirth: '2005-04-15',
    gender: 'male' as const,
    identityNumber: '3520212345673',
    guardianName: 'Ahmed Ali',
    guardianPhone: '03007654321',
    address: 'Lahore, Punjab',
  };

  it('creates and lists residents inside the authenticated hostel workspace', async () => {
    const workspace = await createWorkspace();

    const created = await service.createResident(workspace.principal, residentInput);
    const result = await service.listResidents(workspace.principal);

    expect(created).toMatchObject({
      fullName: 'Ali Ahmed',
      fatherName: 'Ahmed Ali',
      phone: '03001234567',
      email: 'ali@example.com',
      whatsapp: '03001234567',
      dateOfBirth: '2005-04-15',
      gender: 'male',
      identityMasked: '*****-*******-3',
      status: 'active',
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?._id).toBe(created._id);
  });

  it('encrypts identity numbers in MongoDB and never returns plaintext or ciphertext', async () => {
    const workspace = await createWorkspace();

    const created = await service.createResident(workspace.principal, residentInput);

    const stored = await Resident.findById(created._id)
      .select('+identityEncrypted +identityLastDigit')
      .lean()
      .exec();

    expect(stored).not.toBeNull();
    expect(stored?.identityEncrypted).toBeTypeOf('string');
    expect(stored?.identityEncrypted).not.toBe(residentInput.identityNumber);
    expect(stored?.identityLastDigit).toBe('3');
    expect(stored).not.toHaveProperty('identityNumber');

    expect(created).not.toHaveProperty('identityNumber');
    expect(created).not.toHaveProperty('identityEncrypted');
    expect(created).not.toHaveProperty('identityLastDigit');
    expect(created.identityMasked).toBe('*****-*******-3');
  });

  it('updates resident details and status', async () => {
    const workspace = await createWorkspace();
    const created = await service.createResident(workspace.principal, residentInput);

    const updated = await service.updateResident(workspace.principal, created._id, {
      fullName: 'Ali Ahmed Updated',
      phone: '03009998888',
      status: 'inactive',
    });

    expect(updated).toMatchObject({
      _id: created._id,
      fullName: 'Ali Ahmed Updated',
      phone: '03009998888',
      status: 'inactive',
    });
  });

  it('replaces and clears an encrypted identity number safely', async () => {
    const workspace = await createWorkspace();
    const created = await service.createResident(workspace.principal, residentInput);

    const replaced = await service.updateResident(workspace.principal, created._id, {
      identityNumber: '3520212345674',
    });

    expect(replaced.identityMasked).toBe('*****-*******-4');

    const cleared = await service.updateResident(workspace.principal, created._id, {
      identityNumber: null,
    });

    expect(cleared.identityMasked).toBeNull();

    const stored = await Resident.findById(created._id)
      .select('+identityEncrypted +identityLastDigit')
      .lean()
      .exec();

    expect(stored?.identityEncrypted).toBeNull();
    expect(stored?.identityLastDigit).toBeNull();
  });

  it('does not expose residents to another owner in the same tenant and branch', async () => {
    const workspace = await createWorkspace();
    await service.createResident(workspace.principal, residentInput);

    const anotherOwner = {
      ...workspace.principal,
      userId: new Types.ObjectId().toString(),
    };

    await expect(service.listResidents(anotherOwner)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('does not expose residents from another tenant or branch', async () => {
    const first = await createWorkspace();
    const second = await createWorkspace();

    await service.createResident(first.principal, residentInput);

    await expect(
      service.listResidents({
        ...first.principal,
        tenantId: second.tenant._id.toString(),
        branchId: second.branch._id.toString(),
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects residents access when the tenant is suspended', async () => {
    const workspace = await createWorkspace();

    await Tenant.updateOne({ _id: workspace.tenant._id }, { $set: { status: 'suspended' } });

    await expect(service.listResidents(workspace.principal)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('rejects residents access when the branch is inactive', async () => {
    const workspace = await createWorkspace();

    await Branch.updateOne({ _id: workspace.branch._id }, { $set: { status: 'inactive' } });

    await expect(service.listResidents(workspace.principal)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('rejects residents access when the hostel is inactive', async () => {
    const workspace = await createWorkspace();

    await Hostel.updateOne({ _id: workspace.hostel._id }, { $set: { status: 'suspended' } });

    await expect(service.listResidents(workspace.principal)).rejects.toMatchObject({
      status: 404,
    });
  });
});
