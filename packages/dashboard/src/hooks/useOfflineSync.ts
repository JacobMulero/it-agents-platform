import { useEffect } from 'react';
import { createHttpClient } from '../api/http-client.js';
import { processOfflineQueue } from '../offline/offline-queue.js';
import { useAuthToken } from '../auth/useAuthToken.js';
import { useNetworkStatus } from './useNetworkStatus.js';

export function useOfflineSync(): void {
  const { online } = useNetworkStatus();
  const { getToken } = useAuthToken();

  useEffect(() => {
    if (!online) return;
    const client = createHttpClient({ getToken, baseUrl: '/api' });
    void processOfflineQueue(client);
  }, [online, getToken]);
}
