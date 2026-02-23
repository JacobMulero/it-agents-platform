/** Possible states for an approval request */
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired';

/** Approval policy modes for a tenant */
export type ApprovalPolicy =
  | 'always-ask'
  | 'allowlist'
  | 'critical-only'
  | 'autonomous';

export interface ApprovalPolicyAllowlistEntry {
  action: string;
  description: string;
}

export interface ApprovalPolicyConfig {
  mode: ApprovalPolicy;
  allowlist?: ApprovalPolicyAllowlistEntry[];
  default_timeout_minutes: number;
}

/** Risk level classification for actions */
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

/** Request for human approval before executing an action */
export interface ApprovalRequest {
  /** Unique approval request identifier */
  readonly id: string;
  /** Agent requesting approval */
  readonly agent_id: string;
  /** Tenant the agent belongs to */
  readonly tenant_id: string;
  /** Command or action to be approved */
  command: string;
  /** Human-readable context explaining the action */
  context: string;
  /** Risk level of the action */
  risk_level: RiskLevel;
  /** ISO 8601 timestamp when request was created */
  readonly created_at: string;
  /** ISO 8601 timestamp when request expires */
  expires_at: string;
}

/** Decision made by an operator on an approval request */
export interface ApprovalDecision {
  /** Reference to the approval request */
  readonly approval_id: string;
  /** The decision made */
  decision: 'approved' | 'rejected';
  /** User ID of the operator who made the decision */
  readonly decided_by: string;
  /** ISO 8601 timestamp of the decision */
  readonly decided_at: string;
  /** Optional reason for the decision */
  reason?: string;
}
