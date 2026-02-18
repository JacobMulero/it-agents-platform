import { describe, it, expect } from 'vitest';
import {
  buildDiskPrompt,
  buildBatchPrompt,
  buildCustomPrompt,
} from '../../../services/metrics/prompt-builder.js';
import type { CustomCollectorConfig } from '@it-agents/shared';

describe('buildDiskPrompt', () => {
  it('returns a non-empty string', () => {
    expect(buildDiskPrompt()).toBeTruthy();
  });

  it('includes read-only instruction', () => {
    const prompt = buildDiskPrompt();
    expect(prompt.toLowerCase()).toMatch(/solo|read.?only|no modif/i);
  });

  it('requests JSON output with disk fields', () => {
    const prompt = buildDiskPrompt();
    expect(prompt).toContain('total_bytes');
    expect(prompt).toContain('used_bytes');
    expect(prompt).toContain('free_bytes');
  });
});

describe('buildBatchPrompt', () => {
  it('includes all requested categories', () => {
    const prompt = buildBatchPrompt(['disk', 'services', 'network']);
    expect(prompt).toContain('disk');
    expect(prompt).toContain('services');
    expect(prompt).toContain('network');
  });

  it('requests a single JSON response', () => {
    const prompt = buildBatchPrompt(['disk']);
    expect(prompt.toLowerCase()).toContain('json');
  });

  it('handles empty categories list', () => {
    const prompt = buildBatchPrompt([]);
    expect(typeof prompt).toBe('string');
  });
});

describe('buildCustomPrompt', () => {
  const config: CustomCollectorConfig = {
    name: 'test-collector',
    prompt: 'List running processes',
    interval_seconds: 60,
    timeout_seconds: 30,
    model: 'claude-haiku-4-5-20251001',
    enabled: true,
  };

  it('includes the tenant prompt', () => {
    const prompt = buildCustomPrompt(config);
    expect(prompt).toContain('List running processes');
  });

  it('includes read-only instruction', () => {
    const prompt = buildCustomPrompt(config);
    expect(prompt.toLowerCase()).toMatch(/solo|read.?only|no modif/i);
  });

  it('requests JSON output', () => {
    const prompt = buildCustomPrompt(config);
    expect(prompt.toLowerCase()).toContain('json');
  });
});
