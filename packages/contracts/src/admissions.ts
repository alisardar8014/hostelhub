import { z } from 'zod';
import { successEnvelopeSchema } from './api.js';

export const ADMISSION_STATUSES = ['pending', 'active', 'completed', 'cancelled'] as const;

export const admissionStatusSchema = z.enum(ADMISSION_STATUSES);

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');

export const createAdmissionSchema = z
  .object({
    residentId: objectIdSchema,
    bedId: objectIdSchema,
    admissionDate: dateSchema,
    expectedCheckoutDate: dateSchema.nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.expectedCheckoutDate === undefined ||
      value.expectedCheckoutDate === null ||
      value.expectedCheckoutDate >= value.admissionDate,
    'Expected checkout date cannot be before admission date',
  );

export const admissionIdParamsSchema = z.object({
  admissionId: objectIdSchema,
});

export const admissionRecordSchema = z.object({
  _id: objectIdSchema,
  residentId: objectIdSchema,
  bedId: objectIdSchema,
  status: admissionStatusSchema,
  admissionDate: z.string().datetime(),
  expectedCheckoutDate: z.string().datetime().nullable(),
  checkedInAt: z.string().datetime().nullable(),
  checkedOutAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const admissionListDataSchema = z.object({
  items: z.array(admissionRecordSchema),
});

export const admissionListResponseSchema = successEnvelopeSchema(admissionListDataSchema);
export const admissionResponseSchema = successEnvelopeSchema(admissionRecordSchema);

export type CreateAdmissionInput = z.infer<typeof createAdmissionSchema>;
export type AdmissionRecord = z.infer<typeof admissionRecordSchema>;
