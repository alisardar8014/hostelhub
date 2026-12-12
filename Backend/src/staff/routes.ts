import type { RequestHandler } from 'express';
import { z } from 'zod';
import {
  acceptStaffInvitationRequestSchema,
  createStaffInvitationRequestSchema,
  updateStaffAccessRequestSchema,
} from '@hostelhub/contracts';
import type {
  AcceptStaffInvitationRequest,
  CreateStaffInvitationRequest,
  UpdateStaffAccessRequest,
} from '@hostelhub/contracts';
import { getPrincipal } from '../auth/middleware.js';
import { createCsrfGuard } from '../auth/csrf.js';
import { AppError, notFoundError } from '../http/errors.js';
import { sendOk } from '../http/respond.js';
import { createRateLimiter } from '../http/security.js';
import { getValidated, validate } from '../http/validate.js';
import type { ProtectedRouteRegistrar, PublicRouteRegistrar } from '../routes/registry.js';
import type { StaffService } from './service.js';
import {
  StaffAccessDeniedError,
  StaffConflictError,
  StaffInvitationInvalidError,
  StaffPasswordError,
} from './service.js';

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
};

const userIdParamsSchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i),
});

const staffStatusSchema = z
  .object({
    status: z.enum(['active', 'suspended', 'deactivated']),
  })
  .strict();

function mapStaffError(error: unknown): never {
  if (error instanceof StaffAccessDeniedError) {
    throw notFoundError('Staff record not found');
  }

  if (error instanceof StaffInvitationInvalidError) {
    throw notFoundError('Staff invitation is invalid or expired');
  }

  if (error instanceof StaffConflictError) {
    throw new AppError('CONFLICT', 409, error.message);
  }

  if (error instanceof StaffPasswordError) {
    throw new AppError('VALIDATION_FAILED', 400, error.message);
  }

  throw error;
}

export function registerStaffRoutes(
  publicApi: PublicRouteRegistrar,
  protectedApi: ProtectedRouteRegistrar,
  service: StaffService,
  allowedOrigins: readonly string[],
): void {
  const invitationLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 5,
  });

  publicApi.post(
    '/staff-invitations/accept',
    noStore,
    invitationLimiter,
    createCsrfGuard(allowedOrigins),
    validate({ body: acceptStaffInvitationRequestSchema }),
    (async (_req, res) => {
      const input = getValidated<AcceptStaffInvitationRequest>(res, 'body');

      try {
        sendOk(res, await service.acceptInvitation(input), 201);
      } catch (error) {
        mapStaffError(error);
      }
    }) as RequestHandler,
  );

  protectedApi.get('/owner/staff', ['owner'], noStore, (async (_req, res) => {
    try {
      sendOk(res, await service.listStaff(getPrincipal(res)));
    } catch (error) {
      mapStaffError(error);
    }
  }) as RequestHandler);

  protectedApi.post(
    '/owner/staff/invitations',
    ['owner'],
    noStore,
    validate({ body: createStaffInvitationRequestSchema }),
    (async (_req, res) => {
      const input = getValidated<CreateStaffInvitationRequest>(res, 'body');

      try {
        sendOk(res, await service.createInvitation(getPrincipal(res), input), 201);
      } catch (error) {
        mapStaffError(error);
      }
    }) as RequestHandler,
  );

  protectedApi.patch(
    '/owner/staff/:userId/access',
    ['owner'],
    validate({
      params: userIdParamsSchema,
      body: updateStaffAccessRequestSchema,
    }),
    (async (_req, res) => {
      const { userId } = getValidated<{ userId: string }>(res, 'params');
      const input = getValidated<UpdateStaffAccessRequest>(res, 'body');

      try {
        sendOk(
          res,
          await service.updateAccess(getPrincipal(res), {
            userId,
            ...input,
          }),
        );
      } catch (error) {
        mapStaffError(error);
      }
    }) as RequestHandler,
  );

  protectedApi.patch(
    '/owner/staff/:userId/status',
    ['owner'],
    validate({
      params: userIdParamsSchema,
      body: staffStatusSchema,
    }),
    (async (_req, res) => {
      const { userId } = getValidated<{ userId: string }>(res, 'params');
      const { status } = getValidated<{
        status: 'active' | 'suspended' | 'deactivated';
      }>(res, 'body');

      try {
        sendOk(
          res,
          await service.updateStatus(getPrincipal(res), {
            userId,
            status,
          }),
        );
      } catch (error) {
        mapStaffError(error);
      }
    }) as RequestHandler,
  );
}
