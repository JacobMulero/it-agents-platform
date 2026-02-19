import { describe, it, expect, vi } from 'vitest';
import { HistoryProvider } from '../../../services/diagnostics/history-provider.js';
import type { HistoryProviderDeps } from '../../../services/diagnostics/history-provider.js';

function createDeps(overrides: Partial<HistoryProviderDeps> = {}): HistoryProviderDeps {
  return {
    findRelevantDiagnostics: vi.fn().mockResolvedValue([
      { id: '1', root_cause_summary: 'High CPU', action_taken: 'Killed process', feedback: true },
      { id: '2', root_cause_summary: 'Disk full', action_taken: 'Cleaned /tmp', feedback: false },
      { id: '3', root_cause_summary: 'Memory leak', action_taken: 'Restarted service', feedback: null },
      { id: '4', root_cause_summary: 'Network issue', action_taken: null, feedback: null },
      { id: '5', root_cause_summary: 'Old issue', action_taken: null, feedback: null },
    ]),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('history-provider', () => {
  it('should return max 3 relevant diagnostics prioritizing positive feedback', async () => {
    const deps = createDeps();
    const provider = new HistoryProvider(deps);
    const history = await provider.getRelevantHistory('tenant-1', 'agent-1', 'current-diag');

    expect(history).toHaveLength(3);
    expect(history[0].feedback).toBe(true);
  });

  it('should return empty array when no previous diagnostics', async () => {
    const deps = createDeps({
      findRelevantDiagnostics: vi.fn().mockResolvedValue([]),
    });
    const provider = new HistoryProvider(deps);
    const history = await provider.getRelevantHistory('tenant-1', 'agent-1', 'current-diag');

    expect(history).toHaveLength(0);
  });

  it('should truncate history if it exceeds token limit', async () => {
    const longSummary = 'x'.repeat(5000);
    const deps = createDeps({
      findRelevantDiagnostics: vi.fn().mockResolvedValue([
        { id: '1', root_cause_summary: longSummary, action_taken: longSummary, feedback: true },
        { id: '2', root_cause_summary: longSummary, action_taken: longSummary, feedback: true },
        { id: '3', root_cause_summary: 'Short', action_taken: 'Short', feedback: true },
      ]),
    });
    const provider = new HistoryProvider(deps);
    const history = await provider.getRelevantHistory('tenant-1', 'agent-1', 'current-diag');

    // Should return fewer items when they exceed token limit
    const totalChars = history.reduce(
      (sum, h) => sum + (h.root_cause_summary?.length ?? 0) + (h.action_taken?.length ?? 0),
      0,
    );
    expect(totalChars).toBeLessThanOrEqual(8000);
  });
});
