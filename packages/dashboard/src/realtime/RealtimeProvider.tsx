import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WsEvent, WsEventType } from '@it-agents/shared';
import { useAuthToken } from '../auth/useAuthToken.js';
import { createWsClient, type WsClient } from './ws-client.js';
import { RealtimeContext } from './ws-context.js';

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { getToken } = useAuthToken();
  const [status, setStatus] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const clientRef = useRef<WsClient | null>(null);

  const wsUrl = useMemo(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }, []);

  useEffect(() => {
    const client = createWsClient({ getToken, url: wsUrl });
    clientRef.current = client;
    setStatus('reconnecting');
    client.connect();

    // Track connection status via a synthetic event subscription
    const unsub = client.on('command_completed' as WsEventType, () => {
      setStatus('connected');
    });

    return () => {
      unsub();
      client.disconnect();
      setStatus('disconnected');
    };
  }, [getToken, wsUrl]);

  const subscribe = useCallback(
    (eventType: WsEventType, callback: (event: WsEvent) => void): (() => void) => {
      if (!clientRef.current) return () => {};
      return clientRef.current.on(eventType, callback);
    },
    [],
  );

  return (
    <RealtimeContext.Provider value={{ status, subscribe }}>
      {children}
    </RealtimeContext.Provider>
  );
}
