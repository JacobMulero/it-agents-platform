import type pg from 'pg';
import type { AIDecisionFilters, AIDecisionLogEntry, AIDecisionType } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface CreateAIDecisionLogInput {
  agent_id?: string | null;
  timestamp?: string;
  decision_type: AIDecisionType;
  prompt_sent: string;
  response_received?: string | null;
  context?: Record<string, unknown>;
  decision_made?: string | null;
  action_result?: string | null;
  model_used?: string | null;
  confidence_level?: number | null;
  tokens_used?: number | null;
  duration_ms?: number | null;
}

export async function insertAIDecisionLog(
  pool: pg.Pool,
  tenantId: string,
  input: CreateAIDecisionLogInput,
): Promise<AIDecisionLogEntry> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AIDecisionLogEntry>(
      `INSERT INTO ai_decision_log
         (tenant_id, agent_id, timestamp, decision_type, prompt_sent, response_received, context,
          decision_made, action_result, model_used, confidence_level, tokens_used, duration_ms)
       VALUES ($1, $2, COALESCE($3, NOW()), $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        tenantId,
        input.agent_id ?? null,
        input.timestamp ? new Date(input.timestamp) : null,
        input.decision_type,
        input.prompt_sent,
        input.response_received ?? null,
        JSON.stringify(input.context ?? {}),
        input.decision_made ?? null,
        input.action_result ?? null,
        input.model_used ?? null,
        input.confidence_level ?? null,
        input.tokens_used ?? null,
        input.duration_ms ?? null,
      ],
    );
    return rows[0];
  });
}

const CONTEXT_KEY_REGEX = /^[a-zA-Z0-9_]+$/;

function buildContextMatch(contextMatch: Record<string, string>, startIndex: number): { clause: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  let idx = startIndex;

  for (const [key, value] of Object.entries(contextMatch)) {
    if (!CONTEXT_KEY_REGEX.test(key)) {
      throw new Error(`Invalid context key: ${key}`);
    }
    clauses.push(`context->>'${key}' = $${idx++}`);
    params.push(value);
  }

  return { clause: clauses.join(' AND '), params };
}

export async function updateLatestAIDecisionResponse(
  pool: pg.Pool,
  tenantId: string,
  decisionType: AIDecisionType,
  contextMatch: Record<string, string>,
  responseReceived: string,
  decisionMade?: string | null,
  actionResult?: string | null,
): Promise<AIDecisionLogEntry | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { clause, params } = buildContextMatch(contextMatch, 3);
    const values: unknown[] = [tenantId, decisionType, ...params, responseReceived, decisionMade ?? null, actionResult ?? null];
    const contextClause = clause ? `AND ${clause}` : '';

    const { rows } = await client.query<AIDecisionLogEntry>(
      `UPDATE ai_decision_log
       SET response_received = $${values.length - 2},
           decision_made = COALESCE($${values.length - 1}, decision_made),
           action_result = COALESCE($${values.length}, action_result)
       WHERE id = (
         SELECT id FROM ai_decision_log
         WHERE tenant_id = $1
           AND decision_type = $2
           ${contextClause}
           AND response_received IS NULL
         ORDER BY timestamp DESC
         LIMIT 1
       )
       RETURNING *`,
      values,
    );

    return rows[0] ?? null;
  });
}

export async function updateAIDecisionFeedback(
  pool: pg.Pool,
  tenantId: string,
  id: string,
  input: { correct: boolean; comment?: string },
): Promise<AIDecisionLogEntry | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AIDecisionLogEntry>(
      `UPDATE ai_decision_log
       SET feedback_correct = $1,
           feedback_comment = $2,
           feedback_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [input.correct, input.comment ?? null, id],
    );
    return rows[0] ?? null;
  });
}

function clampLimit(limit?: number): number {
  const defaultLimit = 50;
  if (!limit || Number.isNaN(limit)) return defaultLimit;
  return Math.min(Math.max(limit, 1), 200);
}

function clampOffset(offset?: number): number {
  if (!offset || Number.isNaN(offset)) return 0;
  return Math.max(offset, 0);
}

function buildFilters(tenantId: string, filters: AIDecisionFilters): { where: string; params: unknown[] } {
  const conditions: string[] = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];
  let idx = 2;

  if (filters.decision_type) {
    conditions.push(`decision_type = $${idx++}`);
    params.push(filters.decision_type);
  }
  if (filters.agent_id) {
    conditions.push(`agent_id = $${idx++}`);
    params.push(filters.agent_id);
  }
  if (filters.from) {
    conditions.push(`timestamp >= $${idx++}`);
    params.push(filters.from);
  }
  if (filters.to) {
    conditions.push(`timestamp <= $${idx++}`);
    params.push(filters.to);
  }

  return { where: conditions.join(' AND '), params };
}

export async function listAIDecisions(
  pool: pg.Pool,
  tenantId: string,
  filters: AIDecisionFilters,
): Promise<{ rows: AIDecisionLogEntry[]; total: number; limit: number; offset: number }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { where, params } = buildFilters(tenantId, filters);
    const limit = clampLimit(filters.limit);
    const offset = clampOffset(filters.offset);

    const countResult = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM ai_decision_log WHERE ${where}`,
      params,
    );

    const dataResult = await client.query<AIDecisionLogEntry>(
      `SELECT * FROM ai_decision_log
       WHERE ${where}
       ORDER BY timestamp DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );

    return { rows: dataResult.rows, total: countResult.rows[0]?.total ?? 0, limit, offset };
  });
}

export async function exportAIDecisions(
  pool: pg.Pool,
  tenantId: string,
  filters: AIDecisionFilters,
): Promise<AIDecisionLogEntry[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { where, params } = buildFilters(tenantId, filters);

    const { rows } = await client.query<AIDecisionLogEntry>(
      `SELECT * FROM ai_decision_log
       WHERE ${where}
       ORDER BY timestamp DESC`,
      params,
    );

    return rows;
  });
}

export interface AIDecisionStatsRow {
  decision_type: AIDecisionType;
  total: number;
  correct: number;
  incorrect: number;
}

export async function getAIDecisionStats(
  pool: pg.Pool,
  tenantId: string,
  filters: AIDecisionFilters = {},
): Promise<AIDecisionStatsRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { where, params } = buildFilters(tenantId, filters);

    const { rows } = await client.query<AIDecisionStatsRow>(
      `SELECT decision_type,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE feedback_correct IS TRUE)::int AS correct,
              COUNT(*) FILTER (WHERE feedback_correct IS FALSE)::int AS incorrect
       FROM ai_decision_log
       WHERE ${where}
       GROUP BY decision_type`,
      params,
    );

    return rows;
  });
}
