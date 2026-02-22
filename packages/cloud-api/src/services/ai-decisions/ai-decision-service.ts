import type pg from 'pg';
import type { AIDecisionStats, AIDecisionStatsRow, AIDecisionType } from '@it-agents/shared';
import {
  insertAIDecisionLog,
  updateLatestAIDecisionResponse,
  type CreateAIDecisionLogInput,
} from '../../repositories/ai-decision-repository.js';

const DEFAULT_RETENTION_DAYS = 730;

function normalizeRetentionDays(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_RETENTION_DAYS;
  if (parsed < DEFAULT_RETENTION_DAYS) return DEFAULT_RETENTION_DAYS;
  return Math.floor(parsed);
}

export async function getAIDecisionRetentionDays(pool: pg.Pool, tenantId: string): Promise<number> {
  const { rows } = await pool.query<{ settings: Record<string, unknown> | null }>(
    'SELECT settings FROM tenants WHERE id = $1',
    [tenantId],
  );
  const settings = rows[0]?.settings ?? null;
  const value = settings && typeof settings === 'object'
    ? (settings as Record<string, unknown>)['ai_decision_retention_days']
    : undefined;
  return normalizeRetentionDays(value);
}

export function normalizeAIDecisionRetentionDaysForSettings(value: unknown): number {
  return normalizeRetentionDays(value);
}

export interface AIDecisionRecordInput extends CreateAIDecisionLogInput {
  tenant_id: string;
}

export interface AIDecisionLogger {
  recordDecision: (input: AIDecisionRecordInput) => Promise<void>;
  recordDecisionResponse: (input: {
    tenant_id: string;
    decision_type: AIDecisionType;
    contextMatch: Record<string, string>;
    response_received: string;
    decision_made?: string | null;
    action_result?: string | null;
  }) => Promise<void>;
}

export function createAIDecisionLogger(deps: { pool: pg.Pool; logger: { warn: (...args: unknown[]) => void } }): AIDecisionLogger {
  return {
    recordDecision: async (input) => {
      try {
        await insertAIDecisionLog(deps.pool, input.tenant_id, input);
      } catch (err) {
        deps.logger.warn('Failed to record AI decision', err);
      }
    },
    recordDecisionResponse: async (input) => {
      try {
        await updateLatestAIDecisionResponse(
          deps.pool,
          input.tenant_id,
          input.decision_type,
          input.contextMatch,
          input.response_received,
          input.decision_made,
          input.action_result,
        );
      } catch (err) {
        deps.logger.warn('Failed to record AI decision response', err);
      }
    },
  };
}

export interface RawAIDecisionStatsRow {
  decision_type: AIDecisionType;
  total: number;
  correct: number;
  incorrect: number;
}

export function buildAIDecisionStats(rows: RawAIDecisionStatsRow[]): AIDecisionStats {
  const by_type = rows.map((row) => {
    const total = row.total ?? 0;
    const correct = row.correct ?? 0;
    const incorrect = row.incorrect ?? 0;
    const correct_pct = total > 0 ? Math.round((correct / total) * 100) : 0;
    const incorrect_pct = total > 0 ? Math.round((incorrect / total) * 100) : 0;
    return {
      decision_type: row.decision_type,
      total,
      correct,
      incorrect,
      correct_pct,
      incorrect_pct,
    } satisfies AIDecisionStatsRow;
  });

  return { by_type };
}
