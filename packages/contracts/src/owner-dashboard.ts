import { z } from 'zod';
import { HOSTEL_STATUSES, HOSTEL_TYPES } from './hostels.js';

export const ownerDashboardSchema = z.object({
  tenant: z.object({
    name: z.string(),
    status: z.enum(['trial', 'active']),
    trialEndsAt: z.string().datetime().nullable(),
  }),
  branch: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i),
    name: z.string(),
    code: z.string(),
    city: z.string().nullable(),
    province: z.string().nullable(),
  }),
  hostel: z
    .object({
      name: z.string(),
      type: z.enum([...HOSTEL_TYPES]),
      status: z.enum([...HOSTEL_STATUSES]),
      city: z.string(),
      province: z.string(),
      totalCapacity: z.number().int().positive(),
    })
    .nullable(),
});

export const ownerDashboardResponseSchema = z.object({
  data: ownerDashboardSchema,
});

export type OwnerDashboard = z.infer<typeof ownerDashboardSchema>;
