import { describe, expect, it } from 'vitest';
import {
  ERROR_CODES,
  apiErrorEnvelopeSchema,
  createPaginationQuerySchema,
  healthResponseSchema,
  readyResponseSchema,
  successEnvelopeSchema,
} from '../src/index.js';
import { z } from 'zod';

describe('error envelope', () => {
  it('accepts a valid error body', () => {
    const parsed = apiErrorEnvelopeSchema.parse({
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Request validation failed',
        details: [{ path: 'name', issue: 'required' }],
        requestId: 'req-12345678',
      },
    });
    expect(parsed.error.code).toBe('VALIDATION_FAILED');
  });

  it('rejects an unknown error code', () => {
    const result = apiErrorEnvelopeSchema.safeParse({
      error: { code: 'MADE_UP', message: 'x', requestId: 'req-12345678' },
    });
    expect(result.success).toBe(false);
  });

  it('exposes a non-empty, duplicate-free code list', () => {
    expect(ERROR_CODES.length).toBeGreaterThan(0);
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });
});

describe('success envelope', () => {
  it('wraps data and requires meta.requestId', () => {
    const schema = successEnvelopeSchema(z.object({ value: z.number() }));
    expect(schema.safeParse({ data: { value: 1 }, meta: { requestId: 'r' } }).success).toBe(true);
    expect(schema.safeParse({ data: { value: 1 } }).success).toBe(false);
  });
});

describe('health contracts', () => {
  const meta = { requestId: 'req-12345678' };

  it('accepts a health response', () => {
    const body = {
      data: {
        status: 'ok',
        service: 'hostelhub-api',
        apiVersion: 'v1',
        timestamp: '2026-01-01T00:00:00.000Z',
      },
      meta,
    };
    expect(healthResponseSchema.safeParse(body).success).toBe(true);
  });

  it('rejects a health response with a wrong status', () => {
    const body = {
      data: { status: 'down', service: 'hostelhub-api', apiVersion: 'v1', timestamp: 'x' },
      meta,
    };
    expect(healthResponseSchema.safeParse(body).success).toBe(false);
  });

  it('accepts a ready response', () => {
    const body = { data: { status: 'ready', checks: { database: 'up' } }, meta };
    expect(readyResponseSchema.safeParse(body).success).toBe(true);
  });
});

describe('createPaginationQuerySchema', () => {
  const schema = createPaginationQuerySchema({ defaultPageSize: 10, maxPageSize: 50 });

  it('applies the supplied defaults', () => {
    expect(schema.parse({})).toEqual({ page: 1, pageSize: 10 });
  });

  it('coerces numeric strings', () => {
    expect(schema.parse({ page: '3', pageSize: '25' })).toEqual({ page: 3, pageSize: 25 });
  });

  it('rejects a page size above the supplied maximum and a page below 1', () => {
    expect(schema.safeParse({ pageSize: '51' }).success).toBe(false);
    expect(schema.safeParse({ page: '0' }).success).toBe(false);
  });
});
