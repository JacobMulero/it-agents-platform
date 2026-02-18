import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { setupIntegrationDb, seedTenant, seedAgent, cleanupTenant } from '../helpers/integration-setup.js';
import { insertAlertRule } from '../../repositories/alert-rules-repository.js';
import {
  insertAlert,
  findAlertById,
  listAlerts,
  updateAlert,
  findActiveAlertByRuleAndAgent,
} from '../../repositories/alerts-repository.js';

const DB_URL = process.env.DATABASE_URL ?? 'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';
const itReal = DB_URL ? it : it.skip;

const TEST_TENANT = 'eeeeeeee-0000-0000-0000-111111111111';

describe('alerts-repository integration', () => {
  let pool: pg.Pool;
  let agentId: string;
  let ruleId: string;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, TEST_TENANT, { name: 'Alerts Test Tenant' });
    const agent = await seedAgent(pool, TEST_TENANT, { name: 'alert-test-agent', status: 'online' });
    agentId = agent.id;

    const rule = await insertAlertRule(pool, TEST_TENANT, {
      agent_id: agentId,
      name: 'Test Rule',
      metric_name: 'cpu.usage_percent',
      type: 'threshold',
      condition: { type: 'threshold', operator: '>', value: 90 },
      duration_seconds: 60,
      severity: 'critical',
    });
    ruleId = rule.id;
  });

  afterAll(async () => {
    const client = await pool.connect();
    try {
      await client.query('DELETE FROM alerts WHERE tenant_id = $1', [TEST_TENANT]);
      await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [TEST_TENANT]);
    } finally {
      client.release();
    }
    await cleanupTenant(pool, TEST_TENANT);
    await pool.end();
  });

  itReal('should insert an alert with ai_analysis null by default', async () => {
    const alert = await insertAlert(pool, TEST_TENANT, {
      tenant_id: TEST_TENANT,
      agent_id: agentId,
      rule_id: ruleId,
      severity: 'critical',
      metric_name: 'cpu.usage_percent',
      metric_value: 95.5,
      threshold_value: 90,
      message: 'CPU usage is above 90%',
    });

    expect(alert.id).toBeDefined();
    expect(alert.status).toBe('active');
    expect(alert.ai_analysis).toBeNull();
    expect(alert.analyzed_at).toBeNull();
    expect(alert.metric_value).toBe(95.5);
  });

  itReal('should update alert status from active to resolved', async () => {
    const alert = await insertAlert(pool, TEST_TENANT, {
      tenant_id: TEST_TENANT,
      agent_id: agentId,
      rule_id: ruleId,
      severity: 'warning',
      metric_name: 'cpu.usage_percent',
      metric_value: 92,
      message: 'CPU high',
    });

    const resolved = await updateAlert(pool, TEST_TENANT, alert.id, {
      status: 'resolved',
      resolved_at: new Date().toISOString(),
    });

    expect(resolved).not.toBeNull();
    expect(resolved!.status).toBe('resolved');
    expect(resolved!.resolved_at).not.toBeNull();
  });

  itReal('should update alert with ai_analysis text', async () => {
    const alert = await insertAlert(pool, TEST_TENANT, {
      tenant_id: TEST_TENANT,
      agent_id: agentId,
      rule_id: ruleId,
      severity: 'critical',
      metric_name: 'cpu.usage_percent',
      metric_value: 98,
      message: 'CPU very high',
    });

    const now = new Date().toISOString();
    const updated = await updateAlert(pool, TEST_TENANT, alert.id, {
      ai_analysis: 'High CPU caused by runaway process pid 12345',
      analyzed_at: now,
    });

    expect(updated).not.toBeNull();
    expect(updated!.ai_analysis).toBe('High CPU caused by runaway process pid 12345');
    expect(updated!.analyzed_at).not.toBeNull();
  });

  itReal('should find active alert by rule and agent', async () => {
    const alert = await insertAlert(pool, TEST_TENANT, {
      tenant_id: TEST_TENANT,
      agent_id: agentId,
      rule_id: ruleId,
      severity: 'critical',
      metric_name: 'cpu.usage_percent',
      metric_value: 99,
      message: 'Find me',
    });

    const found = await findActiveAlertByRuleAndAgent(pool, TEST_TENANT, ruleId, agentId);

    expect(found).not.toBeNull();
    expect(found!.status).toBe('active');
  });

  itReal('should list alerts filtered by status', async () => {
    const alerts = await listAlerts(pool, TEST_TENANT, { status: 'active' });

    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.every((a) => a.status === 'active')).toBe(true);
  });
});
