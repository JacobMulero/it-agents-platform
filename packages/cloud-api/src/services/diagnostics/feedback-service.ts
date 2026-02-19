export interface FeedbackServiceDeps {
  getDiagnosticStatus: (tenantId: string, diagnosticId: string) => Promise<string | null>;
  saveFeedback: (diagnosticId: string, resolved: boolean | null, feedbackAt: string) => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export interface FeedbackInput {
  resolved: boolean | null;
}

export class FeedbackService {
  constructor(private readonly deps: FeedbackServiceDeps) {}

  async submitFeedback(tenantId: string, diagnosticId: string, input: FeedbackInput): Promise<void> {
    const status = await this.deps.getDiagnosticStatus(tenantId, diagnosticId);

    if (status !== 'completed') {
      throw new Error('Can only provide feedback on completed diagnostics');
    }

    const feedbackAt = new Date().toISOString();
    await this.deps.saveFeedback(diagnosticId, input.resolved, feedbackAt);

    this.deps.logger.info('Feedback saved', { diagnosticId, resolved: input.resolved });
  }
}
