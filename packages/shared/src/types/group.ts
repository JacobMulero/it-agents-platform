import type { ApprovalPolicyConfig } from './approval.js';

export interface AlertThresholdOverrides {
  cpu_threshold?: number;
  memory_threshold?: number;
  disk_threshold?: number;
}

export interface GroupSummary {
  id: string;
  name: string;
  tags: string[];
}

export interface Group {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  tags: string[];
  approval_policy_override: ApprovalPolicyConfig | null;
  alert_threshold_overrides: AlertThresholdOverrides | null;
  created_at: string;
  updated_at: string;
}

export interface GroupInput {
  name: string;
  description?: string | null;
  tags?: string[];
  approval_policy_override?: ApprovalPolicyConfig | null;
  alert_threshold_overrides?: AlertThresholdOverrides | null;
}
