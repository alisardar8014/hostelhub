import express from 'express';
import type { Express, Router } from 'express';
import type { AuthModule } from './auth/module.js';
import type { HostelService } from './hostels/service.js';
import type { OwnerApprovalService } from './onboarding/owner-approval.js';
import type { OwnerInvitationAcceptanceService } from './onboarding/owner-invitation-acceptance.js';
import type { OwnerDashboardService } from './owner-dashboard/service.js';
import type { OwnerRoomsService } from './rooms/service.js';
import type { ResidentsService } from './residents/service.js';
import type { AdmissionsService } from './admissions/service.js';
import type { FeesService } from './fees/service.js';
import type { StaffService } from './staff/service.js';
import type { Env } from './config/env.js';
import type { DatabaseHealth } from './db/connection.js';
import { createErrorHandler, notFoundHandler } from './http/error-handler.js';
import type { AppLogger } from './http/logger.js';
import { requestId } from './http/request-id.js';
import { requestLogger } from './http/request-logger.js';
import {
  createCorsMiddleware,
  createHelmetMiddleware,
  createRateLimiter,
} from './http/security.js';
import { createV1Router } from './routes/index.js';
import type { ProtectedRouteRegistrar, RouteRecord } from './routes/registry.js';
import type { StudentsService } from './students/service.js';

export interface AppDependencies {
  env: Env;
  logger: AppLogger;
  db: DatabaseHealth;
  /** Authentication. server.ts always supplies it; without it no auth routes exist. */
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

export interface AppOptions {
  /** Test hook: lets tests mount extra PUBLIC routes under /api/v1. Not used in production code. */
  extendV1Router?: (router: Router) => void;
  /** Test hook: lets tests register extra PROTECTED routes (roles mandatory). */
  extendProtectedRoutes?: (api: ProtectedRouteRegistrar) => void;
  /** Collects a record of every registered route (for tests and review). */
  routeRecords?: RouteRecord[];
}

/** Builds the Express app without listening, so tests can drive it with Supertest. */
export function createApp(deps: AppDependencies, options: AppOptions = {}): Express {
  const {
    env,
    logger,
    db,
    auth,
    hostels,
    ownerApproval,
    ownerInvitationAcceptance,
    ownerDashboard,
    ownerRooms,
    residents,
    admissions,
    fees,
    staff,
    students,
  } = deps;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY ? 1 : false);

  app.use(requestId);
  app.use(requestLogger(logger));
  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware(env.CORS_ALLOWED_ORIGINS));
  app.use(
    '/api',
    createRateLimiter({ windowMs: env.RATE_LIMIT_WINDOW_MS, limit: env.RATE_LIMIT_MAX }),
  );
  app.use(express.json({ limit: env.JSON_BODY_LIMIT, type: 'application/json' }));

  app.use(
    '/api/v1',
    createV1Router(
      {
        db,
        allowedOrigins: env.CORS_ALLOWED_ORIGINS,
        auth,
        hostels,
        ownerApproval,
        ownerInvitationAcceptance,
        ownerDashboard,
        ownerRooms,
        residents,
        admissions,
        fees,
        staff,
        students,
      },
      {
        ...(options.extendV1Router === undefined ? {} : { extendPublic: options.extendV1Router }),
        ...(options.extendProtectedRoutes === undefined
          ? {}
          : { extendProtected: options.extendProtectedRoutes }),
        ...(options.routeRecords === undefined ? {} : { routeRecords: options.routeRecords }),
      },
    ),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return app;
}
