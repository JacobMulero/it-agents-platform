/** Execution mode restricting AI capabilities */
export type TaskMode = 'analysis' | 'action' | 'maintenance';

/** Model preference for AI execution */
export type TaskModel = 'fast' | 'standard' | 'deep';

/** Schedule definition - discriminated union */
export type TaskSchedule =
  | { readonly type: 'cron'; readonly value: string }
  | { readonly type: 'every'; readonly value: string }
  | { readonly type: 'at'; readonly value: string };

/** Retry policy for failed task executions */
export interface RetryPolicy {
  readonly max_retries: number;
  readonly backoff_base: number;
  readonly backoff_cap: number;
}

/** A scheduled task containing an AI prompt */
export interface ScheduledTask {
  readonly id: string;
  name: string;
  prompt: string;
  prompt_version: number;
  schedule: TaskSchedule;
  timeout_seconds: number;
  mode: TaskMode;
  model: TaskModel;
  retry_policy: RetryPolicy;
  enabled: boolean;
  last_run_at: string | null;
  last_status: 'success' | 'failure' | null;
  next_run_at: string | null;
  total_runs: number;
  consecutive_failures: number;
}

/** Single finding from AI analysis */
export interface TaskResultFinding {
  item: string;
  detail: string;
}

/** Structured result from AI task execution */
export interface TaskResult {
  summary: string;
  findings: TaskResultFinding[];
  actions_taken: string[];
  recommendations: string[];
  raw_output_truncated?: string;
}

/** Persisted schedule file format */
export interface TaskScheduleFile {
  version: 2;
  synced_at: string | null;
  tasks: ScheduledTask[];
}
