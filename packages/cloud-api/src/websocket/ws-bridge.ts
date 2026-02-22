import type { WsEvent } from '@it-agents/shared';
import { appEvents } from '../events/event-emitter.js';
import type { AppEvents } from '../events/event-types.js';
import type { WsHandler } from './ws-handler.js';

export function registerWsBridge(wsHandler: WsHandler): () => void {
  const handlers: { [K in keyof AppEvents]?: (payload: AppEvents[K]) => void } = {
    command_completed: (payload) => {
      const event: WsEvent = {
        type: 'command_completed',
        commandId: payload.command_id,
        agentId: payload.agent_id,
        status: payload.status,
        exitCode: 0,
        duration: 0,
        timestamp: payload.timestamp,
      };
      wsHandler.broadcast(payload.tenant_id, event);
    },
    agent_status_changed: (payload) => {
      const event: WsEvent = {
        type: 'agent_status_changed',
        agentId: payload.agent_id,
        oldStatus: payload.from,
        newStatus: payload.to,
        timestamp: payload.timestamp,
      };
      wsHandler.broadcast(payload.tenant_id, event);
    },
    incident_created: (payload) => {
      const event: WsEvent = {
        type: 'incident.created',
        incidentId: payload.incident_id,
        severity: payload.severity,
        status: payload.status,
        timestamp: payload.timestamp,
      };
      wsHandler.broadcast(payload.tenant_id, event);
    },
    incident_updated: (payload) => {
      const event: WsEvent = {
        type: 'incident.updated',
        incidentId: payload.incident_id,
        severity: payload.severity,
        status: payload.status,
        timestamp: payload.timestamp,
      };
      wsHandler.broadcast(payload.tenant_id, event);
    },
    incident_resolved: (payload) => {
      const event: WsEvent = {
        type: 'incident.resolved',
        incidentId: payload.incident_id,
        severity: payload.severity,
        status: payload.status,
        timestamp: payload.timestamp,
      };
      wsHandler.broadcast(payload.tenant_id, event);
    },
    recommendation_executed: (payload) => {
      const event: WsEvent = {
        type: 'recommendation.executed',
        diagnosticId: payload.diagnostic_id,
        recommendationIndex: payload.recommendation_index,
        commandId: payload.command_id,
        status: payload.status,
        effectiveness: payload.effectiveness,
        timestamp: payload.timestamp,
      };
      wsHandler.broadcast(payload.tenant_id, event);
    },
  };

  for (const [event, handler] of Object.entries(handlers)) {
    appEvents.on(event as keyof AppEvents, handler as (payload: AppEvents[keyof AppEvents]) => void);
  }

  return () => {
    for (const [event, handler] of Object.entries(handlers)) {
      appEvents.off(event as keyof AppEvents, handler as (payload: AppEvents[keyof AppEvents]) => void);
    }
  };
}
