import type { RequestHandler } from 'express';
import { acceptOwnerInvitationRequestSchema } from '@hostelhub/contracts';
import type { AcceptOwnerInvitationRequest } from '@hostelhub/contracts';
import { AppError, notFoundError } from '../http/errors.js';
import { sendOk } from '../http/respond.js';
import { createRateLimiter } from '../http/security.js';
import { getValidated, validate } from '../http/validate.js';
import { createCsrfGuard } from '../auth/csrf.js';
import type { OwnerInvitationAcceptanceService } from './owner-invitation-acceptance.js';
import {
  OwnerInvitationConflictError,
  OwnerInvitationInvalidError,
  OwnerInvitationPasswordError,
} from './owner-invitation-acceptance.js';
import type { PublicRouteRegistrar } from '../routes/registry.js';

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
};

export interface OwnerInvitationRoutesDeps {
  service: OwnerInvitationAcceptanceService;
  allowedOrigins: readonly string[];
}

/** POST /owner-invitations/accept (mounted under /api/v1). */
export function registerOwnerInvitationRoutes(
  api: PublicRouteRegistrar,
  deps: OwnerInvitationRoutesDeps,
): void {
  const limiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 5,
  });

  api.post(
    '/owner-invitations/accept',
    noStore,
    limiter,
    createCsrfGuard(deps.allowedOrigins),
    validate({ body: acceptOwnerInvitationRequestSchema }),
    async (_req, res) => {
      const input = getValidated<AcceptOwnerInvitationRequest>(res, 'body');

      try {
        const result = await deps.service.accept(input);
        sendOk(res, result, 201);
      } catch (error) {
        if (error instanceof OwnerInvitationInvalidError) {
          throw notFoundError('Invitation is invalid or expired');
        }

        if (error instanceof OwnerInvitationConflictError) {
          throw new AppError('CONFLICT', 409, error.message);
        }

        if (error instanceof OwnerInvitationPasswordError) {
          throw new AppError('VALIDATION_FAILED', 400, error.message);
        }

        throw error;
      }
    },
  );
}
