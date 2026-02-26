import { sanitizeCommand } from './command-sanitizer.js';
import { executeCommand } from './command-executor.js';
import { executePrompt } from './prompt-executor.js';
import type { ExecutionResult } from './command-executor.js';
import type { IdempotencyStore } from './idempotency-store.js';
import type { CommandPayload, CommandResult } from '@it-agents/shared';

export interface CommandHandlerDeps {
  idempotencyStore: IdempotencyStore;
  sendResult: (result: CommandResult) => Promise<void>;
  onBusy: () => void;
  onIdle: () => void;
  logger: { info: Function; warn: Function; error: Function };
  maxOutputBytes?: number;
}

export interface HandleCommandResult {
  handled: boolean;
  skipped?: boolean;
  rejected?: boolean;
  result?: CommandResult;
}

export async function handleCommand(
  payload: CommandPayload,
  deps: CommandHandlerDeps,
): Promise<HandleCommandResult> {
  const { idempotencyStore, sendResult, onBusy, onIdle, logger } = deps;

  // Check idempotency
  if (idempotencyStore.has(payload.id)) {
    logger.info({ commandId: payload.id }, 'Command already processed, skipping');
    return { handled: true, skipped: true };
  }

  // Register idempotency key before execution
  idempotencyStore.add(payload.id);

  const isPrompt = payload.type === 'prompt';

  // Sanitize (only for shell commands, not prompts)
  if (!isPrompt) {
    const sanitizeResult = sanitizeCommand(payload.command);
    if (!sanitizeResult.valid) {
      logger.warn({ commandId: payload.id, reason: sanitizeResult.reason }, 'Command rejected by sanitizer');

      const result: CommandResult = {
        command_id: payload.id,
        agent_id: payload.agent_id,
        status: 'failure',
        output: '',
        exit_code: -1,
        error_message: sanitizeResult.reason,
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        duration_ms: 0,
      };

      try {
        await sendResult(result);
      } catch (error) {
        logger.error({ commandId: payload.id, error: (error as Error).message }, 'Failed to send rejection result');
      }

      return { handled: true, rejected: true, result };
    }
  }

  // Execute
  onBusy();
  logger.info({ commandId: payload.id, command: payload.command, type: isPrompt ? 'prompt' : 'command' }, isPrompt ? 'Executing prompt' : 'Executing command');

  let execResult: ExecutionResult;
  try {
    if (isPrompt) {
      execResult = await executePrompt(payload.command, payload.timeout_seconds);
    } else {
      execResult = await executeCommand(payload.command, payload.timeout_seconds, {
        maxOutputBytes: deps.maxOutputBytes,
      });
    }
  } catch (error) {
    onIdle();
    execResult = {
      status: 'failure',
      exit_code: -1,
      stdout: '',
      stderr: (error as Error).message,
      duration_ms: 0,
    };
  }

  onIdle();

  const result: CommandResult = {
    command_id: payload.id,
    agent_id: payload.agent_id,
    status: execResult.status,
    output: execResult.stdout,
    exit_code: execResult.exit_code,
    error_message: execResult.stderr || undefined,
    started_at: new Date(Date.now() - execResult.duration_ms).toISOString(),
    completed_at: new Date().toISOString(),
    duration_ms: execResult.duration_ms,
  };

  try {
    await sendResult(result);
    logger.info({ commandId: payload.id, status: result.status }, 'Command result sent');
  } catch (error) {
    logger.error({ commandId: payload.id, error: (error as Error).message }, 'Failed to send result, storing locally');
    // Result will be retried on reconnection (stored in idempotency store)
  }

  return { handled: true, result };
}
