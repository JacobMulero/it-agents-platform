import { describe, it, expect } from 'vitest';
import { parseTaskResult } from '../../../services/scheduler/result-parser.js';

describe('ResultParser', () => {
  it('should parse a valid JSON response with all fields', () => {
    const json = JSON.stringify({
      summary: 'All partitions under 85%',
      findings: [{ item: '/dev/sda1', detail: '62% usage' }],
      actions_taken: ['Checked disk'],
      recommendations: ['Clean /var/log'],
    });

    const result = parseTaskResult(json);

    expect(result.summary).toBe('All partitions under 85%');
    expect(result.findings).toHaveLength(1);
    expect(result.actions_taken).toEqual(['Checked disk']);
    expect(result.recommendations).toEqual(['Clean /var/log']);
  });

  it('should fallback to raw text when response is not JSON', () => {
    const result = parseTaskResult('Some plain text output from AI');

    expect(result.summary).toBe('Some plain text output from AI');
    expect(result.findings).toEqual([]);
    expect(result.actions_taken).toEqual([]);
    expect(result.recommendations).toEqual([]);
  });

  it('should fill missing fields with defaults when JSON is partial', () => {
    const json = JSON.stringify({ summary: 'Quick check done' });

    const result = parseTaskResult(json);

    expect(result.summary).toBe('Quick check done');
    expect(result.findings).toEqual([]);
    expect(result.actions_taken).toEqual([]);
    expect(result.recommendations).toEqual([]);
  });

  it('should extract JSON from markdown code blocks', () => {
    const response = '```json\n{"summary":"Found issues","findings":[],"actions_taken":[],"recommendations":["Fix it"]}\n```';

    const result = parseTaskResult(response);

    expect(result.summary).toBe('Found issues');
    expect(result.recommendations).toEqual(['Fix it']);
  });
});
