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
