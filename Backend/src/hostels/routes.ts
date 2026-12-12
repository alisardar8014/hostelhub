import type { RequestHandler } from 'express';
import { z } from 'zod';
import {
  createHostelSchema,
  hostelIdParamsSchema,
  listHostelsQuerySchema,
} from '@hostelhub/contracts';
import type { CreateHostelInput, ListHostelsQuery } from '@hostelhub/contracts';
import { getPrincipal } from '../auth/middleware.js';
import { notFoundError } from '../http/errors.js';
import { getValidated, validate } from '../http/validate.js';
import { sendOk } from '../http/respond.js';
import type { HostelService } from './service.js';
import type { OwnerApprovalService } from '../onboarding/owner-approval.js';
import { OwnerApprovalConflictError } from '../onboarding/owner-approval.js';
import type { PublicRouteRegistrar, ProtectedRouteRegistrar } from '../routes/registry.js';

const rejectionSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export function registerHostelRoutes(
  publicApi: PublicRouteRegistrar,
  protectedApi: ProtectedRouteRegistrar,
  service: HostelService,
  ownerApproval?: OwnerApprovalService,
): void {
  // Public registration: every new hostel starts as pending.
  publicApi.post('/hostels', validate({ body: createHostelSchema }), (async (_req, res) => {
    const input = getValidated<CreateHostelInput>(res, 'body');
    const hostel = await service.create(input);
    sendOk(res, hostel, 201);
  }) as RequestHandler);

  // Super Admin only: list and search all hostel registrations.
  protectedApi.get(
    '/hostels',
    ['super_admin'],
    validate({ query: listHostelsQuerySchema }),
    (async (_req, res) => {
      const query = getValidated<ListHostelsQuery>(res, 'query');
      const result = await service.list(query);
      sendOk(res, result);
    }) as RequestHandler,
  );

  // Super Admin only: get one hostel.
  protectedApi.get(
    '/hostels/:hostelId',
    ['super_admin'],
    validate({ params: hostelIdParamsSchema }),
    (async (_req, res) => {
      const { hostelId } = getValidated<{ hostelId: string }>(res, 'params');
      const hostel = await service.getById(hostelId);
      if (!hostel) throw notFoundError('Hostel not found');
      sendOk(res, hostel);
    }) as RequestHandler,
  );

  // Super Admin only: approve a pending hostel.
  protectedApi.patch(
    '/hostels/:hostelId/approve',
    ['super_admin'],
    validate({ params: hostelIdParamsSchema }),
    (async (_req, res) => {
      const { hostelId } = getValidated<{ hostelId: string }>(res, 'params');
      const principal = getPrincipal(res);

      if (ownerApproval === undefined) {
        const hostel = await service.review(hostelId, 'active', principal.userId);
        if (!hostel) throw notFoundError('Hostel not found');
        sendOk(res, hostel);
        return;
      }

      try {
        const result = await ownerApproval.approve(hostelId, principal.userId);
        sendOk(res, result);
      } catch (error) {
        if (error instanceof OwnerApprovalConflictError) {
          throw notFoundError('Pending hostel not found; it may already have been approved');
        }
        throw error;
      }
    }) as RequestHandler,
  );

  // Super Admin only: generate or resend an Owner invitation.
  protectedApi.post(
    '/hostels/:hostelId/owner-invitation',
    ['super_admin'],
    validate({ params: hostelIdParamsSchema }),
    (async (_req, res) => {
      const { hostelId } = getValidated<{ hostelId: string }>(res, 'params');
      const principal = getPrincipal(res);

      if (!ownerApproval) {
        throw notFoundError('Owner invitation service is unavailable');
      }

      try {
        const result = await ownerApproval.generateInvitation(hostelId, principal.userId);
        res.setHeader('Cache-Control', 'no-store');
        sendOk(res, result);
      } catch (error) {
        if (error instanceof OwnerApprovalConflictError) {
          throw notFoundError('Active hostel with an unlinked Owner account not found');
        }
        throw error;
      }
    }) as RequestHandler,
  );

  // Super Admin only: reject a pending hostel with a reason.
  protectedApi.patch(
    '/hostels/:hostelId/reject',
    ['super_admin'],
    validate({ params: hostelIdParamsSchema, body: rejectionSchema }),
    (async (_req, res) => {
      const { hostelId } = getValidated<{ hostelId: string }>(res, 'params');
      const { reason } = getValidated<{ reason: string }>(res, 'body');
      const principal = getPrincipal(res);
      const hostel = await service.review(hostelId, 'rejected', principal.userId, reason);
      if (!hostel) throw notFoundError('Hostel not found');
      sendOk(res, hostel);
    }) as RequestHandler,
  );

  // Super Admin only: suspend an active hostel.
  protectedApi.patch(
    '/hostels/:hostelId/suspend',
    ['super_admin'],
    validate({ params: hostelIdParamsSchema }),
    (async (_req, res) => {
      const { hostelId } = getValidated<{ hostelId: string }>(res, 'params');
      const principal = getPrincipal(res);
      const hostel = await service.review(hostelId, 'suspended', principal.userId);
      if (!hostel) throw notFoundError('Hostel not found');
      sendOk(res, hostel);
    }) as RequestHandler,
  );
}
