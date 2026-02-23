import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import pg from 'pg';
import request from 'supertest';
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
import { createApprovalRequest } from '../../repositories/approval-request-repository.js';
import {
  createChatIntegrationService,
  buildSlackMessage,
  buildTeamsCard,
} from '../../services/integrations/chat-integration-service.js';

interface SeededUser {
  id: string;
  email: string;
  entra_id: string;
}

async function seedUser(pool: pg.Pool, tenantId: string, email: string): Promise<SeededUser> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<SeededUser>(
      `INSERT INTO users (tenant_id, entra_id, email, display_name, role)
       VALUES ($1, $2, $3, $4, 'operator')
       RETURNING id, email, entra_id`,
      [tenantId, `entra-${email}`, email, email.split('@')[0]],
    );
    return rows[0];
  });
}

async function cleanupChatIntegrations(pool: pg.Pool, tenantId: string): Promise<void> {
  await pool.query('DELETE FROM tenant_chat_integrations WHERE tenant_id = $1', [tenantId]);
}

describeIfDb('HIST-065: integracion Slack/Teams', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Slack Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Slack Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, text: async () => 'ok' })));
    await cleanupChatIntegrations(pool, INTEG_TENANT_A);
    await cleanupChatIntegrations(pool, INTEG_TENANT_B);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('Slack: incoming webhooks, slash commands e interactive messages', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    await seedAgent(pool, INTEG_TENANT_A, { status: 'offline' });

    const approval = await createApprovalRequest(pool, INTEG_TENANT_A, {
      tenant_id: INTEG_TENANT_A,
      agent_id: agent.id,
      action: 'reboot',
      context: { reason: 'cpu high' },
      risk_level: 'high',
      timeout_minutes: 60,
    });

    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, text: async () => 'ok' }));
    const service = createChatIntegrationService({
      pool,
      logger: silentLogger,
      publishToServiceBus,
      fetchFn: fetchMock,
    });

    await service.updateConfig(INTEG_TENANT_A, {
      channel_mode: 'slack',
      slack_webhook_url: 'https://hooks.slack.test/tenant-a',
      slack_channel: '#ops',
      slack_app_token: 'xapp-tenant-a',
    });

    await service.sendNotification({
      tenantId: INTEG_TENANT_A,
      event_type: 'approval.requested',
      title: 'Approval required',
      detail: 'Reboot srv-web-01',
      severity: 'high',
      action_url: 'https://dashboard.test/approvals/1',
      approval_id: approval.id,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const payload = JSON.parse((fetchMock.mock.calls[0][1]?.body as string) ?? '{}');
    expect(payload.blocks?.some((block: { type: string }) => block.type === 'actions')).toBe(true);

    const cmdRes = await request(app)
      .post('/integrations/slack/commands')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ text: 'status' });

    expect(cmdRes.status).toBe(200);
    expect(cmdRes.body.data.text).toMatch(/online/i);
  });

  it('Slack: settings guardan webhook, canal por defecto y app token', async () => {
    const putRes = await request(app)
      .put('/tenant/settings/chat-integrations')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Role', 'admin')
      .send({
        slack_webhook_url: 'https://hooks.slack.test/config',
        slack_channel: '#alerts',
        slack_app_token: 'xapp-config',
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data.slack_webhook_url).toBe('https://hooks.slack.test/config');

    const getRes = await request(app)
      .get('/tenant/settings/chat-integrations')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.slack_channel).toBe('#alerts');
    expect(getRes.body.data.slack_app_token).toBe('xapp-config');
  });

  it('Slack: bloques rich incluyen resumen, severidad coloreada, link y botones', () => {
    const message = buildSlackMessage({
      event_type: 'approval.requested',
      title: 'Approval required',
      detail: 'Reboot srv-web-01',
      severity: 'critical',
      action_url: 'https://dashboard.test/approvals/1',
      approval_id: 'approval-1',
    });

    expect(message.blocks?.length).toBeGreaterThan(0);
    expect(message.attachments?.[0]?.color).toBeDefined();
    expect(message.blocks?.some((block: { type: string }) => block.type === 'actions')).toBe(true);
    const actionBlock = message.blocks?.find((block: { type: string }) => block.type === 'actions');
    expect(actionBlock).toBeDefined();
  });

  it('Teams: Adaptive Cards con botones y commands /agents status', async () => {
    await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, text: async () => 'ok' }));
    const service = createChatIntegrationService({
      pool,
      logger: silentLogger,
      publishToServiceBus,
      fetchFn: fetchMock,
    });

    await service.updateConfig(INTEG_TENANT_A, {
      channel_mode: 'teams',
      teams_webhook_url: 'https://teams.test/webhook',
      teams_channel: 'Ops',
    });

    await service.sendNotification({
      tenantId: INTEG_TENANT_A,
      event_type: 'approval.requested',
      title: 'Approval required',
      detail: 'Reboot srv-web-01',
      severity: 'high',
      action_url: 'https://dashboard.test/approvals/1',
      approval_id: 'approval-1',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const payload = JSON.parse((fetchMock.mock.calls[0][1]?.body as string) ?? '{}');
    expect(payload.attachments?.[0]?.contentType).toContain('adaptive');

    const cmdRes = await request(app)
      .post('/integrations/teams/commands')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ text: 'status' });

    expect(cmdRes.status).toBe(200);
    expect(cmdRes.body.data.text).toMatch(/agents/i);
  });

  it('Teams: settings guardan webhook y canal por defecto', async () => {
    const putRes = await request(app)
      .put('/tenant/settings/chat-integrations')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Role', 'admin')
      .send({
        teams_webhook_url: 'https://teams.test/config',
        teams_channel: 'Alerts',
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data.teams_webhook_url).toBe('https://teams.test/config');

    const getRes = await request(app)
      .get('/tenant/settings/chat-integrations')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.teams_channel).toBe('Alerts');
  });

  it('Teams: Adaptive Cards incluyen titulo, detalle, severidad y botones', () => {
    const card = buildTeamsCard({
      event_type: 'approval.requested',
      title: 'Approval required',
      detail: 'Reboot srv-web-01',
      severity: 'critical',
      action_url: 'https://dashboard.test/approvals/1',
      approval_id: 'approval-1',
    });

    expect(card.body?.some((item: { text?: string }) => item.text?.includes('Approval'))).toBe(true);
    expect(card.body?.some((item: { text?: string }) => item.text?.includes('Reboot'))).toBe(true);
    expect(card.actions?.length).toBeGreaterThanOrEqual(2);
  });

  it('Comun: config permite canal (slack/teams/ambos/ninguno) y override por evento', async () => {
    const putRes = await request(app)
      .put('/tenant/settings/chat-integrations')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Role', 'admin')
      .send({
        channel_mode: 'both',
        event_channels: {
          'alert.critical': { channel_mode: 'slack', slack_channel: '#criticos' },
        },
      });

    expect(putRes.status).toBe(200);

    const getRes = await request(app)
      .get('/tenant/settings/chat-integrations')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.channel_mode).toBe('both');
    expect(getRes.body.data.event_channels['alert.critical'].channel_mode).toBe('slack');
  });

  it('Comun: Approve/Reject desde chat procesa approvals y confirma en respuesta', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'approver@tenant-a.test');
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const approval = await createApprovalRequest(pool, INTEG_TENANT_A, {
      tenant_id: INTEG_TENANT_A,
      agent_id: agent.id,
      action: 'restart',
      context: { reason: 'maintenance' },
      risk_level: 'medium',
      timeout_minutes: 60,
    });

    const actionRes = await request(app)
      .post('/integrations/slack/actions')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id)
      .send({
        approval_id: approval.id,
        decision: 'approved',
      });

    expect(actionRes.status).toBe(200);
    expect(actionRes.body.data.status).toBe('approved');
    expect(actionRes.body.data.message).toMatch(/approved/i);

    const { rows } = await pool.query<{ status: string }>(
      'SELECT status FROM approval_requests WHERE id = $1',
      [approval.id],
    );
    expect(rows[0].status).toBe('approved');
  });

  it('Comun: mensajes incluyen resumen, link al dashboard y botones donde aplica', () => {
    const slack = buildSlackMessage({
      event_type: 'approval.requested',
      title: 'Approval required',
      detail: 'Reboot srv-web-01',
      severity: 'high',
      action_url: 'https://dashboard.test/approvals/1',
      approval_id: 'approval-1',
    });

    const teams = buildTeamsCard({
      event_type: 'approval.requested',
      title: 'Approval required',
      detail: 'Reboot srv-web-01',
      severity: 'high',
      action_url: 'https://dashboard.test/approvals/1',
      approval_id: 'approval-1',
    });

    const slackActions = slack.blocks?.find((block: { type: string }) => block.type === 'actions');
    expect(slackActions).toBeDefined();
    expect(JSON.stringify(slack)).toContain('dashboard.test');
    expect(teams.actions?.some((action: { url?: string }) => action.url === 'https://dashboard.test/approvals/1')).toBe(true);
  });

  it('Comun: soporta alertas criticas, approvals, agent offline e incidentes', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, text: async () => 'ok' }));
    const service = createChatIntegrationService({
      pool,
      logger: silentLogger,
      publishToServiceBus,
      fetchFn: fetchMock,
    });

    await service.updateConfig(INTEG_TENANT_A, {
      channel_mode: 'slack',
      slack_webhook_url: 'https://hooks.slack.test/alerts',
      slack_channel: '#alerts',
    });

    const base = {
      tenantId: INTEG_TENANT_A,
      severity: 'critical',
      action_url: 'https://dashboard.test',
    } as const;

    await service.sendNotification({
      ...base,
      event_type: 'alert.critical',
      title: 'Alerta critica',
      detail: 'CPU > 95%',
    });

    await service.sendNotification({
      ...base,
      event_type: 'approval.requested',
      title: 'Approval requerido',
      detail: 'Reboot',
      approval_id: 'approval-1',
    });

    await service.sendNotification({
      ...base,
      event_type: 'agent.offline',
      title: 'Agent offline',
      detail: 'srv-web-02',
    });

    await service.sendNotification({
      ...base,
      event_type: 'incident.created',
      title: 'Incidente abierto',
      detail: 'Service down',
    });

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('API: POST /integrations/slack/test y /integrations/teams/test verifican configuracion', async () => {
    await request(app)
      .put('/tenant/settings/chat-integrations')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Role', 'admin')
      .send({
        channel_mode: 'both',
        slack_webhook_url: 'https://hooks.slack.test/test',
        teams_webhook_url: 'https://teams.test/test',
      });

    const slackRes = await request(app)
      .post('/integrations/slack/test')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(slackRes.status).toBe(200);
    expect(slackRes.body.data.status).toBe('sent');

    const teamsRes = await request(app)
      .post('/integrations/teams/test')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(teamsRes.status).toBe(200);
    expect(teamsRes.body.data.status).toBe('sent');
  });
});
