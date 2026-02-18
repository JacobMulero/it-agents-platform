export interface AnalysisHandlerDeps {
  updateAlertAnalysis: (alertId: string, tenantId: string, analysis: string) => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export interface CommandResult {
  command_id: string;
  source: string;
  alert_id: string;
  tenant_id: string;
  status: 'success' | 'failed';
  output: string;
}

export class AlertAnalysisHandler {
  private readonly deps: AnalysisHandlerDeps;

  constructor(deps: AnalysisHandlerDeps) {
    this.deps = deps;
  }

  async handleCommandResult(result: CommandResult): Promise<void> {
    if (result.source !== 'alert_analysis') return;

    if (result.status !== 'success') {
      this.deps.logger.warn(
        `Analysis command ${result.command_id} failed for alert ${result.alert_id}: ${result.output}`,
      );
      return;
    }

    try {
      await this.deps.updateAlertAnalysis(
        result.alert_id,
        result.tenant_id,
        result.output,
      );
    } catch (err) {
      this.deps.logger.error(
        `Failed to save analysis for alert ${result.alert_id}:`,
        err,
      );
    }
  }
}
