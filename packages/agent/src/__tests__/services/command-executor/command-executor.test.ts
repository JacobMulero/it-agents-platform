import { describe, it, expect } from 'vitest';
import { executeCommand } from '../../../services/command-executor/command-executor.js';

describe('command-executor', () => {
  it('should capture stdout and return success for echo', async () => {
    const result = await executeCommand('echo hello', 10);

    expect(result.status).toBe('success');
    expect(result.exit_code).toBe(0);
    expect(result.stdout.trim()).toBe('hello');
    expect(result.duration_ms).toBeGreaterThanOrEqual(0);
  });

  it('should return failure for command with non-zero exit', async () => {
    const result = await executeCommand('false', 10);

    expect(result.status).toBe('failure');
    expect(result.exit_code).not.toBe(0);
  });

  it('should return failure for non-existent command', async () => {
    const result = await executeCommand('nonexistent_command_xyz', 10);

    expect(result.status).toBe('failure');
    expect(result.exit_code).toBe(-1);
    expect(result.stderr).toBeTruthy();
  });

  it('should timeout long-running command', async () => {
    const result = await executeCommand('sleep 60', 1);

    expect(result.status).toBe('timeout');
    expect(result.duration_ms).toBeGreaterThanOrEqual(900);
    expect(result.duration_ms).toBeLessThan(10000);
  }, 15000);

  it('should capture stderr', async () => {
    // ls on a nonexistent path writes to stderr
    const result = await executeCommand('ls /nonexistent_path_xyz', 10);

    expect(result.status).toBe('failure');
    expect(result.stderr).toBeTruthy();
  });
});
