import type { Connection, Model, Types } from 'mongoose';
import { Schema } from 'mongoose';

export interface FeeDocument {
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  hostelId: Types.ObjectId;
  residentId: Types.ObjectId;
  feeType: 'monthly_rent' | 'mess' | 'utility' | 'other';
  title: string;
  billingPeriod: string;
  amountPaisa: number;
  paidAmountPaisa: number;
  dueDate: Date;
  notes: string | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function createFeeModel(connection: Connection): Model<FeeDocument> {
  const schema = new Schema<FeeDocument>(
    {
      tenantId: { type: Schema.Types.ObjectId, required: true },
      branchId: { type: Schema.Types.ObjectId, required: true },
      hostelId: { type: Schema.Types.ObjectId, required: true },
      residentId: { type: Schema.Types.ObjectId, required: true },
      feeType: {
        type: String,
        enum: ['monthly_rent', 'mess', 'utility', 'other'],
        required: true,
      },
      title: { type: String, required: true, trim: true, maxlength: 150 },
      billingPeriod: {
        type: String,
        required: true,
        match: /^\d{4}-(0[1-9]|1[0-2])$/,
      },
      amountPaisa: {
        type: Number,
        required: true,
        min: 1,
        validate: Number.isSafeInteger,
      },
      paidAmountPaisa: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger,
      },
      dueDate: { type: Date, required: true },
      notes: { type: String, default: null, maxlength: 1000 },
      cancelledAt: { type: Date, default: null },
    },
    { timestamps: true, versionKey: false },
  );

  schema.index({ tenantId: 1, branchId: 1, hostelId: 1, createdAt: -1 });
  schema.index({ tenantId: 1, branchId: 1, hostelId: 1, residentId: 1, dueDate: 1 });
  schema.index(
    { tenantId: 1, branchId: 1, hostelId: 1, residentId: 1, billingPeriod: 1 },
    { unique: true, partialFilterExpression: { feeType: 'monthly_rent' } },
  );

  return (
    (connection.models['Fee'] as Model<FeeDocument> | undefined) ??
    connection.model<FeeDocument>('Fee', schema)
  );
}
