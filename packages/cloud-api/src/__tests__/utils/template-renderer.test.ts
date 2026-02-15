import { describe, it, expect } from 'vitest';
import { renderTemplate, validatePlaceholders } from '../../utils/template-renderer.js';
import type { TemplateParameter } from '../../utils/template-renderer.js';

describe('TemplateRenderer', () => {
  describe('renderTemplate', () => {
    it('should replace placeholders with provided values', () => {
      const prompt = 'Reinicia el servicio {{service_name}} y verifica su estado';
      const params: TemplateParameter[] = [
        { name: 'service_name', description: 'Service name', required: true },
      ];
      const values = { service_name: 'nginx' };

      const result = renderTemplate(prompt, params, values);
      expect(result).toBe('Reinicia el servicio nginx y verifica su estado');
    });

    it('should throw when required parameter is missing', () => {
      const prompt = 'Check {{path}}';
      const params: TemplateParameter[] = [
        { name: 'path', description: 'Path', required: true },
      ];

      expect(() => renderTemplate(prompt, params, {})).toThrow(/required/i);
    });

    it('should use default_value when parameter not provided', () => {
      const prompt = 'Check threshold {{threshold}}%';
      const params: TemplateParameter[] = [
        { name: 'threshold', description: 'Threshold', required: true, default_value: '80' },
      ];

      const result = renderTemplate(prompt, params, {});
      expect(result).toBe('Check threshold 80%');
    });

    it('should throw when value fails validation regex', () => {
      const prompt = 'Restart {{service}}';
      const params: TemplateParameter[] = [
        { name: 'service', description: 'Service', required: true, validation: '^[a-zA-Z0-9_.-]+$' },
      ];

      expect(() => renderTemplate(prompt, params, { service: 'rm -rf /' })).toThrow(/validation/i);
    });

    it('should not re-render placeholders in values', () => {
      const prompt = 'Check {{message}}';
      const params: TemplateParameter[] = [
        { name: 'message', description: 'Message', required: true },
      ];
      const values = { message: '{{other_placeholder}}' };

      const result = renderTemplate(prompt, params, values);
      expect(result).toBe('Check {{other_placeholder}}');
    });

    it('should handle multiple placeholders', () => {
      const prompt = 'Check {{path}} with lines {{lines}}';
      const params: TemplateParameter[] = [
        { name: 'path', description: 'Path', required: true },
        { name: 'lines', description: 'Lines', required: true, default_value: '100' },
      ];

      const result = renderTemplate(prompt, params, { path: '/var/log/syslog' });
      expect(result).toBe('Check /var/log/syslog with lines 100');
    });
  });

  describe('validatePlaceholders', () => {
    it('should pass when all placeholders have parameter definitions', () => {
      const prompt = 'Check {{path}} with {{lines}}';
      const params: TemplateParameter[] = [
        { name: 'path', description: 'Path', required: true },
        { name: 'lines', description: 'Lines', required: false },
      ];

      expect(() => validatePlaceholders(prompt, params)).not.toThrow();
    });

    it('should throw when placeholder has no parameter definition', () => {
      const prompt = 'Check {{path}} with {{undefined_param}}';
      const params: TemplateParameter[] = [
        { name: 'path', description: 'Path', required: true },
      ];

      expect(() => validatePlaceholders(prompt, params)).toThrow(/undefined_param/);
    });

    it('should reject nested placeholders', () => {
      const prompt = 'Check {{{{nested}}}}';
      const params: TemplateParameter[] = [];

      expect(() => validatePlaceholders(prompt, params)).toThrow(/invalid.*placeholder/i);
    });

    it('should only accept valid placeholder names', () => {
      const prompt = 'Check {{valid_name}} and {{123invalid}}';
      const params: TemplateParameter[] = [
        { name: 'valid_name', description: 'Valid', required: true },
      ];

      expect(() => validatePlaceholders(prompt, params)).toThrow(/123invalid/);
    });
  });
});
