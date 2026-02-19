import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createWsClient, type WsClient } from '../../realtime/ws-client.js';

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readyState = 0;
  close = vi.fn();
  send = vi.fn();

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  simulateOpen() {
    this.readyState = 1;
    this.onopen?.();
  }

  simulateMessage(data: string) {
    this.onmessage?.({ data });
  }

  simulateClose(code = 1000) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

describe('WsClient', () => {
  let client: WsClient;

  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
    vi.useFakeTimers();
  });

  afterEach(() => {
    client?.disconnect();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('should connect to the correct URL with token as query param', async () => {
    client = createWsClient({ getToken: async () => 'my-jwt', url: 'ws://localhost:3000/ws' });
    client.connect();
    await vi.advanceTimersByTimeAsync(0);

    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.instances[0].url).toBe('ws://localhost:3000/ws?token=my-jwt');
  });

  it('should attempt reconnection with exponential backoff on disconnect', async () => {
    client = createWsClient({ getToken: async () => 'token', url: 'ws://localhost:3000/ws' });
    client.connect();
    await vi.advanceTimersByTimeAsync(0);
    const ws1 = MockWebSocket.instances[0];
    ws1.simulateOpen();

    // Disconnect
    ws1.simulateClose(1006);

    // First retry after 1s
    await vi.advanceTimersByTimeAsync(1100);
    expect(MockWebSocket.instances).toHaveLength(2);

    // Second retry after 2s
    MockWebSocket.instances[1].simulateClose(1006);
    await vi.advanceTimersByTimeAsync(2100);
    expect(MockWebSocket.instances).toHaveLength(3);
  });

  it('should parse incoming JSON messages and emit to subscribers', async () => {
    const handler = vi.fn();
    client = createWsClient({ getToken: async () => 'token', url: 'ws://localhost:3000/ws' });
    client.on('agent_status_changed', handler);
    client.connect();
    await vi.advanceTimersByTimeAsync(0);

    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({
      type: 'agent_status_changed',
      agentId: 'a1',
      oldStatus: 'offline',
      newStatus: 'online',
      timestamp: '2026-01-01T00:00:00Z',
    }));

    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'agent_status_changed',
      agentId: 'a1',
    }));
  });

  it('should not emit events to unsubscribed handlers', async () => {
    const handler = vi.fn();
    client = createWsClient({ getToken: async () => 'token', url: 'ws://localhost:3000/ws' });
    const unsub = client.on('agent_status_changed', handler);
    unsub();

    client.connect();
    await vi.advanceTimersByTimeAsync(0);
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({
      type: 'agent_status_changed',
      agentId: 'a1',
      oldStatus: 'offline',
      newStatus: 'online',
      timestamp: '2026-01-01T00:00:00Z',
    }));

    expect(handler).not.toHaveBeenCalled();
  });
});
