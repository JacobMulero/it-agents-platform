import { Router } from 'express';
import type { Request, Response } from 'express';
import type { OrchestratorResult } from '../services/diagnostics/diagnostic-orchestrator.js';

export interface DiagnosticsRouterDeps {
  runDiagnostic: (tenantId: string, agentId: string, alertId?: string) => Promise<OrchestratorResult>;
  listDiagnostics: (tenantId: string, agentId: string) => Promise<unknown[]>;
  getDiagnostic: (tenantId: string, diagnosticId: string) => Promise<unknown | null>;
  updateActionStatus: (tenantId: string, diagnosticId: string, actionIdx: string, status: string, modifiedCommand?: string) => Promise<unknown>;
}

export function createDiagnosticsRouter(deps: DiagnosticsRouterDeps): Router {
  const router = Router();

  // POST /agents/:id/diagnostics - Initiate diagnostic
  router.post('/agents/:id/diagnostics', async (req: Request, res: Response) => {
    const tenantId = req.tenantId!;
    const agentId = req.params.id as string;
    const alertId = req.body?.alert_id;

    try {
      const result = await deps.runDiagnostic(tenantId, agentId, alertId);

      if (result.status === 'conflict') {
        res.status(409).json({ error: 'Diagnostic already in progress' });
        return;
      }

      if (result.status === 'success') {
        res.status(202).json({ diagnostic_id: result.diagnosticId });
        return;
      }

      res.status(500).json({ error: result.status });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  // GET /agents/:id/diagnostics - List diagnostics for agent
  router.get('/agents/:id/diagnostics', async (req: Request, res: Response) => {
    const tenantId = req.tenantId!;
    const agentId = req.params.id as string;
    try {
      const diagnostics = await deps.listDiagnostics(tenantId, agentId);
      res.json(diagnostics);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  // GET /diagnostics/:id - Get diagnostic detail
  router.get('/diagnostics/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId!;
    try {
      const diagnostic = await deps.getDiagnostic(tenantId, req.params.id as string);

      if (!diagnostic) {
        res.status(404).json({ error: 'Diagnostic not found' });
        return;
      }

      res.json(diagnostic);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  // PATCH /diagnostics/:id/actions/:idx - Update action status
  router.patch('/diagnostics/:id/actions/:idx', async (req: Request, res: Response) => {
    const tenantId = req.tenantId!;
    const { status, modified_command } = req.body;
    try {
      const result = await deps.updateActionStatus(
        tenantId,
        req.params.id as string,
        req.params.idx as string,
        status,
        modified_command,
      );
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  return router;
}
