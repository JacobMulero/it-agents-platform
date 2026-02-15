import { describe, it, expect } from 'vitest';
import type { HeartbeatPayload } from '@it-agents/shared';

describe('Heartbeat types', () => {
  it('HeartbeatPayload should contain agent_id, timestamp and metrics', () => {
    const heartbeat: HeartbeatPayload = {
      agent_id: 'agent-001',
      timestamp: '2026-02-15T12:00:00Z',
      metrics: {
        cpu_percent: 45.2,
        memory_percent: 62.1,
        uptime_seconds: 86400,
      },
    };
    expect(heartbeat.agent_id).toBe('agent-001');
    expect(heartbeat.metrics.cpu_percent).toBe(45.2);
  });
});
