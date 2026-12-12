import mongoose from 'mongoose';
import type { Connection, Model, Types } from 'mongoose';
import { RESIDENT_GENDERS, RESIDENT_STATUSES } from '@hostelhub/contracts';

export interface ResidentDocument {
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  hostelId: Types.ObjectId;
  userId: Types.ObjectId | null;
  fullName: string;
  fatherName: string;
  phone: string;
  email: string | null;
  whatsapp: string | null;
  dateOfBirth: Date | null;
  gender: (typeof RESIDENT_GENDERS)[number] | null;
  identityEncrypted: string | null;
  identityLastDigit: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  address: string | null;
  status: (typeof RESIDENT_STATUSES)[number];
}

const residentSchema = new mongoose.Schema<ResidentDocument>(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    hostelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hostel',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    fullName: { type: String, required: true, trim: true, maxlength: 150 },
    fatherName: { type: String, required: true, trim: true, maxlength: 150 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    email: { type: String, default: null, lowercase: true, trim: true, maxlength: 254 },
    whatsapp: { type: String, default: null, trim: true, maxlength: 20 },
    dateOfBirth: { type: Date, default: null },
    gender: { type: String, enum: [...RESIDENT_GENDERS, null], default: null },
    identityEncrypted: { type: String, default: null, select: false },
    identityLastDigit: { type: String, default: null, select: false },
    guardianName: { type: String, default: null, trim: true, maxlength: 150 },
    guardianPhone: { type: String, default: null, trim: true, maxlength: 20 },
    address: { type: String, default: null, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: [...RESIDENT_STATUSES],
      default: 'active',
      required: true,
    },
  },
  { timestamps: true, collection: 'residents', strict: 'throw' },
);

residentSchema.index(
  { tenantId: 1, branchId: 1, hostelId: 1, createdAt: -1 },
  { name: 'resident_hostel_created' },
);

residentSchema.index(
  { tenantId: 1, branchId: 1, hostelId: 1, fullName: 1 },
  { name: 'resident_hostel_name' },
);
residentSchema.index(
  { userId: 1 },
  {
    name: 'resident_student_user_unique',
    unique: true,
    partialFilterExpression: { userId: { $type: 'objectId' } },
  },
);

export function createResidentModel(connection: Connection): Model<ResidentDocument> {
  return (
    (connection.models['Resident'] as Model<ResidentDocument> | undefined) ??
    connection.model<ResidentDocument>('Resident', residentSchema)
  );
}
