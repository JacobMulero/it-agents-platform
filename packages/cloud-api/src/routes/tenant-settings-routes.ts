import { Router, type Router as RouterType, type Request, type Response } from 'express';
import { validateApprovalPolicy } from '../validators/approval-policy-validator.js';
import type { ApprovalPolicyData } from '../services/approval-policy-service.js';

export interface AiProviderConfig {
  provider: 'opencode' | 'pi-nano' | 'custom';
  url: string;
  api_key?: string;
  default_model: 'fast' | 'standard' | 'deep';
}

export interface TenantSettingsRouterDeps {
  getPolicy: (tenantId: string) => Promise<ApprovalPolicyData>;
  updatePolicy: (tenantId: string, policy: ApprovalPolicyData) => Promise<ApprovalPolicyData>;
  getAiProvider: (tenantId: string) => Promise<AiProviderConfig | null>;
  updateAiProvider: (tenantId: string, config: AiProviderConfig) => Promise<AiProviderConfig>;
}

function validateAiProviderConfig(body: unknown): { valid: true; config: AiProviderConfig } | { valid: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be an object' };
  }

  const b = body as Record<string, unknown>;

  const validProviders = ['opencode', 'pi-nano', 'custom'];
  if (!b['provider'] || !validProviders.includes(b['provider'] as string)) {
    return { valid: false, error: `provider must be one of: ${validProviders.join(', ')}` };
  }

  if (!b['url'] || typeof b['url'] !== 'string' || b['url'].trim() === '') {
    return { valid: false, error: 'url must be a non-empty string' };
  }

  const validModels = ['fast', 'standard', 'deep'];
  if (!b['default_model'] || !validModels.includes(b['default_model'] as string)) {
    return { valid: false, error: `default_model must be one of: ${validModels.join(', ')}` };
  }

  if (b['api_key'] !== undefined && typeof b['api_key'] !== 'string') {
    return { valid: false, error: 'api_key must be a string if provided' };
  }

  const config: AiProviderConfig = {
    provider: b['provider'] as AiProviderConfig['provider'],
    url: b['url'] as string,
    default_model: b['default_model'] as AiProviderConfig['default_model'],
  };

  if (typeof b['api_key'] === 'string') {
    config.api_key = b['api_key'];
  }

  return { valid: true, config };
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

  // GET /tenant/settings/ai-provider
  router.get('/tenant/settings/ai-provider', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const config = await deps.getAiProvider(tenantId);
      res.json({ data: config });
    } catch (error) {
      console.error('[tenant-settings] Error getting AI provider config:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get AI provider config' } });
    }
  });

  // PUT /tenant/settings/ai-provider
  router.put('/tenant/settings/ai-provider', async (req: Request, res: Response) => {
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

    const validation = validateAiProviderConfig(req.body);
    if (!validation.valid) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validation.error } });
      return;
    }

    try {
      const updated = await deps.updateAiProvider(tenantId, validation.config);
      res.json({ data: updated });
    } catch (error) {
      console.error('[tenant-settings] Error updating AI provider config:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update AI provider config' } });
    }
  });

  // POST /tenant/settings/ai-provider/test
  router.post('/tenant/settings/ai-provider/test', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    // Stub: no real connection is attempted
    res.json({ ok: true });
  });

  return router;
}
