export interface AgentStatusChangedEvent {
  agent_id: string;
  tenant_id: string;
  from: string;
  to: string;
  timestamp: string;
}

export interface AppEvents {
  agent_status_changed: AgentStatusChangedEvent;
}
