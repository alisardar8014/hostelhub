import { Router } from 'express';
import type { HealthData, ReadyData } from '@hostelhub/contracts';
import type { DatabaseHealth } from '../db/connection.js';
import { serviceUnavailableError } from '../http/errors.js';
import { sendOk } from '../http/respond.js';

/** Liveness and readiness probes. They never include configuration, versions or secrets. */
export function createHealthRouter(db: DatabaseHealth): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const data: HealthData = {
      status: 'ok',
      service: 'hostelhub-api',
      apiVersion: 'v1',
      timestamp: new Date().toISOString(),
    };
    sendOk(res, data);
  });

  router.get('/ready', async (_req, res) => {
    let databaseUp = false;
    try {
      databaseUp = await db.ping();
    } catch {
      databaseUp = false;
    }
    if (!databaseUp) {
      throw serviceUnavailableError('Service not ready');
    }
    const data: ReadyData = { status: 'ready', checks: { database: 'up' } };
    sendOk(res, data);
  });

  return router;
}
