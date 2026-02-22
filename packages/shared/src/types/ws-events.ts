export interface AgentStatusChangedEvent {
  type: 'agent_status_changed';
  agentId: string;
  oldStatus: string;
  newStatus: string;
  timestamp: string;
}

export interface NewAlertEvent {
  type: 'new_alert';
  alertId: string;
  agentId: string;
  rule: string;
  severity: string;
  message: string;
  timestamp: string;
}

export interface ApprovalRequestedEvent {
  type: 'approval_requested';
  requestId: string;
  agentId: string;
  action: string;
  riskLevel: string;
  timeout: number;
  timestamp: string;
}

export interface CommandCompletedEvent {
  type: 'command_completed';
  commandId: string;
  agentId: string;
  status: string;
  exitCode: number;
  duration: number;
  timestamp: string;
}

export interface IncidentCreatedEvent {
  type: 'incident.created';
  incidentId: string;
  severity: string;
  status: string;
  timestamp: string;
}

export interface IncidentUpdatedEvent {
  type: 'incident.updated';
  incidentId: string;
  severity: string;
  status: string;
  timestamp: string;
}

export interface IncidentResolvedEvent {
  type: 'incident.resolved';
  incidentId: string;
  severity: string;
  status: string;
  timestamp: string;
}

export interface RecommendationExecutedEvent {
  type: 'recommendation.executed';
  diagnosticId: string;
  recommendationIndex: number;
  commandId: string;
  status: 'completed' | 'failed';
  effectiveness: 'resolved' | 'no_change' | 'worsened' | null;
  timestamp: string;
}

export type WsEvent =
  | AgentStatusChangedEvent
  | NewAlertEvent
  | ApprovalRequestedEvent
  | CommandCompletedEvent
  | IncidentCreatedEvent
  | IncidentUpdatedEvent
  | IncidentResolvedEvent
  | RecommendationExecutedEvent;

export type WsEventType = WsEvent['type'];
