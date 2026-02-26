import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCommands } from '../../hooks/useCommands.js';

const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock('../../hooks/useApiClient.js', () => ({
  useApiClient: () => ({
    get: mockGet,
    post: mockPost,
  }),
}));

describe('useCommands', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submitCommand sends type in POST body', async () => {
    mockPost.mockResolvedValue({ data: { command_id: 'c1', status: 'pending' } });
    mockGet.mockResolvedValue({ data: { id: 'c1', status: 'pending', output: null, exit_code: null, error_message: null, started_at: null, completed_at: null, created_at: '2026-01-01', command: 'test', agent_id: 'a1' } });

    const { result } = renderHook(() => useCommands());

    await act(async () => {
      await result.current.submitCommand('a1', 'srv1', 'Analyze disk', 120, 'prompt');
    });

    expect(mockPost).toHaveBeenCalledWith(
      '/agents/a1/commands',
      { command: 'Analyze disk', timeout_seconds: 120, type: 'prompt' },
    );
  });

  it('submitBulk sends type in POST body', async () => {
    mockPost.mockResolvedValue({
      data: [{ agent_id: 'a1', command_id: 'c1', status: 'pending' }],
    });
    mockGet.mockResolvedValue({ data: { id: 'c1', status: 'pending', output: null, exit_code: null, error_message: null, started_at: null, completed_at: null, created_at: '2026-01-01', command: 'test', agent_id: 'a1' } });

    const { result } = renderHook(() => useCommands());

    await act(async () => {
      await result.current.submitBulk([{ id: 'a1', name: 'srv1' }], 'Check health', 120, 'prompt');
    });

    expect(mockPost).toHaveBeenCalledWith(
      '/commands/bulk',
      { agent_ids: ['a1'], command: 'Check health', timeout_seconds: 120, type: 'prompt' },
    );
  });

  it('loadHistory maps type from API response', async () => {
    mockGet.mockResolvedValue({
      data: [
        { id: '1', agent_id: 'a1', command: 'ls', status: 'success', output: 'ok', exit_code: 0, error_message: null, started_at: '2026-01-01T00:00:00Z', completed_at: '2026-01-01T00:00:01Z', created_at: '2026-01-01', type: 'prompt' },
        { id: '2', agent_id: 'a1', command: 'df', status: 'success', output: 'ok', exit_code: 0, error_message: null, started_at: '2026-01-01T00:00:00Z', completed_at: '2026-01-01T00:00:01Z', created_at: '2026-01-01' },
      ],
      meta: { total: 2 },
    });

    const { result } = renderHook(() => useCommands());

    await act(async () => {
      await result.current.loadHistory('a1', new Map([['a1', 'srv1']]));
    });

    expect(result.current.history[0].type).toBe('prompt');
    expect(result.current.history[1].type).toBe('command');
  });

  it('ActiveCommand includes type field', async () => {
    mockPost.mockResolvedValue({ data: { command_id: 'c1', status: 'pending' } });
    mockGet.mockResolvedValue({ data: { id: 'c1', status: 'running', output: 'working...', exit_code: null, error_message: null, started_at: '2026-01-01T00:00:00Z', completed_at: null, created_at: '2026-01-01', command: 'Analyze', agent_id: 'a1', type: 'prompt' } });

    const { result } = renderHook(() => useCommands());

    await act(async () => {
      await result.current.submitCommand('a1', 'srv1', 'Analyze', 120, 'prompt');
    });

    expect(result.current.activeCommands[0].type).toBe('prompt');
  });
});
