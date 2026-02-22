import { Router, type Request, type Response } from 'express';
import type { AIDecisionFilters, AIDecisionType } from '@it-agents/shared';
import { buildAIDecisionStats } from '../services/ai-decisions/ai-decision-service.js';
import type { RawAIDecisionStatsRow } from '../services/ai-decisions/ai-decision-service.js';
import type { AIDecisionLogEntry } from '@it-agents/shared';

const DECISION_TYPES: AIDecisionType[] = ['diagnostic', 'alert_analysis', 'self_healing', 'metric_collection'];

function isValidDecisionType(value: string): value is AIDecisionType {
  return DECISION_TYPES.includes(value as AIDecisionType);
}

function parseNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return undefined;
  return parsed;
}

function buildFilters(req: Request): AIDecisionFilters {
  return {
    decision_type: req.query.decision_type as AIDecisionType | undefined,
    agent_id: req.query.agent_id as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    limit: parseNumber(req.query.limit as string | undefined),
    offset: parseNumber(req.query.offset as string | undefined),
  };
}

export interface AIDecisionsRouterDeps {
  listAIDecisions: (tenantId: string, filters: AIDecisionFilters) => Promise<{ rows: AIDecisionLogEntry[]; total: number; limit: number; offset: number }>;
  exportAIDecisions: (tenantId: string, filters: AIDecisionFilters) => Promise<AIDecisionLogEntry[]>;
  updateFeedback: (tenantId: string, id: string, input: { correct: boolean; comment?: string }) => Promise<AIDecisionLogEntry | null>;
  getStats: (tenantId: string, filters: AIDecisionFilters) => Promise<RawAIDecisionStatsRow[]>;
}

export function createAIDecisionsRouter(deps: AIDecisionsRouterDeps): Router {
  const router = Router();

  // GET /ai-decisions
  router.get('/ai-decisions', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const filters = buildFilters(req);

    if (filters.decision_type && !isValidDecisionType(filters.decision_type)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'decision_type must be diagnostic, alert_analysis, self_healing or metric_collection' } });
      return;
    }

    try {
      const result = await deps.listAIDecisions(tenantId, filters);
      res.json({ data: result.rows, meta: { total: result.total, limit: result.limit, offset: result.offset } });
    } catch (error) {
      console.error('[ai-decisions] Error listing AI decisions:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list AI decisions' } });
    }
  });

  // GET /ai-decisions/export?format=json
  router.get('/ai-decisions/export', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const format = (req.query.format as string | undefined) ?? 'json';
    if (format !== 'json') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'format must be json' } });
      return;
    }

    const filters = buildFilters(req);

    try {
      const rows = await deps.exportAIDecisions(tenantId, filters);
      res.json(rows);
    } catch (error) {
      console.error('[ai-decisions] Error exporting AI decisions:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to export AI decisions' } });
    }
  });

  // GET /ai-decisions/stats
  router.get('/ai-decisions/stats', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const filters = buildFilters(req);

    if (filters.decision_type && !isValidDecisionType(filters.decision_type)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'decision_type must be diagnostic, alert_analysis, self_healing or metric_collection' } });
      return;
    }

    try {
      const rows = await deps.getStats(tenantId, filters);
      res.json({ data: buildAIDecisionStats(rows) });
    } catch (error) {
      console.error('[ai-decisions] Error building stats:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to build AI decision stats' } });
    }
  });

  // POST /ai-decisions/:id/feedback
  router.post('/ai-decisions/:id/feedback', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const { correct, comment } = req.body ?? {};

    if (typeof correct !== 'boolean') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'correct must be boolean' } });
      return;
    }

    if (comment !== undefined && typeof comment !== 'string') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'comment must be string' } });
      return;
    }

    try {
      const decisionId = String(req.params.id);
      const updated = await deps.updateFeedback(tenantId, decisionId, { correct, comment });
      if (!updated) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'AI decision not found' } });
        return;
      }
      res.json({ data: updated });
    } catch (error) {
      console.error('[ai-decisions] Error updating feedback:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update feedback' } });
    }
  });

  return router;
}
