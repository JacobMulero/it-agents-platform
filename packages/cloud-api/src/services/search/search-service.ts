import type pg from 'pg';
import type {
  GlobalSearchResults,
  SearchType,
  SearchResultGroup,
  SearchAgentResult,
  SearchAlertResult,
  SearchCommandResult,
  SearchRunbookResult,
  SearchDiagnosticResult,
} from '@it-agents/shared';
import { withTenantContext } from '../../db/tenant-context.js';

export interface SearchDateRange {
  from?: string;
  to?: string;
}

export interface SearchFilters {
  date_range?: SearchDateRange;
  status?: string;
  severity?: string;
  agent_id?: string;
  group_id?: string;
  group?: string;
}

export interface GlobalSearchOptions {
  query?: string | null;
  types?: SearchType[];
  filters?: SearchFilters;
  limit?: number;
}

const DEFAULT_TYPES: SearchType[] = ['agents', 'alerts', 'commands', 'runbooks', 'diagnostics'];
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function buildDateRange(conditions: string[], params: unknown[], column: string, range?: SearchDateRange): void {
  if (!range) return;
  if (range.from) {
    params.push(range.from);
    conditions.push(`${column} >= $${params.length}`);
  }
  if (range.to) {
    params.push(range.to);
    conditions.push(`${column} <= $${params.length}`);
  }
}

function buildGroupFilter(
  conditions: string[],
  params: unknown[],
  agentColumn: string,
  filters: SearchFilters,
): void {
  if (filters.group_id) {
    params.push(filters.group_id);
    conditions.push(
      `EXISTS (
        SELECT 1 FROM agent_groups ag
        WHERE ag.tenant_id = $1 AND ag.agent_id = ${agentColumn} AND ag.group_id = $${params.length}
      )`,
    );
    return;
  }

  if (filters.group) {
    params.push(filters.group);
    conditions.push(
      `EXISTS (
        SELECT 1 FROM agent_groups ag
        JOIN groups g ON g.id = ag.group_id
        WHERE ag.tenant_id = $1 AND ag.agent_id = ${agentColumn} AND g.name = $${params.length}
      )`,
    );
  }
}

function buildSearchCondition(conditions: string[], params: unknown[], query?: string | null): number | null {
  if (!query) return null;
  params.push(query);
  const idx = params.length;
  conditions.push(`search_vector @@ websearch_to_tsquery('simple', $${idx})`);
  return idx;
}

