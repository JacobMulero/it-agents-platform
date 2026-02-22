export interface AgentStatusChangedEvent {
  agent_id: string;
  tenant_id: string;
  from: string;
  to: string;
  timestamp: string;
}

export interface CommandCompletedEvent {
  command_id: string;
  agent_id: string;
  tenant_id: string;
  status: string;
  timestamp: string;
}

export interface IncidentEvent {
  tenant_id: string;
  incident_id: string;
  severity: string;
  status: string;
  timestamp: string;
}

export interface RecommendationExecutedEvent {
  tenant_id: string;
  diagnostic_id: string;
  recommendation_index: number;
  command_id: string;
  status: 'completed' | 'failed';
  effectiveness: 'resolved' | 'no_change' | 'worsened' | null;
  timestamp: string;
}

export interface AppEvents {
  agent_status_changed: AgentStatusChangedEvent;
  command_completed: CommandCompletedEvent;
  incident_created: IncidentEvent;
  incident_updated: IncidentEvent;
  incident_resolved: IncidentEvent;
  recommendation_executed: RecommendationExecutedEvent;
}
