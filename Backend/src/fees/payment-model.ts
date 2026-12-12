import type { Connection, Model, Types } from 'mongoose';
import { Schema } from 'mongoose';

export interface PaymentDocument {
  tenantId: Types.ObjectId;
  branchId: Types.ObjectId;
  hostelId: Types.ObjectId;
  feeId: Types.ObjectId;
  residentId: Types.ObjectId;
  amountPaisa: number;
  paymentDate: Date;
  method: 'cash' | 'bank_transfer' | 'easypaisa' | 'jazzcash' | 'other';
  reference: string | null;
  notes: string | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export function createPaymentModel(connection: Connection): Model<PaymentDocument> {
  const schema = new Schema<PaymentDocument>(
    {
      tenantId: { type: Schema.Types.ObjectId, required: true },
      branchId: { type: Schema.Types.ObjectId, required: true },
      hostelId: { type: Schema.Types.ObjectId, required: true },
      feeId: { type: Schema.Types.ObjectId, required: true },
      residentId: { type: Schema.Types.ObjectId, required: true },
      amountPaisa: {
        type: Number,
        required: true,
        min: 1,
        validate: Number.isSafeInteger,
      },
      paymentDate: { type: Date, required: true },
      method: {
        type: String,
        enum: ['cash', 'bank_transfer', 'easypaisa', 'jazzcash', 'other'],
        required: true,
      },
      reference: { type: String, default: null, maxlength: 120 },
      notes: { type: String, default: null, maxlength: 1000 },
      createdBy: { type: Schema.Types.ObjectId, required: true },
    },
    { timestamps: true, versionKey: false },
  );

  schema.index({ tenantId: 1, branchId: 1, hostelId: 1, feeId: 1, createdAt: -1 });
  schema.index({ tenantId: 1, branchId: 1, hostelId: 1, residentId: 1, paymentDate: -1 });

  return (
    (connection.models['Payment'] as Model<PaymentDocument> | undefined) ??
    connection.model<PaymentDocument>('Payment', schema)
  );
}
