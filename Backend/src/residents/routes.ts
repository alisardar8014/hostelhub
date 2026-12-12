import type { RequestHandler } from 'express';
import {
  createResidentSchema,
  residentIdParamsSchema,
  updateResidentSchema,
} from '@hostelhub/contracts';
import type { CreateResidentInput, UpdateResidentInput } from '@hostelhub/contracts';
import { getPrincipal, requirePermissions } from '../auth/middleware.js';
import { getValidated, validate } from '../http/validate.js';
import { sendOk } from '../http/respond.js';
import type { ProtectedRouteRegistrar } from '../routes/registry.js';
import type { ResidentsService } from './service.js';

const RESIDENT_ROLES = ['owner', 'staff'] as const;

export function registerResidentsRoutes(
  protectedApi: ProtectedRouteRegistrar,
  service: ResidentsService,
): void {
  protectedApi.get('/residents', RESIDENT_ROLES, requirePermissions('residents.read'), (async (
    _req,
    res,
  ) => {
    res.setHeader('Cache-Control', 'no-store');
    sendOk(res, await service.listResidents(getPrincipal(res)));
  }) as RequestHandler);

  protectedApi.get(
    '/residents/:residentId',
    RESIDENT_ROLES,
    requirePermissions('residents.read'),
    validate({ params: residentIdParamsSchema }),
    (async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const { residentId } = getValidated<{ residentId: string }>(res, 'params');
      sendOk(res, await service.getResident(getPrincipal(res), residentId));
    }) as RequestHandler,
  );

  protectedApi.post(
    '/residents',
    RESIDENT_ROLES,
    requirePermissions('residents.write'),
    validate({ body: createResidentSchema }),
    (async (_req, res) => {
      const input = getValidated<CreateResidentInput>(res, 'body');
      sendOk(res, await service.createResident(getPrincipal(res), input), 201);
    }) as RequestHandler,
  );

  protectedApi.patch(
    '/residents/:residentId',
    RESIDENT_ROLES,
    requirePermissions('residents.write'),
    validate({ params: residentIdParamsSchema, body: updateResidentSchema }),
    (async (_req, res) => {
      const { residentId } = getValidated<{ residentId: string }>(res, 'params');
      const input = getValidated<UpdateResidentInput>(res, 'body');
      sendOk(res, await service.updateResident(getPrincipal(res), residentId, input));
    }) as RequestHandler,
  );
}
