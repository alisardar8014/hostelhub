import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHostelSchema } from '@hostelhub/contracts';
import { createDatabase } from '../../src/db/connection.js';
import type { Database } from '../../src/db/connection.js';
import { createHostelModel, type HostelDocument } from '../../src/hostels/model.js';
import { createHostelRepository } from '../../src/hostels/repository.js';
import { createHostelService } from '../../src/hostels/service.js';
import { startReplSet } from '../helpers/mongo-replset.js';

const TEST_ENCRYPTION_KEY = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('Hostel CNIC MongoDB integration', () => {
  let replSet: MongoMemoryReplSet;
  let database: Database;
  let Hostel: Model<HostelDocument>;
  let service: ReturnType<typeof createHostelService>;

  beforeAll(async () => {
    replSet = await startReplSet();
    database = createDatabase(replSet.getUri('hostelhub_hostels_integration'));
    await database.connect();

    Hostel = createHostelModel(database.connection);
    await Hostel.createCollection();

    const repository = createHostelRepository(database.connection);
    service = createHostelService(repository, TEST_ENCRYPTION_KEY);
  });

  afterAll(async () => {
    await database?.disconnect();
    await replSet?.stop();
  });

  it('persists encrypted CNIC and returns only its masked form', async () => {
    const plainCnic = '3520212345671';

    const input = createHostelSchema.parse({
      name: 'Integration Test Hostel',
      type: 'boys',
      ownerName: 'Test Owner',
      ownerFatherName: 'Test Father',
      ownerCnic: plainCnic,
      ownerNationality: 'Pakistani',
      ownerEmail: 'integration-owner@example.com',
      ownerPhone: '03001234567',
      ownerResidentialAddress: 'Test residential address, Lahore',
      address: {
        addressLine: 'Test Hostel Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 50,
    });

    const result = await service.create(input);
    const hostelId = result?._id;

    expect(hostelId).toBeTruthy();
    expect(result?.ownerCnicMasked).toBe('*****-*******-1');
    expect(result).not.toHaveProperty('ownerCnic');
    expect(result).not.toHaveProperty('ownerCnicEncrypted');
    expect(result).not.toHaveProperty('ownerCnicLastDigit');
    expect(JSON.stringify(result)).not.toContain(plainCnic);

    const stored = await Hostel.collection.findOne({
      _id: new Types.ObjectId(hostelId),
    });

    expect(stored).not.toBeNull();
    expect(stored?.ownerCnicEncrypted).toEqual(expect.any(String));
    expect(stored?.ownerCnicEncrypted).not.toContain(plainCnic);
    expect(stored?.ownerCnicLastDigit).toBe('1');
    expect(stored).not.toHaveProperty('ownerCnic');
  });

  it('keeps legacy hostel records readable when CNIC fields are absent', async () => {
    const legacy = await Hostel.create({
      name: 'Legacy Test Hostel',
      type: 'boys',
      ownerName: 'Legacy Owner',
      ownerEmail: 'legacy-owner@example.com',
      ownerPhone: '03001234567',
      address: {
        addressLine: 'Legacy Hostel Road',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 30,
    });

    const result = await service.getById(legacy._id.toString());

    expect(result).not.toBeNull();
    expect(result).toMatchObject({
      name: 'Legacy Test Hostel',
      ownerName: 'Legacy Owner',
    });
    expect(result?.ownerCnicMasked).toBeNull();
  });
});
