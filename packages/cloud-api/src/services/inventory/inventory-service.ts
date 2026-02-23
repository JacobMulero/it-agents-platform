import crypto from 'node:crypto';
import type pg from 'pg';
import type {
  InventorySnapshotData,
  InventorySnapshotPayload,
  InventoryItemType,
} from '@it-agents/shared';
import {
  createInventorySnapshot,
  findLatestInventorySnapshot,
  insertInventoryChanges,
  listInventoryChanges,
  listLatestSnapshotsByTenant,
  type InventoryChangeInput,
  type InventorySnapshotRow,
  type InventoryChangeRow,
} from '../../repositories/inventory-repository.js';
import { listAlertRules } from '../../repositories/alert-rules-repository.js';
import { findActiveAlertByRuleAndAgent, insertAlert } from '../../repositories/alerts-repository.js';
import { createScheduledTask, countActiveTasksByAgent } from '../../repositories/scheduled-task-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';

export interface InventoryServiceDeps {
  pool: pg.Pool;
  logger: { info: (msg: string | object, ...args: unknown[]) => void; warn: (msg: string | object, ...args: unknown[]) => void; error: (msg: string | object, ...args: unknown[]) => void };
  publishToServiceBus?: (topicName: string, message: Record<string, unknown>) => Promise<void>;
}

export interface InventoryIngestionResult {
  stored: boolean;
  snapshot_id?: string;
  snapshot_hash: string;
  changes: InventoryChangeInput[];
}

const INVENTORY_TASK_NAME = 'Inventory snapshot';
const DEFAULT_INTERVAL_HOURS = 24;

type InventoryPackageEntry = InventorySnapshotData['packages'][number];
type InventoryServiceEntry = InventorySnapshotData['services'][number];
type InventoryPortEntry = InventorySnapshotData['ports'][number];

const INVENTORY_PROMPT = `Recopila inventario del sistema y responde en JSON.
Incluye paquetes instalados (nombre, version, fuente), servicios (nombre, estado, enabled/disabled),
puertos TCP/UDP en escucha, usuarios del sistema con ultimo login y certificados SSL con fecha de expiracion.
Formato JSON esperado:
{
  "packages": [{"name": "", "version": "", "source": ""}],
  "services": [{"name": "", "state": "", "enabled": true}],
  "ports": [{"protocol": "tcp", "port": 0, "process": ""}],
  "users": [{"username": "", "last_login": ""}],
  "certificates": [{"subject": "", "expires_at": "", "issuer": ""}]
}`;

function normalizeSnapshot(snapshot: InventorySnapshotData): InventorySnapshotData {
  const packages: InventorySnapshotData['packages'] = snapshot.packages ?? [];
  const services: InventorySnapshotData['services'] = snapshot.services ?? [];
  const ports: InventorySnapshotData['ports'] = snapshot.ports ?? [];
  const users: InventorySnapshotData['users'] = snapshot.users ?? [];
  const certificates: InventorySnapshotData['certificates'] = snapshot.certificates ?? [];

  return {
    packages: [...packages].sort((a, b) => a.name.localeCompare(b.name)),
    services: [...services].sort((a, b) => a.name.localeCompare(b.name)),
    ports: [...ports].sort((a, b) => {
      if (a.protocol === b.protocol) return a.port - b.port;
      return a.protocol.localeCompare(b.protocol);
    }),
    users: [...users].sort((a, b) => a.username.localeCompare(b.username)),
    certificates: [...certificates].sort((a, b) => a.subject.localeCompare(b.subject)),
  };
}

