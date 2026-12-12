import { z } from 'zod';
import { successEnvelopeSchema } from './api.js';

export const USER_ROLES = ['super_admin', 'owner', 'staff', 'student'] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

/**
 * CSRF defence for the cookie-based browser endpoints (login, refresh, logout): the web app
 * must send this exact header, which a cross-site form or image request cannot add.
 */
export const CSRF_HEADER_NAME = 'X-Requested-With';
export const CSRF_HEADER_VALUE = 'hostelhub-web';

/** Policy for NEW passwords (bootstrap admin, later change-password). Login accepts any length up to the cap. */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
/** Upper bound on a submitted password, to stop oversized-input denial of service. */
export const LOGIN_PASSWORD_CAP = 1024;

export const loginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(LOGIN_PASSWORD_CAP),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** One-time owner invitation acceptance. Tenant, branch and role are never client supplied. */
export const acceptOwnerInvitationRequestSchema = z
  .object({
    token: z.string().min(20).max(200),
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .strict();

export type AcceptOwnerInvitationRequest = z.infer<typeof acceptOwnerInvitationRequestSchema>;

export const acceptOwnerInvitationDataSchema = z.object({
  accepted: z.literal(true),
  email: z.email(),
  userId: z.string().min(1),
});

export type AcceptOwnerInvitationData = z.infer<typeof acceptOwnerInvitationDataSchema>;

export const acceptOwnerInvitationResponseSchema = successEnvelopeSchema(
  acceptOwnerInvitationDataSchema,
);

export const authUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().min(1),
  role: userRoleSchema,
});
export type AuthUser = z.infer<typeof authUserSchema>;

/** Body of login and refresh responses. The refresh token is NEVER in the body (cookie only). */
export const authTokensDataSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresInSeconds: z.number().int().positive(),
  user: authUserSchema,
});
export type AuthTokensData = z.infer<typeof authTokensDataSchema>;

export const loginResponseSchema = successEnvelopeSchema(authTokensDataSchema);
export const refreshResponseSchema = loginResponseSchema;
export const meResponseSchema = successEnvelopeSchema(authUserSchema);
