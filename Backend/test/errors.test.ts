import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { apiErrorEnvelopeSchema } from '@hostelhub/contracts';
import { AppError } from '../src/http/errors.js';
import { sendOk } from '../src/http/respond.js';
import { getValidated, validate } from '../src/http/validate.js';
import { asRecord } from './helpers/body.js';
import { buildTestApp } from './helpers/test-app.js';

const echoBody = z.object({ name: z.string().min(1) });
const idParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });

function buildApp(env: Record<string, string> = {}) {
  return buildTestApp({
    env,
    extend: (router) => {
      router.post('/__test/echo', validate({ body: echoBody }), (_req, res) => {
        sendOk(res, getValidated<{ name: string }>(res, 'body'));
      });
      router.get('/__test/items/:id', validate({ params: idParams }), (_req, res) => {
        sendOk(res, getValidated<{ id: string }>(res, 'params'));
      });
      router.get('/__test/boom', () => {
        throw new Error('SENTINEL_INTERNAL_DETAIL postgres://user:SENTINEL_PW@host/db');
      });
      router.get('/__test/app-error', () => {
        throw new AppError('CONFLICT', 409, 'Already exists');
      });
    },
  }).app;
}

describe('centralized error handling', () => {
  it('returns a contract-valid 404 envelope for unknown routes', async () => {
    const res = await request(buildApp()).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('maps AppError to its status and code', async () => {
    const res = await request(buildApp()).get('/api/v1/__test/app-error');

    expect(res.status).toBe(409);
    expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('CONFLICT');
  });

  it('returns a generic 500 and never leaks internal details', async () => {
    const res = await request(buildApp()).get('/api/v1/__test/boom');

    expect(res.status).toBe(500);
    const body = apiErrorEnvelopeSchema.parse(res.body);
    expect(body.error.code).toBe('INTERNAL');
    expect(body.error.message).toBe('Internal server error');
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('SENTINEL_INTERNAL_DETAIL');
    expect(text).not.toContain('SENTINEL_PW');
    expect(text).not.toMatch(/\bat\s+\S+\s*\(/); // no stack frames
    expect(text).not.toContain('node_modules');
  });

  it('returns 400 VALIDATION_FAILED for malformed JSON', async () => {
    const res = await request(buildApp())
      .post('/api/v1/__test/echo')
      .set('Content-Type', 'application/json')
      .send('{"name": ');

    expect(res.status).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('VALIDATION_FAILED');
  });

  it('returns 413 PAYLOAD_TOO_LARGE when the body exceeds the configured limit', async () => {
    const res = await request(buildApp({ JSON_BODY_LIMIT: '1kb' }))
      .post('/api/v1/__test/echo')
      .send({ name: 'x'.repeat(5000) });

    expect(res.status).toBe(413);
    expect(apiErrorEnvelopeSchema.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('request validation', () => {
  it('rejects an invalid body with field-level details', async () => {
    const res = await request(buildApp()).post('/api/v1/__test/echo').send({ name: '' });

    expect(res.status).toBe(400);
    const body = apiErrorEnvelopeSchema.parse(res.body);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details?.some((detail) => detail.path === 'name')).toBe(true);
  });

  it('does not echo the rejected input value back', async () => {
    const res = await request(buildApp())
      .post('/api/v1/__test/echo')
      .send({ name: 123, secret: 'SENTINEL_INPUT_VALUE' });

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('SENTINEL_INPUT_VALUE');
  });

  it('strips unknown fields so clients cannot inject tenantId, role or status', async () => {
    const res = await request(buildApp())
      .post('/api/v1/__test/echo')
      .send({ name: 'ok', tenantId: 'other-tenant', role: 'super_admin', status: 'approved' });

    expect(res.status).toBe(200);
    expect(asRecord(res.body)['data']).toEqual({ name: 'ok' });
  });

  it('validates path parameters', async () => {
    const bad = await request(buildApp()).get('/api/v1/__test/items/not-an-id');
    expect(bad.status).toBe(400);
    const good = await request(buildApp()).get('/api/v1/__test/items/0123456789abcdef01234567');
    expect(good.status).toBe(200);
  });
});

describe('rate limiting', () => {
  it('returns 429 RATE_LIMITED after the configured number of requests', async () => {
    const app = buildApp({ RATE_LIMIT_MAX: '2', RATE_LIMIT_WINDOW_MS: '60000' });

    expect((await request(app).get('/api/v1/health')).status).toBe(200);
    expect((await request(app).get('/api/v1/health')).status).toBe(200);
    const limited = await request(app).get('/api/v1/health');

    expect(limited.status).toBe(429);
    expect(apiErrorEnvelopeSchema.parse(limited.body).error.code).toBe('RATE_LIMITED');
  });
});

describe('CORS', () => {
  it('allows a configured origin and ignores others', async () => {
    const app = buildApp({ CORS_ALLOWED_ORIGINS: 'http://localhost:5173' });

    const allowed = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const denied = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});
