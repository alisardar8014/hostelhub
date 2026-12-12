import { describe, expect, it } from 'vitest';
import { createHostelSchema, hostelRecordSchema } from '../src/hostels.js';

const validHostel = {
  name: 'HostelHub Residence',
  type: 'boys',
  ownerName: 'Ali Ahmed',
  ownerFatherName: 'Waheed Ahmed',
  ownerCnic: '12345-1234567-1',
  ownerNationality: 'Pakistani',
  ownerEmail: 'owner@example.com',
  ownerPhone: '03001234567',
  ownerResidentialAddress: 'House 12, Lahore, Pakistan',
  address: {
    addressLine: 'Street 5, Model Town',
    city: 'Lahore',
    province: 'Punjab',
  },
  totalCapacity: 100,
};

describe('hostel registration contracts', () => {
  it('accepts a dashed CNIC and normalizes it to 13 digits', () => {
    const result = createHostelSchema.parse(validHostel);

    expect(result.ownerCnic).toBe('1234512345671');
  });

  it('accepts an undashed 13-digit CNIC', () => {
    const result = createHostelSchema.parse({
      ...validHostel,
      ownerCnic: '1234512345671',
    });

    expect(result.ownerCnic).toBe('1234512345671');
  });

  it('rejects an invalid CNIC', () => {
    const result = createHostelSchema.safeParse({
      ...validHostel,
      ownerCnic: '12345-123456-1',
    });

    expect(result.success).toBe(false);
  });

  it('requires all emergency contact fields together', () => {
    const result = createHostelSchema.safeParse({
      ...validHostel,
      emergencyContactName: 'Ahmed',
      emergencyContactPhone: '03001234567',
    });

    expect(result.success).toBe(false);
  });

  it('accepts a complete emergency contact', () => {
    const result = createHostelSchema.safeParse({
      ...validHostel,
      emergencyContactName: 'Ahmed',
      emergencyContactPhone: '03001234567',
      emergencyContactRelationship: 'Brother',
    });

    expect(result.success).toBe(true);
  });

  it('allows emergency contact details to be omitted', () => {
    expect(createHostelSchema.safeParse(validHostel).success).toBe(true);
  });
});

describe('hostel response privacy contract', () => {
  it('accepts a masked CNIC in a hostel record', () => {
    const result = hostelRecordSchema.safeParse({
      _id: '507f1f77bcf86cd799439011',
      name: 'HostelHub Residence',
      type: 'boys',
      ownerName: 'Ali Ahmed',
      ownerCnicMasked: '*****-*******-1',
      ownerEmail: 'owner@example.com',
      ownerPhone: '03001234567',
      ownerUserId: null,
      address: {
        addressLine: 'Street 5, Model Town',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 100,
      status: 'pending',
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(result.success).toBe(true);
  });

  it('does not expose unknown raw CNIC or encrypted fields in parsed output', () => {
    const result = hostelRecordSchema.parse({
      _id: '507f1f77bcf86cd799439011',
      name: 'HostelHub Residence',
      type: 'boys',
      ownerName: 'Ali Ahmed',
      ownerCnicMasked: '*****-*******-1',
      ownerCnic: '1234512345671',
      ownerCnicEncrypted: 'sensitive-ciphertext',
      ownerEmail: 'owner@example.com',
      ownerPhone: '03001234567',
      ownerUserId: null,
      address: {
        addressLine: 'Street 5, Model Town',
        city: 'Lahore',
        province: 'Punjab',
      },
      totalCapacity: 100,
      status: 'pending',
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(result).not.toHaveProperty('ownerCnic');
    expect(result).not.toHaveProperty('ownerCnicEncrypted');
    expect(result.ownerCnicMasked).toBe('*****-*******-1');
  });
});
