import { spawn } from 'node:child_process';
import { limitOutput } from './output-limiter.js';
import type { CommandStatus } from '@it-agents/shared';

export interface ExecutionResult {
  status: CommandStatus;
  exit_code: number;
  stdout: string;
  stderr: string;
  duration_ms: number;
}

export interface ExecutorDeps {
  maxOutputBytes?: number;
  logger?: { info: Function; warn: Function; error: Function };
}

export async function executeCommand(
  command: string,
  timeoutSeconds: number,
  deps: ExecutorDeps = {},
): Promise<ExecutionResult> {
  const maxOutput = deps.maxOutputBytes ?? 1024 * 1024;
  const start = Date.now();

  return new Promise<ExecutionResult>((resolve) => {
    const args = command.split(/\s+/);
    const cmd = args.shift()!;

    const child = spawn(cmd, args, {
      timeout: timeoutSeconds * 1000,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    let killed = false;

    child.stdout.on('data', (data: Buffer) => {
      stdout += data.toString('utf-8');
    });

    child.stderr.on('data', (data: Buffer) => {
      stderr += data.toString('utf-8');
    });

    child.on('close', (code, signal) => {
      const duration_ms = Date.now() - start;

      let status: CommandStatus;
      if (killed || signal === 'SIGTERM' || signal === 'SIGKILL') {
        status = 'timeout';
      } else if (code === 0) {
        status = 'success';
      } else {
        status = 'failure';
      }

      resolve({
        status,
        exit_code: code ?? -1,
        stdout: limitOutput(stdout, maxOutput),
        stderr: limitOutput(stderr, maxOutput),
        duration_ms,
      });
    });

    child.on('error', (error) => {
      const duration_ms = Date.now() - start;
      resolve({
        status: 'failure',
        exit_code: -1,
        stdout: '',
        stderr: error.message,
        duration_ms,
      });
    });

    // Timeout handling: spawn timeout sends SIGTERM
    // If process still alive after grace period, send SIGKILL
    setTimeout(() => {
      if (!child.killed) {
        killed = true;
        child.kill('SIGKILL');
      }
    }, (timeoutSeconds + 5) * 1000);
  });
}
