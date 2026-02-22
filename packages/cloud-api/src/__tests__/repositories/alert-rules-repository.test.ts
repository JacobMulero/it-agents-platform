import { expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { setupIntegrationDb, seedTenant, seedAgent, cleanupTenant } from '../helpers/integration-setup.js';
import {
  insertAlertRule,
  findAlertRuleById,
  listAlertRules,
  updateAlertRule,
  deleteAlertRule,
} from '../../repositories/alert-rules-repository.js';
import { describeIfDb, itIfDb } from '../helpers/db-availability.js';

const TEST_TENANT_A = 'dddddddd-0000-0000-0000-111111111111';
const TEST_TENANT_B = 'dddddddd-0000-0000-0000-222222222222';

describeIfDb('alert-rules-repository integration', () => {
  let pool: pg.Pool;
  let agentIdA: string;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, TEST_TENANT_A, { name: 'Alert Rules Test Tenant A' });
    await seedTenant(pool, TEST_TENANT_B, { name: 'Alert Rules Test Tenant B' });
    const agentA = await seedAgent(pool, TEST_TENANT_A, { name: 'alert-agent-a', status: 'online' });
    agentIdA = agentA.id;
  });

  afterAll(async () => {
    const client = await pool.connect();
    try {
      await client.query(`DELETE FROM alerts WHERE tenant_id IN ($1, $2)`, [TEST_TENANT_A, TEST_TENANT_B]);
      await client.query(`DELETE FROM alert_rules WHERE tenant_id IN ($1, $2)`, [TEST_TENANT_A, TEST_TENANT_B]);
    } finally {
      client.release();
    }
    await cleanupTenant(pool, TEST_TENANT_A);
    await cleanupTenant(pool, TEST_TENANT_B);
    await pool.end();
  });

  itIfDb('should insert an alert rule with default auto_analyze = false', async () => {
    const rule = await insertAlertRule(pool, TEST_TENANT_A, {
      agent_id: agentIdA,
      name: 'High CPU',
      metric_name: 'cpu.usage_percent',
      type: 'threshold',
      condition: { type: 'threshold', operator: '>', value: 90 },
      duration_seconds: 300,
      severity: 'critical',
    });

    expect(rule.id).toBeDefined();
    expect(rule.name).toBe('High CPU');
    expect(rule.auto_analyze).toBe(false);
    expect(rule.analysis_prompt).toBeNull();
    expect(rule.last_analysis_at).toBeNull();
    expect(rule.remediation_policy).toBe('notify-only');
    expect(rule.remediation_cooldown_minutes).toBe(30);
  });

  itIfDb('should insert a rule with auto_analyze = true and custom prompt', async () => {
    const rule = await insertAlertRule(pool, TEST_TENANT_A, {
      agent_id: agentIdA,
      name: 'High Memory with AI',
      metric_name: 'memory.usage_percent',
      type: 'threshold',
      condition: { type: 'threshold', operator: '>', value: 80 },
      duration_seconds: 60,
      severity: 'warning',
      auto_analyze: true,
      analysis_prompt: 'Check why memory is high on {{agent_id}}',
    });

    expect(rule.auto_analyze).toBe(true);
    expect(rule.analysis_prompt).toBe('Check why memory is high on {{agent_id}}');
  });

  itIfDb('should find alert rule by id within tenant context', async () => {
    const created = await insertAlertRule(pool, TEST_TENANT_A, {
      name: 'Find Me Rule',
      metric_name: 'disk.usage_percent',
      type: 'threshold',
      condition: { type: 'threshold', operator: '>', value: 95 },
      duration_seconds: 30,
      severity: 'info',
    });

    const found = await findAlertRuleById(pool, TEST_TENANT_A, created.id);

    expect(found).not.toBeNull();
    expect(found!.name).toBe('Find Me Rule');
  });

  itIfDb('should not find alert rule of tenant A when querying as tenant B (RLS isolation)', async () => {
    const ruleA = await insertAlertRule(pool, TEST_TENANT_A, {
      name: 'Tenant A Only Rule',
      metric_name: 'cpu.usage_percent',
      type: 'threshold',
      condition: { type: 'threshold', operator: '>', value: 80 },
      duration_seconds: 30,
      severity: 'info',
    });

    const result = await findAlertRuleById(pool, TEST_TENANT_B, ruleA.id);

    expect(result).toBeNull();
  });

  itIfDb('should list only rules for the querying tenant', async () => {
    await insertAlertRule(pool, TEST_TENANT_A, {
      name: 'List Test Rule',
      metric_name: 'network.bytes_in',
      type: 'absence',
      condition: { type: 'absence' },
      duration_seconds: 600,
      severity: 'warning',
    });

    const rulesA = await listAlertRules(pool, TEST_TENANT_A);
    const rulesB = await listAlertRules(pool, TEST_TENANT_B);

    expect(rulesA.length).toBeGreaterThan(0);
    expect(rulesA.every((r) => r.tenant_id === TEST_TENANT_A)).toBe(true);
    expect(rulesB.length).toBe(0);
  });

  itIfDb('should update alert rule fields', async () => {
    const rule = await insertAlertRule(pool, TEST_TENANT_A, {
      name: 'Update Me',
      metric_name: 'cpu.usage_percent',
      type: 'threshold',
      condition: { type: 'threshold', operator: '>', value: 70 },
      duration_seconds: 60,
      severity: 'info',
    });

    const updated = await updateAlertRule(pool, TEST_TENANT_A, rule.id, { enabled: false, severity: 'critical' });

    expect(updated).not.toBeNull();
    expect(updated!.enabled).toBe(false);
    expect(updated!.severity).toBe('critical');
  });

  itIfDb('should delete alert rule', async () => {
    const rule = await insertAlertRule(pool, TEST_TENANT_A, {
      name: 'Delete Me',
      metric_name: 'disk.usage_percent',
      type: 'threshold',
      condition: { type: 'threshold', operator: '>', value: 99 },
      duration_seconds: 30,
      severity: 'critical',
    });

    const deleted = await deleteAlertRule(pool, TEST_TENANT_A, rule.id);
    expect(deleted).toBe(true);

    const found = await findAlertRuleById(pool, TEST_TENANT_A, rule.id);
    expect(found).toBeNull();
  });
});
