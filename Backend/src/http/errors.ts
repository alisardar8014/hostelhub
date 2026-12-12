import type { ErrorCode, ErrorDetail } from '@hostelhub/contracts';

/** An error whose message is safe to send to the client. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: ErrorDetail[] | undefined;

  constructor(code: ErrorCode, status: number, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const notFoundError = (message = 'Resource not found'): AppError =>
  new AppError('NOT_FOUND', 404, message);

export const validationError = (
  details: ErrorDetail[],
  message = 'Request validation failed',
): AppError => new AppError('VALIDATION_FAILED', 400, message, details);

export const serviceUnavailableError = (message = 'Service unavailable'): AppError =>
  new AppError('SERVICE_UNAVAILABLE', 503, message);
