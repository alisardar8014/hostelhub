import mongoose from 'mongoose';
import type { Connection, Model, Types } from 'mongoose';
import { HOSTEL_STATUSES, HOSTEL_TYPES } from '@hostelhub/contracts';

export interface HostelDocument {
  name: string;
  type: (typeof HOSTEL_TYPES)[number];
  ownerName: string;
  ownerFatherName?: string;
  ownerCnicEncrypted?: string;
  ownerCnicLastDigit?: string;
  ownerNationality?: string;
  ownerEmail: string;
  ownerPhone: string;
  ownerWhatsApp?: string;
  ownerAlternatePhone?: string;
  ownerOccupation?: string;
  ownerResidentialAddress?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  ownerUserId: Types.ObjectId | null;
  tenantId?: Types.ObjectId | null;
  branchId?: Types.ObjectId | null;
  address: {
    addressLine: string;
    city: string;
    province: string;
    postalCode?: string;
  };
  totalCapacity: number;
  allocatedBeds?: number;
  status: (typeof HOSTEL_STATUSES)[number];
  rejectionReason: string | null;
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
}

const hostelSchema = new mongoose.Schema<HostelDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    type: { type: String, enum: [...HOSTEL_TYPES], required: true },
    ownerName: { type: String, required: true, trim: true, maxlength: 120 },
    ownerFatherName: { type: String, trim: true, maxlength: 120 },
    ownerCnicEncrypted: { type: String, select: false },
    ownerCnicLastDigit: { type: String, select: false, maxlength: 1 },
    ownerNationality: { type: String, trim: true, maxlength: 80 },
    ownerEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    ownerPhone: { type: String, required: true, trim: true, maxlength: 25 },
    ownerWhatsApp: { type: String, trim: true, maxlength: 25 },
    ownerAlternatePhone: { type: String, trim: true, maxlength: 25 },
    ownerOccupation: { type: String, trim: true, maxlength: 100 },
    ownerResidentialAddress: { type: String, trim: true, maxlength: 500 },
    emergencyContactName: { type: String, trim: true, maxlength: 120 },
    emergencyContactPhone: { type: String, trim: true, maxlength: 25 },
    emergencyContactRelationship: { type: String, trim: true, maxlength: 60 },
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      ref: 'User',
    },
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    address: {
      addressLine: { type: String, required: true, trim: true, maxlength: 300 },
      city: { type: String, required: true, trim: true, maxlength: 100 },
      province: { type: String, required: true, trim: true, maxlength: 100 },
      postalCode: { type: String, trim: true, maxlength: 20 },
    },
    totalCapacity: { type: Number, required: true, min: 1, max: 10000 },
    allocatedBeds: { type: Number, required: true, default: 0, min: 0 },
    status: {
      type: String,
      enum: [...HOSTEL_STATUSES],
      default: 'pending',
      required: true,
    },
    rejectionReason: { type: String, default: null, maxlength: 500 },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      ref: 'User',
    },
    reviewedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'hostels',
  },
);

hostelSchema.index({ status: 1, createdAt: -1 });
hostelSchema.index({ 'address.city': 1, status: 1 });
hostelSchema.index({ ownerEmail: 1 });
hostelSchema.index({ name: 'text', ownerName: 'text', ownerEmail: 'text' });

export function createHostelModel(connection: Connection): Model<HostelDocument> {
  return (
    (connection.models['Hostel'] as Model<HostelDocument> | undefined) ??
    connection.model<HostelDocument>('Hostel', hostelSchema)
  );
}
