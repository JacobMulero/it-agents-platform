import { describe, it, expect } from 'vitest';
import { buildDiagnosticPrompt } from '../../../services/diagnostics/prompt-builder.js';

describe('prompt-builder', () => {
  it('should include alert description and metrics in prompt', () => {
    const { systemPrompt, userPrompt } = buildDiagnosticPrompt({
      alertDescription: 'CPU usage above 90% for 15 minutes',
      metrics: [{ name: 'cpu_percent', value: 95, timestamp: '2026-02-19T00:00:00Z' }],
      agentStatus: 'online',
      agentHostname: 'srv-prod-01',
    });

    expect(systemPrompt).toContain('diagnostic');
    expect(userPrompt).toContain('CPU usage above 90%');
    expect(userPrompt).toContain('cpu_percent');
    expect(userPrompt).toContain('srv-prod-01');
  });

  it('should include previous diagnostics when provided', () => {
    const { userPrompt } = buildDiagnosticPrompt({
      alertDescription: 'Disk full',
      metrics: [],
      agentStatus: 'online',
      agentHostname: 'srv-01',
      previousDiagnostics: ['Previous: /tmp was full, cleaned up successfully'],
    });

    expect(userPrompt).toContain('Previous');
    expect(userPrompt).toContain('/tmp was full');
  });

  it('should NOT include previous diagnostics section when empty', () => {
    const { userPrompt } = buildDiagnosticPrompt({
      alertDescription: 'Test alert',
      metrics: [],
      agentStatus: 'online',
      agentHostname: 'srv-01',
    });

    expect(userPrompt).not.toContain('Previous diagnostics');
  });
});
