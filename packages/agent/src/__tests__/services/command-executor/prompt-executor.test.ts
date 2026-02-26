import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('node:child_process', () => ({
  exec: vi.fn(),
}));

import { exec } from 'node:child_process';
import { executePrompt } from '../../../services/command-executor/prompt-executor.js';

describe('prompt-executor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('executes prompt via pi -p and returns stdout', async () => {
    (exec as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (_cmd: string, _opts: unknown, cb: Function) => {
        cb(null, 'AI analysis result', '');
        return { kill: vi.fn() };
      },
    );

    const result = await executePrompt('Analyze disk usage', 120);

    expect(result.status).toBe('success');
    expect(result.exit_code).toBe(0);
    expect(result.stdout).toBe('AI analysis result');
    expect(result.duration_ms).toBeGreaterThanOrEqual(0);

    const cmd = (exec as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(cmd).toContain('pi -p --no-session');
    expect(cmd).toContain('Analyze disk usage');
  });

  it('returns timeout status when execution exceeds timeout', async () => {
    (exec as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (_cmd: string, _opts: unknown, cb: Function) => {
        const error = new Error('timeout') as Error & { killed: boolean; signal: string };
        error.killed = true;
        error.signal = 'SIGTERM';
        cb(error, '', '');
        return { kill: vi.fn() };
      },
    );

    const result = await executePrompt('Long analysis', 5);

    expect(result.status).toBe('timeout');
    expect(result.exit_code).toBe(-1);
  });

  it('returns failure status on non-zero exit', async () => {
    (exec as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (_cmd: string, _opts: unknown, cb: Function) => {
        const error = new Error('Command failed') as Error & { code: number };
        error.code = 1;
        cb(error, '', 'pi error');
        return { kill: vi.fn() };
      },
    );

    const result = await executePrompt('Bad prompt', 60);

    expect(result.status).toBe('failure');
    expect(result.stderr).toBe('pi error');
  });

  it('escapes single quotes in prompt', async () => {
    (exec as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (_cmd: string, _opts: unknown, cb: Function) => {
        cb(null, 'ok', '');
        return { kill: vi.fn() };
      },
    );

    await executePrompt("What's the disk usage?", 60);

    const cmd = (exec as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(cmd).toContain("What'\\''s the disk usage?");
  });

  it('sets timeout in options', async () => {
    (exec as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (_cmd: string, _opts: unknown, cb: Function) => {
        cb(null, 'ok', '');
        return { kill: vi.fn() };
      },
    );

    await executePrompt('Test', 30);

    const opts = (exec as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(opts.timeout).toBe(30000);
  });
});
