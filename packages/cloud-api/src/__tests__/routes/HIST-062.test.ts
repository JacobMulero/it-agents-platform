import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import type { Alert, AlertRule, DiagnosticReport, MetricsBatch } from '@it-agents/shared';
import { createApp } from '../../server.js';
import { describeIfDb } from '../helpers/db-availability.js';
import {
  setupIntegrationDb,
  seedTenant,
  seedAgent,
  cleanupTenant,
  silentLogger,
  createMockPublish,
  INTEG_TENANT_A,
  INTEG_TENANT_B,
} from '../helpers/integration-setup.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { createDiagnostic, saveDiagnosticResult } from '../../repositories/diagnostic-repository.js';
import { AlertAnalysisService } from '../../services/alerts/alert-analysis-service.js';
import { AlertAnalysisHandler } from '../../services/alerts/alert-analysis-handler.js';
import { createSelfHealingOrchestrator } from '../../services/self-healing/self-healing-orchestrator.js';
import { MetricsIngestionService } from '../../services/metrics/metrics-ingestion-service.js';
import { validateMetricsBatch } from '../../services/metrics/metrics-validator.js';
import { bulkInsertMetrics } from '../../repositories/metrics-repository.js';
import {
  insertAIDecisionLog,
  updateAIDecisionFeedback,
  updateLatestAIDecisionResponse,
} from '../../repositories/ai-decision-repository.js';
import { runAIDecisionRetention } from '../../jobs/ai-decision-retention-job.js';
import { getAIDecisionRetentionDays } from '../../services/ai-decisions/ai-decision-service.js';

const REQUIRED_COLUMNS = [
  'id',
  'tenant_id',
  'agent_id',
  'timestamp',
  'decision_type',
  'prompt_sent',
  'response_received',
  'context',
  'decision_made',
  'action_result',
  'model_used',
  'confidence_level',
  'tokens_used',
  'duration_ms',
  'feedback_correct',
  'feedback_comment',
  'feedback_at',
];

async function cleanupAiDecisions(pool: pg.Pool, tenantId: string): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query('DELETE FROM ai_decision_log WHERE tenant_id = $1', [tenantId]);
  });
}

async function seedAlertRule(
  pool: pg.Pool,
  tenantId: string,
  overrides: Partial<{ agent_id: string | null; remediation_runbook_id: string | null; remediation_policy: string; remediation_cooldown_minutes: number }> = {},
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alert_rules
       (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled,
        remediation_runbook_id, remediation_policy, remediation_cooldown_minutes)
     VALUES ($1, $2, $3, $4, 'threshold', $5, 60, 'critical', true, $6, $7, $8)
     RETURNING id`,
    [
      tenantId,
      overrides.agent_id ?? null,
      `Rule ${Math.random().toString(36).slice(2)}`,
      'cpu.usage_percent',
      JSON.stringify({ type: 'threshold', operator: '>', value: 90 }),
      overrides.remediation_runbook_id ?? null,
      overrides.remediation_policy ?? 'notify-only',
      overrides.remediation_cooldown_minutes ?? 30,
    ],
  );
  return rows[0].id;
}

async function seedAlert(
  pool: pg.Pool,
  input: { tenantId: string; agentId: string; ruleId: string; status?: string },
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alerts
       (tenant_id, agent_id, rule_id, severity, metric_name, metric_value, threshold_value, message, fired_at, status)
     VALUES ($1, $2, $3, 'critical', 'cpu.usage_percent', 95, 90, 'CPU high', NOW(), $4)
     RETURNING id`,
    [input.tenantId, input.agentId, input.ruleId, input.status ?? 'active'],
  );
  return rows[0].id;
}

