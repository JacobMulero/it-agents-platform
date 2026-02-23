import type pg from 'pg';
import type {
  Group,
  GroupInput,
  GroupSummary,
  AlertThresholdOverrides,
  ApprovalPolicyConfig,
} from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface GroupRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  tags: string[] | null;
  approval_policy_override: ApprovalPolicyConfig | null;
  alert_threshold_overrides: AlertThresholdOverrides | null;
  created_at: string;
  updated_at: string;
}

function rowToGroup(row: GroupRow): Group {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    name: row.name,
    description: row.description ?? null,
    tags: row.tags ?? [],
    approval_policy_override: row.approval_policy_override ?? null,
    alert_threshold_overrides: row.alert_threshold_overrides ?? null,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

export async function createGroup(
  pool: pg.Pool,
  tenantId: string,
  input: GroupInput,
): Promise<Group> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<GroupRow>(
      `INSERT INTO groups
         (tenant_id, name, description, tags, approval_policy_override, alert_threshold_overrides)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        tenantId,
        input.name,
        input.description ?? null,
        input.tags ?? [],
        input.approval_policy_override ? JSON.stringify(input.approval_policy_override) : null,
        input.alert_threshold_overrides ? JSON.stringify(input.alert_threshold_overrides) : null,
      ],
    );
    return rowToGroup(rows[0]);
  });
}

export async function listGroups(
  pool: pg.Pool,
  tenantId: string,
): Promise<Group[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<GroupRow>(
      `SELECT * FROM groups WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [tenantId],
    );
    return rows.map(rowToGroup);
  });
}

export async function findGroupById(
  pool: pg.Pool,
  tenantId: string,
  groupId: string,
): Promise<Group | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<GroupRow>(
      `SELECT * FROM groups WHERE id = $1`,
      [groupId],
    );
    return rows[0] ? rowToGroup(rows[0]) : null;
  });
}

export async function updateGroup(
  pool: pg.Pool,
  tenantId: string,
  groupId: string,
  input: Partial<GroupInput>,
): Promise<Group | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const fields: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (input.name !== undefined) { fields.push(`name = $${idx++}`); params.push(input.name); }
    if ('description' in input) { fields.push(`description = $${idx++}`); params.push(input.description ?? null); }
    if (input.tags !== undefined) { fields.push(`tags = $${idx++}`); params.push(input.tags ?? []); }
    if ('approval_policy_override' in input) {
      fields.push(`approval_policy_override = $${idx++}`);
      params.push(input.approval_policy_override ? JSON.stringify(input.approval_policy_override) : null);
    }
    if ('alert_threshold_overrides' in input) {
      fields.push(`alert_threshold_overrides = $${idx++}`);
      params.push(input.alert_threshold_overrides ? JSON.stringify(input.alert_threshold_overrides) : null);
    }

    if (fields.length === 0) return findGroupById(pool, tenantId, groupId);

    fields.push('updated_at = NOW()');
    params.push(groupId);

    const { rows } = await client.query<GroupRow>(
      `UPDATE groups SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params,
    );

    return rows[0] ? rowToGroup(rows[0]) : null;
  });
}

export async function deleteGroup(
  pool: pg.Pool,
  tenantId: string,
  groupId: string,
): Promise<boolean> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rowCount } = await client.query(
      'DELETE FROM groups WHERE id = $1',
      [groupId],
    );
    return (rowCount ?? 0) > 0;
  });
}

export async function listGroupsForAgent(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
): Promise<GroupSummary[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<GroupRow>(
      `SELECT g.*
       FROM groups g
       JOIN agent_groups ag ON ag.group_id = g.id
       WHERE ag.tenant_id = $1 AND ag.agent_id = $2
       ORDER BY g.name ASC`,
      [tenantId, agentId],
    );
    return rows.map((row) => ({ id: row.id, name: row.name, tags: row.tags ?? [] }));
  });
}

export async function listGroupsByAgent(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
): Promise<Group[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<GroupRow>(
      `SELECT g.*
       FROM groups g
       JOIN agent_groups ag ON ag.group_id = g.id
       WHERE ag.tenant_id = $1 AND ag.agent_id = $2
       ORDER BY g.name ASC`,
      [tenantId, agentId],
    );
    return rows.map(rowToGroup);
  });
}

export async function listApprovalPolicyOverridesForAgent(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
): Promise<ApprovalPolicyConfig[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ approval_policy_override: ApprovalPolicyConfig | null }>(
      `SELECT g.approval_policy_override
       FROM groups g
       JOIN agent_groups ag ON ag.group_id = g.id
       WHERE ag.tenant_id = $1 AND ag.agent_id = $2 AND g.approval_policy_override IS NOT NULL`,
      [tenantId, agentId],
    );
    return rows.map((row) => row.approval_policy_override!).filter(Boolean);
  });
}

export async function listAlertThresholdOverridesForAgent(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
): Promise<AlertThresholdOverrides[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ alert_threshold_overrides: AlertThresholdOverrides | null }>(
      `SELECT g.alert_threshold_overrides
       FROM groups g
       JOIN agent_groups ag ON ag.group_id = g.id
       WHERE ag.tenant_id = $1 AND ag.agent_id = $2 AND g.alert_threshold_overrides IS NOT NULL`,
      [tenantId, agentId],
    );
    return rows.map((row) => row.alert_threshold_overrides!).filter(Boolean);
  });
}

export async function listAgentIdsByGroupId(
  pool: pg.Pool,
  tenantId: string,
  groupId: string,
): Promise<string[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ agent_id: string }>(
      `SELECT agent_id
       FROM agent_groups
       WHERE tenant_id = $1 AND group_id = $2`,
      [tenantId, groupId],
    );
    return rows.map((row) => row.agent_id);
  });
}

export async function listAgentIdsByGroupName(
  pool: pg.Pool,
  tenantId: string,
  groupName: string,
): Promise<string[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ agent_id: string }>(
      `SELECT ag.agent_id
       FROM agent_groups ag
       JOIN groups g ON g.id = ag.group_id
       WHERE ag.tenant_id = $1 AND g.name = $2`,
      [tenantId, groupName],
    );
    return rows.map((row) => row.agent_id);
  });
}

export async function assignAgentsToGroup(
  pool: pg.Pool,
  tenantId: string,
  groupId: string,
  agentIds: string[],
): Promise<{ assigned: number; skipped: number } > {
  if (agentIds.length === 0) return { assigned: 0, skipped: 0 };
  return withTenantContext(pool, tenantId, async (client) => {
    const { rowCount } = await client.query(
      `INSERT INTO agent_groups (tenant_id, agent_id, group_id)
       SELECT $1, unnest($2::uuid[]), $3
       ON CONFLICT DO NOTHING`,
      [tenantId, agentIds, groupId],
    );
    const assigned = rowCount ?? 0;
    return { assigned, skipped: agentIds.length - assigned };
  });
}

export async function removeAgentFromGroup(
  pool: pg.Pool,
  tenantId: string,
  groupId: string,
  agentId: string,
): Promise<boolean> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rowCount } = await client.query(
      `DELETE FROM agent_groups WHERE tenant_id = $1 AND group_id = $2 AND agent_id = $3`,
      [tenantId, groupId, agentId],
    );
    return (rowCount ?? 0) > 0;
  });
}
