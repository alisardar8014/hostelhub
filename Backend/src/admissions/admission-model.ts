import mongoose from 'mongoose';
import type { Connection, Model, Types } from 'mongoose';
import { ADMISSION_STATUSES } from '@hostelhub/contracts';

export interface AdmissionDocument {
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  hostelId: Types.ObjectId;
  residentId: Types.ObjectId;
  bedId: Types.ObjectId;
  status: (typeof ADMISSION_STATUSES)[number];
  admissionDate: Date;
  expectedCheckoutDate: Date | null;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  cancelledAt: Date | null;
  notes: string | null;
}

const admissionSchema = new mongoose.Schema<AdmissionDocument>(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel', required: true },
    residentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Resident', required: true },
    bedId: { type: mongoose.Schema.Types.ObjectId, ref: 'Bed', required: true },
    status: {
      type: String,
      enum: [...ADMISSION_STATUSES],
      required: true,
      default: 'pending',
    },
    admissionDate: { type: Date, required: true },
    expectedCheckoutDate: { type: Date, default: null },
    checkedInAt: { type: Date, default: null },
    checkedOutAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    notes: { type: String, default: null, trim: true, maxlength: 1000 },
  },
  { timestamps: true, collection: 'admissions', strict: 'throw' },
);

// A bed cannot have two active admissions, even under concurrent requests.
admissionSchema.index(
  { tenantId: 1, branchId: 1, hostelId: 1, bedId: 1 },
  {
    unique: true,
    name: 'one_active_admission_per_bed',
    partialFilterExpression: { status: 'active' },
  },
);

// A resident cannot occupy two beds simultaneously.
admissionSchema.index(
  { tenantId: 1, branchId: 1, hostelId: 1, residentId: 1 },
  {
    unique: true,
    name: 'one_active_admission_per_resident',
    partialFilterExpression: { status: 'active' },
  },
);

admissionSchema.index(
  { tenantId: 1, branchId: 1, hostelId: 1, status: 1, admissionDate: -1 },
  { name: 'admissions_hostel_status_date' },
);

export function createAdmissionModel(connection: Connection): Model<AdmissionDocument> {
  return (
    (connection.models['Admission'] as Model<AdmissionDocument> | undefined) ??
    connection.model<AdmissionDocument>('Admission', admissionSchema)
  );
}
