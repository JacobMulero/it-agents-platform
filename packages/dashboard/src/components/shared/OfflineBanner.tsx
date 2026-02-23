import { useMemo } from 'react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus.js';

interface OfflineBannerProps {
  online?: boolean;
  lastSyncAt?: string | null;
}

export function OfflineBanner({ online, lastSyncAt }: OfflineBannerProps) {
  const status = useNetworkStatus();
  const isOnline = online ?? status.online;
  const lastSync = lastSyncAt ?? status.lastSyncAt;

  const minutesAgo = useMemo(() => {
    if (!lastSync) return null;
    const diffMs = Date.now() - new Date(lastSync).getTime();
    if (Number.isNaN(diffMs)) return null;
    return Math.max(1, Math.round(diffMs / 60000));
  }, [lastSync]);

  if (isOnline) return null;

  return (
    <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
      Offline - datos de hace {minutesAgo ?? '—'} min
    </div>
  );
}
