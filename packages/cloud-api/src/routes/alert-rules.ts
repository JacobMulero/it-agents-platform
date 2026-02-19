import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { AlertRule, CreateAlertRuleInput } from '@it-agents/shared';
import { validateAlertRuleInput } from '../services/alerts/alert-rule-service.js';
import type { UpdateAlertRuleInput } from '../repositories/alert-rules-repository.js';

export interface AlertRulesRouterDeps {
  insertRule: (tenantId: string, input: CreateAlertRuleInput) => Promise<AlertRule>;
  listRules: (tenantId: string) => Promise<AlertRule[]>;
  findRule: (tenantId: string, id: string) => Promise<AlertRule | null>;
  updateRule: (tenantId: string, id: string, input: UpdateAlertRuleInput) => Promise<AlertRule | null>;
  deleteRule: (tenantId: string, id: string) => Promise<boolean>;
}

export function createAlertRulesRouter(deps: AlertRulesRouterDeps): RouterType {
  const router: RouterType = Router();

  // POST /alert-rules
  router.post('/alert-rules', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const validation = validateAlertRuleInput(req.body);
    if (!validation.valid) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validation.reason } });
      return;
    }

    try {
      const rule = await deps.insertRule(tenantId, req.body);
      res.status(201).json({ data: rule });
    } catch (error) {
      console.error('[alert-rules] Error creating rule:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create alert rule' } });
    }
  });

  // GET /alert-rules
  router.get('/alert-rules', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const rules = await deps.listRules(tenantId);
      res.json({ data: rules });
    } catch (error) {
      console.error('[alert-rules] Error listing rules:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list alert rules' } });
    }
  });

  // GET /alert-rules/:id
  router.get('/alert-rules/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const rule = await deps.findRule(tenantId, req.params.id as string);
      if (!rule) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Alert rule not found' } });
        return;
      }
      res.json({ data: rule });
    } catch (error) {
      console.error('[alert-rules] Error getting rule:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get alert rule' } });
    }
  });

  // PUT /alert-rules/:id
  router.put('/alert-rules/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const rule = await deps.updateRule(tenantId, req.params.id as string, req.body);
      if (!rule) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Alert rule not found' } });
        return;
      }
      res.json({ data: rule });
    } catch (error) {
      console.error('[alert-rules] Error updating rule:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update alert rule' } });
    }
  });

  // DELETE /alert-rules/:id
  router.delete('/alert-rules/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const deleted = await deps.deleteRule(tenantId, req.params.id as string);
      if (!deleted) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Alert rule not found' } });
        return;
      }
      res.status(204).send();
    } catch (error) {
      console.error('[alert-rules] Error deleting rule:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to delete alert rule' } });
    }
  });

  return router;
}
