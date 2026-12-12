import type { RequestHandler } from 'express';
import type { AppLogger } from './logger.js';
import { getRequestId } from './request-id.js';

/**
 * Logs one line per request. Deliberately logs ONLY id, method, path (no query string),
 * status and duration: never headers, cookies, query strings or bodies.
 */
export function requestLogger(logger: AppLogger): RequestHandler {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    // Capture the full path NOW. `req.path` is made relative to the mount point (for example
    // "/health" under "/api/v1") while a mounted router handles the request, and it is still
    // relative when the 'finish' event fires. `originalUrl` keeps the full URL; the query string
    // is dropped on purpose because it can carry secrets.
    const path = req.originalUrl.split('?')[0] ?? '';
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      logger.info(
        {
          requestId: getRequestId(res),
          method: req.method,
          path,
          statusCode: res.statusCode,
          durationMs: Math.round(durationMs * 10) / 10,
        },
        'request completed',
      );
    });
    next();
  };
}
