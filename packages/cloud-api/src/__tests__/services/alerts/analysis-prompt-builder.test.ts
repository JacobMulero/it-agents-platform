import { describe, it, expect } from 'vitest';
import { buildAnalysisPrompt, type PromptContext } from '../../../services/alerts/analysis-prompt-builder.js';

const baseContext: PromptContext = {
  alert_name: 'High CPU Alert',
  metric_name: 'cpu.usage_percent',
  condition: '> 90%',
  duration: '5 minutes',
  metric_value: 95.3,
};

describe('analysis-prompt-builder', () => {
  it('should build default prompt with interpolated variables', () => {
    const result = buildAnalysisPrompt(null, baseContext);

    expect(result).toContain('High CPU Alert');
    expect(result).toContain('cpu.usage_percent');
    expect(result).toContain('> 90%');
    expect(result).toContain('5 minutes');
  });

  it('should use custom prompt when provided', () => {
    const custom = 'Investigate {{metric_name}} with value {{metric_value}} on server';
    const result = buildAnalysisPrompt(custom, baseContext);

    expect(result).toBe('Investigate cpu.usage_percent with value 95.3 on server');
  });

  it('should interpolate {{metric_value}} correctly', () => {
    const custom = 'Value is {{metric_value}}';
    const result = buildAnalysisPrompt(custom, { ...baseContext, metric_value: 42.7 });

    expect(result).toBe('Value is 42.7');
  });

  it('should handle condition description for threshold', () => {
    const result = buildAnalysisPrompt(null, baseContext);

    expect(result).toContain('> 90%');
  });

  it('should handle missing optional variables gracefully', () => {
    const custom = 'Check {{metric_name}} alert {{unknown_var}}';
    const result = buildAnalysisPrompt(custom, baseContext);

    expect(result).toContain('cpu.usage_percent');
    expect(result).toContain('{{unknown_var}}'); // unknown vars left as-is
  });
});
