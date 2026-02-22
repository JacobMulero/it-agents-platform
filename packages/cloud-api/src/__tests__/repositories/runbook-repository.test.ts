import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import {
  setupIntegrationDb,
  seedTenant,
  seedAgent,
  cleanupTenant,
} from '../helpers/integration-setup.js';
import {
  createRunbook,
  listRunbooks,
  createRunbookExecution,
  updateRunbookExecutionStatus,
  listRunbookExecutions,
} from '../../repositories/runbook-repository.js';

const DB_URL =
  process.env.DATABASE_URL ??
  'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';
const itReal = DB_URL ? it : it.skip;

const TEST_TENANT_A = 'bbbbbbbb-0000-0000-0000-111111111111';
const TEST_TENANT_B = 'bbbbbbbb-0000-0000-0000-222222222222';

describe('HIST-053 runbook-repository integration', () => {
  let pool: pg.Pool;
  let agentIdA: string;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, TEST_TENANT_A, { name: 'Runbook Test Tenant A' });
    await seedTenant(pool, TEST_TENANT_B, { name: 'Runbook Test Tenant B' });
    const agentA = await seedAgent(pool, TEST_TENANT_A, {
      name: 'runbook-agent-a',
      status: 'online',
    });
    agentIdA = agentA.id;
  });

  afterAll(async () => {
    const client = await pool.connect();
    try {
      await client.query(
        'DELETE FROM runbook_executions WHERE tenant_id IN ($1, $2)',
        [TEST_TENANT_A, TEST_TENANT_B],
      );
      await client.query('DELETE FROM runbooks WHERE tenant_id IN ($1, $2)', [
        TEST_TENANT_A,
        TEST_TENANT_B,
      ]);
    } finally {
      client.release();
    }
    await cleanupTenant(pool, TEST_TENANT_A);
    await cleanupTenant(pool, TEST_TENANT_B);
    await pool.end();
  });

  itReal('should reject insert without tenant context (RLS)', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_user');
      await expect(
        client.query(
          `INSERT INTO runbooks (tenant_id, name, description, steps, enabled)
           VALUES ($1, $2, $3, $4, $5)`,
          [TEST_TENANT_A, 'No Tenant Context', null, JSON.stringify([]), true],
        ),
      ).rejects.toBeDefined();
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  itReal('should insert runbook with valid steps', async () => {
    const runbook = await createRunbook(pool, TEST_TENANT_A, {
      name: 'Disk cleanup',
      description: 'Clean temp files',
      steps: [
        {
          order: 1,
          name: 'Check disk',
          prompt: 'df -h',
          on_failure: 'stop',
          max_retries: 3,
          timeout_seconds: 300,
          requires_approval: false,
          condition: { type: 'always' },
        },
      ],
      enabled: true,
    });

    expect(runbook.id).toBeDefined();
    expect(runbook.steps).toHaveLength(1);
  });

  itReal(
    'should not list runbooks across tenants (RLS isolation)',
    async () => {
      await createRunbook(pool, TEST_TENANT_A, {
        name: 'Tenant A Runbook',
        description: 'A only',
        steps: [
          {
            order: 1,
            name: 'Step A',
            prompt: 'echo A',
            on_failure: 'stop',
            max_retries: 3,
            timeout_seconds: 300,
            requires_approval: false,
            condition: { type: 'always' },
          },
        ],
        enabled: true,
      });

      await createRunbook(pool, TEST_TENANT_B, {
        name: 'Tenant B Runbook',
        description: 'B only',
        steps: [
          {
            order: 1,
            name: 'Step B',
            prompt: 'echo B',
            on_failure: 'stop',
            max_retries: 3,
            timeout_seconds: 300,
            requires_approval: false,
            condition: { type: 'always' },
          },
        ],
        enabled: true,
      });

      const listA = await listRunbooks(pool, TEST_TENANT_A);
      const listB = await listRunbooks(pool, TEST_TENANT_B);

      expect(listA.rows.every((r) => r.tenant_id === TEST_TENANT_A)).toBe(true);
      expect(listB.rows.every((r) => r.tenant_id === TEST_TENANT_B)).toBe(true);
    },
  );

  itReal('should insert runbook execution linked to runbook', async () => {
    const runbook = await createRunbook(pool, TEST_TENANT_A, {
      name: 'Execution Runbook',
      description: 'Exec',
      steps: [
        {
          order: 1,
          name: 'Run',
          prompt: 'echo ok',
          on_failure: 'stop',
          max_retries: 3,
          timeout_seconds: 300,
          requires_approval: false,
          condition: { type: 'always' },
        },
      ],
      enabled: true,
    });

    const execution = await createRunbookExecution(pool, TEST_TENANT_A, {
      runbook_id: runbook.id,
      agent_id: agentIdA,
      trigger: 'manual',
      status: 'running',
      current_step: 0,
      step_results: [],
    });

    expect(execution.id).toBeDefined();
    expect(execution.runbook_id).toBe(runbook.id);
  });

  itReal('should update execution status and set completed_at', async () => {
    const runbook = await createRunbook(pool, TEST_TENANT_A, {
      name: 'Completion Runbook',
      description: 'Completion',
      steps: [
        {
          order: 1,
          name: 'Done',
          prompt: 'echo done',
          on_failure: 'stop',
          max_retries: 3,
          timeout_seconds: 300,
          requires_approval: false,
          condition: { type: 'always' },
        },
      ],
      enabled: true,
    });

    const execution = await createRunbookExecution(pool, TEST_TENANT_A, {
      runbook_id: runbook.id,
      agent_id: agentIdA,
      trigger: 'manual',
      status: 'running',
      current_step: 0,
      step_results: [],
    });

    const updated = await updateRunbookExecutionStatus(
      pool,
      TEST_TENANT_A,
      execution.id,
      'completed',
    );
    expect(updated?.status).toBe('completed');
    expect(updated?.completed_at).toBeTruthy();
  });

  itReal('should list execution history with filters', async () => {
    const runbook = await createRunbook(pool, TEST_TENANT_A, {
      name: 'History Runbook',
      description: 'History',
      steps: [
        {
          order: 1,
          name: 'Run',
          prompt: 'echo history',
          on_failure: 'stop',
          max_retries: 3,
          timeout_seconds: 300,
          requires_approval: false,
          condition: { type: 'always' },
        },
      ],
      enabled: true,
    });

    const executionRunning = await createRunbookExecution(pool, TEST_TENANT_A, {
      runbook_id: runbook.id,
      agent_id: agentIdA,
      trigger: 'manual',
      status: 'running',
      current_step: 0,
      step_results: [],
    });

    await updateRunbookExecutionStatus(
      pool,
      TEST_TENANT_A,
      executionRunning.id,
      'completed',
    );

    const { rows, total } = await listRunbookExecutions(
      pool,
      TEST_TENANT_A,
      runbook.id,
      { status: 'completed', agent_id: agentIdA },
    );

    expect(total).toBeGreaterThan(0);
    expect(rows.every((r) => r.status === 'completed')).toBe(true);
    expect(rows.every((r) => r.agent_id === agentIdA)).toBe(true);
  });
});
