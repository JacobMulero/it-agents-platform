import type pg from 'pg';
import type { ApprovalStatus, RiskLevel } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface ApprovalRequestRow {
  id: string;
  agent_id: string;
  tenant_id: string;
  action: string;
  context: Record<string, unknown>;
  risk_level: RiskLevel;
  status: ApprovalStatus;
  timeout_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_comment: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApprovalRequestDto {
  id: string;
  agent_id: string;
  tenant_id: string;
  action: string;
  context: Record<string, unknown>;
  risk_level: RiskLevel;
  status: ApprovalStatus;
  timeout_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_comment: string | null;
  created_at: string;
  updated_at: string;
}

function rowToDto(row: ApprovalRequestRow): ApprovalRequestDto {
  return {
    id: row.id,
    agent_id: row.agent_id,
    tenant_id: row.tenant_id,
    action: row.action,
    context: row.context,
    risk_level: row.risk_level,
    status: row.status,
    timeout_at: new Date(row.timeout_at).toISOString(),
    decided_by: row.decided_by,
    decided_at: row.decided_at ? new Date(row.decided_at).toISOString() : null,
    decision_comment: row.decision_comment,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

export interface CreateApprovalInput {
  agent_id: string;
  tenant_id: string;
  action: string;
  context: Record<string, unknown>;
  risk_level: RiskLevel;
  timeout_minutes: number;
}

export async function createApprovalRequest(
  pool: pg.Pool,
  tenantId: string,
  input: CreateApprovalInput,
): Promise<ApprovalRequestDto> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ApprovalRequestRow>(
      `INSERT INTO approval_requests
         (agent_id, tenant_id, action, context, risk_level, timeout_at)
       VALUES ($1, $2, $3, $4, $5, NOW() + ($6 || ' minutes')::interval)
       RETURNING *`,
      [
        input.agent_id,
        input.tenant_id,
        input.action,
        JSON.stringify(input.context),
        input.risk_level,
        input.timeout_minutes,
      ],
    );
    return rowToDto(rows[0]);
  });
}

export async function findApprovalById(
  pool: pg.Pool,
  tenantId: string,
  id: string,
): Promise<ApprovalRequestDto | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ApprovalRequestRow>(
      `SELECT * FROM approval_requests WHERE id = $1`,
      [id],
    );
    return rows[0] ? rowToDto(rows[0]) : null;
  });
}

export async function findPendingByTenant(
  pool: pg.Pool,
  tenantId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<ApprovalRequestDto[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const limit = Math.min(opts.limit ?? 100, 1000);
    const offset = opts.offset ?? 0;
    const { rows } = await client.query<ApprovalRequestRow>(
      `SELECT * FROM approval_requests
       WHERE status = 'pending'
       ORDER BY
         CASE risk_level
           WHEN 'critical' THEN 0
           WHEN 'high' THEN 1
           WHEN 'medium' THEN 2
           WHEN 'low' THEN 3
         END,
         created_at ASC
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    );
    return rows.map(rowToDto);
  });
}

export interface DecisionInput {
  status: 'approved' | 'rejected';
  decided_by: string;
  decision_comment?: string;
}

export async function updateDecision(
  pool: pg.Pool,
  tenantId: string,
  id: string,
  input: DecisionInput,
): Promise<ApprovalRequestDto | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ApprovalRequestRow>(
      `UPDATE approval_requests
       SET status = $1, decided_by = $2, decided_at = NOW(),
           decision_comment = $3, updated_at = NOW()
       WHERE id = $4 AND status = 'pending'
       RETURNING *`,
      [input.status, input.decided_by, input.decision_comment ?? null, id],
    );
    return rows[0] ? rowToDto(rows[0]) : null;
  });
}

export async function findByAgent(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<ApprovalRequestDto[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const limit = Math.min(opts.limit ?? 100, 1000);
    const offset = opts.offset ?? 0;
    const { rows } = await client.query<ApprovalRequestRow>(
      `SELECT * FROM approval_requests
       WHERE agent_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [agentId, limit, offset],
    );
    return rows.map(rowToDto);
  });
}
