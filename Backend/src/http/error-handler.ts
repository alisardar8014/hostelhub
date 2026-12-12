import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ApiErrorEnvelope, ErrorCode, ErrorDetail } from '@hostelhub/contracts';
import { AppError, notFoundError } from './errors.js';
import type { AppLogger } from './logger.js';
import { getRequestId } from './request-id.js';

interface KnownError {
  status: number;
  code: ErrorCode;
  message: string;
  details?: ErrorDetail[];
}

const MAX_LOGGED_MESSAGE_LENGTH = 500;

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(notFoundError('Route not found'));
};

function mapKnownError(err: unknown): KnownError | undefined {
  if (err instanceof AppError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    };
  }
  if (typeof err === 'object' && err !== null && 'type' in err) {
    const type = (err as { type?: unknown }).type;
    if (type === 'entity.parse.failed') {
      return { status: 400, code: 'VALIDATION_FAILED', message: 'Malformed request body' };
    }
    if (type === 'entity.too.large') {
      return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' };
    }
  }
  return undefined;
}

/**
 * Only a whitelisted subset of an unexpected error is logged: name, message (truncated) and
 * stack. Other properties (for example a driver error's request data, or a validation error's
 * input values) are deliberately dropped.
 */
function describeError(err: unknown): { name: string; message?: string; stack?: string } {
  if (!(err instanceof Error)) return { name: 'NonError' };
  return {
    name: err.name,
    message: err.message.slice(0, MAX_LOGGED_MESSAGE_LENGTH),
    ...(err.stack === undefined ? {} : { stack: err.stack }),
  };
}

/**
 * Central error handler. Unknown errors become a generic 500: the internal message and the
 * stack are logged (server side only) and never sent to the client.
 */
export function createErrorHandler(logger: AppLogger): ErrorRequestHandler {
  return (err: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const requestId = getRequestId(res);
    const known = mapKnownError(err);
    const status = known?.status ?? 500;
    if (status >= 500) {
      logger.error({ requestId, error: describeError(err) }, 'unhandled error');
    }
    const body: ApiErrorEnvelope = {
      error: {
        code: known?.code ?? 'INTERNAL',
        message: known?.message ?? 'Internal server error',
        requestId,
        ...(known?.details !== undefined ? { details: known.details } : {}),
      },
    };
    res.status(status).json(body);
  };
}
