import type pg from 'pg';
import type { IncidentStatus, AlertSeverity } from '@it-agents/shared';
import {
  listIncidents as listIncidentsRepo,
  findIncidentById,
  updateIncident,
} from '../../repositories/incidents-repository.js';
import { listAlertsByIncidentId } from '../../repositories/alerts-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';

export interface IncidentServiceDeps {
  pool: pg.Pool;
}

export interface IncidentDetail {
  id: string;
  tenant_id: string;
  title: string;
  severity: AlertSeverity;
  status: IncidentStatus;
  alert_ids: string[];
  agent_ids: string[];
  correlation_reason: string;
  created_at: string;
  resolved_at: string | null;
  alerts: unknown[];
  agents: unknown[];
  timeline: unknown[];
}

interface TimelineEvent {
  type: 'alert_fired' | 'alert_resolved';
  alert_id: string;
  agent_id: string;
  timestamp: string;
  message: string;
}

function buildTimeline(alerts: { id: string; agent_id: string; fired_at: string; resolved_at: string | null; message: string }[]): TimelineEvent[] {
  const timeline: TimelineEvent[] = [];
  for (const alert of alerts) {
    timeline.push({
      type: 'alert_fired',
      alert_id: alert.id,
      agent_id: alert.agent_id,
      timestamp: alert.fired_at,
      message: alert.message,
    });
    if (alert.resolved_at) {
      timeline.push({
        type: 'alert_resolved',
        alert_id: alert.id,
        agent_id: alert.agent_id,
        timestamp: alert.resolved_at,
        message: alert.message,
      });
    }
  }

  timeline.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  return timeline;
}

export async function listIncidents(
  deps: IncidentServiceDeps,
  tenantId: string,
  opts: { status?: IncidentStatus; severity?: AlertSeverity; created_after?: string; created_before?: string; limit?: number; offset?: number } = {},
) {
  return listIncidentsRepo(deps.pool, tenantId, opts);
}

export async function getIncidentDetail(
  deps: IncidentServiceDeps,
  tenantId: string,
  incidentId: string,
): Promise<IncidentDetail | null> {
  const incident = await findIncidentById(deps.pool, tenantId, incidentId);
  if (!incident) return null;

  const alerts = await listAlertsByIncidentId(deps.pool, tenantId, incidentId);

  const agents = await withTenantContext(deps.pool, tenantId, async (client) => {
    if (incident.agent_ids.length === 0) return [];
    const { rows } = await client.query(
      'SELECT id, name, hostname, status FROM agents WHERE id = ANY($1::uuid[])',
      [incident.agent_ids],
    );
    return rows;
  });

  return {
    ...incident,
    alerts,
    agents,
    timeline: buildTimeline(alerts.map((alert) => ({
      id: alert.id,
      agent_id: alert.agent_id,
      fired_at: alert.fired_at,
      resolved_at: alert.resolved_at,
      message: alert.message,
    }))),
  };
}

export async function acknowledgeIncident(
  deps: IncidentServiceDeps,
  tenantId: string,
  incidentId: string,
) {
  const incident = await findIncidentById(deps.pool, tenantId, incidentId);
  if (!incident) return null;

  if (incident.status === 'resolved') return incident;

  return updateIncident(deps.pool, tenantId, incidentId, { status: 'acknowledged' });
}
