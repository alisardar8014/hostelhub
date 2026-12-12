import { z } from 'zod';
import { successEnvelopeSchema } from './api.js';

export const healthDataSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('hostelhub-api'),
  apiVersion: z.literal('v1'),
  timestamp: z.string(),
});
export type HealthData = z.infer<typeof healthDataSchema>;
export const healthResponseSchema = successEnvelopeSchema(healthDataSchema);

export const readyDataSchema = z.object({
  status: z.literal('ready'),
  checks: z.object({ database: z.literal('up') }),
});
export type ReadyData = z.infer<typeof readyDataSchema>;
export const readyResponseSchema = successEnvelopeSchema(readyDataSchema);
