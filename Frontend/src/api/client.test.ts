import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from '@hostelhub/contracts';
import { ApiError, createApiClient } from './client';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** `fetch` accepts a string, a URL or a Request; read the URL of each explicitly. */
const urlOf = (input: Parameters<typeof fetch>[0]): string => {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
};

const healthBody = {
  data: {
    status: 'ok',
    service: 'hostelhub-api',
    apiVersion: 'v1',
    timestamp: '2026-01-01T00:00:00.000Z',
  },
  meta: { requestId: 'req-12345678' },
};

describe('createApiClient', () => {
  it('returns parsed data for a valid response and builds the URL from the base', async () => {
    let requestedUrl = '';
    const client = createApiClient({
      baseUrl: '/api/v1/',
      fetchImpl: (input) => {
        requestedUrl = urlOf(input);
        return Promise.resolve(jsonResponse(healthBody));
      },
    });

    const result = await client.get('/health', healthResponseSchema);

    expect(requestedUrl).toBe('/api/v1/health');
    expect(result.data.status).toBe('ok');
  });

  it('throws an ApiError carrying the code, status and request id of an error envelope', async () => {
    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: () =>
        Promise.resolve(
          jsonResponse(
            { error: { code: 'NOT_FOUND', message: 'Route not found', requestId: 'req-87654321' } },
            404,
          ),
        ),
    });

    const error = await client.get('/missing', healthResponseSchema).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'NOT_FOUND', status: 404, requestId: 'req-87654321' });
  });

  it('sends an optional bearer token with POST requests', async () => {
    let requestedInit: RequestInit | undefined;

    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: (_input, init) => {
        requestedInit = init;
        return Promise.resolve(jsonResponse(healthBody));
      },
    });

    await client.post('/health', healthResponseSchema, { sample: true }, 'owner-token');

    const headers = new Headers(requestedInit?.headers);

    expect(requestedInit?.method).toBe('POST');
    expect(headers.get('Authorization')).toBe('Bearer owner-token');
    expect(headers.get('X-Requested-With')).toBe('hostelhub-web');
  });
  it('reports NETWORK_ERROR when fetch rejects', async () => {
    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: () => Promise.reject(new TypeError('failed to fetch')),
    });

    const error = await client.get('/health', healthResponseSchema).catch((e: unknown) => e);

    expect(error).toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });

  it('reports INVALID_RESPONSE when the payload does not match the contract', async () => {
    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: () => Promise.resolve(jsonResponse({ data: { status: 'down' } })),
    });

    const error = await client.get('/health', healthResponseSchema).catch((e: unknown) => e);

    expect(error).toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('reports INVALID_RESPONSE for a non-JSON error body', async () => {
    const client = createApiClient({
      baseUrl: '/api/v1',
      fetchImpl: () => Promise.resolve(new Response('<html>oops</html>', { status: 502 })),
    });

    const error = await client.get('/health', healthResponseSchema).catch((e: unknown) => e);

    expect(error).toMatchObject({ code: 'INVALID_RESPONSE', status: 502 });
  });
});
