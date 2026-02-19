import type { DiagnosticSection, SectionStatus } from '@it-agents/shared';

const VALID_STATUSES: SectionStatus[] = ['healthy', 'warning', 'critical', 'unknown'];

interface ParsedReport {
  summary: string;
  sections: DiagnosticSection[];
  anomalies: Array<{ severity: string; category: string; description: string; evidence: string; related_sections: string[] }>;
  recommendations: Array<{ priority: string; action: string; rationale: string; command?: string; requires_approval: boolean }>;
  partial: boolean;
  error?: string;
}

export function parseReport(raw: string): ParsedReport {
  let json: unknown;

  // Try direct JSON parse
  try {
    json = JSON.parse(raw);
  } catch {
    // Try extracting from markdown code block
    const mdMatch = raw.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (mdMatch) {
      try {
        json = JSON.parse(mdMatch[1]);
      } catch {
        // Fall through to partial
      }
    }
  }

  if (!json || typeof json !== 'object') {
    return {
      summary: '',
      sections: [],
      anomalies: [],
      recommendations: [],
      partial: true,
      error: raw,
    };
  }

  const obj = json as Record<string, unknown>;

  const sections = Array.isArray(obj.sections)
    ? obj.sections.map((s: Record<string, unknown>) => ({
        name: String(s.name ?? ''),
        title: String(s.title ?? ''),
        status: (VALID_STATUSES.includes(s.status as SectionStatus) ? s.status : 'unknown') as SectionStatus,
        data: (typeof s.data === 'object' && s.data !== null ? s.data : {}) as Record<string, unknown>,
        narrative: String(s.narrative ?? ''),
      }))
    : [];

  return {
    summary: String(obj.summary ?? ''),
    sections,
    anomalies: Array.isArray(obj.anomalies) ? obj.anomalies : [],
    recommendations: Array.isArray(obj.recommendations) ? obj.recommendations : [],
    partial: false,
  };
}
