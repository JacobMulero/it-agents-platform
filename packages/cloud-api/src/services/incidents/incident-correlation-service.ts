import type pg from 'pg';
import type { Alert, AlertSeverity } from '@it-agents/shared';
import { appEvents } from '../../events/event-emitter.js';
import { withTenantContext } from '../../db/tenant-context.js';
import {
  createIncident,
  findActiveIncidentByReason,
  listActiveIncidents,
  updateIncident,
} from '../../repositories/incidents-repository.js';
import {
  listAlertsForCorrelation,
  updateAlertsIncidentId,
} from '../../repositories/alerts-repository.js';

const DEFAULT_WINDOW_MINUTES = 5;

export interface IncidentCorrelationDeps {
  pool: pg.Pool;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
  getCorrelationWindowMinutes?: (tenantId: string) => Promise<number>;
  suppressAlertNotifications?: (tenantId: string, alertIds: string[]) => void;
}

function buildCorrelationReason(metricName: string, severity: AlertSeverity): string {
  return `metric_name=${metricName};severity=${severity}`;
}

function buildTitle(metricName: string, agentCount: number): string {
  return `${metricName} en ${agentCount} agents`;
}

async function resolveCorrelationWindowMinutes(
  pool: pg.Pool,
  tenantId: string,
  override?: (tenantId: string) => Promise<number>,
): Promise<number> {
  if (override) {
    const value = await override(tenantId);
    if (Number.isFinite(value) && value > 0) return value;
  }

  const settings = await withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ settings: Record<string, unknown> | null }>(
      'SELECT settings FROM tenants WHERE id = $1',
      [tenantId],
    );
    return rows[0]?.settings ?? null;
  });

  const configured = settings?.incident_correlation_window_minutes;
  if (typeof configured === 'number' && configured > 0) {
    return configured;
  }

  return DEFAULT_WINDOW_MINUTES;
}

function emitIncidentEvent(
  type: 'incident_created' | 'incident_updated' | 'incident_resolved',
  payload: { tenant_id: string; incident_id: string; severity: AlertSeverity; status: string },
): void {
  appEvents.emit(type, {
    tenant_id: payload.tenant_id,
    incident_id: payload.incident_id,
    severity: payload.severity,
    status: payload.status,
    timestamp: new Date().toISOString(),
  });
}

function groupAlerts(alerts: Alert[]): Map<string, Alert[]> {
  const groups = new Map<string, Alert[]>();
  for (const alert of alerts) {
    const key = `${alert.metric_name}::${alert.severity}`;
    const bucket = groups.get(key) ?? [];
    bucket.push(alert);
    groups.set(key, bucket);
  }
  return groups;
}

export async function correlateIncidents(
  deps: IncidentCorrelationDeps,
  tenantId: string,
): Promise<void> {
  const { pool, logger, suppressAlertNotifications } = deps;
  const windowMinutes = await resolveCorrelationWindowMinutes(pool, tenantId, deps.getCorrelationWindowMinutes);
  const since = new Date(Date.now() - windowMinutes * 60 * 1000);

  const alerts = await listAlertsForCorrelation(pool, tenantId, since);
  const groups = groupAlerts(alerts);

  for (const [key, group] of groups.entries()) {
    const separatorIndex = key.lastIndexOf('::');
    const metricName = key.substring(0, separatorIndex);
    const severity = key.substring(separatorIndex + 2);
    const reason = buildCorrelationReason(metricName, severity as AlertSeverity);
    const uniqueAgents = new Set(group.map((alert) => alert.agent_id));

    if (uniqueAgents.size < 2) {
      continue;
    }

    const existing = await findActiveIncidentByReason(pool, tenantId, reason);

    if (!existing) {
      const eligibleAlerts = group.filter((alert) => !alert.incident_id);
      if (eligibleAlerts.length === 0) continue;

      const agentIds = Array.from(new Set(eligibleAlerts.map((alert) => alert.agent_id)));
      const alertIds = eligibleAlerts.map((alert) => alert.id);

      const incident = await createIncident(pool, tenantId, {
        title: buildTitle(metricName, agentIds.length),
        severity: severity as AlertSeverity,
        status: 'active',
        alert_ids: alertIds,
        agent_ids: agentIds,
        correlation_reason: reason,
      });

      await updateAlertsIncidentId(pool, tenantId, incident.id, alertIds);
      suppressAlertNotifications?.(tenantId, alertIds);
      emitIncidentEvent('incident_created', {
        tenant_id: incident.tenant_id,
        incident_id: incident.id,
        severity: incident.severity,
        status: incident.status,
      });
      logger.info('Incident created', { incident_id: incident.id, tenantId });
      continue;
    }

    const newAlerts = group.filter(
      (alert) =>
        (!alert.incident_id || alert.incident_id === existing.id)
        && !existing.alert_ids.includes(alert.id),
    );

    if (newAlerts.length > 0) {
      const mergedAlertIds = Array.from(new Set([...existing.alert_ids, ...newAlerts.map((alert) => alert.id)]));
      const mergedAgentIds = Array.from(new Set([...existing.agent_ids, ...newAlerts.map((alert) => alert.agent_id)]));

      const updated = await updateIncident(pool, tenantId, existing.id, {
        alert_ids: mergedAlertIds,
        agent_ids: mergedAgentIds,
        title: buildTitle(metricName, mergedAgentIds.length),
      });

      await updateAlertsIncidentId(pool, tenantId, existing.id, newAlerts.map((alert) => alert.id));

      if (updated) {
        emitIncidentEvent('incident_updated', {
          tenant_id: updated.tenant_id,
          incident_id: updated.id,
          severity: updated.severity,
          status: updated.status,
        });
      }
    }
  }

  const activeIncidents = await listActiveIncidents(pool, tenantId);
  for (const incident of activeIncidents) {
    const unresolvedCount = await withTenantContext(pool, tenantId, async (client) => {
      const { rows } = await client.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM alerts
         WHERE incident_id = $1 AND status != 'resolved'`,
        [incident.id],
      );
      return rows[0]?.total ?? 0;
    });

    if (unresolvedCount === 0) {
      const resolved = await updateIncident(pool, tenantId, incident.id, {
        status: 'resolved',
        resolved_at: new Date().toISOString(),
      });

      if (resolved) {
        emitIncidentEvent('incident_resolved', {
          tenant_id: resolved.tenant_id,
          incident_id: resolved.id,
          severity: resolved.severity,
          status: resolved.status,
        });
      }
    }
  }
}
