import type { RequestHandler, Response } from 'express';
import type { z } from 'zod';
import type { ErrorDetail } from '@hostelhub/contracts';
import { validationError } from './errors.js';

export interface RequestSchemas {
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
}

export interface ValidatedRequest {
  params?: unknown;
  query?: unknown;
  body?: unknown;
}

const PARTS = ['params', 'query', 'body'] as const;

/**
 * Validates params/query/body with zod. Unknown keys are stripped (zod default), so clients
 * cannot smuggle fields such as tenantId, role or status into a handler. Parsed values are
 * stored on res.locals because `req.query` is read-only in Express 5.
 */
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, res, next) => {
    const details: ErrorDetail[] = [];
    const validated: ValidatedRequest = {};
    for (const part of PARTS) {
      const schema = schemas[part];
      if (schema === undefined) continue;
      const result = schema.safeParse(req[part]);
      if (result.success) {
        validated[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          const issuePath = issue.path.map(String).join('.');
          details.push({
            path: part === 'body' ? issuePath : [part, issuePath].filter(Boolean).join('.'),
            issue: issue.message,
          });
        }
      }
    }
    if (details.length > 0) {
      next(validationError(details));
      return;
    }
    res.locals['validated'] = validated;
    next();
  };
}

/**
 * Returns the validated value of a request part. Throws if validate() did not run for that
 * part, instead of silently returning `undefined` typed as `T`.
 */
export function getValidated<T>(res: Response, part: keyof ValidatedRequest): T {
  const validated = res.locals['validated'] as ValidatedRequest | undefined;
  if (validated === undefined || !(part in validated)) {
    throw new Error(`validate() was not applied to the request ${part}`);
  }
  return validated[part] as T;
}
