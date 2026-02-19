import type { WsEvent, WsEventType } from '@it-agents/shared';

export interface WsClientConfig {
  getToken: () => Promise<string>;
  url: string;
}

type EventHandler = (event: WsEvent) => void;

export interface WsClient {
  connect: () => void;
  disconnect: () => void;
  on: (eventType: WsEventType, handler: EventHandler) => () => void;
}

export function createWsClient(config: WsClientConfig): WsClient {
  let ws: WebSocket | null = null;
  let retryCount = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let disconnected = false;

  const listeners = new Map<string, Set<EventHandler>>();

  function on(eventType: WsEventType, handler: EventHandler): () => void {
    if (!listeners.has(eventType)) listeners.set(eventType, new Set());
    listeners.get(eventType)!.add(handler);
    return () => { listeners.get(eventType)?.delete(handler); };
  }

  function emit(event: WsEvent) {
    listeners.get(event.type)?.forEach((h) => h(event));
  }

  async function connect() {
    disconnected = false;
    const token = await config.getToken();
    ws = new WebSocket(`${config.url}?token=${token}`);

    ws.onopen = () => {
      retryCount = 0;
    };

    ws.onmessage = (event: { data: string }) => {
      try {
        const parsed = JSON.parse(event.data) as WsEvent;
        emit(parsed);
      } catch {
        // ignore malformed messages
      }
    };

    ws.onclose = () => {
      if (!disconnected) {
        scheduleReconnect();
      }
    };

    ws.onerror = () => {
      // onclose will fire after onerror
    };
  }

  function scheduleReconnect() {
    const delay = Math.min(1000 * Math.pow(2, retryCount), 60000);
    retryCount++;
    retryTimer = setTimeout(() => { void connect(); }, delay);
  }

  function disconnect() {
    disconnected = true;
    if (retryTimer) clearTimeout(retryTimer);
    ws?.close();
    ws = null;
  }

  return { connect: () => { void connect(); }, disconnect, on };
}
