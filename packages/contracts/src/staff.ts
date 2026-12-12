import { z } from 'zod';
import { successEnvelopeSchema } from './api.js';
import { permissionOverridesSchema, staffRoleSchema } from './permissions.js';

export const createStaffInvitationRequestSchema = z
  .object({
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(30).optional(),
    branchId: z.string().min(1),
    role: staffRoleSchema,
    permissionOverrides: permissionOverridesSchema.default({}),
  })
  .strict();

export type CreateStaffInvitationRequest = z.infer<typeof createStaffInvitationRequestSchema>;

export const updateStaffAccessRequestSchema = z
  .object({
    role: staffRoleSchema,
    permissionOverrides: permissionOverridesSchema,
  })
  .strict();

export type UpdateStaffAccessRequest = z.infer<typeof updateStaffAccessRequestSchema>;

export const acceptStaffInvitationRequestSchema = z
  .object({
    token: z.string().min(20).max(200),
    password: z.string().min(12).max(128),
  })
  .strict();

export type AcceptStaffInvitationRequest = z.infer<typeof acceptStaffInvitationRequestSchema>;

export const staffInvitationAcceptedDataSchema = z.object({
  accepted: z.literal(true),
  email: z.email(),
  userId: z.string().min(1),
});

export const staffInvitationAcceptedResponseSchema = successEnvelopeSchema(
  staffInvitationAcceptedDataSchema,
);

export const staffPermissionSummarySchema = z.object({
  role: staffRoleSchema,
  permissionOverrides: permissionOverridesSchema,
  effectivePermissions: z.array(z.string()),
});

export type StaffPermissionSummary = z.infer<typeof staffPermissionSummarySchema>;