describeIfDb('HIST-062: gobernanza IA trazabilidad', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'AI Governance Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'AI Governance Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupAiDecisions(pool, INTEG_TENANT_A);
    await cleanupAiDecisions(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('Tabla ai_decision_log contiene columnas requeridas', async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'ai_decision_log'`,
    );
    const columns = rows.map((r) => r.column_name);

    for (const col of REQUIRED_COLUMNS) {
      expect(columns).toContain(col);
    }
  });

  it('registra automaticamente decisiones IA para diagnosticos, alertas, self-healing y metricas', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    // Diagnostic report logging
    const diagnostic = await createDiagnostic(pool, INTEG_TENANT_A, agent.id);
    const report: DiagnosticReport = {
      agent_id: agent.id,
      timestamp: new Date().toISOString(),
      duration_ms: 120000,
      model_used: 'gpt-4o-mini',
      summary: 'CPU saturada por proceso nginx',
      sections: [],
      anomalies: [],
      recommendations: [],
      prompt_used: 'Analiza el estado del agente',
      context_hint: 'test',
      partial: false,
    };

    await saveDiagnosticResult(pool, INTEG_TENANT_A, diagnostic.id, report);

    // Alert analysis logging
    const alertRule: AlertRule = {
      id: 'rule-test',
      tenant_id: INTEG_TENANT_A,
      agent_id: agent.id,
      name: 'CPU high',
      metric_name: 'cpu.usage_percent',
      type: 'threshold',
      condition: { type: 'threshold', operator: '>', value: 90 },
      duration_seconds: 60,
      severity: 'critical',
      enabled: true,
      auto_analyze: true,
      analysis_prompt: null,
      last_analysis_at: null,
      remediation_policy: 'notify-only',
      remediation_cooldown_minutes: 30,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const alert: Alert = {
      id: 'alert-test',
      tenant_id: INTEG_TENANT_A,
      agent_id: agent.id,
      rule_id: alertRule.id,
      status: 'active',
      severity: 'critical',
      metric_name: 'cpu.usage_percent',
      metric_value: 95,
      threshold_value: 90,
      message: 'CPU high',
      ai_analysis: null,
      analyzed_at: null,
      analysis_command_id: null,
      remediation_status: null,
      remediation_error: null,
      flap_count: 0,
      fired_at: new Date().toISOString(),
      resolved_at: null,
      resolved_by: null,
      acknowledged_at: null,
      acknowledged_by: null,
      created_at: new Date().toISOString(),
    };

    const analysisService = new AlertAnalysisService(
      {
        sendCommand: async () => ({ id: 'cmd-alert-analysis' }),
        updateRuleLastAnalysis: async () => {},
        updateAlertCommandId: async () => {},
        logger: silentLogger,
        recordDecision: async (input) => {
          await insertAIDecisionLog(pool, input.tenant_id, input);
        },
      },
      { cooldownMs: 0 },
    );

    await analysisService.onAlertFired(alert, alertRule);

    const analysisHandler = new AlertAnalysisHandler({
      updateAlertAnalysis: async () => {},
      logger: silentLogger,
      recordDecisionResponse: async (input) => {
        await updateLatestAIDecisionResponse(pool, input.tenant_id, input.decision_type, input.contextMatch, input.response_received, input.decision_made, input.action_result);
      },
    });

    await analysisHandler.handleCommandResult({
      command_id: 'cmd-alert-analysis',
      source: 'alert_analysis',
      alert_id: alert.id,
      tenant_id: INTEG_TENANT_A,
      status: 'success',
      output: 'Reiniciar servicio nginx',
    });

    // Self-healing logging
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, { agent_id: agent.id, remediation_policy: 'notify-only' });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      aiDecisionLogger: {
        recordDecision: async (input) => {
          await insertAIDecisionLog(pool, input.tenant_id, input);
        },
      },
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    // Metrics AI logging
    const metricsService = new MetricsIngestionService(
      {
        validator: {
          validate: (batch) => validateMetricsBatch(batch, {
            agentExists: async (agentId, tenantId) => {
              const { rowCount } = await pool.query(
                'SELECT 1 FROM agents WHERE id = $1 AND tenant_id = $2',
                [agentId, tenantId],
              );
              return (rowCount ?? 0) > 0;
            },
          }),
        },
        repository: {
          bulkInsert: (tenantId, rows) => bulkInsertMetrics(pool, tenantId, rows),
        },
        logger: silentLogger,
        aiDecisionLogger: {
          recordDecision: async (input) => {
            await insertAIDecisionLog(pool, input.tenant_id, input);
          },
        },
      },
    );

    const metricsBatch: MetricsBatch = {
      agent_id: agent.id,
      tenant_id: INTEG_TENANT_A,
      collected_at: new Date().toISOString(),
      samples: [
        {
          agent_id: agent.id,
          tenant_id: INTEG_TENANT_A,
          name: 'cpu.ai.usage',
          value: 0.9,
          unit: '%',
          timestamp: new Date().toISOString(),
          source: 'ai',
          tags: { scope: 'test' },
          anomalies: ['spike'],
        },
      ],
    };

    await metricsService.ingest(metricsBatch);

    const { rows } = await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      return client.query<{ decision_type: string }>(
        'SELECT decision_type FROM ai_decision_log WHERE tenant_id = $1',
        [INTEG_TENANT_A],
      );
    });

    const types = rows.map((row) => row.decision_type);
    expect(types).toEqual(expect.arrayContaining(['diagnostic', 'alert_analysis', 'self_healing', 'metric_collection']));
  });

  it('API: GET /ai-decisions aplica filtros y paginacion', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await insertAIDecisionLog(pool, INTEG_TENANT_A, {
      agent_id: agent.id,
      decision_type: 'diagnostic',
      prompt_sent: 'diag',
      response_received: 'ok',
      context: { scenario: 'a' },
      decision_made: 'fix',
    });

    await insertAIDecisionLog(pool, INTEG_TENANT_A, {
      agent_id: agent.id,
      decision_type: 'alert_analysis',
      prompt_sent: 'analysis',
      response_received: 'restart',
      context: { scenario: 'b' },
      decision_made: 'restart',
    });

    const res = await request(app)
      .get(`/ai-decisions?decision_type=alert_analysis&agent_id=${agent.id}&limit=1&offset=0`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].decision_type).toBe('alert_analysis');
    expect(res.body.meta.total).toBe(1);
  });

  it('API: POST /ai-decisions/:id/feedback permite marcar decision correcta o incorrecta', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    const entry = await insertAIDecisionLog(pool, INTEG_TENANT_A, {
      agent_id: agent.id,
      decision_type: 'diagnostic',
      prompt_sent: 'diag',
      response_received: 'ok',
      context: { scenario: 'feedback' },
      decision_made: 'noop',
    });

    const res = await request(app)
      .post(`/ai-decisions/${entry.id}/feedback`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ correct: false, comment: 'No era necesario' });

    expect(res.status).toBe(200);
    expect(res.body.data.feedback_correct).toBe(false);
    expect(res.body.data.feedback_comment).toBe('No era necesario');
  });

  it('Estadisticas: % de decisiones correctas vs incorrectas por tipo', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    const diag = await insertAIDecisionLog(pool, INTEG_TENANT_A, {
      agent_id: agent.id,
      decision_type: 'diagnostic',
      prompt_sent: 'diag',
      response_received: 'ok',
      context: { scenario: 'stats' },
      decision_made: 'fix',
    });

    const analysis = await insertAIDecisionLog(pool, INTEG_TENANT_A, {
      agent_id: agent.id,
      decision_type: 'alert_analysis',
      prompt_sent: 'analysis',
      response_received: 'restart',
      context: { scenario: 'stats' },
      decision_made: 'restart',
    });

    await updateAIDecisionFeedback(pool, INTEG_TENANT_A, diag.id, { correct: true, comment: 'Bien' });
    await updateAIDecisionFeedback(pool, INTEG_TENANT_A, analysis.id, { correct: false, comment: 'Mal' });

    const res = await request(app)
      .get('/ai-decisions/stats')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    const diagnosticStats = res.body.data.by_type.find((row: { decision_type: string }) => row.decision_type === 'diagnostic');
    const alertStats = res.body.data.by_type.find((row: { decision_type: string }) => row.decision_type === 'alert_analysis');
    expect(diagnosticStats.correct_pct).toBe(100);
    expect(alertStats.incorrect_pct).toBe(100);
  });

  it('API: GET /ai-decisions/export?format=json devuelve export JSON', async () => {
    await insertAIDecisionLog(pool, INTEG_TENANT_A, {
      agent_id: null,
      decision_type: 'self_healing',
      prompt_sent: 'self',
      response_received: 'ok',
      context: { scenario: 'export' },
      decision_made: 'notify',
    });

    const res = await request(app)
      .get('/ai-decisions/export?format=json')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0].decision_type).toBeDefined();
  });

  it('RLS: cada tenant solo ve sus decisiones IA', async () => {
    await insertAIDecisionLog(pool, INTEG_TENANT_A, {
      agent_id: null,
      decision_type: 'diagnostic',
      prompt_sent: 'tenant-a',
      response_received: 'ok',
      context: { scenario: 'rls' },
      decision_made: 'fix',
    });

    await insertAIDecisionLog(pool, INTEG_TENANT_B, {
      agent_id: null,
      decision_type: 'diagnostic',
      prompt_sent: 'tenant-b',
      response_received: 'ok',
      context: { scenario: 'rls' },
      decision_made: 'fix',
    });

    const res = await request(app)
      .get('/ai-decisions')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    const tenantIds = res.body.data.map((row: { tenant_id: string }) => row.tenant_id);
    expect(tenantIds.every((id: string) => id === INTEG_TENANT_A)).toBe(true);
  });

  it('Retencion minima 2 anos (>= 730 dias)', async () => {
    const retention = await getAIDecisionRetentionDays(pool, INTEG_TENANT_A);
    expect(retention).toBe(730);

    await pool.query(
      `UPDATE tenants
       SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{ai_decision_retention_days}', '100'::jsonb)
       WHERE id = $1`,
      [INTEG_TENANT_A],
    );

    const clamped = await getAIDecisionRetentionDays(pool, INTEG_TENANT_A);
    expect(clamped).toBe(730);

    const oldDate = new Date(Date.now() - 731 * 24 * 60 * 60 * 1000).toISOString();
    await insertAIDecisionLog(pool, INTEG_TENANT_A, {
      agent_id: null,
      decision_type: 'diagnostic',
      prompt_sent: 'old',
      response_received: 'old',
      context: { scenario: 'retention' },
      decision_made: 'old',
      timestamp: oldDate,
    });

    const result = await runAIDecisionRetention({ pool, logger: silentLogger });
    expect(result.deleted).toBeGreaterThanOrEqual(1);
  });
});
