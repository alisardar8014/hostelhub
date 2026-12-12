import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  apiErrorEnvelopeSchema,
  healthResponseSchema,
  readyResponseSchema,
} from '@hostelhub/contracts';
import { asRecord } from './helpers/body.js';
import { buildTestApp } from './helpers/test-app.js';

describe('GET /api/v1/health', () => {
  it('returns 200 with a contract-valid envelope and a matching request id', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    const parsed = healthResponseSchema.parse(res.body);
    expect(parsed.data.status).toBe('ok');
    expect(res.headers['x-request-id']).toBe(parsed.meta.requestId);
  });

  it('does not expose configuration or secrets', async () => {
    const { app } = buildTestApp({
      env: { MONGODB_URI: 'mongodb://user:SENTINEL_DB_PASSWORD@db.internal.example:27017/x' },
    });
    const res = await request(app).get('/api/v1/health');
    const everything = JSON.stringify(res.body) + JSON.stringify(res.headers);

    expect(everything).not.toContain('SENTINEL_DB_PASSWORD');
    expect(everything).not.toContain('db.internal.example');
    expect(Object.keys(asRecord(asRecord(res.body)['data'])).sort()).toEqual([
      'apiVersion',
      'service',
      'status',
      'timestamp',
    ]);
  });

  it('sets security headers and hides x-powered-by', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('reuses a safe incoming request id and replaces an unsafe one', async () => {
    const { app } = buildTestApp();
    const safe = await request(app).get('/api/v1/health').set('X-Request-Id', 'client-id-12345');
    expect(safe.headers['x-request-id']).toBe('client-id-12345');

    const unsafe = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'bad id with spaces');
    expect(unsafe.headers['x-request-id']).not.toBe('bad id with spaces');
    expect(String(unsafe.headers['x-request-id'])).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
  });
});

describe('GET /api/v1/ready', () => {
  it('returns 200 when the database ping succeeds', async () => {
    const { app } = buildTestApp({ ping: () => Promise.resolve(true) });
    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(200);
    expect(readyResponseSchema.parse(res.body).data.checks.database).toBe('up');
  });

  it('returns 503 with an error envelope when the database ping fails', async () => {
    const { app } = buildTestApp({ ping: () => Promise.resolve(false) });
    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(503);
    expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('treats a throwing ping as not ready', async () => {
    const { app } = buildTestApp({ ping: () => Promise.reject(new Error('SENTINEL_PING_DETAIL')) });
    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(503);
    expect(JSON.stringify(res.body)).not.toContain('SENTINEL_PING_DETAIL');
  });
});
