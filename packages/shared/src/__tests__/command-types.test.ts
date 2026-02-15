import { describe, it, expect } from 'vitest';
import type {
  CommandPayload,
  CommandResult,
  CommandStatus,
} from '@it-agents/shared';

describe('Command types', () => {
  it('CommandPayload should contain command and agent_id', () => {
    const payload: CommandPayload = {
      id: 'cmd-001',
      agent_id: 'agent-001',
      command: 'hostname',
      timeout_seconds: 30,
      created_at: '2026-02-15T12:00:00Z',
    };
    expect(payload.command).toBe('hostname');
    expect(payload.timeout_seconds).toBe(30);
  });

  it('CommandResult with success status should have output', () => {
    const result: CommandResult = {
      command_id: 'cmd-001',
      agent_id: 'agent-001',
      status: 'success',
      output: 'prod-server-01',
      exit_code: 0,
      started_at: '2026-02-15T12:00:00Z',
      completed_at: '2026-02-15T12:00:01Z',
      duration_ms: 1000,
    };
    expect(result.status).toBe('success');
    expect(result.exit_code).toBe(0);
  });

  it('CommandResult with failure status should have error_message', () => {
    const result: CommandResult = {
      command_id: 'cmd-002',
      agent_id: 'agent-001',
      status: 'failure',
      output: '',
      exit_code: 1,
      error_message: 'Command not found',
      started_at: '2026-02-15T12:00:00Z',
      completed_at: '2026-02-15T12:00:01Z',
      duration_ms: 500,
    };
    expect(result.status).toBe('failure');
    expect(result.error_message).toBe('Command not found');
  });

  it('CommandStatus should be a discriminated union', () => {
    const statuses: CommandStatus[] = [
      'pending',
      'running',
      'success',
      'failure',
      'timeout',
      'expired',
    ];
    expect(statuses).toHaveLength(6);
  });
});
