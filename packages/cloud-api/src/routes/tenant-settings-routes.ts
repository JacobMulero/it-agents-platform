import { Router, type Router as RouterType, type Request, type Response } from 'express';
import { validateApprovalPolicy } from '../validators/approval-policy-validator.js';
import type { ApprovalPolicyData } from '../services/approval-policy-service.js';

export interface TenantSettingsRouterDeps {
  getPolicy: (tenantId: string) => Promise<ApprovalPolicyData>;
  updatePolicy: (tenantId: string, policy: ApprovalPolicyData) => Promise<ApprovalPolicyData>;
}

export function createTenantSettingsRouter(deps: TenantSettingsRouterDeps): RouterType {
  const router: RouterType = Router();

  // GET /tenant/settings/approval-policy
  router.get('/tenant/settings/approval-policy', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const policy = await deps.getPolicy(tenantId);
      res.json({ data: policy });
    } catch (error) {
      console.error('[tenant-settings] Error getting policy:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get policy' } });
    }
  });

  // PUT /tenant/settings/approval-policy
  router.put('/tenant/settings/approval-policy', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    // Admin only
    if (req.userRole !== 'admin') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin role required' } });
      return;
    }

    const validation = validateApprovalPolicy(req.body);
    if (!validation.valid) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validation.error } });
      return;
    }

    try {
      const updated = await deps.updatePolicy(tenantId, req.body);
      res.json({ data: updated });
    } catch (error) {
      console.error('[tenant-settings] Error updating policy:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update policy' } });
    }
  });

  return router;
}
