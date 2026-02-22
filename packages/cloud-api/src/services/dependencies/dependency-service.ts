import type pg from 'pg';
import type {
  DependencyDiscoveryMethod,
  ServiceDependencyChange,
  ServiceDependencyEdge,
  ServiceDependencyGraph,
  ServiceDependencyIngestionPayload,
  ServiceDependencyNode,
} from '@it-agents/shared';
import {
  upsertServiceDependency,
  listServiceDependenciesBySource,
  listServiceDependenciesByTarget,
  listActiveServiceDependencies,
  deactivateServiceDependencies,
  listAgentsForDependencies,
} from '../../repositories/dependency-repository.js';
import { createScheduledTask, countActiveTasksByAgent } from '../../repositories/scheduled-task-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';

export interface DependencyServiceDeps {
  pool: pg.Pool;
  logger: { info: (msg: string | object, ...args: unknown[]) => void; warn: (msg: string | object, ...args: unknown[]) => void; error: (msg: string | object, ...args: unknown[]) => void };
  publishToServiceBus?: (topicName: string, message: Record<string, unknown>) => Promise<void>;
}

export interface DependencyIngestionResult {
  changes: ServiceDependencyChange[];
}

const DEPENDENCY_TASK_NAME = 'Service dependency discovery';
const DEFAULT_INTERVAL_DAYS = 7;

const DEPENDENCY_PROMPT = `Descubre dependencias entre servicios y agents. Analiza conexiones TCP establecidas (ss -tnp) para conexiones TCP hacia otros hosts conocidos.
Revisa configuraciones que referencian otros hosts, incluyendo nginx upstream y connection strings de bases de datos (.env, pg_hba.conf, application configs).
Devuelve un JSON con dependencias en el formato:
{
  "dependencies": [{"target_agent_id": "", "service_name": "", "port": 0, "discovery_method": "auto"}]
}`;

function normalizePort(port: number | null | undefined): number {
  if (port == null || Number.isNaN(port)) return 0;
  if (port < 0 || port > 65535) return 0;
  return Math.trunc(port);
}

function buildKey(
  targetAgentId: string,
  serviceName: string,
  port: number,
  discoveryMethod: DependencyDiscoveryMethod,
): string {
  return `${targetAgentId}|${serviceName}|${port}|${discoveryMethod}`;
}

