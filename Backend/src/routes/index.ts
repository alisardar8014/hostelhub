import { Router } from 'express';
import { createAuthenticate } from '../auth/middleware.js';
import type { AuthModule } from '../auth/module.js';
import { registerAuthRoutes, registerMeRoute } from '../auth/routes.js';
import type { DatabaseHealth } from '../db/connection.js';
import { createHealthRouter } from './health.js';
import { registerHostelRoutes } from '../hostels/routes.js';
import type { HostelService } from '../hostels/service.js';
import type { OwnerApprovalService } from '../onboarding/owner-approval.js';
import type { OwnerInvitationAcceptanceService } from '../onboarding/owner-invitation-acceptance.js';
import { registerOwnerDashboardRoutes } from '../owner-dashboard/routes.js';
import type { OwnerDashboardService } from '../owner-dashboard/service.js';
import { registerOwnerInvitationRoutes } from '../onboarding/owner-invitation-routes.js';
import { registerOwnerRoomsRoutes } from '../rooms/routes.js';
import type { OwnerRoomsService } from '../rooms/service.js';
import { registerResidentsRoutes } from '../residents/routes.js';
import type { ResidentsService } from '../residents/service.js';
import { registerAdmissionsRoutes } from '../admissions/routes.js';
import type { AdmissionsService } from '../admissions/service.js';
import { registerFeesRoutes } from '../fees/routes.js';
import type { FeesService } from '../fees/service.js';
import { registerStaffRoutes } from '../staff/routes.js';
import type { StaffService } from '../staff/service.js';
import { createProtectedRegistrar, createPublicRegistrar } from './registry.js';
import type { ProtectedRouteRegistrar, RouteRecord } from './registry.js';
import { registerStudentsRoutes } from '../students/routes.js';
import type { StudentsService } from '../students/service.js';
export interface V1Dependencies {
  db: DatabaseHealth;
  /** Browser origins allowed to use the cookie endpoints (same list as CORS). */
  allowedOrigins: readonly string[];
  /** When absent, no authentication routes are mounted at all. */
  auth?: AuthModule | undefined;
  hostels?: HostelService | undefined;
  ownerApproval?: OwnerApprovalService | undefined;
  ownerInvitationAcceptance?: OwnerInvitationAcceptanceService | undefined;
  ownerDashboard?: OwnerDashboardService | undefined;
  ownerRooms?: OwnerRoomsService | undefined;
  residents?: ResidentsService | undefined;
  admissions?: AdmissionsService | undefined;
  fees?: FeesService | undefined;
  staff?: StaffService | undefined;
  students?: StudentsService | undefined;
}

export interface V1Options {
  /** Test hook: mounts extra PUBLIC routes. Not used in production code. */
  extendPublic?: (router: Router) => void;
  /** Test hook: registers extra PROTECTED routes (roles are mandatory). */
  extendProtected?: (api: ProtectedRouteRegistrar) => void;
  /** Receives a record of every registered route, for review and tests. */
  routeRecords?: RouteRecord[];
}

/**
 * Everything under /api/v1.
 *  - Health probes and the auth endpoints are public.
 *  - Every other route must be registered through the protected registrar, which requires a
 *    valid access token and a non-empty list of allowed roles.
 */
export function createV1Router(deps: V1Dependencies, options: V1Options = {}): Router {
  const router = Router();
  const records = options.routeRecords ?? [];

  router.use(createHealthRouter(deps.db));
  records.push(
    { method: 'get', path: '/health', access: 'public' },
    { method: 'get', path: '/ready', access: 'public' },
  );
  options.extendPublic?.(router);

  const publicApi = createPublicRegistrar(router, records);
  if (deps.ownerInvitationAcceptance !== undefined) {
    registerOwnerInvitationRoutes(publicApi, {
      service: deps.ownerInvitationAcceptance,
      allowedOrigins: deps.allowedOrigins,
    });
  }

  if (deps.auth !== undefined) {
    registerAuthRoutes(publicApi, { auth: deps.auth, allowedOrigins: deps.allowedOrigins });

    const protectedApi = createProtectedRegistrar(
      router,
      createAuthenticate(deps.auth.service),
      records,
    );

    registerMeRoute(protectedApi);

    if (deps.staff !== undefined) {
      registerStaffRoutes(publicApi, protectedApi, deps.staff, deps.allowedOrigins);
    }

    if (deps.students !== undefined) {
      registerStudentsRoutes(publicApi, protectedApi, deps.students, deps.allowedOrigins);
    }

    if (deps.ownerDashboard !== undefined) {
      registerOwnerDashboardRoutes(protectedApi, deps.ownerDashboard);
    }

    if (deps.ownerRooms !== undefined) {
      registerOwnerRoomsRoutes(protectedApi, deps.ownerRooms);
    }

    if (deps.residents !== undefined) {
      registerResidentsRoutes(protectedApi, deps.residents);
    }

    if (deps.admissions !== undefined) {
      registerAdmissionsRoutes(protectedApi, deps.admissions);
    }

    if (deps.fees !== undefined) {
      registerFeesRoutes(protectedApi, deps.fees);
    }

    if (deps.hostels !== undefined) {
      registerHostelRoutes(publicApi, protectedApi, deps.hostels, deps.ownerApproval);
    }

    options.extendProtected?.(protectedApi);
  }
  return router;
}
