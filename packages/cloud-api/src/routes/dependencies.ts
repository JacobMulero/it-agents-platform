import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { ServiceDependencyEdge, ServiceDependencyGraph, ServiceDependencyNode } from '@it-agents/shared';

export interface DependenciesRouterDeps {
  getDependencyGraph: (tenantId: string) => Promise<ServiceDependencyGraph>;
  getAgentDependencies: (tenantId: string, agentId: string) => Promise<{ outgoing: ServiceDependencyEdge[]; incoming: ServiceDependencyEdge[] }>;
  getImpactAnalysis: (tenantId: string, agentId: string) => Promise<{ impacted_agents: ServiceDependencyNode[]; edges: ServiceDependencyEdge[] }>;
  createManualDependency: (tenantId: string, input: { source_agent_id: string; target_agent_id: string; service_name: string; port?: number | null }) => Promise<ServiceDependencyEdge>;
}

export function createDependenciesRouter(deps: DependenciesRouterDeps): RouterType {
  const router: RouterType = Router();

  router.get('/dependencies', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const data = await deps.getDependencyGraph(tenantId);
      res.json({ data });
    } catch (error) {
      console.error('[dependencies] Error fetching graph:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to load dependency graph' } });
    }
  });

  router.get('/agents/:id/dependencies', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const data = await deps.getAgentDependencies(tenantId, req.params.id as string);
      res.json({ data });
    } catch (error) {
      console.error('[dependencies] Error fetching agent dependencies:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to load agent dependencies' } });
    }
  });

  router.get('/agents/:id/impact', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const data = await deps.getImpactAnalysis(tenantId, req.params.id as string);
      res.json({ data });
    } catch (error) {
      console.error('[dependencies] Error fetching impact analysis:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to build impact analysis' } });
    }
  });

  router.post('/dependencies', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const { source_agent_id, target_agent_id, service_name, port } = req.body ?? {};

    if (!source_agent_id || !target_agent_id || !service_name) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'source_agent_id, target_agent_id and service_name are required' } });
      return;
    }

    try {
      const data = await deps.createManualDependency(tenantId, {
        source_agent_id,
        target_agent_id,
        service_name,
        port,
      });
      res.status(201).json({ data });
    } catch (error) {
      console.error('[dependencies] Error creating dependency:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create dependency' } });
    }
  });

  return router;
}
