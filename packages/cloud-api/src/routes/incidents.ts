import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { IncidentStatus, AlertSeverity } from '@it-agents/shared';

export interface IncidentsRouterDeps {
  listIncidents: (tenantId: string, opts: { status?: IncidentStatus; severity?: AlertSeverity; created_after?: string; created_before?: string }) => Promise<{ rows: unknown[]; total: number }>;
  getIncidentDetail: (tenantId: string, incidentId: string) => Promise<unknown | null>;
  acknowledgeIncident: (tenantId: string, incidentId: string) => Promise<unknown | null>;
}

export function createIncidentsRouter(deps: IncidentsRouterDeps): RouterType {
  const router: RouterType = Router();

  // GET /incidents
  router.get('/incidents', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const incidents = await deps.listIncidents(tenantId, {
        status: req.query.status as IncidentStatus | undefined,
        severity: req.query.severity as AlertSeverity | undefined,
        created_after: req.query.created_after as string | undefined,
        created_before: req.query.created_before as string | undefined,
      });
      res.json({ data: incidents.rows, meta: { total: incidents.total } });
    } catch (error) {
      console.error('[incidents] Error listing incidents:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list incidents' } });
    }
  });

  // GET /incidents/:id
  router.get('/incidents/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const incident = await deps.getIncidentDetail(tenantId, req.params.id as string);
      if (!incident) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Incident not found' } });
        return;
      }
      res.json({ data: incident });
    } catch (error) {
      console.error('[incidents] Error getting incident:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get incident' } });
    }
  });

  // POST /incidents/:id/acknowledge
  router.post('/incidents/:id/acknowledge', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const incident = await deps.acknowledgeIncident(tenantId, req.params.id as string);
      if (!incident) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Incident not found' } });
        return;
      }
      res.json({ data: incident });
    } catch (error) {
      console.error('[incidents] Error acknowledging incident:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to acknowledge incident' } });
    }
  });

  return router;
}
