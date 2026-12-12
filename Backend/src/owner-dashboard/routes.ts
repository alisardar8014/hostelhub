import type { RequestHandler } from 'express';
import { getPrincipal } from '../auth/middleware.js';
import { sendOk } from '../http/respond.js';
import type { ProtectedRouteRegistrar } from '../routes/registry.js';
import type { OwnerDashboardService } from './service.js';

export function registerOwnerDashboardRoutes(
  protectedApi: ProtectedRouteRegistrar,
  service: OwnerDashboardService,
): void {
  protectedApi.get('/owner/dashboard', ['owner'], (async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const principal = getPrincipal(res);
    const dashboard = await service.getDashboard({
      userId: principal.userId,
      tenantId: principal.tenantId,
      branchId: principal.branchId,
    });

    sendOk(res, dashboard);
  }) as RequestHandler);
}
