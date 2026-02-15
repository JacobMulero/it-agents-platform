import { describe, it, expect, vi, afterEach } from 'vitest';
import { appEvents } from '../../events/event-emitter.js';
import type { AgentStatusChangedEvent } from '../../events/event-types.js';

describe('event-emitter', () => {
  afterEach(() => {
    appEvents.removeAllListeners();
  });

  it('should emit and receive typed agent_status_changed event', () => {
    const handler = vi.fn();
    appEvents.on('agent_status_changed', handler);

    const event: AgentStatusChangedEvent = {
      agent_id: 'agent-1',
      tenant_id: 'tenant-1',
      from: 'offline',
      to: 'online',
      timestamp: new Date().toISOString(),
    };

    appEvents.emit('agent_status_changed', event);

    expect(handler).toHaveBeenCalledWith(event);
  });
});
