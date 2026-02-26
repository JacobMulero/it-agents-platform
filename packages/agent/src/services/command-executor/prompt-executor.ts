import { exec } from 'node:child_process';
import type { ExecutionResult } from './command-executor.js';

export async function executePrompt(
  prompt: string,
  timeoutSeconds: number,
): Promise<ExecutionResult> {
  const start = Date.now();

  // Escape single quotes in prompt for safe shell interpolation
  const escaped = prompt.replace(/'/g, "'\\''");
  const provider = process.env.PI_PROVIDER ?? 'ollama';
  const model = process.env.PI_MODEL ?? 'mistral:latest';
  const cmd = `pi -p --no-session --provider ${provider} --model ${model} '${escaped}'`;

  return new Promise<ExecutionResult>((resolve) => {
    exec(
      cmd,
      {
        timeout: timeoutSeconds * 1000,
        maxBuffer: 10 * 1024 * 1024,
        env: { ...process.env },
        shell: '/bin/sh',
      },
      (error, stdout, stderr) => {
        const duration_ms = Date.now() - start;

        if (error) {
          const killed = (error as Error & { killed?: boolean }).killed;
          const signal = (error as Error & { signal?: string }).signal;

          if (killed || signal === 'SIGTERM' || signal === 'SIGKILL') {
            resolve({ status: 'timeout', exit_code: -1, stdout: String(stdout), stderr: String(stderr), duration_ms });
            return;
          }

          resolve({ status: 'failure', exit_code: (error as Error & { code?: number }).code ?? -1, stdout: String(stdout), stderr: String(stderr), duration_ms });
          return;
        }

        resolve({ status: 'success', exit_code: 0, stdout: String(stdout), stderr: String(stderr), duration_ms });
      },
    );
  });
}
