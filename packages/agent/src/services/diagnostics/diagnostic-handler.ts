import type { AgentDiagnosticRequest, DiagnosticReport } from '@it-agents/shared';
import { buildDiagnosticPrompt } from './prompt-builder.js';
import { parseReport } from './report-parser.js';

export interface DiagnosticHandlerDeps {
  executePrompt: (prompt: string) => Promise<string>;
  sendResponse: (correlationId: string, report: DiagnosticReport) => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class DiagnosticHandler {
  constructor(private readonly deps: DiagnosticHandlerDeps) {}

  async handle(request: AgentDiagnosticRequest): Promise<void> {
    if (!request.correlation_id) {
      this.deps.logger.warn('Received diagnostic request without correlation_id, skipping');
      return;
    }

    const start = Date.now();

    const prompt = buildDiagnosticPrompt({
      contextHint: request.context_hint,
      customPrompt: request.custom_prompt,
      historicalSummary: request.historical_summary,
    });

    let report: DiagnosticReport;

    try {
      const raw = await this.deps.executePrompt(prompt);
      const parsed = parseReport(raw);
      const durationMs = Date.now() - start;

      report = {
        agent_id: request.agent_id,
        timestamp: new Date().toISOString(),
        duration_ms: durationMs,
        model_used: request.model_preference ?? 'default',
        summary: parsed.summary,
        sections: parsed.sections,
        anomalies: parsed.anomalies,
        recommendations: parsed.recommendations,
        prompt_used: prompt,
        context_hint: request.context_hint,
        partial: parsed.partial,
        error: parsed.error,
      };
    } catch (err) {
      const durationMs = Date.now() - start;
      report = {
        agent_id: request.agent_id,
        timestamp: new Date().toISOString(),
        duration_ms: durationMs,
        model_used: request.model_preference ?? 'default',
        summary: '',
        sections: [],
        anomalies: [],
        recommendations: [],
        prompt_used: prompt,
        context_hint: request.context_hint,
        partial: true,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    this.deps.logger.info('Sending diagnostic report', {
      correlationId: request.correlation_id,
      partial: report.partial,
      durationMs: report.duration_ms,
    });

    await this.deps.sendResponse(request.correlation_id, report);
  }
}
