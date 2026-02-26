import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';
import { enqueueCommand } from '../services/command-queue-service.js';
import type { CommandQueueDeps } from '../services/command-queue-service.js';
import {
  findCommandById,
  listCommandsByAgent,
  cancelCommand,
} from '../repositories/command-repository.js';
import { checkPromptInjection } from '../utils/prompt-injection-guard.js';
import type { CommandStatus, CommandType } from '@it-agents/shared';

const MAX_COMMAND_LENGTH = 4096;
const MIN_TIMEOUT = 1;
const MAX_TIMEOUT = 3600;
const MIN_TTL = 60;
const MAX_TTL = 86400;
const VALID_COMMAND_TYPES: CommandType[] = ['command', 'prompt'];

interface CommandBody {
  command?: string;
  timeout_seconds?: number;
  ttl_seconds?: number;
  idempotency_key?: string;
  type?: CommandType;
}

function validateCommandBody(body: CommandBody): string | null {
  if (!body.command || typeof body.command !== 'string' || body.command.trim().length === 0) {
    return 'command is required and must be a non-empty string';
  }
  if (body.command.length > MAX_COMMAND_LENGTH) {
    return `command must not exceed ${MAX_COMMAND_LENGTH} characters`;
  }
  if (body.timeout_seconds !== undefined) {
    if (typeof body.timeout_seconds !== 'number' || body.timeout_seconds < MIN_TIMEOUT || body.timeout_seconds > MAX_TIMEOUT) {
      return `timeout_seconds must be between ${MIN_TIMEOUT} and ${MAX_TIMEOUT}`;
    }
  }
  if (body.ttl_seconds !== undefined) {
    if (typeof body.ttl_seconds !== 'number' || body.ttl_seconds < MIN_TTL || body.ttl_seconds > MAX_TTL) {
      return `ttl_seconds must be between ${MIN_TTL} and ${MAX_TTL}`;
    }
  }
  if (body.type !== undefined && !VALID_COMMAND_TYPES.includes(body.type)) {
    return `type must be one of: ${VALID_COMMAND_TYPES.join(', ')}`;
  }
  const injectionCheck = checkPromptInjection(body.command, { maxLength: MAX_COMMAND_LENGTH });
  if (injectionCheck) {
    return injectionCheck;
  }
  return null;
}

export function createCommandsRouter(pool: pg.Pool, queueDeps: CommandQueueDeps): RouterType {
  const router: RouterType = Router();

  // POST /agents/:id/commands - send command to agent
  router.post('/agents/:id/commands', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const validationError = validateCommandBody(req.body);
    if (validationError) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validationError } });
      return;
    }

    const agentId = req.params.id as string;

    try {
      // Verify agent belongs to tenant
      const agent = await withTenantContext(pool, tenantId, async (client) => {
        const result = await client.query('SELECT id FROM agents WHERE id = $1', [agentId]);
        return result.rows[0] ?? null;
      });

      if (!agent) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Agent not found' } });
        return;
      }

      const { command, created } = await enqueueCommand(queueDeps, {
        agent_id: agentId,
        tenant_id: tenantId,
        command: req.body.command,
        timeout_seconds: req.body.timeout_seconds,
        ttl_seconds: req.body.ttl_seconds,
        idempotency_key: req.body.idempotency_key,
        type: req.body.type,
      });

      res.status(created ? 201 : 200).json({
        data: {
          command_id: command.id,
          agent_id: command.agent_id,
          status: command.status,
          type: command.type,
        },
      });
    } catch (error) {
      console.error('[commands] Error enqueuing command:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to enqueue command' } });
    }
  });

  // GET /commands/:id - get command status
  router.get('/commands/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const command = await withTenantContext(pool, tenantId, async (client) => {
        return findCommandById(client, req.params.id as string);
      });

      if (!command) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Command not found' } });
        return;
      }

      res.json({ data: command });
    } catch (error) {
      console.error('[commands] Error getting command:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get command' } });
    }
  });

  // GET /agents/:id/commands - list commands for agent
  router.get('/agents/:id/commands', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);
    const status = req.query.status as CommandStatus | undefined;

    try {
      const { rows, total } = await withTenantContext(pool, tenantId, async (client) => {
        return listCommandsByAgent(client, {
          agentId: req.params.id as string,
          status,
          limit,
          offset,
        });
      });

      res.json({
        data: rows,
        meta: { total, limit, offset },
      });
    } catch (error) {
      console.error('[commands] Error listing commands:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list commands' } });
    }
  });

  // DELETE /commands/:id - cancel pending command
  router.delete('/commands/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await withTenantContext(pool, tenantId, async (client) => {
        return cancelCommand(client, req.params.id as string);
      });

      if (result === 'not_found') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Command not found' } });
        return;
      }
      if (result === 'not_pending') {
        res.status(409).json({ error: { code: 'CONFLICT', message: 'Command is not in pending status' } });
        return;
      }

      res.json({ data: { status: 'cancelled' } });
    } catch (error) {
      console.error('[commands] Error cancelling command:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to cancel command' } });
    }
  });

  // POST /commands/bulk - send command to multiple agents
  router.post('/commands/bulk', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const { agent_ids, command, timeout_seconds, ttl_seconds, type } = req.body;

    if (!Array.isArray(agent_ids) || agent_ids.length === 0) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'agent_ids must be a non-empty array' } });
      return;
    }
    if (agent_ids.length > 100) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'agent_ids must not exceed 100 elements' } });
      return;
    }

    const bodyError = validateCommandBody({ command, timeout_seconds, ttl_seconds, type });
    if (bodyError) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: bodyError } });
      return;
    }

    const results: Array<{ agent_id: string; command_id?: string; status?: string; type?: string; error?: string }> = [];
    let hasError = false;

    for (const agentId of agent_ids) {
      try {
        const { command: cmd } = await enqueueCommand(queueDeps, {
          agent_id: agentId,
          tenant_id: tenantId,
          command,
          timeout_seconds,
          ttl_seconds,
          type,
        });
        results.push({ agent_id: agentId, command_id: cmd.id, status: cmd.status, type: cmd.type });
      } catch {
        hasError = true;
        results.push({ agent_id: agentId, error: 'Failed to enqueue command' });
      }
    }

    res.status(hasError ? 207 : 201).json({ data: results });
  });

  return router;
}
