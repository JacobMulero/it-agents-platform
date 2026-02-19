import { useMemo } from 'react';
import { useAuthToken } from '../auth/useAuthToken.js';
import { createHttpClient, type HttpClient } from '../api/http-client.js';

export function useApiClient(): HttpClient {
  const { getToken } = useAuthToken();

  return useMemo(
    () => createHttpClient({ getToken, baseUrl: '/api' }),
    [getToken],
  );
}
