import { useEffect, useState } from 'react';

const LAST_SYNC_KEY = 'it-agents-last-sync';

export function recordLastSync(timestamp = new Date().toISOString()): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(LAST_SYNC_KEY, timestamp);
}

export function getLastSync(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(LAST_SYNC_KEY);
}

export function useNetworkStatus(): { online: boolean; lastSyncAt: string | null } {
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() => getLastSync());

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      setLastSyncAt(getLastSync());
    };
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!online) return;
    const interval = window.setInterval(() => {
      setLastSyncAt(getLastSync());
    }, 60000);
    return () => window.clearInterval(interval);
  }, [online]);

  return { online, lastSyncAt };
}
