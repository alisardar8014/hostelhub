import type { RequestHandler } from 'express';
import { feeIdParamsSchema, createFeeSchema, createPaymentSchema } from '@hostelhub/contracts';
import type { CreateFeeInput, CreatePaymentInput } from '@hostelhub/contracts';
import { getPrincipal, requirePermissions } from '../auth/middleware.js';
import { getValidated, validate } from '../http/validate.js';
import { sendOk } from '../http/respond.js';
import type { ProtectedRouteRegistrar } from '../routes/registry.js';
import type { FeesService } from './service.js';

const ROLES = ['owner', 'staff'] as const;

export function registerFeesRoutes(api: ProtectedRouteRegistrar, service: FeesService): void {
  api.get('/fees', ROLES, requirePermissions('fees.read'), (async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendOk(res, await service.listFees(getPrincipal(res)));
  }) as RequestHandler);

  api.get(
    '/fees/:feeId',
    ROLES,
    requirePermissions('fees.read'),
    validate({ params: feeIdParamsSchema }),
    (async (_req, res) => {
      const { feeId } = getValidated<{ feeId: string }>(res, 'params');
      sendOk(res, await service.getFee(getPrincipal(res), feeId));
    }) as RequestHandler,
  );

  api.post(
    '/fees',
    ROLES,
    requirePermissions('fees.write'),
    validate({ body: createFeeSchema }),
    (async (_req, res) => {
      const input = getValidated<CreateFeeInput>(res, 'body');
      sendOk(res, await service.createFee(getPrincipal(res), input), 201);
    }) as RequestHandler,
  );

  api.get(
    '/fees/:feeId/payments',
    ROLES,
    requirePermissions('fees.read'),
    validate({ params: feeIdParamsSchema }),
    (async (_req, res) => {
      const { feeId } = getValidated<{ feeId: string }>(res, 'params');
      sendOk(res, await service.listPayments(getPrincipal(res), feeId));
    }) as RequestHandler,
  );

  api.post(
    '/fees/:feeId/payments',
    ROLES,
    requirePermissions('fees.write'),
    validate({ params: feeIdParamsSchema, body: createPaymentSchema }),
    (async (_req, res) => {
      const { feeId } = getValidated<{ feeId: string }>(res, 'params');
      const input = getValidated<CreatePaymentInput>(res, 'body');
      sendOk(res, await service.recordPayment(getPrincipal(res), feeId, input), 201);
    }) as RequestHandler,
  );

  api.post(
    '/fees/:feeId/cancel',
    ROLES,
    requirePermissions('fees.write'),
    validate({ params: feeIdParamsSchema }),
    (async (_req, res) => {
      const { feeId } = getValidated<{ feeId: string }>(res, 'params');
      sendOk(res, await service.cancelFee(getPrincipal(res), feeId));
    }) as RequestHandler,
  );
}
