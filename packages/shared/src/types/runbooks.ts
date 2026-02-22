export type RunbookFailureAction = 'stop' | 'skip' | 'retry';

export type RunbookConditionType =
  | 'output_contains'
  | 'output_not_contains'
  | 'previous_step_succeeded'
  | 'always';

export interface RunbookStepCondition {
  type: RunbookConditionType;
  value?: string;
}

export interface RunbookStep {
  order: number;
  name: string;
  prompt: string;
  success_condition?: string;
  on_failure: RunbookFailureAction;
  max_retries: number;
  timeout_seconds: number;
  requires_approval: boolean;
  condition?: RunbookStepCondition;
}

export interface Runbook {
  id: string;
  tenant_id: string;
  name: string;
  description?: string;
  steps: RunbookStep[];
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export type RunbookTrigger = 'manual' | 'alert' | 'cron';

export type RunbookExecutionStatus =
  | 'running'
  | 'completed'
  | 'failed'
  | 'paused'
  | 'cancelled';

export type RunbookStepStatus =
  | 'pending'
  | 'running'
  | 'success'
  | 'failure'
  | 'skipped'
  | 'waiting_approval';

export interface StepResult {
  step_order: number;
  status: RunbookStepStatus;
  output?: string;
  command_id?: string;
  started_at?: string;
  completed_at?: string;
  error?: string;
}

export interface RunbookExecution {
  id: string;
  runbook_id: string;
  agent_id: string;
  tenant_id: string;
  trigger: RunbookTrigger;
  trigger_id?: string | null;
  status: RunbookExecutionStatus;
  current_step: number;
  step_results: StepResult[];
  started_at: string;
  completed_at?: string | null;
}
