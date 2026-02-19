import type pg from 'pg';
import type { ApprovalPolicy } from '@it-agents/shared';

interface AllowlistEntry {
  action: string;
  description: string;
}

export interface ApprovalPolicyData {
  mode: ApprovalPolicy;
  allowlist?: AllowlistEntry[];
  default_timeout_minutes: number;
}

const DEFAULT_POLICY: ApprovalPolicyData = {
  mode: 'critical-only',
  default_timeout_minutes: 60,
};

interface GetPolicyDeps {
  pool: pg.Pool;
  tenantId: string;
}

export async function getApprovalPolicy(deps: GetPolicyDeps): Promise<ApprovalPolicyData> {
  const client = await deps.pool.connect();
  try {
    await client.query(`SET LOCAL rls.tenant_id = '${deps.tenantId}'`);
    const { rows } = await client.query<{ settings: Record<string, unknown> }>(
      `SELECT settings FROM tenants WHERE id = $1`,
      [deps.tenantId],
    );
    if (!rows[0] || !rows[0].settings?.approval_policy) {
      return DEFAULT_POLICY;
    }
    return rows[0].settings.approval_policy as ApprovalPolicyData;
  } finally {
    client.release();
  }
}

interface UpdatePolicyDeps {
  pool: pg.Pool;
  tenantId: string;
  policy: ApprovalPolicyData;
  publish: (message: Record<string, unknown>) => Promise<void>;
  logger: { info: (msg: string) => void; warn: (msg: string) => void; error: (msg: string) => void };
}

export async function updateApprovalPolicy(deps: UpdatePolicyDeps): Promise<ApprovalPolicyData> {
  const { pool, tenantId, policy, publish, logger } = deps;

  // Save to DB first
  const client = await pool.connect();
  let savedPolicy: ApprovalPolicyData;
  try {
    await client.query(`SET LOCAL rls.tenant_id = '${tenantId}'`);
    const { rows } = await client.query<{ approval_policy: ApprovalPolicyData }>(
      `UPDATE tenants
       SET settings = jsonb_set(COALESCE(settings, '{}'), '{approval_policy}', $1::jsonb),
           updated_at = NOW()
       WHERE id = $2
       RETURNING settings->'approval_policy' as approval_policy`,
      [JSON.stringify(policy), tenantId],
    );
    savedPolicy = rows[0].approval_policy;
  } finally {
    client.release();
  }

  // Best-effort publish to Service Bus
  try {
    await publish({
      type: 'policy_changed',
      tenant_id: tenantId,
      policy: savedPolicy,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.warn(`Service Bus publish failed for policy_changed: ${err}`);
  }

  return savedPolicy;
}
