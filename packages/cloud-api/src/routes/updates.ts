import { Router } from 'express';
import type { Request, Response } from 'express';
import type { UpdateStatus } from '@it-agents/shared';

export interface UpdatesRouterDeps {
  triggerUpdate: (tenantId: string, agentId: string, input: { version: string; downloadUrl: string; checksumSha256: string }) => Promise<{ updateId: string }>;
  triggerBulkUpdate: (tenantId: string, agentIds: string[], input: { version: string; downloadUrl: string; checksumSha256: string }) => Promise<{ results: unknown[] }>;
  processStatusReport: (updateId: string, status: UpdateStatus, errorMessage?: string) => Promise<void>;
  getUpdates: (tenantId: string, agentId: string) => Promise<unknown[]>;
}

export function createUpdatesRouter(deps: UpdatesRouterDeps): Router {
  const router = Router();

  // POST /agents/:id/update - Trigger update for single agent
  router.post('/agents/:id/update', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    const agentId = req.params.id as string;
    const { version, download_url, checksum_sha256 } = req.body;

    try {
      const result = await deps.triggerUpdate(tenantId, agentId, {
        version,
        downloadUrl: download_url,
        checksumSha256: checksum_sha256,
      });
      res.json({ update_id: result.updateId });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      if (msg.includes('Agent not found')) {
        res.status(404).json({ error: msg });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // POST /agents/update - Bulk update
  router.post('/agents/update', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    const { agent_ids, version, download_url, checksum_sha256 } = req.body;

    try {
      const result = await deps.triggerBulkUpdate(tenantId, agent_ids, {
        version,
        downloadUrl: download_url,
        checksumSha256: checksum_sha256,
      });
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      if (msg.includes('limited to 100')) {
        res.status(400).json({ error: msg });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // GET /agents/:id/updates - List updates for agent
  router.get('/agents/:id/updates', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    if (!tenantId) {
      res.status(403).json({ error: 'Missing tenant' });
      return;
    }
    try {
      const updates = await deps.getUpdates(tenantId, req.params.id as string);
      res.json(updates);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  // POST /updates/:id/status - Agent reports status
  router.post('/updates/:id/status', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    if (!tenantId) {
      res.status(403).json({ error: 'Missing tenant' });
      return;
    }
    const { status, error_message } = req.body;
    try {
      await deps.processStatusReport(req.params.id as string, status, error_message);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  return router;
}