async function findExistingDependencyTask(pool: pg.Pool, tenantId: string, agentId: string) {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM scheduled_tasks
       WHERE tenant_id = $1 AND agent_id = $2 AND name = $3 AND deleted_at IS NULL
       LIMIT 1`,
      [tenantId, agentId, DEPENDENCY_TASK_NAME],
    );
    return rows[0] ?? null;
  });
}

export async function ensureDependencyScheduledTask(
  deps: DependencyServiceDeps,
  input: { tenantId: string; agentId: string },
): Promise<{ taskId?: string; created: boolean }> {
  const existing = await findExistingDependencyTask(deps.pool, input.tenantId, input.agentId);
  if (existing) {
    return { taskId: existing.id, created: false };
  }

  const scheduleValue = `${DEFAULT_INTERVAL_DAYS} days`;

  const task = await withTenantContext(deps.pool, input.tenantId, async (client) => {
    const agentResult = await client.query('SELECT id FROM agents WHERE id = $1', [input.agentId]);
    if (agentResult.rows.length === 0) {
      return null;
    }

    const activeCount = await countActiveTasksByAgent(client, input.agentId);
    if (activeCount >= 50) {
      deps.logger.warn({ agent_id: input.agentId }, 'Dependency task skipped: max tasks reached');
      return null;
    }

    return createScheduledTask(client, {
      agent_id: input.agentId,
      tenant_id: input.tenantId,
      name: DEPENDENCY_TASK_NAME,
      prompt: DEPENDENCY_PROMPT,
      schedule_type: 'every',
      schedule_value: scheduleValue,
      timeout_seconds: 600,
      mode: 'analysis',
      model: 'standard',
    });
  });

  if (!task) {
    deps.logger.error({ agent_id: input.agentId }, 'Failed to create dependency discovery task');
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
      deps.logger.error({ taskId: task.id, error: (error as Error).message }, 'Failed to publish dependency task');
    }
  }

  return { taskId: task.id, created: true };
}

export async function ingestServiceDependencies(
  deps: DependencyServiceDeps,
  payload: ServiceDependencyIngestionPayload,
): Promise<DependencyIngestionResult> {
  const normalized = payload.dependencies
    .map((dep) => ({
      target_agent_id: dep.target_agent_id,
      service_name: dep.service_name?.trim(),
      port: normalizePort(dep.port),
      discovery_method: (dep.discovery_method ?? 'auto') as DependencyDiscoveryMethod,
    }))
    .filter((dep) => dep.target_agent_id && dep.service_name);

  const uniqueMap = new Map<string, typeof normalized[number]>();
  for (const dep of normalized) {
    const key = buildKey(dep.target_agent_id, dep.service_name, dep.port, dep.discovery_method);
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, dep);
    }
  }

  const uniqueDeps = Array.from(uniqueMap.values());
  const existing = await listServiceDependenciesBySource(deps.pool, payload.tenant_id, payload.source_agent_id);
  const existingMap = new Map<string, ServiceDependencyEdge>();

  for (const edge of existing) {
    const key = buildKey(edge.target_agent_id, edge.service_name, edge.port, edge.discovery_method);
    existingMap.set(key, edge);
  }

  const incomingKeys = new Set<string>();
  const changes: ServiceDependencyChange[] = [];

  for (const dep of uniqueDeps) {
    const key = buildKey(dep.target_agent_id, dep.service_name, dep.port, dep.discovery_method);
    incomingKeys.add(key);
    const existingEdge = existingMap.get(key);

    await upsertServiceDependency(deps.pool, payload.tenant_id, {
      tenant_id: payload.tenant_id,
      source_agent_id: payload.source_agent_id,
      target_agent_id: dep.target_agent_id,
      service_name: dep.service_name,
      port: dep.port,
      discovery_method: dep.discovery_method,
      last_seen: payload.collected_at,
    });

    if (!existingEdge) {
      changes.push({
        change_type: 'added',
        source_agent_id: payload.source_agent_id,
        target_agent_id: dep.target_agent_id,
        service_name: dep.service_name,
        port: dep.port,
        discovery_method: dep.discovery_method,
      });
    } else if (!existingEdge.active) {
      changes.push({
        change_type: 'restored',
        source_agent_id: payload.source_agent_id,
        target_agent_id: dep.target_agent_id,
        service_name: dep.service_name,
        port: dep.port,
        discovery_method: dep.discovery_method,
      });
    }
  }

  const removed = existing
    .filter((edge) => edge.active)
    .filter((edge) => !incomingKeys.has(buildKey(edge.target_agent_id, edge.service_name, edge.port, edge.discovery_method)));

  if (removed.length > 0) {
    await deactivateServiceDependencies(
      deps.pool,
      payload.tenant_id,
      removed.map((edge) => edge.id),
      payload.collected_at,
    );

    for (const edge of removed) {
      changes.push({
        change_type: 'removed',
        source_agent_id: edge.source_agent_id,
        target_agent_id: edge.target_agent_id,
        service_name: edge.service_name,
        port: edge.port,
        discovery_method: edge.discovery_method,
      });
    }
  }

  return { changes };
}

export async function getDependencyGraph(
  deps: DependencyServiceDeps,
  tenantId: string,
): Promise<ServiceDependencyGraph> {
  const edges = await listActiveServiceDependencies(deps.pool, tenantId);
  const agentIds = new Set<string>();

  for (const edge of edges) {
    agentIds.add(edge.source_agent_id);
    agentIds.add(edge.target_agent_id);
  }

  const nodes = await listAgentsForDependencies(deps.pool, tenantId, Array.from(agentIds));

  return { nodes, edges };
}

export async function getAgentDependencies(
  deps: DependencyServiceDeps,
  tenantId: string,
  agentId: string,
): Promise<{ outgoing: ServiceDependencyEdge[]; incoming: ServiceDependencyEdge[] }> {
  const outgoing = await listServiceDependenciesBySource(deps.pool, tenantId, agentId, { activeOnly: true });
  const incoming = await listServiceDependenciesByTarget(deps.pool, tenantId, agentId, { activeOnly: true });

  return { outgoing, incoming };
}

export async function createManualDependency(
  deps: DependencyServiceDeps,
  tenantId: string,
  input: { source_agent_id: string; target_agent_id: string; service_name: string; port?: number | null },
): Promise<ServiceDependencyEdge> {
  const port = normalizePort(input.port ?? 0);

  return upsertServiceDependency(deps.pool, tenantId, {
    tenant_id: tenantId,
    source_agent_id: input.source_agent_id,
    target_agent_id: input.target_agent_id,
    service_name: input.service_name.trim(),
    port,
    discovery_method: 'manual',
    last_seen: new Date().toISOString(),
  });
}

export async function getImpactAnalysis(
  deps: DependencyServiceDeps,
  tenantId: string,
  agentId: string,
): Promise<{ impacted_agents: ServiceDependencyNode[]; edges: ServiceDependencyEdge[] }> {
  const edges = await listActiveServiceDependencies(deps.pool, tenantId);
  const adjacency = new Map<string, ServiceDependencyEdge[]>();

  for (const edge of edges) {
    if (!adjacency.has(edge.source_agent_id)) {
      adjacency.set(edge.source_agent_id, []);
    }
    adjacency.get(edge.source_agent_id)!.push(edge);
  }

  const visited = new Set<string>();
  const impacted: string[] = [];
  const traversedEdges: ServiceDependencyEdge[] = [];
  const queue: string[] = [agentId];

  while (queue.length > 0) {
    const current = queue.shift() as string;
    const outgoing = adjacency.get(current) ?? [];

    for (const edge of outgoing) {
      if (!visited.has(edge.target_agent_id)) {
        visited.add(edge.target_agent_id);
        impacted.push(edge.target_agent_id);
        traversedEdges.push(edge);
        queue.push(edge.target_agent_id);
      }
    }
  }

  const nodes = await listAgentsForDependencies(deps.pool, tenantId, impacted);

  return { impacted_agents: nodes, edges: traversedEdges };
}
