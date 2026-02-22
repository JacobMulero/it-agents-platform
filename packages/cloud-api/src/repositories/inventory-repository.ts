import type pg from 'pg';
import type {
  InventorySnapshotData,
  InventoryChangeType,
  InventoryItemType,
} from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface InventorySnapshotRow {
  id: string;
  tenant_id: string;
  agent_id: string;
  collected_at: string;
  snapshot: InventorySnapshotData;
  snapshot_hash: string;
  created_at: string;
}

export interface InventoryChangeRow {
  id: string;
  tenant_id: string;
  agent_id: string;
  snapshot_id: string;
  change_type: InventoryChangeType;
  item_type: InventoryItemType;
  item_name: string;
  old_value: unknown | null;
  new_value: unknown | null;
  detected_at: string;
}

export interface InventoryChangeInput {
  change_type: InventoryChangeType;
  item_type: InventoryItemType;
  item_name: string;
  old_value?: unknown | null;
  new_value?: unknown | null;
}

export async function createInventorySnapshot(
  pool: pg.Pool,
  tenantId: string,
  input: {
    agent_id: string;
    collected_at: string;
    snapshot: InventorySnapshotData;
    snapshot_hash: string;
  },
): Promise<InventorySnapshotRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<InventorySnapshotRow>(
      `INSERT INTO inventory_snapshots (tenant_id, agent_id, collected_at, snapshot, snapshot_hash)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        tenantId,
        input.agent_id,
        input.collected_at,
        JSON.stringify(input.snapshot),
        input.snapshot_hash,
      ],
    );
    return rows[0];
  });
}

export async function findLatestInventorySnapshot(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
): Promise<InventorySnapshotRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<InventorySnapshotRow>(
      `SELECT * FROM inventory_snapshots
       WHERE tenant_id = $1 AND agent_id = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [tenantId, agentId],
    );
    return rows[0] ?? null;
  });
}

export async function listInventoryChanges(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ rows: InventoryChangeRow[]; total: number }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const limit = Math.min(opts.limit ?? 50, 500);
    const offset = Math.max(opts.offset ?? 0, 0);

    const countResult = await client.query<{ total: number }>(
      'SELECT COUNT(*)::int AS total FROM inventory_changes WHERE tenant_id = $1 AND agent_id = $2',
      [tenantId, agentId],
    );

    const dataResult = await client.query<InventoryChangeRow>(
      `SELECT * FROM inventory_changes
       WHERE tenant_id = $1 AND agent_id = $2
       ORDER BY detected_at DESC
       LIMIT $3 OFFSET $4`,
      [tenantId, agentId, limit, offset],
    );

    return { rows: dataResult.rows, total: countResult.rows[0].total };
  });
}

export async function insertInventoryChanges(
  pool: pg.Pool,
  tenantId: string,
  input: {
    snapshot_id: string;
    agent_id: string;
    changes: InventoryChangeInput[];
  },
): Promise<void> {
  if (input.changes.length === 0) return;

  await withTenantContext(pool, tenantId, async (client) => {
    const values: unknown[] = [];
    const placeholders: string[] = [];

    input.changes.forEach((change, idx) => {
      const base = idx * 8;
      placeholders.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8})`,
      );
      values.push(
        tenantId,
        input.agent_id,
        input.snapshot_id,
        change.change_type,
        change.item_type,
        change.item_name,
        change.old_value ? JSON.stringify(change.old_value) : null,
        change.new_value ? JSON.stringify(change.new_value) : null,
      );
    });

    await client.query(
      `INSERT INTO inventory_changes
         (tenant_id, agent_id, snapshot_id, change_type, item_type, item_name, old_value, new_value)
       VALUES ${placeholders.join(', ')}`,
      values,
    );
  });
}

export async function listLatestSnapshotsByTenant(
  pool: pg.Pool,
  tenantId: string,
): Promise<InventorySnapshotRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<InventorySnapshotRow>(
      `SELECT DISTINCT ON (agent_id) *
       FROM inventory_snapshots
       WHERE tenant_id = $1
       ORDER BY agent_id, created_at DESC`,
      [tenantId],
    );
    return rows;
  });
}