function computeSnapshotHash(snapshot: InventorySnapshotData): string {
  const normalized = normalizeSnapshot(snapshot);
  const payload = JSON.stringify(normalized);
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function diffPackages(prev: InventorySnapshotData | null, next: InventorySnapshotData): InventoryChangeInput[] {
  const changes: InventoryChangeInput[] = [];
  const prevPackages: InventoryPackageEntry[] = prev?.packages ?? [];
  const nextPackages: InventoryPackageEntry[] = next.packages ?? [];
  const prevMap = new Map<string, InventoryPackageEntry>(prevPackages.map((pkg) => [pkg.name, pkg]));
  const nextMap = new Map<string, InventoryPackageEntry>(nextPackages.map((pkg) => [pkg.name, pkg]));

  for (const [name, nextPkg] of nextMap.entries()) {
    const prevPkg = prevMap.get(name);
    if (!prevPkg) {
      changes.push({ change_type: 'added', item_type: 'package', item_name: name, new_value: nextPkg });
      continue;
    }
    if (prevPkg.version !== nextPkg.version || prevPkg.source !== nextPkg.source) {
      changes.push({ change_type: 'updated', item_type: 'package', item_name: name, old_value: prevPkg, new_value: nextPkg });
    }
  }

  for (const [name, prevPkg] of prevMap.entries()) {
    if (!nextMap.has(name)) {
      changes.push({ change_type: 'removed', item_type: 'package', item_name: name, old_value: prevPkg });
    }
  }

  return changes;
}

function diffServices(prev: InventorySnapshotData | null, next: InventorySnapshotData): InventoryChangeInput[] {
  const changes: InventoryChangeInput[] = [];
  const prevServices: InventoryServiceEntry[] = prev?.services ?? [];
  const nextServices: InventoryServiceEntry[] = next.services ?? [];
  const prevMap = new Map<string, InventoryServiceEntry>(prevServices.map((svc) => [svc.name, svc]));
  const nextMap = new Map<string, InventoryServiceEntry>(nextServices.map((svc) => [svc.name, svc]));

  for (const [name, nextSvc] of nextMap.entries()) {
    const prevSvc = prevMap.get(name);
    if (!prevSvc) {
      changes.push({ change_type: 'added', item_type: 'service', item_name: name, new_value: nextSvc });
      continue;
    }
    if (prevSvc.state !== nextSvc.state || prevSvc.enabled !== nextSvc.enabled) {
      changes.push({ change_type: 'changed', item_type: 'service', item_name: name, old_value: prevSvc, new_value: nextSvc });
    }
  }

  for (const [name, prevSvc] of prevMap.entries()) {
    if (!nextMap.has(name)) {
      changes.push({ change_type: 'removed', item_type: 'service', item_name: name, old_value: prevSvc });
    }
  }

  return changes;
}

function diffPorts(prev: InventorySnapshotData | null, next: InventorySnapshotData): InventoryChangeInput[] {
  const changes: InventoryChangeInput[] = [];
  const toKey = (p: InventoryPortEntry) => `${p.protocol}:${p.port}`;
  const prevPorts: InventoryPortEntry[] = prev?.ports ?? [];
  const nextPorts: InventoryPortEntry[] = next.ports ?? [];
  const prevMap = new Map<string, InventoryPortEntry>(prevPorts.map((p) => [toKey(p), p]));
  const nextMap = new Map<string, InventoryPortEntry>(nextPorts.map((p) => [toKey(p), p]));

  for (const [key, nextPort] of nextMap.entries()) {
    const prevPort = prevMap.get(key);
    if (!prevPort) {
      changes.push({ change_type: 'opened', item_type: 'port', item_name: key, new_value: nextPort });
    }
  }

  for (const [key, prevPort] of prevMap.entries()) {
    if (!nextMap.has(key)) {
      changes.push({ change_type: 'closed', item_type: 'port', item_name: key, old_value: prevPort });
    }
  }

  return changes;
}

function computeChanges(prev: InventorySnapshotData | null, next: InventorySnapshotData): InventoryChangeInput[] {
  return [
    ...diffPackages(prev, next),
    ...diffServices(prev, next),
    ...diffPorts(prev, next),
  ];
}

function buildSummary(snapshot: InventorySnapshotData): Record<string, number> {
  return {
    packages: snapshot.packages.length,
    services: snapshot.services.length,
    ports: snapshot.ports.length,
    users: snapshot.users.length,
    certificates: snapshot.certificates.length,
  };
}

async function resolveInventoryIntervalHours(pool: pg.Pool, tenantId: string): Promise<number> {
  const { rows } = await pool.query<{ hours: string | null }>(
    `SELECT settings->>'inventory_interval_hours' AS hours FROM tenants WHERE id = $1`,
    [tenantId],
  );
  const raw = rows[0]?.hours ?? '';
  const parsed = parseInt(raw, 10);
  if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 720) {
    return parsed;
  }
  return DEFAULT_INTERVAL_HOURS;
}

