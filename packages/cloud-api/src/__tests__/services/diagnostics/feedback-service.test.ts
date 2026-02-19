import { describe, it, expect, vi } from 'vitest';
import { FeedbackService } from '../../../services/diagnostics/feedback-service.js';
import type { FeedbackServiceDeps } from '../../../services/diagnostics/feedback-service.js';

function createDeps(overrides: Partial<FeedbackServiceDeps> = {}): FeedbackServiceDeps {
  return {
    getDiagnosticStatus: vi.fn().mockResolvedValue('completed'),
    saveFeedback: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('feedback-service', () => {
  it('should save feedback for completed diagnostic', async () => {
    const deps = createDeps();
    const service = new FeedbackService(deps);
    await service.submitFeedback('tenant-1', 'diag-1', { resolved: true });

    expect(deps.saveFeedback).toHaveBeenCalledWith('diag-1', true, expect.any(String));
  });

  it('should reject feedback for non-completed diagnostic', async () => {
    const deps = createDeps({
      getDiagnosticStatus: vi.fn().mockResolvedValue('pending'),
    });
    const service = new FeedbackService(deps);

    await expect(service.submitFeedback('tenant-1', 'diag-1', { resolved: true }))
      .rejects.toThrow('completed');
  });

  it('should save null feedback when omitted', async () => {
    const deps = createDeps();
    const service = new FeedbackService(deps);
    await service.submitFeedback('tenant-1', 'diag-1', { resolved: null });

    expect(deps.saveFeedback).toHaveBeenCalledWith('diag-1', null, expect.any(String));
  });
});