async function searchAgents(
  client: pg.PoolClient,
  tenantId: string,
  query: string | null,
  filters: SearchFilters,
  limit: number,
): Promise<SearchResultGroup<SearchAgentResult>> {
  const conditions = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];

  if (filters.status) {
    params.push(filters.status);
    conditions.push(`status = $${params.length}`);
  }

  buildGroupFilter(conditions, params, 'agents.id', filters);
  buildDateRange(conditions, params, 'created_at', filters.date_range);

  const queryIdx = buildSearchCondition(conditions, params, query);
  const where = conditions.join(' AND ');

  const countRes = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM agents WHERE ${where}`,
    params,
  );

  const highlight = queryIdx
    ? `ts_headline('simple', concat_ws(' ', name, hostname, ip_address::text), websearch_to_tsquery('simple', $${queryIdx}), 'StartSel=<mark>, StopSel=</mark>') AS highlight`
    : 'NULL AS highlight';

  const orderBy = queryIdx
    ? `ts_rank(search_vector, websearch_to_tsquery('simple', $${queryIdx})) DESC, created_at DESC`
    : 'created_at DESC';

  const dataParams = [...params, limit];
  const limitIdx = dataParams.length;

  const { rows } = await client.query<SearchAgentResult>(
    `SELECT id, name, hostname, ip_address::text AS ip_address, status, created_at, ${highlight}
     FROM agents
     WHERE ${where}
     ORDER BY ${orderBy}
     LIMIT $${limitIdx}`,
    dataParams,
  );

  return { total: countRes.rows[0]?.total ?? 0, items: rows };
}

async function searchAlerts(
  client: pg.PoolClient,
  tenantId: string,
  query: string | null,
  filters: SearchFilters,
  limit: number,
): Promise<SearchResultGroup<SearchAlertResult>> {
  const conditions = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];

  if (filters.status) {
    params.push(filters.status);
    conditions.push(`status = $${params.length}`);
  }
  if (filters.severity) {
    params.push(filters.severity);
    conditions.push(`severity = $${params.length}`);
  }
  if (filters.agent_id) {
    params.push(filters.agent_id);
    conditions.push(`agent_id = $${params.length}`);
  }

  buildGroupFilter(conditions, params, 'alerts.agent_id', filters);
  buildDateRange(conditions, params, 'fired_at', filters.date_range);

  const queryIdx = buildSearchCondition(conditions, params, query);
  const where = conditions.join(' AND ');

  const countRes = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM alerts WHERE ${where}`,
    params,
  );

  const highlight = queryIdx
    ? `ts_headline('simple', concat_ws(' ', message, metric_name), websearch_to_tsquery('simple', $${queryIdx}), 'StartSel=<mark>, StopSel=</mark>') AS highlight`
    : 'NULL AS highlight';

  const orderBy = queryIdx
    ? `ts_rank(search_vector, websearch_to_tsquery('simple', $${queryIdx})) DESC, fired_at DESC`
    : 'fired_at DESC';

  const dataParams = [...params, limit];
  const limitIdx = dataParams.length;

  const { rows } = await client.query<SearchAlertResult>(
    `SELECT id, agent_id, status, severity, metric_name, message, fired_at, ${highlight}
     FROM alerts
     WHERE ${where}
     ORDER BY ${orderBy}
     LIMIT $${limitIdx}`,
    dataParams,
  );

  return { total: countRes.rows[0]?.total ?? 0, items: rows };
}

async function searchCommands(
  client: pg.PoolClient,
  tenantId: string,
  query: string | null,
  filters: SearchFilters,
  limit: number,
): Promise<SearchResultGroup<SearchCommandResult>> {
  const conditions = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];

  if (filters.status) {
    params.push(filters.status);
    conditions.push(`status = $${params.length}`);
  }
  if (filters.agent_id) {
    params.push(filters.agent_id);
    conditions.push(`agent_id = $${params.length}`);
  }

  buildGroupFilter(conditions, params, 'commands.agent_id', filters);
  buildDateRange(conditions, params, 'created_at', filters.date_range);

  const queryIdx = buildSearchCondition(conditions, params, query);
  const where = conditions.join(' AND ');

  const countRes = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM commands WHERE ${where}`,
    params,
  );

  const highlight = queryIdx
    ? `ts_headline('simple', concat_ws(' ', command, output), websearch_to_tsquery('simple', $${queryIdx}), 'StartSel=<mark>, StopSel=</mark>') AS highlight`
    : 'NULL AS highlight';

  const orderBy = queryIdx
    ? `ts_rank(search_vector, websearch_to_tsquery('simple', $${queryIdx})) DESC, created_at DESC`
    : 'created_at DESC';

  const dataParams = [...params, limit];
  const limitIdx = dataParams.length;

  const { rows } = await client.query<SearchCommandResult>(
    `SELECT id, agent_id, status, command, output, created_at, ${highlight}
     FROM commands
     WHERE ${where}
     ORDER BY ${orderBy}
     LIMIT $${limitIdx}`,
    dataParams,
  );

  return { total: countRes.rows[0]?.total ?? 0, items: rows };
}

async function searchRunbooks(
  client: pg.PoolClient,
  tenantId: string,
  query: string | null,
  filters: SearchFilters,
  limit: number,
): Promise<SearchResultGroup<SearchRunbookResult>> {
  const conditions = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];

  buildDateRange(conditions, params, 'updated_at', filters.date_range);

  const queryIdx = buildSearchCondition(conditions, params, query);
  const where = conditions.join(' AND ');

  const countRes = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM runbooks WHERE ${where}`,
    params,
  );

  const highlight = queryIdx
    ? `ts_headline('simple', concat_ws(' ', name, description), websearch_to_tsquery('simple', $${queryIdx}), 'StartSel=<mark>, StopSel=</mark>') AS highlight`
    : 'NULL AS highlight';

  const orderBy = queryIdx
    ? `ts_rank(search_vector, websearch_to_tsquery('simple', $${queryIdx})) DESC, updated_at DESC`
    : 'updated_at DESC';

  const dataParams = [...params, limit];
  const limitIdx = dataParams.length;

  const { rows } = await client.query<SearchRunbookResult>(
    `SELECT id, name, description, enabled, updated_at, ${highlight}
     FROM runbooks
     WHERE ${where}
     ORDER BY ${orderBy}
     LIMIT $${limitIdx}`,
    dataParams,
  );

  return { total: countRes.rows[0]?.total ?? 0, items: rows };
}

