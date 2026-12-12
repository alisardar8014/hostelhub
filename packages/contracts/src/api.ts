import { z } from 'zod';

export const responseMetaSchema = z.object({ requestId: z.string() });

/** Builds the schema of a success response: `{ data, meta: { requestId } }`. */
export function successEnvelopeSchema<T extends z.ZodType>(data: T) {
  return z.object({ data, meta: responseMetaSchema });
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: { requestId: string };
}

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
});
export type PaginationMeta = z.infer<typeof paginationMetaSchema>;

export interface ApiListEnvelope<T> {
  data: T[];
  meta: { requestId: string } & PaginationMeta;
}

export interface PaginationLimits {
  defaultPageSize: number;
  maxPageSize: number;
}

/**
 * Builds the schema for `?page=&pageSize=` query parameters.
 * The numeric limits are supplied by the caller: the recommended defaults (20 / 100) are
 * still awaiting approval (decision register A-12b), so none is hard-coded here.
 */
export function createPaginationQuerySchema(limits: PaginationLimits) {
  return z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(limits.maxPageSize)
      .default(limits.defaultPageSize),
  });
}
