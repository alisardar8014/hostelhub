import { createDecipheriv } from 'node:crypto';
import type { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { createHostelSchema } from '@hostelhub/contracts';
import type { HostelRepository } from '../../src/hostels/repository.js';
import { createHostelService } from '../../src/hostels/service.js';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_CNIC = '1234512345671';

const input = createHostelSchema.parse({
  name: 'HostelHub Residence',
  type: 'boys',
  ownerName: 'Ali Ahmed',
  ownerFatherName: 'Waheed Ahmed',
  ownerCnic: TEST_CNIC,
  ownerNationality: 'Pakistani',
  ownerEmail: 'owner@example.com',
  ownerPhone: '03001234567',
  ownerWhatsApp: '03001234567',
  ownerAlternatePhone: '03007654321',
  ownerOccupation: 'Business',
  ownerResidentialAddress: 'House 12, Lahore, Pakistan',
  emergencyContactName: 'Ahmed',
  emergencyContactPhone: '03001112222',
  emergencyContactRelationship: 'Brother',
  address: {
    addressLine: 'Street 5, Model Town',
    city: 'Lahore',
    province: 'Punjab',
  },
  totalCapacity: 100,
});

function decryptCnic(value: string): string {
  const [ivHex, tagHex, encryptedHex] = value.split(':');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(TEST_KEY, 'hex'),
    Buffer.from(ivHex!, 'hex'),
  );

  decipher.setAuthTag(Buffer.from(tagHex!, 'hex'));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex!, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

function makeRecord(extra: Record<string, unknown> = {}) {
  const record = {
    _id: '507f1f77bcf86cd799439011',
    ...input,
    ownerCnicEncrypted: 'encrypted-test-value',
    ownerCnicLastDigit: '1',
    ownerUserId: null,
    status: 'pending',
    rejectionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...extra,
  };

  Reflect.deleteProperty(record, 'ownerCnic');
  return record;
}

describe('hostel service CNIC privacy', () => {
  it('encrypts CNIC before repository storage and returns only the masked value', async () => {
    let storedPayload: Record<string, unknown> | undefined;

    const repository = {
      create: vi.fn((payload: Record<string, unknown>) => {
        storedPayload = payload;
        return Promise.resolve(makeRecord(payload));
      }),
      findById: vi.fn(),
      list: vi.fn(),
      updateStatus: vi.fn(),
    } as unknown as HostelRepository;

    const service = createHostelService(repository, TEST_KEY);
    const result = await service.create(input);

    expect(storedPayload).toBeDefined();
    expect(storedPayload).not.toHaveProperty('ownerCnic');
    expect(storedPayload?.ownerCnicEncrypted).toBeTypeOf('string');
    expect(storedPayload?.ownerCnicLastDigit).toBe('1');
    expect(decryptCnic(storedPayload?.ownerCnicEncrypted as string)).toBe(TEST_CNIC);

    expect(result).toMatchObject({
      ownerName: 'Ali Ahmed',
      ownerCnicMasked: '*****-*******-1',
    });

    expect(result).not.toHaveProperty('ownerCnic');
    expect(result).not.toHaveProperty('ownerCnicEncrypted');
    expect(result).not.toHaveProperty('ownerCnicLastDigit');
    expect(JSON.stringify(result)).not.toContain(TEST_CNIC);
  });

  it('returns a masked CNIC when fetching an existing hostel', async () => {
    const repository = {
      create: vi.fn(),
      findById: vi.fn(() => Promise.resolve(makeRecord())),
      list: vi.fn(),
      updateStatus: vi.fn(),
    } as unknown as HostelRepository;

    const service = createHostelService(repository, TEST_KEY);
    const result = await service.getById('507f1f77bcf86cd799439011');

    expect(result).toMatchObject({
      ownerCnicMasked: '*****-*******-1',
    });
    expect(result).not.toHaveProperty('ownerCnicEncrypted');
    expect(result).not.toHaveProperty('ownerCnicLastDigit');
  });

  it('returns masked CNIC values in hostel lists', async () => {
    const repository = {
      create: vi.fn(),
      findById: vi.fn(),
      list: vi.fn(() =>
        Promise.resolve({
          items: [makeRecord()],
          total: 1,
        }),
      ),
      updateStatus: vi.fn(),
    } as unknown as HostelRepository;

    const service = createHostelService(repository, TEST_KEY);
    const result = await service.list({ page: 1, limit: 20 });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.ownerCnicMasked).toBe('*****-*******-1');
    expect(result.items[0]).not.toHaveProperty('ownerCnicEncrypted');
  });

  it('preserves masked CNIC when a hostel is approved', async () => {
    const reviewerId = '507f1f77bcf86cd799439012';

    const repository = {
      create: vi.fn(),
      findById: vi.fn(() => Promise.resolve(makeRecord())),
      list: vi.fn(),
      updateStatus: vi.fn(
        (
          _id: string,
          update: {
            status: 'active' | 'rejected' | 'suspended';
            reviewedBy: Types.ObjectId;
            reviewedAt: Date;
            rejectionReason: string | null;
          },
        ) =>
          Promise.resolve(
            makeRecord({
              status: update.status,
              reviewedBy: update.reviewedBy,
              reviewedAt: update.reviewedAt,
              rejectionReason: update.rejectionReason,
            }),
          ),
      ),
    } as unknown as HostelRepository;

    const service = createHostelService(repository, TEST_KEY);
    const result = await service.review('507f1f77bcf86cd799439011', 'active', reviewerId);

    expect(result).toMatchObject({
      status: 'active',
      ownerCnicMasked: '*****-*******-1',
    });
    expect(result).not.toHaveProperty('ownerCnic');
    expect(result).not.toHaveProperty('ownerCnicEncrypted');
    expect(result).not.toHaveProperty('ownerCnicLastDigit');
  });
});
