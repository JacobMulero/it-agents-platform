import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { useRealtimeEvent } from '../../realtime/useRealtimeEvent.js';
import { RealtimeContext, type RealtimeContextValue } from '../../realtime/ws-context.js';
import type { WsEvent } from '@it-agents/shared';

afterEach(cleanup);

function TestComponent({ onEvent }: { onEvent: (e: WsEvent) => void }) {
  useRealtimeEvent('agent_status_changed', onEvent);
  return <div>test</div>;
}

function createMockContext(): RealtimeContextValue & { triggerEvent: (e: WsEvent) => void } {
  const listeners = new Map<string, Set<(e: WsEvent) => void>>();

  return {
    status: 'connected' as const,
    subscribe(eventType: string, callback: (e: WsEvent) => void) {
      if (!listeners.has(eventType)) listeners.set(eventType, new Set());
      listeners.get(eventType)!.add(callback);
      return () => { listeners.get(eventType)?.delete(callback); };
    },
    triggerEvent(event: WsEvent) {
      listeners.get(event.type)?.forEach((cb) => cb(event));
    },
  };
}

describe('useRealtimeEvent', () => {
  it('should receive events when subscribed', () => {
    const handler = vi.fn();
    const ctx = createMockContext();

    render(
      <RealtimeContext.Provider value={ctx}>
        <TestComponent onEvent={handler} />
      </RealtimeContext.Provider>,
    );

    act(() => {
      ctx.triggerEvent({
        type: 'agent_status_changed',
        agentId: 'a1',
        oldStatus: 'offline',
        newStatus: 'online',
        timestamp: '2026-01-01T00:00:00Z',
      });
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('should cleanup subscription on unmount', () => {
    const handler = vi.fn();
    const ctx = createMockContext();

    const { unmount } = render(
      <RealtimeContext.Provider value={ctx}>
        <TestComponent onEvent={handler} />
      </RealtimeContext.Provider>,
    );

    unmount();

    ctx.triggerEvent({
      type: 'agent_status_changed',
      agentId: 'a1',
      oldStatus: 'offline',
      newStatus: 'online',
      timestamp: '2026-01-01T00:00:00Z',
    });

    expect(handler).not.toHaveBeenCalled();
  });
});
