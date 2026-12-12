import { Types } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createTenantModel, createBranchModel } from '../../src/tenancy/models.js';
import { createHostelModel } from '../../src/hostels/model.js';
import { createRoomModel } from '../../src/rooms/room-model.js';
import { createBedModel } from '../../src/rooms/bed-model.js';
import { createOwnerRoomsService } from '../../src/rooms/service.js';
import { startReplSet } from '../helpers/mongo-replset.js';

describe('Owner rooms and beds MongoDB integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Tenant: ReturnType<typeof createTenantModel>;
  let Branch: ReturnType<typeof createBranchModel>;
  let Hostel: ReturnType<typeof createHostelModel>;
  let service: ReturnType<typeof createOwnerRoomsService>;

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_rooms_integration'));
    await database.connect();

    Tenant = createTenantModel(database.connection);
    Branch = createBranchModel(database.connection);
    Hostel = createHostelModel(database.connection);
    const Room = createRoomModel(database.connection);
    const Bed = createBedModel(database.connection);

    await Promise.all([Tenant.init(), Branch.init(), Hostel.init(), Room.init(), Bed.init()]);
    service = createOwnerRoomsService(database.connection);
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  async function createWorkspace(totalCapacity = 10) {
    const ownerId = new Types.ObjectId();
    const tenant = await Tenant.create({
      name: 'Rooms Test Tenant',
      slug: `rooms-${new Types.ObjectId().toString()}`,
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
      name: 'Rooms Test Hostel',
      type: 'boys',
      ownerName: 'Test Owner',
      ownerEmail: 'rooms@example.com',
      ownerPhone: '03001234567',
      ownerUserId: ownerId,
      tenantId: tenant._id,
      branchId: branch._id,
      address: {
        addressLine: 'Test Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity,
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
        tenantId: tenant._id.toString(),
        branchId: branch._id.toString(),
      },
    };
  }

  const roomInput = {
    roomNumber: '101',
    floor: 'Ground',
    roomType: 'double' as const,
    capacity: 2,
  };

  it('creates and lists rooms inside the authenticated hostel workspace', async () => {
    const workspace = await createWorkspace();
    const created = await service.createRoom(workspace.principal, roomInput);
    const result = await service.listRooms(workspace.principal);

    expect(created).toMatchObject({
      roomNumber: '101',
      floor: 'Ground',
      roomType: 'double',
      capacity: 2,
      bedCount: 0,
      status: 'active',
    });
    expect(result.items).toHaveLength(1);
  });

  it('prevents duplicate room numbers within one hostel', async () => {
    const workspace = await createWorkspace();
    await service.createRoom(workspace.principal, roomInput);

    await expect(service.createRoom(workspace.principal, roomInput)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('prevents reducing room capacity below the existing bed count', async () => {
    const workspace = await createWorkspace();
    const room = await service.createRoom(workspace.principal, roomInput);
    await service.createBed(workspace.principal, room._id, { bedNumber: 'A' });
    await service.createBed(workspace.principal, room._id, { bedNumber: 'B' });

    await expect(
      service.updateRoom(workspace.principal, room._id, { capacity: 1 }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('enforces room capacity when creating beds', async () => {
    const workspace = await createWorkspace();
    const room = await service.createRoom(workspace.principal, roomInput);

    await service.createBed(workspace.principal, room._id, { bedNumber: 'A' });
    await service.createBed(workspace.principal, room._id, { bedNumber: 'B' });

    await expect(
      service.createBed(workspace.principal, room._id, { bedNumber: 'C' }),
    ).rejects.toMatchObject({ status: 409 });

    const result = await service.listBeds(workspace.principal, room._id);
    expect(result.items).toHaveLength(2);
  });

  it('enforces the registered hostel total capacity across rooms', async () => {
    const workspace = await createWorkspace(2);
    const first = await service.createRoom(workspace.principal, roomInput);
    const second = await service.createRoom(workspace.principal, {
      ...roomInput,
      roomNumber: '102',
    });

    await service.createBed(workspace.principal, first._id, { bedNumber: 'A' });
    await service.createBed(workspace.principal, second._id, { bedNumber: 'A' });

    await expect(
      service.createBed(workspace.principal, second._id, { bedNumber: 'B' }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('updates bed availability status and returns it in the room bed list', async () => {
    const workspace = await createWorkspace();
    const room = await service.createRoom(workspace.principal, roomInput);
    const bed = await service.createBed(workspace.principal, room._id, { bedNumber: 'A' });

    const updated = await service.updateBed(workspace.principal, String(bed._id), {
      status: 'maintenance',
    });

    expect(updated.status).toBe('maintenance');
    const result = await service.listBeds(workspace.principal, room._id);
    expect(result.items[0]?.status).toBe('maintenance');
  });

  it('does not expose another owner or tenant workspace rooms', async () => {
    const workspace = await createWorkspace();
    await service.createRoom(workspace.principal, roomInput);

    const anotherOwner = {
      userId: new Types.ObjectId().toString(),
      tenantId: workspace.tenant._id.toString(),
      branchId: workspace.branch._id.toString(),
    };

    await expect(service.listRooms(anotherOwner)).rejects.toMatchObject({ status: 404 });
  });

  it('rejects a branch from another tenant', async () => {
    const first = await createWorkspace();
    const second = await createWorkspace();

    await expect(
      service.listRooms({
        userId: first.ownerId.toString(),
        tenantId: first.tenant._id.toString(),
        branchId: second.branch._id.toString(),
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects bed creation in a room under maintenance', async () => {
    const workspace = await createWorkspace();
    const room = await service.createRoom(workspace.principal, roomInput);
    await service.updateRoom(workspace.principal, room._id, { status: 'maintenance' });

    await expect(
      service.createBed(workspace.principal, room._id, { bedNumber: 'A' }),
    ).rejects.toMatchObject({ status: 409 });
  });
});
