import type { Response } from 'express';
import type { ApiSuccessEnvelope } from '@hostelhub/contracts';
import { getRequestId } from './request-id.js';

export function sendOk<T>(res: Response, data: T, status = 200): void {
  const body: ApiSuccessEnvelope<T> = { data, meta: { requestId: getRequestId(res) } };
  res.status(status).json(body);
}
