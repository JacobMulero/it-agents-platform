import { describe, it, expect } from 'vitest';
import { buildPromptContext } from '../../../services/scheduler/prompt-context-builder.js';

describe('PromptContextBuilder', () => {
  const baseTask = {
    prompt: 'Check disk usage and report findings',
    mode: 'analysis' as const,
    model: 'fast' as const,
  };

  it('should include read-only restrictions for analysis mode', () => {
    const result = buildPromptContext(baseTask);

    expect(result.fullPrompt).toContain('Check disk usage and report findings');
    expect(result.fullPrompt).toContain('RESTRICCION');
    expect(result.fullPrompt).toContain('Solo lectura');
    expect(result.model).toBe('fast');
  });

  it('should include write restrictions for action mode', () => {
    const result = buildPromptContext({ ...baseTask, mode: 'action' });

    expect(result.fullPrompt).toContain('Puedes leer y escribir');
    expect(result.fullPrompt).not.toContain('Solo lectura');
  });

  it('should include approval instructions for maintenance mode', () => {
    const result = buildPromptContext({ ...baseTask, mode: 'maintenance' });

    expect(result.fullPrompt).toContain('PENDIENTE_APROBACION');
  });

  it('should include structured response format instructions', () => {
    const result = buildPromptContext(baseTask);

    expect(result.fullPrompt).toContain('summary');
    expect(result.fullPrompt).toContain('findings');
    expect(result.fullPrompt).toContain('actions_taken');
    expect(result.fullPrompt).toContain('recommendations');
  });

  it('should pass model preference through', () => {
    const result = buildPromptContext({ ...baseTask, model: 'deep' });
    expect(result.model).toBe('deep');
  });
});
