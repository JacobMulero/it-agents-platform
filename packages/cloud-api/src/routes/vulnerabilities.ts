import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { VulnerabilitySeverity } from '@it-agents/shared';
import type { AgentVulnerabilityRow, ListVulnerabilitiesOptions } from '../repositories/vulnerability-repository.js';

const SEVERITY_VALUES: VulnerabilitySeverity[] = ['critical', 'high', 'medium', 'low'];

function isValidSeverity(value: string): value is VulnerabilitySeverity {
  return SEVERITY_VALUES.includes(value as VulnerabilitySeverity);
}

export interface VulnerabilitiesRouterDeps {
  listAgentVulnerabilities: (tenantId: string, agentId: string) => Promise<AgentVulnerabilityRow[]>;
  listTenantVulnerabilities: (tenantId: string, opts: ListVulnerabilitiesOptions) => Promise<{ rows: AgentVulnerabilityRow[]; total: number }>;
  getSummary: (tenantId: string) => Promise<{ totals: Record<VulnerabilitySeverity, number>; top_agents: Array<{ agent_id: string; agent_name: string | null; vulnerability_count: number }>; top_cves: Array<{ cve_id: string; count: number }> }>;
  searchByCve: (tenantId: string, cveId: string) => Promise<{ cve_id: string; agent_count: number; agents: Array<{ agent_id: string; agent_name: string | null }> }>;
}

export function createVulnerabilitiesRouter(deps: VulnerabilitiesRouterDeps): RouterType {
  const router: RouterType = Router();

  router.get('/agents/:id/vulnerabilities', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const data = await deps.listAgentVulnerabilities(tenantId, req.params.id as string);
      res.json({ data });
    } catch (error) {
      console.error('[vulnerabilities] Error listing agent vulnerabilities:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list vulnerabilities' } });
    }
  });

  router.get('/vulnerabilities', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const severity = req.query.severity as string | undefined;
    const agentId = req.query.agent_id as string | undefined;
    const packageName = req.query.package as string | undefined;
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);

    if (severity && !isValidSeverity(severity)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'severity must be critical, high, medium or low' } });
      return;
    }

    const opts: ListVulnerabilitiesOptions = {
      severity: severity as VulnerabilitySeverity | undefined,
      agent_id: agentId,
      package_name: packageName,
      limit,
      offset,
    };

    try {
      const { rows, total } = await deps.listTenantVulnerabilities(tenantId, opts);
      res.json({ data: rows, meta: { total, limit, offset } });
    } catch (error) {
      console.error('[vulnerabilities] Error listing vulnerabilities:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list vulnerabilities' } });
    }
  });

  router.get('/vulnerabilities/summary', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const data = await deps.getSummary(tenantId);
      res.json({ data });
    } catch (error) {
      console.error('[vulnerabilities] Error building summary:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to build summary' } });
    }
  });

  router.get('/vulnerabilities/search', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const cveId = req.query.cve as string | undefined;
    if (!cveId) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Query parameter "cve" is required' } });
      return;
    }

    try {
      const data = await deps.searchByCve(tenantId, cveId);
      res.json({ data });
    } catch (error) {
      console.error('[vulnerabilities] Error searching CVE:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to search vulnerabilities' } });
    }
  });

  return router;
}
