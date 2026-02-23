import type { AgentStatusEnum } from '../enums/agent-status.js';
import type { AlertSeverity, AlertStatus } from './alert.js';
import type { CommandStatus } from './command.js';

export type SearchType = 'agents' | 'alerts' | 'commands' | 'runbooks' | 'diagnostics';

export type DiagnosticRecordStatus = 'pending' | 'analyzing' | 'completed' | 'failed' | 'timeout';

export interface SearchResultGroup<T> {
  total: number;
  items: T[];
}

export interface SearchAgentResult {
  id: string;
  name: string;
  hostname: string | null;
  ip_address: string | null;
  status: AgentStatusEnum;
  created_at: string;
  highlight: string | null;
}

export interface SearchAlertResult {
  id: string;
  agent_id: string;
  status: AlertStatus;
  severity: AlertSeverity;
  metric_name: string;
  message: string;
  fired_at: string;
  highlight: string | null;
}

export interface SearchCommandResult {
  id: string;
  agent_id: string;
  status: CommandStatus;
  command: string;
  output: string | null;
  created_at: string;
  highlight: string | null;
}

export interface SearchRunbookResult {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  updated_at: string;
  highlight: string | null;
}

export interface SearchDiagnosticResult {
  id: string;
  agent_id: string;
  status: DiagnosticRecordStatus;
  summary: string | null;
  created_at: string;
  highlight: string | null;
}

export interface GlobalSearchResults {
  query: string | null;
  types: SearchType[];
  agents?: SearchResultGroup<SearchAgentResult>;
  alerts?: SearchResultGroup<SearchAlertResult>;
  commands?: SearchResultGroup<SearchCommandResult>;
  runbooks?: SearchResultGroup<SearchRunbookResult>;
  diagnostics?: SearchResultGroup<SearchDiagnosticResult>;
}
