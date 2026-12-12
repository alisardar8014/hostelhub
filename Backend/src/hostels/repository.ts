import type { Connection, Types } from 'mongoose';
import type { HostelStatus, HostelType } from '@hostelhub/contracts';
import { createHostelModel, type HostelDocument } from './model.js';

export interface HostelFilters {
  search?: string;
  status?: HostelStatus;
  type?: HostelType;
  city?: string;
}

export function createHostelRepository(connection: Connection) {
  const Hostel = createHostelModel(connection);

  return {
    async create(
      input: Omit<
        HostelDocument,
        'ownerUserId' | 'status' | 'rejectionReason' | 'reviewedBy' | 'reviewedAt'
      > &
        Partial<
          Pick<
            HostelDocument,
            'ownerUserId' | 'status' | 'rejectionReason' | 'reviewedBy' | 'reviewedAt'
          >
        >,
    ) {
      const hostel = await Hostel.create(input);
      return hostel.toObject();
    },

    async findById(id: string) {
      return Hostel.findById(id).select('+ownerCnicLastDigit').lean().exec();
    },

    async list(filters: HostelFilters, skip: number, limit: number) {
      const conditions: Record<string, unknown> = {};

      if (filters.status) conditions.status = filters.status;
      if (filters.type) conditions.type = filters.type;
      if (filters.city)
        conditions['address.city'] = new RegExp(`^${escapeRegex(filters.city)}$`, 'i');

      if (filters.search) {
        const search = new RegExp(escapeRegex(filters.search), 'i');
        conditions.$or = [
          { name: search },
          { ownerName: search },
          { ownerEmail: search },
          { 'address.city': search },
        ];
      }

      const [items, total] = await Promise.all([
        Hostel.find(conditions)
          .select('+ownerCnicLastDigit')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean()
          .exec(),
        Hostel.countDocuments(conditions).exec(),
      ]);

      return { items, total };
    },

    async updateStatus(
      id: string,
      update: {
        status: HostelStatus;
        reviewedBy: Types.ObjectId;
        reviewedAt: Date;
        rejectionReason: string | null;
      },
    ) {
      return Hostel.findByIdAndUpdate(
        id,
        { $set: update },
        {
          new: true,
          runValidators: true,
        },
      )
        .select('+ownerCnicLastDigit')
        .lean()
        .exec();
    },
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type HostelRepository = ReturnType<typeof createHostelRepository>;