async function findExistingInventoryTask(pool: pg.Pool, tenantId: string, agentId: string) {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM scheduled_tasks
       WHERE tenant_id = $1 AND agent_id = $2 AND name = $3 AND deleted_at IS NULL
       LIMIT 1`,
      [tenantId, agentId, INVENTORY_TASK_NAME],
    );
    return rows[0] ?? null;
  });
}

export async function ensureInventoryScheduledTask(
  deps: InventoryServiceDeps,
  input: { tenantId: string; agentId: string },
): Promise<{ taskId?: string; created: boolean }>
{
  const existing = await findExistingInventoryTask(deps.pool, input.tenantId, input.agentId);
  if (existing) {
    return { taskId: existing.id, created: false };
  }

  const intervalHours = await resolveInventoryIntervalHours(deps.pool, input.tenantId);
  const scheduleValue = `${intervalHours} hours`;

  const task = await withTenantContext(deps.pool, input.tenantId, async (client) => {
    const agentResult = await client.query('SELECT id FROM agents WHERE id = $1', [input.agentId]);
    if (agentResult.rows.length === 0) {
      return null;
    }

    const activeCount = await countActiveTasksByAgent(client, input.agentId);
    if (activeCount >= 50) {
      deps.logger.warn({ agent_id: input.agentId }, 'Inventory task skipped: max tasks reached');
      return null;
    }

    return createScheduledTask(client, {
      agent_id: input.agentId,
      tenant_id: input.tenantId,
      name: INVENTORY_TASK_NAME,
      prompt: INVENTORY_PROMPT,
      schedule_type: 'every',
      schedule_value: scheduleValue,
      timeout_seconds: 600,
      mode: 'analysis',
      model: 'standard',
    });
  });

  if (!task) {
    deps.logger.error({ agent_id: input.agentId }, 'Failed to create inventory task');
    return { created: false };
  }

  if (deps.publishToServiceBus) {
    try {
      await deps.publishToServiceBus('agent-commands', {
        type: 'TASK_SYNC',
        action: 'create',
        agent_id: input.agentId,
        tenant_id: input.tenantId,
        task,
      });
    } catch (error) {
      deps.logger.error({ taskId: task.id, error: (error as Error).message }, 'Failed to publish inventory task');
    }
  }

  return { taskId: task.id, created: true };
}


export async function ingestInventorySnapshot(
  deps: InventoryServiceDeps,
  payload: InventorySnapshotPayload,
): Promise<InventoryIngestionResult> {
  // Normalize only for hashing and change comparison; store original order
  const normalized = normalizeSnapshot(payload.snapshot);
  const snapshotHash = payload.snapshot_hash ?? computeSnapshotHash(normalized);

  const latest = await findLatestInventorySnapshot(deps.pool, payload.tenant_id, payload.agent_id);
  if (latest && latest.snapshot_hash === snapshotHash) {
    deps.logger.info({ agent_id: payload.agent_id }, 'Inventory snapshot unchanged, skipping storage');
    return { stored: false, snapshot_id: latest.id, snapshot_hash: snapshotHash, changes: [] };
  }

  const changes = computeChanges(latest ? normalizeSnapshot(latest.snapshot) : null, normalized);

  const snapshotRow = await createInventorySnapshot(deps.pool, payload.tenant_id, {
    agent_id: payload.agent_id,
    collected_at: payload.collected_at,
    snapshot: payload.snapshot,  // store original unsorted snapshot
    snapshot_hash: snapshotHash,
  });

  await insertInventoryChanges(deps.pool, payload.tenant_id, {
    snapshot_id: snapshotRow.id,
    agent_id: payload.agent_id,
    changes,
  });

  await evaluateInventoryAlerts(deps, payload, snapshotRow, changes);

  return { stored: true, snapshot_id: snapshotRow.id, snapshot_hash: snapshotHash, changes };
}

async function evaluateInventoryAlerts(
  deps: InventoryServiceDeps,
  payload: InventorySnapshotPayload,
  snapshotRow: InventorySnapshotRow,
  changes: InventoryChangeInput[],
): Promise<void> {
  const rules = await listAlertRules(deps.pool, payload.tenant_id, { enabled: true });
  const inventoryRules = rules.filter((rule) => rule.metric_name.startsWith('inventory.'));

  if (inventoryRules.length === 0) return;

  for (const rule of inventoryRules) {
    const cond = rule.condition as unknown as Record<string, unknown>;
    const inventoryType = String(cond.inventory_type ?? '');

    if (inventoryType === 'package_detected') {
      const packageName = String(cond.package_name ?? '').toLowerCase();
      if (!packageName) continue;
      const match = changes.find(
        (change) =>
          change.item_type === 'package' &&
          change.change_type === 'added' &&
          change.item_name.toLowerCase() === packageName,
      );
      if (match) {
        const existing = await findActiveAlertByRuleAndAgent(deps.pool, payload.tenant_id, rule.id, payload.agent_id);
        if (!existing) {
          await insertAlert(deps.pool, payload.tenant_id, {
            tenant_id: payload.tenant_id,
            agent_id: payload.agent_id,
            rule_id: rule.id,
            severity: rule.severity,
            metric_name: rule.metric_name,
            message: `Software detectado: ${match.item_name}`,
          });
        }
      }
      continue;
    }

    if (inventoryType === 'port_opened') {
      const port = Number(cond.port ?? 0);
      const protocol = String(cond.protocol ?? '').toLowerCase();
      const match = changes.find((change) => {
        if (change.item_type !== 'port' || change.change_type !== 'opened') return false;
        const [changeProto, changePort] = change.item_name.split(':');
        if (Number(changePort) !== port) return false;
        if (protocol && changeProto.toLowerCase() !== protocol) return false;
        return true;
      });
      if (match) {
        const existing = await findActiveAlertByRuleAndAgent(deps.pool, payload.tenant_id, rule.id, payload.agent_id);
        if (!existing) {
          await insertAlert(deps.pool, payload.tenant_id, {
            tenant_id: payload.tenant_id,
            agent_id: payload.agent_id,
            rule_id: rule.id,
            severity: rule.severity,
            metric_name: rule.metric_name,
            message: `Nuevo puerto abierto: ${match.item_name}`,
          });
        }
      }
      continue;
    }

    if (inventoryType === 'certificate_expiring') {
      const days = Number(cond.days ?? 0);
      if (!days) continue;
      const now = Date.now();
      const thresholdMs = days * 24 * 60 * 60 * 1000;
      const expiring = snapshotRow.snapshot.certificates.find(
        (cert: InventorySnapshotData['certificates'][number]) => {
        const expiresAt = new Date(cert.expires_at).getTime();
        return !Number.isNaN(expiresAt) && expiresAt - now <= thresholdMs;
      });
      if (expiring) {
        const existing = await findActiveAlertByRuleAndAgent(deps.pool, payload.tenant_id, rule.id, payload.agent_id);
        if (!existing) {
          await insertAlert(deps.pool, payload.tenant_id, {
            tenant_id: payload.tenant_id,
            agent_id: payload.agent_id,
            rule_id: rule.id,
            severity: rule.severity,
            metric_name: rule.metric_name,
            metric_value: Math.max(0, Math.round((new Date(expiring.expires_at).getTime() - now) / 86400000)),
            threshold_value: days,
            message: `Certificado expira pronto: ${expiring.subject}`,
          });
        }
      }
    }
  }
}

export async function getLatestSnapshotWithSummary(
  deps: InventoryServiceDeps,
  tenantId: string,
  agentId: string,
): Promise<{ snapshot: InventorySnapshotData; summary: Record<string, number>; collected_at: string } | null> {
  const row = await findLatestInventorySnapshot(deps.pool, tenantId, agentId);
  if (!row) return null;
  return {
    snapshot: row.snapshot,
    summary: buildSummary(row.snapshot),
    collected_at: row.collected_at,
  };
}

export async function listInventoryChangeHistory(
  deps: InventoryServiceDeps,
  tenantId: string,
  agentId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ rows: InventoryChangeRow[]; total: number }>
{
  return listInventoryChanges(deps.pool, tenantId, agentId, opts);
}

export interface InventorySearchResult {
  agent_id: string;
  snapshot_id: string;
  item_type: InventoryItemType;
  item_name: string;
  details: unknown;
}

export async function searchInventory(
  deps: InventoryServiceDeps,
  tenantId: string,
  term: string,
): Promise<InventorySearchResult[]> {
  const normalizedTerm = term.trim().toLowerCase();
  if (!normalizedTerm) return [];

  const latestSnapshots = await listLatestSnapshotsByTenant(deps.pool, tenantId);
  const results: InventorySearchResult[] = [];

  for (const snapshot of latestSnapshots) {
    const pkgMatches = snapshot.snapshot.packages.filter(
      (pkg: InventorySnapshotData['packages'][number]) => pkg.name.toLowerCase().includes(normalizedTerm),
    );
    for (const pkg of pkgMatches) {
      results.push({
        agent_id: snapshot.agent_id,
        snapshot_id: snapshot.id,
        item_type: 'package',
        item_name: pkg.name,
        details: pkg,
      });
    }

    const svcMatches = snapshot.snapshot.services.filter(
      (svc: InventorySnapshotData['services'][number]) => svc.name.toLowerCase().includes(normalizedTerm),
    );
    for (const svc of svcMatches) {
      results.push({
        agent_id: snapshot.agent_id,
        snapshot_id: snapshot.id,
        item_type: 'service',
        item_name: svc.name,
        details: svc,
      });
    }
  }

  return results;
}
