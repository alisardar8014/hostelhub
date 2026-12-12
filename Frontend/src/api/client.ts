import { apiErrorEnvelopeSchema } from '@hostelhub/contracts';
import type { ErrorCode, ErrorDetail } from '@hostelhub/contracts';
import type { z } from 'zod';

export type ApiErrorCode = ErrorCode | 'NETWORK_ERROR' | 'INVALID_RESPONSE';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details: ErrorDetail[] | undefined;
  readonly requestId: string | undefined;

  constructor(
    code: ApiErrorCode,
    status: number,
    message: string,
    extras: { details?: ErrorDetail[]; requestId?: string } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = extras.details;
    this.requestId = extras.requestId;
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

export interface ApiClient {
  get<S extends z.ZodType>(
    path: string,
    schema: S,
    accessToken?: string | null,
  ): Promise<z.infer<S>>;

  patch<S extends z.ZodType>(
    path: string,
    schema: S,
    accessToken: string,
    body?: unknown,
  ): Promise<z.infer<S>>;

  post<S extends z.ZodType>(
    path: string,
    schema: S,
    body: unknown,
    accessToken?: string | null,
  ): Promise<z.infer<S>>;
}

const joinUrl = (base: string, path: string): string =>
  `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;

export function createApiClient(options: ApiClientOptions): ApiClient {
  const doFetch: typeof fetch = options.fetchImpl ?? ((input, init) => fetch(input, init));

  async function request<S extends z.ZodType>(
    method: 'GET' | 'PATCH' | 'POST',
    path: string,
    schema: S,
    accessToken?: string | null,
    body?: unknown,
  ): Promise<z.infer<S>> {
    let response: Response;

    try {
      response = await doFetch(joinUrl(options.baseUrl, path), {
        method,
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...(method !== 'GET' ? { 'X-Requested-With': 'hostelhub-web' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new ApiError('NETWORK_ERROR', 0, 'Unable to reach the server');
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch {
      payload = undefined;
    }

    if (!response.ok) {
      const parsedError = apiErrorEnvelopeSchema.safeParse(payload);

      if (parsedError.success) {
        const { code, message, details, requestId } = parsedError.data.error;
        throw new ApiError(code, response.status, message, {
          ...(details !== undefined ? { details } : {}),
          requestId,
        });
      }

      throw new ApiError('INVALID_RESPONSE', response.status, 'Unexpected error response');
    }

    const parsed = schema.safeParse(payload);

    if (!parsed.success) {
      throw new ApiError(
        'INVALID_RESPONSE',
        response.status,
        'Response did not match the contract',
      );
    }

    return parsed.data;
  }

  return {
    get: (path, schema, accessToken) => request('GET', path, schema, accessToken),
    patch: (path, schema, accessToken, body) => request('PATCH', path, schema, accessToken, body),
    post: (path, schema, body, accessToken) => request('POST', path, schema, accessToken, body),
  };
}
