import type { DiagnosticReport } from '@it-agents/shared';
import type { DiagnosticRequestResult } from './diagnostic-requester.js';

interface DiagnosticRecord {
  id: string;
  status: string;
}

export interface DiagnosticOrchestratorDeps {
  createDiagnostic: (tenantId: string, agentId: string, alertId?: string) => Promise<DiagnosticRecord>;
  updateDiagnosticStatus: (diagnosticId: string, status: string) => Promise<void>;
  saveDiagnosticResult: (diagnosticId: string, report: DiagnosticReport) => Promise<void>;
  requestDiagnostic: (tenantId: string, agentId: string) => Promise<DiagnosticRequestResult>;
  saveActions: (diagnosticId: string, tenantId: string, actions: DiagnosticReport['recommendations']) => Promise<void>;
  hasActiveDiagnostic: (tenantId: string, agentId: string) => Promise<boolean>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export type OrchestratorResult =
  | { status: 'success'; diagnosticId: string }
  | { status: 'conflict' }
  | { status: 'failed'; reason?: string }
  | { status: 'timeout' };

export class DiagnosticOrchestrator {
  constructor(private readonly deps: DiagnosticOrchestratorDeps) {}

  async run(tenantId: string, agentId: string, alertId?: string): Promise<OrchestratorResult> {
    const hasActive = await this.deps.hasActiveDiagnostic(tenantId, agentId);
    if (hasActive) {
      return { status: 'conflict' };
    }

    const diagnostic = await this.deps.createDiagnostic(tenantId, agentId, alertId);
    await this.deps.updateDiagnosticStatus(diagnostic.id, 'analyzing');

    const result = await this.deps.requestDiagnostic(tenantId, agentId);

    if (result.status === 'timeout') {
      await this.deps.updateDiagnosticStatus(diagnostic.id, 'timeout');
      return { status: 'timeout' };
    }

    if (result.status !== 'success') {
      await this.deps.updateDiagnosticStatus(diagnostic.id, 'failed');
      return { status: 'failed', reason: 'status' in result ? String(result.status) : 'unknown' };
    }

    const report = result.report;
    await this.deps.saveDiagnosticResult(diagnostic.id, report);

    if (report.recommendations.length > 0) {
      await this.deps.saveActions(diagnostic.id, tenantId, report.recommendations);
    }

    this.deps.logger.info('Diagnostic completed', { diagnosticId: diagnostic.id });
    return { status: 'success', diagnosticId: diagnostic.id };
  }
}
