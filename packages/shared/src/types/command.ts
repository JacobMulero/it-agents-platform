/** Execution mode: shell command or AI prompt */
export type CommandType = 'command' | 'prompt';

/** Possible states for a command */
export type CommandStatus =
  | 'pending'
  | 'sent'
  | 'running'
  | 'success'
  | 'failure'
  | 'timeout'
  | 'expired'
  | 'cancelled';

/** Command sent from cloud to agent for execution */
export interface CommandPayload {
  /** Unique command identifier */
  readonly id: string;
  /** Target agent identifier */
  readonly agent_id: string;
  /** Command string to execute */
  command: string;
  /** Maximum execution time in seconds */
  timeout_seconds: number;
  /** ISO 8601 timestamp when command was created */
  readonly created_at: string;
  /** Optional metadata for traceability */
  metadata?: Record<string, unknown>;
  /** Execution type: shell command (default) or AI prompt */
  type?: CommandType;
}

/** Result reported by agent after command execution */
export interface CommandResult {
  /** Reference to the command that was executed */
  readonly command_id: string;
  /** Agent that executed the command */
  readonly agent_id: string;
  /** Execution outcome */
  status: CommandStatus;
  /** Command stdout output */
  output: string;
  /** Process exit code */
  exit_code: number;
  /** Error message if status is failure */
  error_message?: string;
  /** ISO 8601 timestamp when execution started */
  started_at: string;
  /** ISO 8601 timestamp when execution completed */
  completed_at: string;
  /** Execution duration in milliseconds */
  duration_ms: number;
}
