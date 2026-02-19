import { describe, it, expect } from 'vitest';
import { validateDiagnosticResponse } from '../../../services/diagnostics/response-validator.js';
import type { DiagnosticResult } from '@it-agents/shared';

function validResult(): DiagnosticResult {
  return {
    root_cause: { summary: 'High CPU', details: 'Process consuming 98% CPU', confidence: 0.85 },
    recommended_actions: [
      { description: 'Kill process', command: 'kill -9 1234', risk_level: 'medium', expected_outcome: 'CPU drops', order: 1 },
    ],
    related_patterns: null,
    requires_immediate_action: true,
  };
}

describe('response-validator', () => {
  it('should accept a valid and coherent response without modifications', () => {
    const result = validResult();
    const validated = validateDiagnosticResponse(result);

    expect(validated.valid).toBe(true);
    expect(validated.result).toEqual(result);
    expect(validated.warnings).toHaveLength(0);
  });

  it('should reject confidence outside 0-1 range', () => {
    const result = validResult();
    result.root_cause.confidence = 1.5;
    const validated = validateDiagnosticResponse(result);

    expect(validated.valid).toBe(false);
    expect(validated.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('confidence')]),
    );
  });

  it('should elevate risk_level to critical for destructive commands with low risk', () => {
    const result = validResult();
    result.recommended_actions = [
      { description: 'Remove all', command: 'rm -rf /', risk_level: 'low', expected_outcome: 'Space freed', order: 1 },
    ];
    const validated = validateDiagnosticResponse(result);

    expect(validated.valid).toBe(true);
    expect(validated.warnings).toEqual(
      expect.arrayContaining([expect.stringContaining('risk_level')]),
    );
    expect(validated.result!.recommended_actions[0].risk_level).toBe('critical');
  });

  it('should reject negative confidence', () => {
    const result = validResult();
    result.root_cause.confidence = -0.1;
    const validated = validateDiagnosticResponse(result);

    expect(validated.valid).toBe(false);
  });
});
