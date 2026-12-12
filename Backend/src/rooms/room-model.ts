import mongoose from 'mongoose';
import type { Connection, Model, Types } from 'mongoose';
import { ROOM_STATUSES, ROOM_TYPES } from '@hostelhub/contracts';

export interface RoomDocument {
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  hostelId: Types.ObjectId;
  roomNumber: string;
  floor: string | null;
  roomType: (typeof ROOM_TYPES)[number];
  capacity: number;
  bedCount: number;
  status: (typeof ROOM_STATUSES)[number];
}

const roomSchema = new mongoose.Schema<RoomDocument>(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel', required: true },
    roomNumber: { type: String, required: true, trim: true, maxlength: 30 },
    floor: { type: String, default: null, trim: true, maxlength: 50 },
    roomType: { type: String, enum: [...ROOM_TYPES], required: true },
    capacity: { type: Number, required: true, min: 1, max: 20 },
    bedCount: { type: Number, required: true, default: 0, min: 0 },
    status: { type: String, enum: [...ROOM_STATUSES], required: true, default: 'active' },
  },
  { timestamps: true, collection: 'rooms', strict: 'throw' },
);

roomSchema.index(
  { tenantId: 1, branchId: 1, hostelId: 1, roomNumber: 1 },
  { unique: true, name: 'room_hostel_number_unique' },
);

roomSchema.index({ tenantId: 1, branchId: 1, hostelId: 1, status: 1 });

export function createRoomModel(connection: Connection): Model<RoomDocument> {
  return (
    (connection.models['Room'] as Model<RoomDocument> | undefined) ??
    connection.model<RoomDocument>('Room', roomSchema)
  );
}
