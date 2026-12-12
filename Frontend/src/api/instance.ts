import { createApiClient } from './client';
import { API_BASE_URL } from './config';

/** The single API client used by the app. */
export const apiClient = createApiClient({ baseUrl: API_BASE_URL });
