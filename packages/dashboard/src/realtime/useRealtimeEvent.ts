import { useEffect, useContext } from 'react';
import type { WsEvent, WsEventType } from '@it-agents/shared';
import { RealtimeContext } from './ws-context.js';

export function useRealtimeEvent(eventType: WsEventType, callback: (event: WsEvent) => void): void {
  const { subscribe } = useContext(RealtimeContext);

  useEffect(() => {
    return subscribe(eventType, callback);
  }, [eventType, callback, subscribe]);
}
