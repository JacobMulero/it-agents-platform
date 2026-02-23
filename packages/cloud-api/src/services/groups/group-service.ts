import type pg from 'pg';
import type { Group, GroupInput } from '@it-agents/shared';
import { withTenantContext } from '../../db/tenant-context.js';
import {
  createGroup as createGroupRow,
  listGroups as listGroupsRows,
  findGroupById,
  updateGroup as updateGroupRow,
  deleteGroup as deleteGroupRow,
  assignAgentsToGroup as assignAgentsToGroupRow,
  removeAgentFromGroup as removeAgentFromGroupRow,
  listAgentIdsByGroupId,
} from '../../repositories/group-repository.js';
import { enqueueCommand } from '../command-queue-service.js';
import type { CommandQueueDeps } from '../command-queue-service.js';

export interface GroupServiceDeps {
  pool: pg.Pool;
  queueDeps: CommandQueueDeps;
  logger: { info: Function; warn?: Function; error: Function };
}

async function agentsExist(pool: pg.Pool, tenantId: string, agentIds: string[]): Promise<boolean> {
  if (agentIds.length === 0) return true;
  return withTenantContext(pool, tenantId, async (client) => {
    const { rowCount } = await client.query(
      'SELECT 1 FROM agents WHERE id = ANY($1::uuid[])',
      [agentIds],
    );
    return (rowCount ?? 0) === agentIds.length;
  });
}

export async function createGroup(deps: GroupServiceDeps, tenantId: string, input: GroupInput): Promise<Group> {
  return createGroupRow(deps.pool, tenantId, input);
}

export async function listGroups(deps: GroupServiceDeps, tenantId: string): Promise<Group[]> {
  return listGroupsRows(deps.pool, tenantId);
}

export async function getGroup(deps: GroupServiceDeps, tenantId: string, groupId: string): Promise<Group | null> {
  return findGroupById(deps.pool, tenantId, groupId);
}

export async function updateGroup(
  deps: GroupServiceDeps,
  tenantId: string,
  groupId: string,
  input: Partial<GroupInput>,
): Promise<Group | null> {
  return updateGroupRow(deps.pool, tenantId, groupId, input);
}

export async function deleteGroup(
  deps: GroupServiceDeps,
  tenantId: string,
  groupId: string,
): Promise<boolean> {
  return deleteGroupRow(deps.pool, tenantId, groupId);
}

export async function assignAgentsToGroup(
  deps: GroupServiceDeps,
  tenantId: string,
  groupId: string,
  agentIds: string[],
): Promise<{ assigned: number; skipped: number } | { error: 'GROUP_NOT_FOUND' | 'AGENT_NOT_FOUND' } > {
  const group = await findGroupById(deps.pool, tenantId, groupId);
  if (!group) return { error: 'GROUP_NOT_FOUND' };

  const allAgentsExist = await agentsExist(deps.pool, tenantId, agentIds);
  if (!allAgentsExist) return { error: 'AGENT_NOT_FOUND' };

  return assignAgentsToGroupRow(deps.pool, tenantId, groupId, agentIds);
}

export async function removeAgentFromGroup(
  deps: GroupServiceDeps,
  tenantId: string,
  groupId: string,
  agentId: string,
): Promise<'removed' | 'not_found'> {
  const group = await findGroupById(deps.pool, tenantId, groupId);
  if (!group) return 'not_found';

  const removed = await removeAgentFromGroupRow(deps.pool, tenantId, groupId, agentId);
  return removed ? 'removed' : 'not_found';
}

export async function sendCommandToGroup(
  deps: GroupServiceDeps,
  tenantId: string,
  groupId: string,
  input: { command: string; timeout_seconds?: number; ttl_seconds?: number },
): Promise<{ results: Array<{ agent_id: string; command_id?: string; status?: string; error?: string }>; partial: boolean } | { error: 'GROUP_NOT_FOUND' } > {
  const group = await findGroupById(deps.pool, tenantId, groupId);
  if (!group) return { error: 'GROUP_NOT_FOUND' };

  const agentIds = await listAgentIdsByGroupId(deps.pool, tenantId, groupId);
  const results: Array<{ agent_id: string; command_id?: string; status?: string; error?: string }> = [];
  let partial = false;

  for (const agentId of agentIds) {
    try {
      const { command } = await enqueueCommand(
        deps.queueDeps,
        {
          agent_id: agentId,
          tenant_id: tenantId,
          command: input.command,
          timeout_seconds: input.timeout_seconds,
          ttl_seconds: input.ttl_seconds,
        },
      );
      results.push({ agent_id: agentId, command_id: command.id, status: command.status });
    } catch {
      partial = true;
      results.push({ agent_id: agentId, error: 'Failed to enqueue command' });
    }
  }

  return { results, partial };
}
