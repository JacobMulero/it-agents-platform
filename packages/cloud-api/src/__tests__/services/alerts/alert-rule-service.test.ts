import { describe, it, expect, vi } from 'vitest';
import {
  validateAlertRuleInput,
  type AlertRuleValidationResult,
} from '../../../services/alerts/alert-rule-service.js';
import type { CreateAlertRuleInput } from '@it-agents/shared';

function makeValidInput(overrides: Partial<CreateAlertRuleInput> = {}): CreateAlertRuleInput {
  return {
    name: 'High CPU',
    metric_name: 'cpu.usage_percent',
    type: 'threshold',
    condition: { type: 'threshold', operator: '>', value: 90 },
    duration_seconds: 300,
    severity: 'critical',
    ...overrides,
  };
}

describe('alert-rule-service', () => {
  describe('validateAlertRuleInput', () => {
    it('should accept valid threshold rule', () => {
      const result = validateAlertRuleInput(makeValidInput());
      expect(result.valid).toBe(true);
    });

    it('should reject threshold rule without value', () => {
      const result = validateAlertRuleInput(makeValidInput({
        condition: { type: 'threshold', operator: '>' } as any,
      }));
      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/value/i);
    });

    it('should reject rule with duration < 30s', () => {
      const result = validateAlertRuleInput(makeValidInput({ duration_seconds: 10 }));
      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/duration/i);
    });

    it('should accept rule with auto_analyze = true', () => {
      const result = validateAlertRuleInput(makeValidInput({ auto_analyze: true }));
      expect(result.valid).toBe(true);
    });

    it('should reject rule with analysis_prompt > 2000 characters', () => {
      const result = validateAlertRuleInput(makeValidInput({
        auto_analyze: true,
        analysis_prompt: 'x'.repeat(2001),
      }));
      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/analysis_prompt/i);
    });

    it('should accept valid absence rule', () => {
      const result = validateAlertRuleInput(makeValidInput({
        type: 'absence',
        condition: { type: 'absence' },
      }));
      expect(result.valid).toBe(true);
    });

    it('should accept valid change rule', () => {
      const result = validateAlertRuleInput(makeValidInput({
        type: 'change',
        condition: { type: 'change', from: 'running', to: 'stopped' },
      }));
      expect(result.valid).toBe(true);
    });

    it('should reject rule with empty metric_name', () => {
      const result = validateAlertRuleInput(makeValidInput({ metric_name: '' }));
      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/metric_name/i);
    });

    it('should reject rule with empty name', () => {
      const result = validateAlertRuleInput(makeValidInput({ name: '' }));
      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/name/i);
    });
  });
});
