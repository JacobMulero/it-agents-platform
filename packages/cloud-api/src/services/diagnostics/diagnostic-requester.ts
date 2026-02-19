import { randomUUID } from 'node:crypto';
import type { AgentDiagnosticRequest, DiagnosticReport } from '@it-agents/shared';

export interface DiagnosticRequesterDeps {
  getAgentStatus: (tenantId: string, agentId: string) => Promise<string>;
  getCustomPrompt: (tenantId: string) => Promise<string | null>;
  sendDiagnosticRequest: (request: AgentDiagnosticRequest) => Promise<void>;
  waitForResponse: (correlationId: string) => Promise<DiagnosticReport | null>;
  enrichWithHistory: (report: DiagnosticReport, tenantId: string, agentId: string) => Promise<DiagnosticReport>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export type DiagnosticRequestResult =
  | { status: 'success'; report: DiagnosticReport }
  | { status: 'agent_offline'; agent_id: string }
  | { status: 'timeout'; agent_id: string }
  | { status: 'error'; reason: string };

export interface RequestOptions {
  contextHint?: string;
}

export class DiagnosticRequester {
  constructor(private readonly deps: DiagnosticRequesterDeps) {}

  async requestDiagnostic(
    tenantId: string,
    agentId: string,
    options?: RequestOptions,
  ): Promise<DiagnosticRequestResult> {
    const agentStatus = await this.deps.getAgentStatus(tenantId, agentId);

    if (agentStatus === 'offline') {
      this.deps.logger.info('Agent is offline, skipping diagnostic request', { agentId });
      return { status: 'agent_offline', agent_id: agentId };
    }

    const correlationId = randomUUID();
    const customPrompt = await this.deps.getCustomPrompt(tenantId);

    const request: AgentDiagnosticRequest = {
      correlation_id: correlationId,
      agent_id: agentId,
      context_hint: options?.contextHint,
      custom_prompt: customPrompt ?? undefined,
    };

    this.deps.logger.info('Sending diagnostic request', { agentId, correlationId });
    await this.deps.sendDiagnosticRequest(request);

    const report = await this.deps.waitForResponse(correlationId);

    if (!report) {
      this.deps.logger.warn('Diagnostic request timed out', { agentId, correlationId });
      return { status: 'timeout', agent_id: agentId };
    }

    const enriched = await this.deps.enrichWithHistory(report, tenantId, agentId);
    return { status: 'success', report: enriched };
  }
}
