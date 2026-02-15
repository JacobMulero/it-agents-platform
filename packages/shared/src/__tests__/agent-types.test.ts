import { describe, it, expect, expectTypeOf } from 'vitest';
import type {
  AgentInfo,
  AgentRegistrationRequest,
  AgentRegistrationResponse,
} from '@it-agents/shared';
import { AgentStatusEnum } from '@it-agents/shared';

describe('Agent types', () => {
  it('AgentStatusEnum should have all required values', () => {
    expect(AgentStatusEnum.ONLINE).toBe('online');
    expect(AgentStatusEnum.OFFLINE).toBe('offline');
    expect(AgentStatusEnum.BUSY).toBe('busy');
    expect(AgentStatusEnum.ERROR).toBe('error');
    expect(AgentStatusEnum.MAINTENANCE).toBe('maintenance');
    expect(AgentStatusEnum.PENDING).toBe('pending');
  });

  it('AgentInfo should be constructible with valid data', () => {
    const agent: AgentInfo = {
      id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      tenant_id: 'tenant-001',
      name: 'server-prod-01',
      fingerprint: 'fp-abc123',
      status: AgentStatusEnum.ONLINE,
      version: '1.0.0',
      os: 'linux',
      hostname: 'prod-server-01',
      last_heartbeat_at: '2026-02-15T12:00:00Z',
      registered_at: '2026-02-14T10:00:00Z',
    };
    expect(agent.id).toBe('a1b2c3d4-e5f6-7890-abcd-ef1234567890');
    expect(agent.status).toBe(AgentStatusEnum.ONLINE);
  });

  it('AgentRegistrationRequest should contain fingerprint and metadata', () => {
    const request: AgentRegistrationRequest = {
      fingerprint: 'fp-abc123',
      hostname: 'prod-server-01',
      os: 'linux',
      os_version: 'Ubuntu 22.04',
      agent_version: '1.0.0',
      requested_name: 'my-agent',
    };
    expect(request.fingerprint).toBe('fp-abc123');
  });

  it('AgentRegistrationResponse should contain agent_id and api_key', () => {
    const response: AgentRegistrationResponse = {
      agent_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      api_key: 'ak-secret-key-here',
      tenant_id: 'tenant-001',
      name: 'my-agent',
    };
    expect(response.agent_id).toBeDefined();
    expect(response.api_key).toBeDefined();
  });
});
