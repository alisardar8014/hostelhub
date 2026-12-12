import { pino } from 'pino';
import type { DestinationStream, Logger } from 'pino';

export type AppLogger = Logger;

/** Keys that must never appear in logs, at the top level or nested up to two levels deep. */
const SENSITIVE_KEYS = [
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'otp',
  'pin',
  'secret',
  'authorization',
  'cookie',
  'reference',
  'proof',
  'paymentProof',
];

export const REDACT_PATHS: string[] = [
  ...SENSITIVE_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

export function createLogger(level: string, destination?: DestinationStream): AppLogger {
  return pino(
    {
      level,
      base: { service: 'hostelhub-api' },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    },
    destination,
  );
}
