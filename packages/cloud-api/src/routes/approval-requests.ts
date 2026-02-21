import { Router } from 'express';
import type { ApprovalRequestDto } from '../repositories/approval-request-repository.js';

type ProcessResult =
  | { ok: true; data: ApprovalRequestDto }
  | { ok: false; error: 'not_found' | 'request_expired' | 'already_decided' };

export interface ApprovalRequestsRouterDeps {
  findPendingByTenant: (tenantId: string, opts?: { limit?: number; offset?: number }) => Promise<ApprovalRequestDto[]>;
  findApprovalById: (tenantId: string, id: string) => Promise<ApprovalRequestDto | null>;
  processDecision: (req: {
    tenantId: string;
    requestId: string;
    decision: 'approved' | 'rejected';
    decidedBy: string;
    comment?: string;
  }) => Promise<ProcessResult>;
}

const ERROR_STATUS_MAP: Record<string, number> = {
  not_found: 404,
  request_expired: 409,
  already_decided: 409,
};

export function createApprovalRequestsRouter(deps: ApprovalRequestsRouterDeps): Router {
  const router = Router();

  router.get('/approval-requests', async (req, res) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(401).json({ error: 'Missing tenant' });
      return;
    }

    try {
      const limit = Math.min(Number(req.query.limit) || 100, 1000);
      const offset = Number(req.query.offset) || 0;
      const data = await deps.findPendingByTenant(tenantId, { limit, offset });
      res.json(data);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  router.get('/approval-requests/:id', async (req, res) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(401).json({ error: 'Missing tenant' });
      return;
    }

    try {
      const data = await deps.findApprovalById(tenantId, req.params.id);
      if (!data) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.json(data);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  router.put('/approval-requests/:id/decide', async (req, res) => {
    const tenantId = req.tenantId;
    const userId = req.userId;
    if (!tenantId || !userId) {
      res.status(401).json({ error: 'Missing tenant or user' });
      return;
    }

    const { decision, comment } = req.body as { decision?: string; comment?: string };
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ error: 'Invalid decision, must be approved or rejected' });
      return;
    }

    try {
      const result = await deps.processDecision({
        tenantId,
        requestId: req.params.id,
        decision,
        decidedBy: userId,
        comment,
      });

      if (!result.ok) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: result.error });
        return;
      }

      res.json(result.data);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  return router;
}
