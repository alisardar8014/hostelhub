import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './auth.js';
import { successEnvelopeSchema } from './api.js';
import { feeRecordSchema, paymentRecordSchema } from './fees.js';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

export const acceptStudentInvitationRequestSchema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

export const acceptStudentInvitationResponseSchema = z.object({
  accepted: z.literal(true),
  email: z.string().email(),
  userId: z.string(),
});

export const createStudentInvitationResponseSchema = z.object({
  invitationId: z.string(),
  email: z.string().email(),
  expiresAt: z.coerce.date(),
  token: z.string().min(20).max(200),
});

export const studentDashboardResponseSchema = successEnvelopeSchema(
  z.object({
    profile: z.object({
      residentId: objectIdSchema,
      fullName: z.string(),
      fatherName: z.string(),
      phone: z.string(),
      email: z.string().nullable(),
      whatsapp: z.string().nullable(),
      status: z.string(),
      hostelName: z.string(),
    }),
    stay: z
      .object({
        roomNumber: z.string(),
        bedNumber: z.string(),
        floor: z.string().nullable(),
        admissionDate: z.string(),
        expectedCheckoutDate: z.string().nullable(),
      })
      .nullable(),
    feeSummary: z.object({
      totalFeesPaisa: z.number().int().nonnegative(),
      totalPaidPaisa: z.number().int().nonnegative(),
      outstandingPaisa: z.number().int().nonnegative(),
      unpaidCount: z.number().int().nonnegative(),
    }),
  }),
);

export const studentFeesResponseSchema = successEnvelopeSchema(
  z.object({
    items: z.array(feeRecordSchema),
  }),
);

export const studentPaymentsResponseSchema = successEnvelopeSchema(
  z.object({
    items: z.array(paymentRecordSchema),
  }),
);

export type AcceptStudentInvitationRequest = z.infer<typeof acceptStudentInvitationRequestSchema>;

export type AcceptStudentInvitationResponse = z.infer<typeof acceptStudentInvitationResponseSchema>;

export type CreateStudentInvitationResponse = z.infer<typeof createStudentInvitationResponseSchema>;

export type StudentDashboardResponse = z.infer<typeof studentDashboardResponseSchema>;
