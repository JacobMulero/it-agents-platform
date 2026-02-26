/** Severity levels for alerts */
export type AlertSeverity = 'info' | 'warning' | 'critical';

/** Alert lifecycle states */
export type AlertStatus = 'active' | 'resolved' | 'acknowledged' | 'suppressed';

/** Types of alert evaluation rules */
export type AlertRuleType = 'threshold' | 'absence' | 'change';

/** Policy for self-healing remediation */
export type RemediationPolicy = 'auto-execute' | 'require-approval' | 'notify-only';

/** Remediation execution status for an alert */
export type RemediationStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';

/** Resolution source when an alert is auto-resolved */
export type AlertResolvedBy = 'self-healing' | 'manual' | 'system';

/** Supported comparison operators for threshold rules */
export type ThresholdOperator = '>' | '>=' | '<' | '<=' | '==';

/** Condition configuration for a threshold rule */
export interface ThresholdCondition {
  type: 'threshold';
  operator: ThresholdOperator;
  value: number;
}

/** Condition configuration for an absence rule */
export interface AbsenceCondition {
  type: 'absence';
}

/** Condition configuration for a change rule */
export interface ChangeCondition {
  type: 'change';
  /** Optional: only fire if changing from this value */
  from?: string | number;
  /** Optional: only fire if changing to this value */
  to?: string | number;
  /** Optional: for numeric metrics, fire if change% exceeds this */
  change_percent?: number;
}

export type AlertCondition = ThresholdCondition | AbsenceCondition | ChangeCondition;

/** An alert rule that defines when to fire an alert */
export interface AlertRule {
  id: string;
  tenant_id: string;
  /** Specific agent or null to evaluate all agents in the tenant */
  agent_id: string | null;
  name: string;
  description?: string;
  metric_name: string;
  type: AlertRuleType;
  condition: AlertCondition;
  /** How long the condition must be sustained before firing (in seconds, min 30) */
  duration_seconds: number;
  severity: AlertSeverity;
  enabled: boolean;
  /** When true, automatically send a diagnostic prompt to the agent when alert fires */
  auto_analyze: boolean;
  /** Optional custom prompt for analysis (overrides default prompt) */
  analysis_prompt: string | null;
  /** When the last IA analysis was triggered for this rule */
  last_analysis_at: string | null;
  /** Optional remediation runbook linked to this rule */
  remediation_runbook_id?: string | null;
  /** Self-healing policy */
  remediation_policy: RemediationPolicy;
  /** Cooldown window before re-executing remediation (minutes) */
  remediation_cooldown_minutes: number;
  /** Consecutive remediation failure count (resets on success) */
  remediation_failure_count: number;
  /** When remediation was auto-disabled due to repeated failures */
  remediation_disabled_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Input for creating a new alert rule */
export interface CreateAlertRuleInput {
  agent_id?: string | null;
  name: string;
  description?: string;
  metric_name: string;
  type: AlertRuleType;
  condition: AlertCondition;
  duration_seconds: number;
  severity: AlertSeverity;
  enabled?: boolean;
  auto_analyze?: boolean;
  analysis_prompt?: string | null;
  remediation_runbook_id?: string | null;
  remediation_policy?: RemediationPolicy;
  remediation_cooldown_minutes?: number;
}

/** A fired alert instance */
export interface Alert {
  id: string;
  tenant_id: string;
  agent_id: string;
  rule_id: string;
  status: AlertStatus;
  severity: AlertSeverity;
  metric_name: string;
  /** Numeric value that triggered the alert */
  metric_value: number | null;
  /** Threshold value from the rule condition */
  threshold_value: number | null;
  /** Human-readable description of the alert */
  message: string;
  /** Optional incident correlation */
  incident_id?: string | null;
  /** AI analysis output from the agent (when auto_analyze fires) */
  ai_analysis: string | null;
  /** When AI analysis was received */
  analyzed_at: string | null;
  /** ID of the command sent for AI analysis (for correlation) */
  analysis_command_id: string | null;
  /** Self-healing remediation status */
  remediation_status: RemediationStatus | null;
  /** Error details when remediation fails */
  remediation_error: string | null;
  /** Number of times this alert has flapped */
  flap_count: number;
  fired_at: string;
  resolved_at: string | null;
  /** Source of resolution when auto-resolved */
  resolved_by: AlertResolvedBy | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  created_at: string;
}
