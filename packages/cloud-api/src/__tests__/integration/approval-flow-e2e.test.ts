import { it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import pg from 'pg';
import {
  setupIntegrationDb,
  seedTenant,
  seedAgent,
  cleanupTenant,
  silentLogger,
  INTEG_TENANT_A,
} from '../helpers/integration-setup.js';
import {
  createApprovalRequest,
  findApprovalById,
  findPendingByTenant,
  updateDecision,
} from '../../repositories/approval-request-repository.js';
import { handleApprovalRequestMessage } from '../../handlers/approval-request-handler.js';
import { processDecision } from '../../services/approval-flow-service.js';
import { expireApprovals } from '../../jobs/expire-approvals.js';
import { describeIfDb } from '../helpers/db-availability.js';

describeIfDb('integration: approval-flow-e2e', () => {
  let pool: pg.Pool;
  let agentA: { id: string };
  let userId: string;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Approval Tenant' });
    agentA = await seedAgent(pool, INTEG_TENANT_A, {
      name: 'srv-approval-01',
      status: 'online',
    });
    // Seed a user for decided_by FK
    const { rows } = await pool.query(
      `INSERT INTO users (tenant_id, entra_id, email, display_name, role)
       VALUES ($1, 'entra-approval-user', 'approval@test.local', 'Approval User', 'admin')
       ON CONFLICT (entra_id) DO UPDATE SET email = EXCLUDED.email
       RETURNING id`,
      [INTEG_TENANT_A],
    );
    userId = rows[0].id;
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM approval_requests WHERE tenant_id = $1', [INTEG_TENANT_A]);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await pool.end();
  });

  it('1. Full flow: request -> approve -> decision sent', async () => {
    const mockPublish = vi.fn().mockResolvedValue(undefined);
    const mockEmitWs = vi.fn();

    // Step 1: Agent sends approval_request via SB -> handler creates in DB
    await handleApprovalRequestMessage(
      {
        body: {
          type: 'approval_request',
          request_id: 'req-e2e-1',
          agent_id: agentA.id,
          tenant_id: INTEG_TENANT_A,
          action: 'disk-cleanup /tmp',
          context: { trigger: 'cron', disk_pct: 92 },
          risk_level: 'high',
          timeout_minutes: 60,
        },
      },
      {
        createApprovalRequest: (tenantId, input) => createApprovalRequest(pool, tenantId, input),
        emitWsEvent: mockEmitWs,
        logger: silentLogger,
      },
    );

    // Verify DB record created
    const pending = await findPendingByTenant(pool, INTEG_TENANT_A);
    expect(pending).toHaveLength(1);
    expect(pending[0].action).toBe('disk-cleanup /tmp');
    expect(pending[0].risk_level).toBe('high');
    expect(pending[0].status).toBe('pending');

    // Verify WS event emitted
    expect(mockEmitWs).toHaveBeenCalledWith(
      INTEG_TENANT_A,
      expect.objectContaining({
        type: 'approval_requested',
        action: 'disk-cleanup /tmp',
        riskLevel: 'high',
      }),
    );

    // Step 2: Operator approves via processDecision
    const approvalId = pending[0].id;
    const result = await processDecision(
      {
        updateDecision: (tenantId, reqId, input) => updateDecision(pool, tenantId, reqId, input),
        findApprovalById: (tenantId, reqId) => findApprovalById(pool, tenantId, reqId),
        publishToServiceBus: mockPublish,
        logger: silentLogger,
      },
      {
        tenantId: INTEG_TENANT_A,
        requestId: approvalId,
        decision: 'approved',
        decidedBy: userId,
      },
    );

    expect(result.ok).toBe(true);

    // Verify SB message sent to agent
    expect(mockPublish).toHaveBeenCalledWith('agent-commands', {
      type: 'approval_decision',
      request_id: approvalId,
      decision: 'approved',
      decided_by: userId,
      comment: undefined,
    });

    // Verify DB updated
    const updated = await findApprovalById(pool, INTEG_TENANT_A, approvalId);
    expect(updated!.status).toBe('approved');
    expect(updated!.decided_by).toBe(userId);
  });

  it('2. Full flow: request -> reject -> agent notified', async () => {
    const mockPublish = vi.fn().mockResolvedValue(undefined);

    // Create request directly
    const created = await createApprovalRequest(pool, INTEG_TENANT_A, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      action: 'restart nginx',
      context: { reason: 'high load' },
      risk_level: 'critical',
      timeout_minutes: 30,
    });

    const result = await processDecision(
      {
        updateDecision: (tenantId, reqId, input) => updateDecision(pool, tenantId, reqId, input),
        findApprovalById: (tenantId, reqId) => findApprovalById(pool, tenantId, reqId),
        publishToServiceBus: mockPublish,
        logger: silentLogger,
      },
      {
        tenantId: INTEG_TENANT_A,
        requestId: created.id,
        decision: 'rejected',
        decidedBy: userId,
        comment: 'Too risky during peak hours',
      },
    );

    expect(result.ok).toBe(true);
    expect(mockPublish).toHaveBeenCalledWith('agent-commands', expect.objectContaining({
      type: 'approval_decision',
      decision: 'rejected',
      comment: 'Too risky during peak hours',
    }));

    const updated = await findApprovalById(pool, INTEG_TENANT_A, created.id);
    expect(updated!.status).toBe('rejected');
    expect(updated!.decision_comment).toBe('Too risky during peak hours');
  });

  it('3. Race condition: double decision on same request', async () => {
    const mockPublish = vi.fn().mockResolvedValue(undefined);
    const flowDeps = {
      updateDecision: (tenantId: string, reqId: string, input: any) => updateDecision(pool, tenantId, reqId, input),
      findApprovalById: (tenantId: string, reqId: string) => findApprovalById(pool, tenantId, reqId),
      publishToServiceBus: mockPublish,
      logger: silentLogger,
    };

    const created = await createApprovalRequest(pool, INTEG_TENANT_A, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      action: 'test-race',
      context: {},
      risk_level: 'medium',
      timeout_minutes: 60,
    });

    // First decision succeeds
    const r1 = await processDecision(flowDeps, {
      tenantId: INTEG_TENANT_A,
      requestId: created.id,
      decision: 'approved',
      decidedBy: userId,
    });
    expect(r1.ok).toBe(true);

    // Second decision fails
    const r2 = await processDecision(flowDeps, {
      tenantId: INTEG_TENANT_A,
      requestId: created.id,
      decision: 'rejected',
      decidedBy: userId,
    });
    expect(r2.ok).toBe(false);
    expect(r2.ok === false && r2.error).toBe('already_decided');
  });

  it('4. Expiration flow: expired requests cannot be decided', async () => {
    const mockPublish = vi.fn().mockResolvedValue(undefined);

    const created = await createApprovalRequest(pool, INTEG_TENANT_A, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      action: 'expired-test',
      context: {},
      risk_level: 'low',
      timeout_minutes: 1,
    });

    // Manually set timeout to past
    await pool.query(
      "UPDATE approval_requests SET timeout_at = NOW() - interval '1 second' WHERE id = $1",
      [created.id],
    );

    // Run expiration
    await expireApprovals({ pool, logger: silentLogger });

    // Verify expired
    const expired = await findApprovalById(pool, INTEG_TENANT_A, created.id);
    expect(expired!.status).toBe('expired');

    // Try to decide on expired request
    const result = await processDecision(
      {
        updateDecision: (tenantId, reqId, input) => updateDecision(pool, tenantId, reqId, input),
        findApprovalById: (tenantId, reqId) => findApprovalById(pool, tenantId, reqId),
        publishToServiceBus: mockPublish,
        logger: silentLogger,
      },
      {
        tenantId: INTEG_TENANT_A,
        requestId: created.id,
        decision: 'approved',
        decidedBy: userId,
      },
    );

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toBe('request_expired');
    expect(mockPublish).not.toHaveBeenCalled();
  });
});
