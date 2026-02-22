import { expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { setupIntegrationDb, seedTenant, seedAgent, cleanupTenant } from '../helpers/integration-setup.js';
import {
  createApprovalRequest,
  findApprovalById,
  findPendingByTenant,
  updateDecision,
  findByAgent,
} from '../../repositories/approval-request-repository.js';
import { describeIfDb, itIfDb } from '../helpers/db-availability.js';

const TEST_TENANT = 'ffffffff-0000-0000-0000-111111111111';

describeIfDb('approval-request-repository integration', () => {
  let pool: pg.Pool;
  let agentId: string;
  let userId: string;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, TEST_TENANT, { name: 'Approval Test Tenant' });
    const agent = await seedAgent(pool, TEST_TENANT, { name: 'approval-agent', status: 'online' });
    agentId = agent.id;
    // Seed a test user for decided_by FK
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (tenant_id, entra_id, email, display_name, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (entra_id) DO UPDATE SET email = EXCLUDED.email
       RETURNING id`,
      [TEST_TENANT, 'approval-test-user', 'test@approval.test', 'Test User', 'operator'],
    );
    userId = rows[0].id;
  });

  afterAll(async () => {
    const client = await pool.connect();
    try {
      await client.query('DELETE FROM approval_requests WHERE tenant_id = $1', [TEST_TENANT]);
      await client.query('DELETE FROM users WHERE tenant_id = $1', [TEST_TENANT]);
    } finally {
      client.release();
    }
    await cleanupTenant(pool, TEST_TENANT);
    await pool.end();
  });

  itIfDb('should create an approval request with pending status', async () => {
    const result = await createApprovalRequest(pool, TEST_TENANT, {
      agent_id: agentId,
      tenant_id: TEST_TENANT,
      action: 'rm -rf /tmp/old-logs',
      context: { reason: 'disk cleanup', triggered_by: 'cron' },
      risk_level: 'high',
      timeout_minutes: 30,
    });
    expect(result.id).toBeDefined();
    expect(result.status).toBe('pending');
    expect(result.risk_level).toBe('high');
    expect(result.action).toBe('rm -rf /tmp/old-logs');
  });

  itIfDb('should find by id', async () => {
    const created = await createApprovalRequest(pool, TEST_TENANT, {
      agent_id: agentId,
      tenant_id: TEST_TENANT,
      action: 'restart nginx',
      context: {},
      risk_level: 'medium',
      timeout_minutes: 15,
    });
    const found = await findApprovalById(pool, TEST_TENANT, created.id);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(created.id);
  });

  itIfDb('should find pending by tenant', async () => {
    const pending = await findPendingByTenant(pool, TEST_TENANT);
    expect(pending.length).toBeGreaterThan(0);
    pending.forEach((req) => {
      expect(req.status).toBe('pending');
      expect(req.tenant_id).toBe(TEST_TENANT);
    });
  });

  itIfDb('should update decision atomically (approve)', async () => {
    const created = await createApprovalRequest(pool, TEST_TENANT, {
      agent_id: agentId,
      tenant_id: TEST_TENANT,
      action: 'update packages',
      context: {},
      risk_level: 'low',
      timeout_minutes: 60,
    });
    const updated = await updateDecision(pool, TEST_TENANT, created.id, {
      status: 'approved',
      decided_by: userId,
      decision_comment: 'Looks safe',
    });
    expect(updated).not.toBeNull();
    expect(updated!.status).toBe('approved');
    expect(updated!.decision_comment).toBe('Looks safe');
  });

  itIfDb('should return null when updating already-decided request (race condition)', async () => {
    const created = await createApprovalRequest(pool, TEST_TENANT, {
      agent_id: agentId,
      tenant_id: TEST_TENANT,
      action: 'test race',
      context: {},
      risk_level: 'low',
      timeout_minutes: 60,
    });
    // First decision succeeds
    await updateDecision(pool, TEST_TENANT, created.id, {
      status: 'approved',
      decided_by: userId,
      decision_comment: 'OK',
    });
    // Second decision fails (already approved)
    const second = await updateDecision(pool, TEST_TENANT, created.id, {
      status: 'rejected',
      decided_by: userId,
      decision_comment: 'Too late',
    });
    expect(second).toBeNull();
  });

  itIfDb('should find by agent with pagination', async () => {
    const results = await findByAgent(pool, TEST_TENANT, agentId, { limit: 5, offset: 0 });
    expect(results.length).toBeGreaterThan(0);
    results.forEach((req) => {
      expect(req.agent_id).toBe(agentId);
    });
  });
});
