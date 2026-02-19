import { createContext } from 'react';
import type { WsEvent, WsEventType } from '@it-agents/shared';

export interface RealtimeContextValue {
  status: 'connected' | 'reconnecting' | 'disconnected';
  subscribe: (eventType: WsEventType, callback: (event: WsEvent) => void) => () => void;
}

export const RealtimeContext = createContext<RealtimeContextValue>({
  status: 'disconnected',
  subscribe: () => () => {},
});
