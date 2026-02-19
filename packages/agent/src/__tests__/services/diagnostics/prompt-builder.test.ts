import { describe, it, expect } from 'vitest';
import { buildDiagnosticPrompt } from '../../../services/diagnostics/prompt-builder.js';

describe('agent diagnostic prompt-builder', () => {
  it('should return base prompt with JSON format instructions when no extras', () => {
    const prompt = buildDiagnosticPrompt({});

    expect(prompt).toContain('diagnostico completo');
    expect(prompt).toContain('JSON');
    expect(prompt).toContain('summary');
    expect(prompt).toContain('sections');
    expect(prompt).toContain('anomalies');
    expect(prompt).toContain('recommendations');
  });

  it('should include context hint with performance focus', () => {
    const prompt = buildDiagnosticPrompt({
      contextHint: 'El servidor esta lento',
    });

    expect(prompt).toContain('El servidor esta lento');
    expect(prompt).toContain('CONTEXTO DEL OPERADOR');
  });

  it('should include custom prompt with security sandbox instructions', () => {
    const prompt = buildDiagnosticPrompt({
      customPrompt: 'Revisa Docker containers',
    });

    expect(prompt).toContain('Revisa Docker containers');
    expect(prompt).toContain('NO ejecutes comandos destructivos');
  });

  it('should reject custom prompt exceeding 2000 characters', () => {
    expect(() =>
      buildDiagnosticPrompt({
        customPrompt: 'x'.repeat(2001),
      }),
    ).toThrow('2000');
  });

  it('should include historical summary when provided', () => {
    const prompt = buildDiagnosticPrompt({
      historicalSummary: 'CPU trending up 80%->95% last 30min',
    });

    expect(prompt).toContain('CPU trending up 80%->95%');
    expect(prompt).toContain('CONTEXTO HISTORICO');
  });
});
