import { Types } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createTenantModel, createBranchModel } from '../../src/tenancy/models.js';
import { createHostelModel } from '../../src/hostels/model.js';
import { createRoomModel } from '../../src/rooms/room-model.js';
import { createBedModel } from '../../src/rooms/bed-model.js';
import { createResidentModel } from '../../src/residents/resident-model.js';
import { createAdmissionModel } from '../../src/admissions/admission-model.js';
import { createOwnerRoomsService } from '../../src/rooms/service.js';
import { createAdmissionsService } from '../../src/admissions/service.js';
import { startReplSet } from '../helpers/mongo-replset.js';

describe('Admissions MongoDB integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;

  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Hostel: ReturnType<typeof createHostelModel>;
  let Room: ReturnType<typeof createRoomModel>;
  let Bed: ReturnType<typeof createBedModel>;
  let Resident: ReturnType<typeof createResidentModel>;
  let Admission: ReturnType<typeof createAdmissionModel>;

  let rooms: ReturnType<typeof createOwnerRoomsService>;
  let admissions: ReturnType<typeof createAdmissionsService>;

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_admissions_integration'));
    await database.connect();

    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Hostel = createHostelModel(database.connection);
    Room = createRoomModel(database.connection);
    Bed = createBedModel(database.connection);
    Resident = createResidentModel(database.connection);
    Admission = createAdmissionModel(database.connection);

    await Promise.all([
      Tenant.init(),
      Branch.init(),
      Hostel.init(),
      Room.init(),
      Bed.init(),
      Resident.init(),
      Admission.init(),
    ]);

    rooms = createOwnerRoomsService(database.connection);
    admissions = createAdmissionsService(database.connection);
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createWorkspace() {
    const ownerId = new Types.ObjectId();

    const tenant = await Tenant.create({
      name: 'Admissions Test Tenant',
      slug: `admissions-${new Types.ObjectId().toString()}`,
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
      name: 'Admissions Test Hostel',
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
      totalCapacity: 20,
      allocatedBeds: 0,
      status: 'active',
    });

    const principal = {
      userId: ownerId.toString(),
      role: 'owner' as const,
      tenantId: tenant._id.toString(),
      branchId: branch._id.toString(),
    };

    const room = await rooms.createRoom(principal, {
      roomNumber: '101',
      floor: 'Ground',
      roomType: 'double',
      capacity: 3,
    });

    async function createBed(bedNumber: string) {
      return rooms.createBed(principal, room._id, { bedNumber });
    }

    async function createResident(fullName: string) {
      return Resident.create({
        tenantId: tenant._id,
        branchId: branch._id,
        hostelId: hostel._id,
        fullName,
        fatherName: 'Test Father',
        phone: `03${String(Math.floor(Math.random() * 100000000)).padStart(9, '0')}`,
        status: 'active',
      });
    }

    return {
      tenant,
      branch,
      hostel,
      principal,
      createBed,
      createResident,
    };
  }

  const admissionInput = (residentId: string, bedId: string) => ({
    residentId,
    bedId,
    admissionDate: '2026-11-29',
    expectedCheckoutDate: '2026-12-29',
    notes: 'Integration test admission',
  });

  it('creates a pending admission and completes check-in/check-out lifecycle', async () => {
    const workspace = await createWorkspace();
    const resident = await workspace.createResident('Lifecycle Resident');
    const bed = await workspace.createBed('A');

    const created = await admissions.createAdmission(
      workspace.principal,
      admissionInput(resident._id.toString(), bed._id),
    );

    expect(created.status).toBe('pending');

    const checkedIn = await admissions.checkIn(workspace.principal, created._id);

    expect(checkedIn.status).toBe('active');
    expect(checkedIn.checkedInAt).toBeTruthy();

    const checkedOut = await admissions.checkOut(workspace.principal, created._id);

    expect(checkedOut.status).toBe('completed');
    expect(checkedOut.checkedOutAt).toBeTruthy();
  });

  it('cancels a pending admission', async () => {
    const workspace = await createWorkspace();
    const resident = await workspace.createResident('Cancellation Resident');
    const bed = await workspace.createBed('A');

    const created = await admissions.createAdmission(
      workspace.principal,
      admissionInput(resident._id.toString(), bed._id),
    );

    const cancelled = await admissions.cancelAdmission(workspace.principal, created._id);

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelledAt).toBeTruthy();
  });

  it('prevents two residents from occupying the same bed concurrently', async () => {
    const workspace = await createWorkspace();

    const firstResident = await workspace.createResident('First Resident');
    const secondResident = await workspace.createResident('Second Resident');
    const bed = await workspace.createBed('A');

    const firstAdmission = await admissions.createAdmission(
      workspace.principal,
      admissionInput(firstResident._id.toString(), bed._id),
    );

    const secondAdmission = await admissions.createAdmission(
      workspace.principal,
      admissionInput(secondResident._id.toString(), bed._id),
    );

    const results = await Promise.allSettled([
      admissions.checkIn(workspace.principal, firstAdmission._id),
      admissions.checkIn(workspace.principal, secondAdmission._id),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);

    const activeCount = await Admission.countDocuments({
      bedId: new Types.ObjectId(bed._id),
      status: 'active',
    });

    expect(activeCount).toBe(1);
  });

  it('prevents one resident from occupying two beds concurrently', async () => {
    const workspace = await createWorkspace();

    const resident = await workspace.createResident('Single Bed Resident');
    const firstBed = await workspace.createBed('A');
    const secondBed = await workspace.createBed('B');

    const firstAdmission = await admissions.createAdmission(
      workspace.principal,
      admissionInput(resident._id.toString(), firstBed._id),
    );

    const secondAdmission = await admissions.createAdmission(
      workspace.principal,
      admissionInput(resident._id.toString(), secondBed._id),
    );

    const results = await Promise.allSettled([
      admissions.checkIn(workspace.principal, firstAdmission._id),
      admissions.checkIn(workspace.principal, secondAdmission._id),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);

    const activeCount = await Admission.countDocuments({
      residentId: resident._id,
      status: 'active',
    });

    expect(activeCount).toBe(1);
  });

  it('does not expose admissions belonging to another tenant', async () => {
    const first = await createWorkspace();
    const second = await createWorkspace();

    const resident = await first.createResident('Private Resident');
    const bed = await first.createBed('A');

    const created = await admissions.createAdmission(
      first.principal,
      admissionInput(resident._id.toString(), bed._id),
    );

    await expect(admissions.getAdmission(second.principal, created._id)).rejects.toMatchObject({
      status: 404,
    });
  });
});
