import type pg from 'pg';
import type { CommandResult, CommandStatus } from '@it-agents/shared';
import { findCommandById } from '../repositories/command-repository.js';
import { appEvents } from '../events/event-emitter.js';

export interface CommandResultDeps {
  pool: pg.Pool;
  logger: { info: Function; warn: Function; error: Function };
  maxDbOutputBytes?: number;
}

const TERMINAL_STATUSES: CommandStatus[] = ['success', 'failure', 'timeout', 'expired', 'cancelled'];

export interface ProcessResultOutput {
  processed: boolean;
  reason?: string;
}

export async function processCommandResult(
  result: CommandResult,
  deps: CommandResultDeps,
): Promise<ProcessResultOutput> {
  const { pool, logger } = deps;
  const maxDbOutput = deps.maxDbOutputBytes ?? 64 * 1024; // 64KB

  const client = await pool.connect();
  try {
    // Find the command
    const command = await findCommandById(client, result.command_id);

    if (!command) {
      logger.warn({ commandId: result.command_id }, 'Result for unknown command, ignoring');
      return { processed: false, reason: 'command_not_found' };
    }

    // Check if command is already in terminal state (idempotent)
    if (TERMINAL_STATUSES.includes(command.status)) {
      logger.warn(
        { commandId: result.command_id, currentStatus: command.status },
        'Result for command already in terminal state',
      );
      return { processed: false, reason: 'already_terminal' };
    }

    // Sanitize output (replace non-UTF8 bytes)
    const sanitizedOutput = sanitizeOutput(result.output ?? '', maxDbOutput);
    const sanitizedError = result.error_message ? sanitizeOutput(result.error_message, maxDbOutput) : null;

    // Update command in BD
    await client.query(
      `UPDATE commands SET
        status = $2,
        exit_code = $3,
        output = $4,
        error_message = $5,
        started_at = $6,
        completed_at = $7,
        updated_at = NOW()
       WHERE id = $1`,
      [
        result.command_id,
        result.status,
        result.exit_code,
        sanitizedOutput,
        sanitizedError,
        result.started_at,
        result.completed_at,
      ],
    );

    // Emit event for WebSocket (future HIST-029)
    appEvents.emit('command_completed', {
      command_id: result.command_id,
      agent_id: result.agent_id,
      tenant_id: command.tenant_id,
      status: result.status,
      timestamp: new Date().toISOString(),
    });

    logger.info(
      { commandId: result.command_id, status: result.status, durationMs: result.duration_ms },
      'Command result processed',
    );

    return { processed: true };
  } finally {
    client.release();
  }
}

function sanitizeOutput(output: string, maxBytes: number): string {
  // Replace non-UTF8 characters
  const sanitized = Buffer.from(output, 'utf-8').toString('utf-8');

  // Truncate if needed
  const buffer = Buffer.from(sanitized, 'utf-8');
  if (buffer.length <= maxBytes) return sanitized;

  return buffer.subarray(0, maxBytes).toString('utf-8') +
    '\n[OUTPUT TRUNCATED - full output not stored]';
}
