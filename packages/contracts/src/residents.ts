import { z } from 'zod';
import { successEnvelopeSchema } from './api.js';

export const RESIDENT_STATUSES = ['active', 'inactive', 'archived'] as const;
export const RESIDENT_GENDERS = ['male', 'female', 'other', 'prefer_not_to_say'] as const;

export const residentStatusSchema = z.enum(RESIDENT_STATUSES);
export const residentGenderSchema = z.enum(RESIDENT_GENDERS);

const phoneSchema = z.string().trim().min(7).max(20);
const identityNumberSchema = z.string().regex(/^\d{13}$/, 'CNIC/B-Form must contain 13 digits');
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');

export const createResidentSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    fatherName: z.string().trim().min(2).max(150),
    phone: phoneSchema,
    email: z.string().trim().email().max(254).nullable().optional(),
    whatsapp: phoneSchema.nullable().optional(),
    dateOfBirth: dateSchema.nullable().optional(),
    gender: residentGenderSchema.optional(),
    identityNumber: identityNumberSchema.nullable().optional(),
    guardianName: z.string().trim().min(2).max(150).nullable().optional(),
    guardianPhone: phoneSchema.nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const updateResidentSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    fatherName: z.string().trim().min(2).max(150).optional(),
    phone: phoneSchema.optional(),
    email: z.string().trim().email().max(254).nullable().optional(),
    whatsapp: phoneSchema.nullable().optional(),
    dateOfBirth: dateSchema.nullable().optional(),
    gender: residentGenderSchema.nullable().optional(),
    identityNumber: identityNumberSchema.nullable().optional(),
    guardianName: z.string().trim().min(2).max(150).nullable().optional(),
    guardianPhone: phoneSchema.nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
    status: residentStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

export const residentIdParamsSchema = z.object({
  residentId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid resident ID'),
});

export const residentRecordSchema = z.object({
  _id: z.string().regex(/^[a-f\d]{24}$/i),
  fullName: z.string(),
  fatherName: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  whatsapp: z.string().nullable(),
  dateOfBirth: z.string().nullable(),
  gender: residentGenderSchema.nullable(),
  identityMasked: z.string().nullable(),
  guardianName: z.string().nullable(),
  guardianPhone: z.string().nullable(),
  address: z.string().nullable(),
  status: residentStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const residentListDataSchema = z.object({
  items: z.array(residentRecordSchema),
});

export const residentListResponseSchema = successEnvelopeSchema(residentListDataSchema);
export const residentResponseSchema = successEnvelopeSchema(residentRecordSchema);

export type CreateResidentInput = z.infer<typeof createResidentSchema>;
export type UpdateResidentInput = z.infer<typeof updateResidentSchema>;
export type ResidentRecord = z.infer<typeof residentRecordSchema>;
