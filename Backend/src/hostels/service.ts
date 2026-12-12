import { Types } from 'mongoose';
import type { CreateHostelInput, ListHostelsQuery, HostelStatus } from '@hostelhub/contracts';
import type { HostelRepository } from './repository.js';
import { encryptCnic, maskCnic } from './pii.js';

function toSafeHostelRecord(value: unknown) {
  if (!value || typeof value !== 'object') return null;

  const record = { ...(value as Record<string, unknown>) };

  const lastDigit =
    typeof record.ownerCnicLastDigit === 'string' ? record.ownerCnicLastDigit : undefined;

  delete record.ownerCnicEncrypted;
  delete record.ownerCnicLastDigit;

  const toId = (item: unknown): string | null => {
    if (item === null || item === undefined) return null;
    if (item instanceof Types.ObjectId) return item.toHexString();
    if (typeof item === 'string') return item;
    return null;
  };

  const toIso = (item: unknown): string | null => {
    if (item === null || item === undefined) return null;
    if (!(item instanceof Date) && typeof item !== 'string' && typeof item !== 'number') {
      return null;
    }
    const date = item instanceof Date ? item : new Date(item);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };

  return {
    ...record,
    _id: toId(record._id) ?? '',
    ownerCnicMasked: lastDigit ? maskCnic(lastDigit) : null,
    ownerUserId: toId(record.ownerUserId),
    reviewedBy: toId(record.reviewedBy),
    reviewedAt: toIso(record.reviewedAt),
    createdAt: toIso(record.createdAt),
    updatedAt: toIso(record.updatedAt),
  };
}

export function createHostelService(
  repository: HostelRepository,
  encryptionKey: string,
  clock: () => Date = () => new Date(),
) {
  return {
    async create(input: CreateHostelInput) {
      const { ownerCnic, ...ownerFields } = input;

      const hostel = await repository.create({
        ...ownerFields,
        ownerCnicEncrypted: encryptCnic(ownerCnic, encryptionKey),
        ownerCnicLastDigit: ownerCnic.slice(-1),
        ownerUserId: null,
        status: 'pending',
        rejectionReason: null,
        reviewedBy: null,
        reviewedAt: null,
      });

      return toSafeHostelRecord(hostel);
    },

    async getById(id: string) {
      return toSafeHostelRecord(await repository.findById(id));
    },

    async list(query: ListHostelsQuery) {
      const page = query.page;
      const limit = query.limit;
      const result = await repository.list(
        {
          search: query.search,
          status: query.status,
          type: query.type,
          city: query.city,
        },
        (page - 1) * limit,
        limit,
      );

      return {
        items: result.items.map(toSafeHostelRecord).filter((item) => item !== null),
        pagination: {
          page,
          limit,
          total: result.total,
          pages: Math.ceil(result.total / limit),
        },
      };
    },

    async review(
      id: string,
      status: Extract<HostelStatus, 'active' | 'rejected' | 'suspended'>,
      reviewerId: string,
      rejectionReason?: string,
    ) {
      if (!Types.ObjectId.isValid(reviewerId)) {
        throw new Error('Invalid reviewer ID');
      }

      const existing = await repository.findById(id);

      if (!existing) return null;

      if (status === 'active' && existing.status !== 'pending') {
        throw new Error('Only pending hostels can be approved');
      }

      if (status === 'rejected' && existing.status !== 'pending') {
        throw new Error('Only pending hostels can be rejected');
      }

      if (status === 'suspended' && existing.status !== 'active') {
        throw new Error('Only active hostels can be suspended');
      }

      if (status === 'rejected' && !rejectionReason?.trim()) {
        throw new Error('A rejection reason is required');
      }

      const updated = await repository.updateStatus(id, {
        status,
        reviewedBy: new Types.ObjectId(reviewerId),
        reviewedAt: clock(),
        rejectionReason: status === 'rejected' ? rejectionReason!.trim() : null,
      });

      return toSafeHostelRecord(updated);
    },
  };
}

export type HostelService = ReturnType<typeof createHostelService>;
