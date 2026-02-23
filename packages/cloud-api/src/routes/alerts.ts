import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { Alert, AlertStatus, AlertSeverity } from '@it-agents/shared';

export interface AlertsRouterDeps {
  listAlerts: (tenantId: string, opts: { status?: AlertStatus; severity?: AlertSeverity; agent_id?: string; group?: string }) => Promise<Alert[]>;
  findAlert: (tenantId: string, id: string) => Promise<Alert | null>;
  acknowledgeAlert: (tenantId: string, id: string) => Promise<Alert | null>;
}

export function createAlertsRouter(deps: AlertsRouterDeps): RouterType {
  const router: RouterType = Router();

  // GET /alerts
  router.get('/alerts', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const alerts = await deps.listAlerts(tenantId, {
        status: req.query.status as AlertStatus | undefined,
        severity: req.query.severity as AlertSeverity | undefined,
        agent_id: req.query.agent_id as string | undefined,
        group: req.query.group as string | undefined,
      });
      res.json({ data: alerts });
    } catch (error) {
      console.error('[alerts] Error listing alerts:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list alerts' } });
    }
  });

  // POST /alerts/:id/acknowledge
  router.post('/alerts/:id/acknowledge', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const alert = await deps.findAlert(tenantId, req.params.id as string);
      if (!alert) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Alert not found' } });
        return;
      }

      const updated = await deps.acknowledgeAlert(tenantId, req.params.id as string);
      res.json({ data: updated });
    } catch (error) {
      console.error('[alerts] Error acknowledging alert:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to acknowledge alert' } });
    }
  });

  return router;
}