async function searchDiagnostics(
  client: pg.PoolClient,
  tenantId: string,
  query: string | null,
  filters: SearchFilters,
  limit: number,
): Promise<SearchResultGroup<SearchDiagnosticResult>> {
  const conditions = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];

  if (filters.status) {
    params.push(filters.status);
    conditions.push(`status = $${params.length}`);
  }
  if (filters.agent_id) {
    params.push(filters.agent_id);
    conditions.push(`agent_id = $${params.length}`);
  }

  buildGroupFilter(conditions, params, 'diagnostics.agent_id', filters);
  buildDateRange(conditions, params, 'created_at', filters.date_range);

  const queryIdx = buildSearchCondition(conditions, params, query);
  const where = conditions.join(' AND ');

  const countRes = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM diagnostics WHERE ${where}`,
    params,
  );

  const highlight = queryIdx
    ? `ts_headline('simple', COALESCE(ai_response->>'summary', ''), websearch_to_tsquery('simple', $${queryIdx}), 'StartSel=<mark>, StopSel=</mark>') AS highlight`
    : 'NULL AS highlight';

  const orderBy = queryIdx
    ? `ts_rank(search_vector, websearch_to_tsquery('simple', $${queryIdx})) DESC, created_at DESC`
    : 'created_at DESC';

  const dataParams = [...params, limit];
  const limitIdx = dataParams.length;

  const { rows } = await client.query<SearchDiagnosticResult>(
    `SELECT id, agent_id, status, COALESCE(ai_response->>'summary', NULL) AS summary, created_at, ${highlight}
     FROM diagnostics
     WHERE ${where}
     ORDER BY ${orderBy}
     LIMIT $${limitIdx}`,
    dataParams,
  );

  return { total: countRes.rows[0]?.total ?? 0, items: rows };
}

export async function globalSearch(
  pool: pg.Pool,
  tenantId: string,
  options: GlobalSearchOptions,
): Promise<GlobalSearchResults> {
  const types = options.types?.length ? options.types : DEFAULT_TYPES;
  const query = options.query?.trim() ? options.query.trim() : null;
  const filters = options.filters ?? {};
  const limit = Math.max(1, Math.min(options.limit ?? DEFAULT_LIMIT, MAX_LIMIT));

  return withTenantContext(pool, tenantId, async (client) => {
    const result: GlobalSearchResults = {
      query,
      types,
    };

    if (types.includes('agents')) {
      result.agents = await searchAgents(client, tenantId, query, filters, limit);
    }

    if (types.includes('alerts')) {
      result.alerts = await searchAlerts(client, tenantId, query, filters, limit);
    }

    if (types.includes('commands')) {
      result.commands = await searchCommands(client, tenantId, query, filters, limit);
    }

    if (types.includes('runbooks')) {
      result.runbooks = await searchRunbooks(client, tenantId, query, filters, limit);
    }

    if (types.includes('diagnostics')) {
      result.diagnostics = await searchDiagnostics(client, tenantId, query, filters, limit);
    }

    return result;
  });
}
