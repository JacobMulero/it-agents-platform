import { describe, it, expect, vi, afterEach } from 'vitest';
import { WsHandler } from '../../websocket/ws-handler.js';
import { registerWsBridge } from '../../websocket/ws-bridge.js';
import { appEvents } from '../../events/event-emitter.js';

const TENANT_ID = 'tenant-bridge';

describe('ws-bridge', () => {
  afterEach(() => {
    appEvents.removeAllListeners();
  });

  it('should broadcast incident.created, incident.updated and incident.resolved events', () => {
    const handler = new WsHandler();
    const send = vi.fn();
    handler.addClient('conn-1', { tenantId: TENANT_ID, send });

    const unregister = registerWsBridge(handler);

    appEvents.emit('incident_created', {
      tenant_id: TENANT_ID,
      incident_id: 'inc-1',
      severity: 'critical',
      status: 'active',
      timestamp: new Date('2026-02-20T10:00:00Z').toISOString(),
    });

    appEvents.emit('incident_updated', {
      tenant_id: TENANT_ID,
      incident_id: 'inc-1',
      severity: 'critical',
      status: 'active',
      timestamp: new Date('2026-02-20T10:01:00Z').toISOString(),
    });

    appEvents.emit('incident_resolved', {
      tenant_id: TENANT_ID,
      incident_id: 'inc-1',
      severity: 'critical',
      status: 'resolved',
      timestamp: new Date('2026-02-20T10:02:00Z').toISOString(),
    });

    unregister();

    const payloads = send.mock.calls.map((call) => JSON.parse(call[0] as string));
    const types = payloads.map((event) => event.type);

    expect(types).toEqual(expect.arrayContaining(['incident.created', 'incident.updated', 'incident.resolved']));
  });
});
