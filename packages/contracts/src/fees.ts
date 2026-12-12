import { z } from 'zod';
import { successEnvelopeSchema } from './api.js';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');

export const FEE_TYPES = ['monthly_rent', 'mess', 'utility', 'other'] as const;
export const FEE_STATUSES = ['unpaid', 'partially_paid', 'paid', 'overdue', 'cancelled'] as const;
export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'easypaisa', 'jazzcash', 'other'] as const;

export const feeTypeSchema = z.enum(FEE_TYPES);
export const feeStatusSchema = z.enum(FEE_STATUSES);
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);

export const createFeeSchema = z
  .object({
    residentId: objectIdSchema,
    feeType: feeTypeSchema,
    title: z.string().trim().min(2).max(150),
    billingPeriod: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    amountPaisa: z.number().int().positive().max(100000000000),
    dueDate: dateSchema,
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const feeIdParamsSchema = z.object({
  feeId: objectIdSchema,
});

export const createPaymentSchema = z
  .object({
    amountPaisa: z.number().int().positive().max(100000000000),
    paymentDate: dateSchema,
    method: paymentMethodSchema,
    reference: z.string().trim().max(120).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const feeRecordSchema = z.object({
  _id: objectIdSchema,
  residentId: objectIdSchema,
  residentName: z.string(),
  feeType: feeTypeSchema,
  title: z.string(),
  billingPeriod: z.string(),
  amountPaisa: z.number().int().nonnegative(),
  paidAmountPaisa: z.number().int().nonnegative(),
  balancePaisa: z.number().int().nonnegative(),
  status: feeStatusSchema,
  dueDate: z.string(),
  notes: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const paymentRecordSchema = z.object({
  _id: objectIdSchema,
  feeId: objectIdSchema,
  amountPaisa: z.number().int().positive(),
  paymentDate: z.string().datetime(),
  method: paymentMethodSchema,
  reference: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string().datetime(),
});

export const feeListResponseSchema = successEnvelopeSchema(
  z.object({
    items: z.array(feeRecordSchema),
  }),
);

export const feeResponseSchema = successEnvelopeSchema(feeRecordSchema);

export const paymentListResponseSchema = successEnvelopeSchema(
  z.object({
    items: z.array(paymentRecordSchema),
  }),
);

export const paymentResponseSchema = successEnvelopeSchema(paymentRecordSchema);

export type CreateFeeInput = z.infer<typeof createFeeSchema>;
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type FeeRecord = z.infer<typeof feeRecordSchema>;
export type PaymentRecord = z.infer<typeof paymentRecordSchema>;
