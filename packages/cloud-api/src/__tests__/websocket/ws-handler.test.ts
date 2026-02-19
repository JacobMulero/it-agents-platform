import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WsHandler } from '../../websocket/ws-handler.js';
import type { WsEvent } from '@it-agents/shared';

describe('WsHandler', () => {
  let handler: WsHandler;

  beforeEach(() => {
    handler = new WsHandler();
  });

  it('should broadcast event only to clients of the matching tenant', () => {
    const sendA = vi.fn();
    const sendB = vi.fn();

    handler.addClient('conn-a', { tenantId: 'tenant-1', send: sendA });
    handler.addClient('conn-b', { tenantId: 'tenant-2', send: sendB });

    const event: WsEvent = {
      type: 'agent_status_changed',
      agentId: 'agent-1',
      oldStatus: 'offline',
      newStatus: 'online',
      timestamp: new Date().toISOString(),
    };

    handler.broadcast('tenant-1', event);

    expect(sendA).toHaveBeenCalledWith(JSON.stringify(event));
    expect(sendB).not.toHaveBeenCalled();
  });

  it('should not send events from tenant A to tenant B clients', () => {
    const sendB = vi.fn();
    handler.addClient('conn-b', { tenantId: 'tenant-B', send: sendB });

    const event: WsEvent = {
      type: 'new_alert',
      alertId: 'alert-1',
      agentId: 'agent-1',
      rule: 'cpu-high',
      severity: 'critical',
      message: 'CPU > 90%',
      timestamp: new Date().toISOString(),
    };

    handler.broadcast('tenant-A', event);

    expect(sendB).not.toHaveBeenCalled();
  });

  it('should remove client on disconnect', () => {
    const send = vi.fn();
    handler.addClient('conn-1', { tenantId: 'tenant-1', send });

    handler.removeClient('conn-1');

    const event: WsEvent = {
      type: 'command_completed',
      commandId: 'cmd-1',
      agentId: 'agent-1',
      status: 'success',
      exitCode: 0,
      duration: 1500,
      timestamp: new Date().toISOString(),
    };

    handler.broadcast('tenant-1', event);

    expect(send).not.toHaveBeenCalled();
  });
});
