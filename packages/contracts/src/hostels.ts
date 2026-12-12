import { z } from 'zod';

export const HOSTEL_TYPES = [
  'boys',
  'girls',
  'university',
  'private_student',
  'working_professionals',
  'mixed',
] as const;

export const HOSTEL_STATUSES = ['pending', 'active', 'rejected', 'suspended'] as const;

export const hostelTypeSchema = z.enum(HOSTEL_TYPES);
export const hostelStatusSchema = z.enum(HOSTEL_STATUSES);

export const hostelAddressSchema = z.object({
  addressLine: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(100),
  province: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().max(20).optional(),
});

const optionalPhoneSchema = z.string().trim().min(7).max(25).optional();

export const createHostelSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    type: hostelTypeSchema,

    ownerName: z.string().trim().min(2).max(120),
    ownerFatherName: z.string().trim().min(2).max(120),
    ownerCnic: z
      .string()
      .trim()
      .regex(/^(?:\d{13}|\d{5}-\d{7}-\d)$/, 'Enter a valid 13-digit CNIC')
      .transform((value) => value.replaceAll('-', '')),
    ownerNationality: z.string().trim().min(2).max(80),
    ownerEmail: z.string().trim().email().max(254),
    ownerPhone: z.string().trim().min(7).max(25),
    ownerWhatsApp: optionalPhoneSchema,
    ownerAlternatePhone: optionalPhoneSchema,
    ownerOccupation: z.string().trim().min(2).max(100).optional(),
    ownerResidentialAddress: z.string().trim().min(5).max(500),

    emergencyContactName: z.string().trim().min(2).max(120).optional(),
    emergencyContactPhone: optionalPhoneSchema,
    emergencyContactRelationship: z.string().trim().min(2).max(60).optional(),

    address: hostelAddressSchema,
    totalCapacity: z.number().int().min(1).max(10000),
  })
  .superRefine((data, ctx) => {
    const emergencyFields = [
      data.emergencyContactName,
      data.emergencyContactPhone,
      data.emergencyContactRelationship,
    ];
    const suppliedCount = emergencyFields.filter(
      (value) => value !== undefined && value.length > 0,
    ).length;

    if (suppliedCount > 0 && suppliedCount < 3) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provide the emergency contact name, phone and relationship together',
        path: ['emergencyContactName'],
      });
    }
  });

export const hostelIdParamsSchema = z.object({
  hostelId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid hostel ID'),
});

export const listHostelsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: hostelStatusSchema.optional(),
  type: hostelTypeSchema.optional(),
  city: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const hostelRecordSchema = z.object({
  _id: z.string().regex(/^[a-f\d]{24}$/i),
  name: z.string(),
  type: hostelTypeSchema,
  ownerName: z.string(),
  ownerFatherName: z.string().optional(),
  ownerCnicMasked: z.string().nullable().optional(),
  ownerNationality: z.string().optional(),
  ownerEmail: z.string().email(),
  ownerPhone: z.string(),
  ownerWhatsApp: z.string().optional(),
  ownerAlternatePhone: z.string().optional(),
  ownerOccupation: z.string().optional(),
  ownerResidentialAddress: z.string().optional(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  emergencyContactRelationship: z.string().optional(),
  ownerUserId: z.string().nullable(),
  address: hostelAddressSchema,
  totalCapacity: z.number().int(),
  status: hostelStatusSchema,
  rejectionReason: z.string().nullable(),
  reviewedBy: z.string().nullable(),
  reviewedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const hostelListDataSchema = z.object({
  items: z.array(hostelRecordSchema),
  pagination: z.object({
    page: z.number().int().min(1),
    limit: z.number().int().min(1),
    total: z.number().int().min(0),
    pages: z.number().int().min(0),
  }),
});

export type HostelType = z.infer<typeof hostelTypeSchema>;
export type HostelStatus = z.infer<typeof hostelStatusSchema>;
export type CreateHostelInput = z.infer<typeof createHostelSchema>;
export type ListHostelsQuery = z.infer<typeof listHostelsQuerySchema>;
export type HostelRecord = z.infer<typeof hostelRecordSchema>;
