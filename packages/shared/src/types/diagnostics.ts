import type { RiskLevel } from './approval.js';

export interface DiagnosticAction {
  description: string;
  command: string | null;
  risk_level: RiskLevel;
  expected_outcome: string;
  order: number;
}

export interface DiagnosticRootCause {
  summary: string;
  details: string;
  confidence: number;
}

export interface DiagnosticResult {
  root_cause: DiagnosticRootCause;
  recommended_actions: DiagnosticAction[];
  related_patterns: string | null;
  requires_immediate_action: boolean;
}

export interface DiagnosticRequest {
  tenant_id: string;
  agent_id: string;
  alert_id?: string;
  context: {
    alert_description: string;
    metrics: Record<string, unknown>[];
    agent_status: string;
    agent_hostname: string;
    previous_diagnostics?: string[];
  };
}

export type DiagnosticStatus = 'success' | 'unavailable' | 'refused' | 'quota_exceeded' | 'error';

export interface DiagnosticResponse {
  status: DiagnosticStatus;
  result?: DiagnosticResult;
  reason?: string;
  latency_ms?: number;
  tokens_used?: number;
}

// HIST-040: Diagnostic report types (agent -> cloud)

export type SectionStatus = 'healthy' | 'warning' | 'critical' | 'unknown';

export interface DiagnosticSection {
  name: string;
  title: string;
  status: SectionStatus;
  data: Record<string, unknown>;
  narrative: string;
}

export interface DetectedAnomaly {
  severity: 'low' | 'medium' | 'high' | 'critical';
  category: string;
  description: string;
  evidence: string;
  related_sections: string[];
}

export interface Recommendation {
  priority: 'low' | 'medium' | 'high' | 'immediate';
  action: string;
  rationale: string;
  command?: string;
  requires_approval: boolean;
}

export type TrendDirection = 'improving' | 'worsening' | 'stable';

export interface HistoricalContext {
  metrics_summary: Record<string, unknown>[];
  trend: TrendDirection;
  recent_alerts: string[];
}

export interface DiagnosticReport {
  agent_id: string;
  timestamp: string;
  duration_ms: number;
  model_used: string;
  summary: string;
  sections: DiagnosticSection[];
  anomalies: DetectedAnomaly[];
  recommendations: Recommendation[];
  historical_context?: HistoricalContext;
  prompt_used: string;
  context_hint?: string;
  partial: boolean;
  error?: string;
}

export interface AgentDiagnosticRequest {
  correlation_id: string;
  agent_id: string;
  context_hint?: string;
  custom_prompt?: string;
  historical_summary?: string;
  model_preference?: string;
}
