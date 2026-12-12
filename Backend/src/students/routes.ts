import type { RequestHandler } from 'express';
import { acceptStudentInvitationRequestSchema, residentIdParamsSchema } from '@hostelhub/contracts';
import type { AcceptStudentInvitationRequest } from '@hostelhub/contracts';
import { getPrincipal, requirePermissions } from '../auth/middleware.js';
import { createCsrfGuard } from '../auth/csrf.js';
import { AppError, notFoundError } from '../http/errors.js';
import { sendOk } from '../http/respond.js';
import { createRateLimiter } from '../http/security.js';
import { getValidated, validate } from '../http/validate.js';

import type { ProtectedRouteRegistrar, PublicRouteRegistrar } from '../routes/registry.js';
import type { StudentsService } from './service.js';
import {
  StudentInvitationInvalidError,
  StudentsAccessDeniedError,
  StudentsConflictError,
  StudentsPasswordError,
} from './service.js';

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
};

const RESIDENT_ROLES = ['owner', 'staff'] as const;
const STUDENT_ROLES = ['student'] as const;

function mapStudentsError(error: unknown): never {
  if (
    error instanceof StudentsAccessDeniedError ||
    error instanceof StudentInvitationInvalidError
  ) {
    throw notFoundError('Student record or invitation not found');
  }

  if (error instanceof StudentsConflictError) {
    throw new AppError('CONFLICT', 409, error.message);
  }

  if (error instanceof StudentsPasswordError) {
    throw new AppError('VALIDATION_FAILED', 400, error.message);
  }

  throw error;
}

export function registerStudentsRoutes(
  publicApi: PublicRouteRegistrar,
  protectedApi: ProtectedRouteRegistrar,
  service: StudentsService,
  allowedOrigins: readonly string[],
): void {
  const invitationLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 5,
  });

  // Public endpoint: student accepts an invitation and creates their account.
  publicApi.post(
    '/student-invitations/accept',
    noStore,
    invitationLimiter,
    createCsrfGuard(allowedOrigins),
    validate({ body: acceptStudentInvitationRequestSchema }),
    (async (_req, res) => {
      const input = getValidated<AcceptStudentInvitationRequest>(res, 'body');

      try {
        sendOk(res, await service.acceptInvitation(input), 201);
      } catch (error) {
        mapStudentsError(error);
      }
    }) as RequestHandler,
  );

  // Protected endpoint: owner/staff invites an existing resident.
  protectedApi.post(
    '/residents/:residentId/student-invitation',
    RESIDENT_ROLES,
    requirePermissions('residents.write'),
    noStore,
    validate({ params: residentIdParamsSchema }),
    (async (_req, res) => {
      const { residentId } = getValidated<{ residentId: string }>(res, 'params');

      try {
        sendOk(res, await service.createInvitation(getPrincipal(res), residentId), 201);
      } catch (error) {
        mapStudentsError(error);
      }
    }) as RequestHandler,
  );

  // Student endpoint: own dashboard.
  protectedApi.get('/students/me/dashboard', STUDENT_ROLES, noStore, (async (_req, res) => {
    try {
      sendOk(res, await service.getDashboard(getPrincipal(res)));
    } catch (error) {
      mapStudentsError(error);
    }
  }) as RequestHandler);

  // Student endpoint: own fee records.
  protectedApi.get('/students/me/fees', STUDENT_ROLES, noStore, (async (_req, res) => {
    try {
      sendOk(res, await service.listMyFees(getPrincipal(res)));
    } catch (error) {
      mapStudentsError(error);
    }
  }) as RequestHandler);

  // Student endpoint: own payment history.
  protectedApi.get('/students/me/payments', STUDENT_ROLES, noStore, (async (_req, res) => {
    try {
      sendOk(res, await service.listMyPayments(getPrincipal(res)));
    } catch (error) {
      mapStudentsError(error);
    }
  }) as RequestHandler);
}
