import { Router } from 'express';
import type { AuditLogRow, AuditLogFilters } from '../services/approval-audit-service.js';

export interface AuditRouterDeps {
  findAuditLogs: (tenantId: string, filters: AuditLogFilters) => Promise<AuditLogRow[]>;
}

export function createAuditRouter(deps: AuditRouterDeps): Router {
  const router = Router();

  router.get('/audit/approvals', async (req, res) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(401).json({ error: 'Missing tenant' });
      return;
    }

    if (req.userRole !== 'admin') {
      res.status(403).json({ error: 'Admin role required' });
      return;
    }

    const filters: AuditLogFilters = {
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
      agentId: req.query.agent_id as string | undefined,
      actorId: req.query.actor_id as string | undefined,
      eventType: req.query.event_type as string | undefined,
      limit: Math.min(Number(req.query.limit) || 50, 100),
      offset: Number(req.query.offset) || 0,
    };

    try {
      const logs = await deps.findAuditLogs(tenantId, filters);
      res.json(logs);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  return router;
}
