import { describe, it, expect } from 'vitest';
import { parseReport } from '../../../services/diagnostics/report-parser.js';

const validReport = {
  summary: 'System is healthy',
  sections: [
    { name: 'cpu', title: 'CPU Status', status: 'healthy', data: { usage: 25 }, narrative: 'CPU usage is normal' },
  ],
  anomalies: [],
  recommendations: [],
};

describe('agent diagnostic report-parser', () => {
  it('should parse valid JSON into DiagnosticReport with partial=false', () => {
    const result = parseReport(JSON.stringify(validReport));

    expect(result.partial).toBe(false);
    expect(result.summary).toBe('System is healthy');
    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].name).toBe('cpu');
  });

  it('should extract JSON from markdown code block', () => {
    const raw = '```json\n' + JSON.stringify(validReport) + '\n```';
    const result = parseReport(raw);

    expect(result.partial).toBe(false);
    expect(result.summary).toBe('System is healthy');
  });

  it('should return partial report for unparseable text', () => {
    const result = parseReport('No pude completar el diagnostico');

    expect(result.partial).toBe(true);
    expect(result.error).toContain('No pude completar');
    expect(result.sections).toHaveLength(0);
    expect(result.summary).toBe('');
  });

  it('should correct invalid section status to unknown', () => {
    const report = {
      ...validReport,
      sections: [
        { name: 'cpu', title: 'CPU', status: 'invalid_status', data: {}, narrative: 'test' },
      ],
    };
    const result = parseReport(JSON.stringify(report));

    expect(result.partial).toBe(false);
    expect(result.sections[0].status).toBe('unknown');
  });
});
