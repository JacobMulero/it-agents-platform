import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../services/command-executor/prompt-executor.js', () => ({
  executePrompt: vi.fn(async () => ({
    status: 'success',
    exit_code: 0,
    stdout: 'AI result',
    stderr: '',
    duration_ms: 500,
  })),
}));

import { handleCommand } from '../../../services/command-executor/command-handler.js';
import type { CommandHandlerDeps } from '../../../services/command-executor/command-handler.js';
import { createIdempotencyStore } from '../../../services/command-executor/idempotency-store.js';
import { executePrompt } from '../../../services/command-executor/prompt-executor.js';
import type { CommandPayload } from '@it-agents/shared';

function createDeps(overrides: Partial<CommandHandlerDeps> = {}): CommandHandlerDeps {
  return {
    idempotencyStore: createIdempotencyStore(),
    sendResult: vi.fn(async () => {}),
    onBusy: vi.fn(),
    onIdle: vi.fn(),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

const basePayload: CommandPayload = {
  id: 'cmd-1',
  agent_id: 'agent-1',
  command: 'echo hello',
  timeout_seconds: 10,
  created_at: '2026-02-15T00:00:00Z',
};

describe('command-handler', () => {
  it('should execute valid command and send result', async () => {
    const deps = createDeps();

    const { handled, result } = await handleCommand(basePayload, deps);

    expect(handled).toBe(true);
    expect(result?.status).toBe('success');
    expect(result?.exit_code).toBe(0);
    expect(result?.output.trim()).toBe('hello');
    expect(deps.sendResult).toHaveBeenCalledTimes(1);
    expect(deps.onBusy).toHaveBeenCalled();
    expect(deps.onIdle).toHaveBeenCalled();
  });

  it('should skip already processed command (idempotency)', async () => {
    const store = createIdempotencyStore();
    store.add('cmd-1');
    const deps = createDeps({ idempotencyStore: store });

    const { handled, skipped } = await handleCommand(basePayload, deps);

    expect(handled).toBe(true);
    expect(skipped).toBe(true);
    expect(deps.sendResult).not.toHaveBeenCalled();
    expect(deps.onBusy).not.toHaveBeenCalled();
  });

  it('should reject command that fails sanitization', async () => {
    const deps = createDeps();
    const dangerousPayload: CommandPayload = {
      ...basePayload,
      id: 'cmd-2',
      command: 'ls; rm -rf /',
    };

    const { handled, rejected, result } = await handleCommand(dangerousPayload, deps);

    expect(handled).toBe(true);
    expect(rejected).toBe(true);
    expect(result?.status).toBe('failure');
    expect(result?.error_message).toContain('injection');
    expect(deps.sendResult).toHaveBeenCalledTimes(1);
    expect(deps.onBusy).not.toHaveBeenCalled();
  });

  it('should transition to busy during execution and back to idle', async () => {
    const deps = createDeps();
    const busyCalled: number[] = [];
    const idleCalled: number[] = [];

    (deps.onBusy as ReturnType<typeof vi.fn>).mockImplementation(() => busyCalled.push(Date.now()));
    (deps.onIdle as ReturnType<typeof vi.fn>).mockImplementation(() => idleCalled.push(Date.now()));

    await handleCommand({ ...basePayload, id: 'cmd-3' }, deps);

    expect(busyCalled).toHaveLength(1);
    expect(idleCalled).toHaveLength(1);
    expect(busyCalled[0]).toBeLessThanOrEqual(idleCalled[0]);
  });

  it('should handle sendResult failure gracefully', async () => {
    const deps = createDeps({
      sendResult: vi.fn().mockRejectedValue(new Error('SB down')),
    });

    const { handled, result } = await handleCommand({ ...basePayload, id: 'cmd-4' }, deps);

    expect(handled).toBe(true);
    expect(result?.status).toBe('success');
    expect(deps.logger.error).toHaveBeenCalled();
  });

  it('routes prompt type to executePrompt instead of executeCommand', async () => {
    const deps = createDeps();
    const promptPayload: CommandPayload = {
      ...basePayload,
      id: 'cmd-prompt-1',
      command: 'Analyze disk usage and report findings',
      type: 'prompt',
    };

    const { handled, result } = await handleCommand(promptPayload, deps);

    expect(handled).toBe(true);
    expect(result?.status).toBe('success');
    expect(result?.output).toBe('AI result');
    expect(executePrompt).toHaveBeenCalledWith('Analyze disk usage and report findings', 10);
    expect(deps.sendResult).toHaveBeenCalledTimes(1);
  });

  it('skips sanitization for prompt type', async () => {
    const deps = createDeps();
    const promptPayload: CommandPayload = {
      ...basePayload,
      id: 'cmd-prompt-2',
      command: 'Check processes | grep node && analyze',
      type: 'prompt',
    };

    const { handled, rejected } = await handleCommand(promptPayload, deps);

    expect(handled).toBe(true);
    expect(rejected).toBeUndefined();
    expect(executePrompt).toHaveBeenCalled();
  });

  it('prompt with pipe characters is NOT rejected (no sanitization)', async () => {
    const deps = createDeps();
    const promptPayload: CommandPayload = {
      ...basePayload,
      id: 'cmd-prompt-3',
      command: 'ls; rm -rf / | cat',
      type: 'prompt',
    };

    const { handled, rejected } = await handleCommand(promptPayload, deps);

    expect(handled).toBe(true);
    expect(rejected).toBeUndefined();
  });

  it('defaults to command type when type is undefined (backward compat)', async () => {
    vi.mocked(executePrompt).mockClear();
    const deps = createDeps();
    const noTypePayload: CommandPayload = {
      ...basePayload,
      id: 'cmd-noType',
      command: 'echo compat',
    };
    // type is undefined

    const { handled, result } = await handleCommand(noTypePayload, deps);

    expect(handled).toBe(true);
    expect(result?.status).toBe('success');
    expect(result?.output.trim()).toBe('compat');
    expect(executePrompt).not.toHaveBeenCalled();
  });
});
