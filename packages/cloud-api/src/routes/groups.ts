import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { GroupInput } from '@it-agents/shared';
import { validateApprovalPolicy } from '../validators/approval-policy-validator.js';
import {
  createGroup,
  listGroups,
  getGroup,
  updateGroup,
  deleteGroup,
  assignAgentsToGroup,
  removeAgentFromGroup,
  sendCommandToGroup,
} from '../services/groups/group-service.js';
import type { GroupServiceDeps } from '../services/groups/group-service.js';

function validateGroupInput(body: GroupInput): string | null {
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    return 'name is required and must be a non-empty string';
  }
  if (body.tags && (!Array.isArray(body.tags) || body.tags.some((tag) => typeof tag !== 'string'))) {
    return 'tags must be an array of strings';
  }
  if (body.approval_policy_override) {
    const validation = validateApprovalPolicy(body.approval_policy_override);
    if (!validation.valid) {
      return validation.error ?? 'Invalid approval_policy_override';
    }
  }
  if (body.alert_threshold_overrides) {
    const overrides = body.alert_threshold_overrides as Record<string, unknown>;
    for (const [key, value] of Object.entries(overrides)) {
      if (value !== undefined && typeof value !== 'number') {
        return `${key} must be a number`;
      }
    }
  }
  return null;
}

function validateUpdateBody(body: Partial<GroupInput>): string | null {
  if (body.name !== undefined && (typeof body.name !== 'string' || body.name.trim().length === 0)) {
    return 'name must be a non-empty string';
  }
  if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.some((tag) => typeof tag !== 'string'))) {
    return 'tags must be an array of strings';
  }
  if (body.approval_policy_override !== undefined && body.approval_policy_override !== null) {
    const validation = validateApprovalPolicy(body.approval_policy_override);
    if (!validation.valid) {
      return validation.error ?? 'Invalid approval_policy_override';
    }
  }
  if (body.alert_threshold_overrides !== undefined && body.alert_threshold_overrides !== null) {
    const overrides = body.alert_threshold_overrides as Record<string, unknown>;
    for (const [key, value] of Object.entries(overrides)) {
      if (value !== undefined && typeof value !== 'number') {
        return `${key} must be a number`;
      }
    }
  }
  return null;
}

interface GroupAgentsBody {
  agent_ids?: string[];
}

interface GroupCommandBody {
  command?: string;
  timeout_seconds?: number;
  ttl_seconds?: number;
}

const MIN_TIMEOUT = 1;
const MAX_TIMEOUT = 3600;
const MIN_TTL = 60;
const MAX_TTL = 86400;

function validateCommandBody(body: GroupCommandBody): string | null {
  if (!body.command || typeof body.command !== 'string' || body.command.trim().length === 0) {
    return 'command is required and must be a non-empty string';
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
  return null;
}

export function createGroupsRouter(deps: GroupServiceDeps): RouterType {
  const router: RouterType = Router();

  // POST /groups - create group
  router.post('/groups', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const validationError = validateGroupInput(req.body);
    if (validationError) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validationError } });
      return;
    }

    try {
      const group = await createGroup(deps, tenantId, req.body);
      res.status(201).json({ data: group });
    } catch (error) {
      console.error('[groups] Error creating group:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create group' } });
    }
  });

  // GET /groups - list groups
  router.get('/groups', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const groups = await listGroups(deps, tenantId);
      res.json({ data: groups });
    } catch (error) {
      console.error('[groups] Error listing groups:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list groups' } });
    }
  });

  // GET /groups/:id - get group
  router.get('/groups/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const group = await getGroup(deps, tenantId, req.params.id as string);
      if (!group) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Group not found' } });
        return;
      }
      res.json({ data: group });
    } catch (error) {
      console.error('[groups] Error getting group:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get group' } });
    }
  });

  // PUT /groups/:id - update group
  router.put('/groups/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const validationError = validateUpdateBody(req.body);
    if (validationError) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validationError } });
      return;
    }

    try {
      const group = await updateGroup(deps, tenantId, req.params.id as string, req.body);
      if (!group) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Group not found' } });
        return;
      }
      res.json({ data: group });
    } catch (error) {
      console.error('[groups] Error updating group:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update group' } });
    }
  });

  // DELETE /groups/:id - delete group
  router.delete('/groups/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const deleted = await deleteGroup(deps, tenantId, req.params.id as string);
      if (!deleted) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Group not found' } });
        return;
      }
      res.status(204).send();
    } catch (error) {
      console.error('[groups] Error deleting group:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to delete group' } });
    }
  });

  // POST /groups/:id/agents - assign agents
  router.post('/groups/:id/agents', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const body = req.body as GroupAgentsBody;
    if (!Array.isArray(body.agent_ids) || body.agent_ids.length === 0) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'agent_ids must be a non-empty array' } });
      return;
    }

    try {
      const result = await assignAgentsToGroup(deps, tenantId, req.params.id as string, body.agent_ids);
      if ('error' in result) {
        if (result.error === 'GROUP_NOT_FOUND') {
          res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Group not found' } });
          return;
        }
        if (result.error === 'AGENT_NOT_FOUND') {
          res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Agent not found' } });
          return;
        }
      }

      res.status(201).json({ data: result });
    } catch (error) {
      console.error('[groups] Error assigning agents:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to assign agents' } });
    }
  });

  // DELETE /groups/:id/agents/:agent_id - unassign agent
  router.delete('/groups/:id/agents/:agent_id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await removeAgentFromGroup(deps, tenantId, req.params.id as string, req.params.agent_id as string);
      if (result === 'not_found') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Group or agent not found' } });
        return;
      }
      res.status(204).send();
    } catch (error) {
      console.error('[groups] Error removing agent from group:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to remove agent from group' } });
    }
  });

  // POST /groups/:id/commands - send command to all agents in group
  router.post('/groups/:id/commands', async (req: Request, res: Response) => {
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

    try {
      const result = await sendCommandToGroup(deps, tenantId, req.params.id as string, req.body);
      if ('error' in result) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Group not found' } });
        return;
      }

      res.status(result.partial ? 207 : 201).json({ data: result.results });
    } catch (error) {
      console.error('[groups] Error sending command to group:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to send command to group' } });
    }
  });

  return router;
}
