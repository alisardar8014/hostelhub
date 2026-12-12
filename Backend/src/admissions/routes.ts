import type { RequestHandler } from 'express';
import { admissionIdParamsSchema, createAdmissionSchema } from '@hostelhub/contracts';
import type { CreateAdmissionInput } from '@hostelhub/contracts';
import { getPrincipal, requirePermissions } from '../auth/middleware.js';
import { getValidated, validate } from '../http/validate.js';
import { sendOk } from '../http/respond.js';
import type { ProtectedRouteRegistrar } from '../routes/registry.js';
import type { AdmissionsService } from './service.js';

const ROLES = ['owner', 'staff'] as const;

export function registerAdmissionsRoutes(
  api: ProtectedRouteRegistrar,
  service: AdmissionsService,
): void {
  api.get('/admissions', ROLES, requirePermissions('admissions.read'), (async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendOk(res, await service.listAdmissions(getPrincipal(res)));
  }) as RequestHandler);

  api.get(
    '/admissions/:admissionId',
    ROLES,
    requirePermissions('admissions.read'),
    validate({ params: admissionIdParamsSchema }),
    (async (_req, res) => {
      const { admissionId } = getValidated<{ admissionId: string }>(res, 'params');
      sendOk(res, await service.getAdmission(getPrincipal(res), admissionId));
    }) as RequestHandler,
  );

  api.post(
    '/admissions',
    ROLES,
    requirePermissions('admissions.write'),
    validate({ body: createAdmissionSchema }),
    (async (_req, res) => {
      const input = getValidated<CreateAdmissionInput>(res, 'body');
      sendOk(res, await service.createAdmission(getPrincipal(res), input), 201);
    }) as RequestHandler,
  );

  api.post(
    '/admissions/:admissionId/check-in',
    ROLES,
    requirePermissions('admissions.write'),
    validate({ params: admissionIdParamsSchema }),
    (async (_req, res) => {
      const { admissionId } = getValidated<{ admissionId: string }>(res, 'params');
      sendOk(res, await service.checkIn(getPrincipal(res), admissionId));
    }) as RequestHandler,
  );

  api.post(
    '/admissions/:admissionId/check-out',
    ROLES,
    requirePermissions('admissions.write'),
    validate({ params: admissionIdParamsSchema }),
    (async (_req, res) => {
      const { admissionId } = getValidated<{ admissionId: string }>(res, 'params');
      sendOk(res, await service.checkOut(getPrincipal(res), admissionId));
    }) as RequestHandler,
  );

  api.post(
    '/admissions/:admissionId/cancel',
    ROLES,
    requirePermissions('admissions.write'),
    validate({ params: admissionIdParamsSchema }),
    (async (_req, res) => {
      const { admissionId } = getValidated<{ admissionId: string }>(res, 'params');
      sendOk(res, await service.cancelAdmission(getPrincipal(res), admissionId));
    }) as RequestHandler,
  );
}
