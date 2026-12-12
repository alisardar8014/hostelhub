import mongoose from 'mongoose';
import type { Connection, Model, Types } from 'mongoose';
import { BED_STATUSES } from '@hostelhub/contracts';

export interface BedDocument {
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  hostelId: Types.ObjectId;
  roomId: Types.ObjectId;
  bedNumber: string;
  status: (typeof BED_STATUSES)[number];
}

const bedSchema = new mongoose.Schema<BedDocument>(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel', required: true },
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
    bedNumber: { type: String, required: true, trim: true, maxlength: 30 },
    status: { type: String, enum: [...BED_STATUSES], required: true, default: 'available' },
  },
  { timestamps: true, collection: 'beds', strict: 'throw' },
);

bedSchema.index(
  { tenantId: 1, branchId: 1, hostelId: 1, roomId: 1, bedNumber: 1 },
  { unique: true, name: 'bed_room_number_unique' },
);

bedSchema.index({ tenantId: 1, branchId: 1, hostelId: 1, roomId: 1, status: 1 });

export function createBedModel(connection: Connection): Model<BedDocument> {
  return (
    (connection.models['Bed'] as Model<BedDocument> | undefined) ??
    connection.model<BedDocument>('Bed', bedSchema)
  );
}
