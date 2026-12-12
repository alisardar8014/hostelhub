import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/http/logger.js';
import { buildTestApp, createLogCapture, settle } from './helpers/test-app.js';

describe('logger redaction', () => {
  it('redacts sensitive keys at the top level and when nested', () => {
    const capture = createLogCapture();
    const logger = createLogger('info', capture.stream);

    logger.info(
      {
        password: 'SENTINEL_PASSWORD',
        nested: { token: 'SENTINEL_TOKEN', deeper: { otp: 'SENTINEL_OTP' } },
        req: { headers: { authorization: 'Bearer SENTINEL_AUTH', cookie: 'sid=SENTINEL_COOKIE' } },
        paymentProof: 'SENTINEL_PROOF',
      },
      'test entry',
    );
    const output = capture.text();

    for (const sentinel of [
      'SENTINEL_PASSWORD',
      'SENTINEL_TOKEN',
      'SENTINEL_OTP',
      'SENTINEL_AUTH',
      'SENTINEL_COOKIE',
      'SENTINEL_PROOF',
    ]) {
      expect(output).not.toContain(sentinel);
    }
    expect(output).toContain('[REDACTED]');
    expect(output).toContain('test entry');
  });
});

describe('request logging', () => {
  it('logs method, path, status and request id but no query, headers or cookies', async () => {
    const { app, logs } = buildTestApp({ captureLogs: true });

    await request(app)
      .get('/api/v1/health?token=SENTINEL_QUERY_TOKEN')
      .set('Authorization', 'Bearer SENTINEL_BEARER')
      .set('Cookie', 'sid=SENTINEL_COOKIE');
    await settle();
    const output = logs.text();

    expect(output).toContain('"path":"/api/v1/health"');
    expect(output).toContain('"statusCode":200');
    expect(output).toContain('"requestId"');
    expect(output).not.toContain('SENTINEL_QUERY_TOKEN');
    expect(output).not.toContain('SENTINEL_BEARER');
    expect(output).not.toContain('SENTINEL_COOKIE');
  });

  it('logs the full path for routes that do not exist, still without the query string', async () => {
    const { app, logs } = buildTestApp({ captureLogs: true });

    await request(app).get('/api/v1/does-not-exist?token=SENTINEL_QUERY_TOKEN');
    await settle();
    const output = logs.text();

    expect(output).toContain('"path":"/api/v1/does-not-exist"');
    expect(output).toContain('"statusCode":404');
    expect(output).not.toContain('SENTINEL_QUERY_TOKEN');
  });

  it('keeps internal error details in server logs only', async () => {
    const { app, logs } = buildTestApp({
      captureLogs: true,
      extend: (router) => {
        router.get('/__test/boom', () => {
          throw new Error('internal failure detail');
        });
      },
    });

    const res = await request(app).get('/api/v1/__test/boom');
    await settle();

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('internal failure detail');
    expect(logs.text()).toContain('internal failure detail');
  });
});
