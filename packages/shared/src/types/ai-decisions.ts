export type AIDecisionType = 'diagnostic' | 'alert_analysis' | 'self_healing' | 'metric_collection';

export interface AIDecisionLogEntry {
  id: string;
  tenant_id: string;
  agent_id: string | null;
  timestamp: string;
  decision_type: AIDecisionType;
  prompt_sent: string;
  response_received: string | null;
  context: Record<string, unknown>;
  decision_made: string | null;
  action_result: string | null;
  model_used: string | null;
  confidence_level: number | null;
  tokens_used: number | null;
  duration_ms: number | null;
  feedback_correct: boolean | null;
  feedback_comment: string | null;
  feedback_at: string | null;
}

export interface AIDecisionFilters {
  decision_type?: AIDecisionType;
  agent_id?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface AIDecisionFeedbackInput {
  correct: boolean;
  comment?: string;
}

export interface AIDecisionStatsRow {
  decision_type: AIDecisionType;
  total: number;
  correct: number;
  incorrect: number;
  correct_pct: number;
  incorrect_pct: number;
}

export interface AIDecisionStats {
  by_type: AIDecisionStatsRow[];
}
