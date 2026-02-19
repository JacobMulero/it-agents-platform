import type { DiagnosticSection, SectionStatus, DetectedAnomaly, Recommendation } from '@it-agents/shared';

const VALID_STATUSES: SectionStatus[] = ['healthy', 'warning', 'critical', 'unknown'];
const VALID_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
const VALID_PRIORITIES = ['low', 'medium', 'high', 'immediate'] as const;

interface ParsedReport {
  summary: string;
  sections: DiagnosticSection[];
  anomalies: DetectedAnomaly[];
  recommendations: Recommendation[];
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
    anomalies: Array.isArray(obj.anomalies)
      ? obj.anomalies.map((a: Record<string, unknown>) => ({
          severity: (VALID_SEVERITIES.includes(a.severity as typeof VALID_SEVERITIES[number]) ? a.severity : 'medium') as DetectedAnomaly['severity'],
          category: String(a.category ?? ''),
          description: String(a.description ?? ''),
          evidence: String(a.evidence ?? ''),
          related_sections: Array.isArray(a.related_sections) ? a.related_sections.map(String) : [],
        }))
      : [],
    recommendations: Array.isArray(obj.recommendations)
      ? obj.recommendations.map((r: Record<string, unknown>) => ({
          priority: (VALID_PRIORITIES.includes(r.priority as typeof VALID_PRIORITIES[number]) ? r.priority : 'medium') as Recommendation['priority'],
          action: String(r.action ?? ''),
          rationale: String(r.rationale ?? ''),
          ...(r.command !== undefined ? { command: String(r.command) } : {}),
          requires_approval: Boolean(r.requires_approval),
        }))
      : [],
    partial: false,
  };
}
