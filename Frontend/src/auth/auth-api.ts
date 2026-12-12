import { loginResponseSchema, refreshResponseSchema } from '@hostelhub/contracts';
import type { AuthTokensData } from '@hostelhub/contracts';
import { API_BASE_URL } from '../api/config';

const CSRF_HEADERS = {
  Accept: 'application/json',
  'Content-Type': 'application/json',
  'X-Requested-With': 'hostelhub-web',
};

async function post(path: string, body?: unknown): Promise<Response> {
  return fetch(`${API_BASE_URL.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`, {
    method: 'POST',
    credentials: 'include',
    headers: CSRF_HEADERS,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function readTokens(
  response: Response,
  schema: typeof loginResponseSchema,
): Promise<AuthTokensData> {
  const payload: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'object' &&
      payload.error !== null &&
      'message' in payload.error &&
      typeof payload.error.message === 'string'
        ? payload.error.message
        : 'Authentication request failed';
    throw new Error(message);
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new Error('The server returned an unexpected response');
  }

  return parsed.data.data;
}

export async function loginRequest(email: string, password: string) {
  const response = await post('/auth/login', { email, password });
  return readTokens(response, loginResponseSchema);
}

let refreshInFlight: Promise<AuthTokensData | null> | null = null;

export function refreshSession(): Promise<AuthTokensData | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await post('/auth/refresh');
      return await readTokens(response, refreshResponseSchema);
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function logoutRequest(): Promise<void> {
  const response = await post('/auth/logout');

  if (!response.ok && response.status !== 401) {
    throw new Error('Unable to complete logout');
  }
}
