import { it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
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
import {
  enqueueCommand,
  getPendingCommands,
  type CommandQueueDeps,
} from '../../services/command-queue-service.js';
import { processCommandResult } from '../../services/command-result-service.js';
import { cancelCommand } from '../../repositories/command-repository.js';
import { expireCommands } from '../../jobs/command-expiry-job.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { describeIfDb } from '../helpers/db-availability.js';

describeIfDb('integration: command-lifecycle', () => {
  let pool: pg.Pool;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;
  let queueDeps: CommandQueueDeps;
  let agentA: { id: string };

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Cmd Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Cmd Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    queueDeps = { pool, publishToServiceBus, logger: silentLogger };

    // Clean commands and agents between tests
    const client = await pool.connect();
    try {
      await client.query('DELETE FROM commands WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
      await client.query('DELETE FROM agent_configurations WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
      await client.query('DELETE FROM agents WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    } finally {
      client.release();
    }

    agentA = await seedAgent(pool, INTEG_TENANT_A, {
      name: 'srv-prod-web-01',
      hostname: 'srv-prod-web-01.empresa.local',
      status: 'online',
    });
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('1. Enqueue hostname → resultado exitoso', async () => {
    const { command, created } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'hostname',
    });

    expect(created).toBe(true);
    expect(command.status).toBe('pending');
    expect(command.agent_id).toBe(agentA.id);

    // Process result
    const processResult = await processCommandResult(
      {
        command_id: command.id,
        agent_id: agentA.id,
        status: 'success',
        output: 'srv-prod-web-01.empresa.local\n',
        exit_code: 0,
        started_at: '2026-02-15T10:00:00Z',
        completed_at: '2026-02-15T10:00:00.150Z',
        duration_ms: 150,
      },
      { pool, logger: silentLogger },
    );

    expect(processResult.processed).toBe(true);

    // Verify in DB
    const { rows } = await pool.query('SELECT * FROM commands WHERE id = $1', [command.id]);
    expect(rows[0].status).toBe('success');
    expect(rows[0].output).toBe('srv-prod-web-01.empresa.local\n');
    expect(rows[0].exit_code).toBe(0);
  });

  it('2. Idempotencia por idempotency_key', async () => {
    const { command: first, created: created1 } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'uptime',
      idempotency_key: 'idem-key-001',
    });
    expect(created1).toBe(true);

    const { command: second, created: created2 } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'uptime',
      idempotency_key: 'idem-key-001',
    });
    expect(created2).toBe(false);
    expect(second.id).toBe(first.id);

    // Only 1 command in DB
    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS count FROM commands WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );
    expect(rows[0].count).toBe(1);
  });

  it('3. Timeout y TTL personalizados', async () => {
    const { command } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'long-running-task',
      timeout_seconds: 60,
      ttl_seconds: 120,
    });

    expect(command.timeout_seconds).toBe(60);
    expect(command.ttl_seconds).toBe(120);

    // expires_at should be ~120s from now
    const expiresAt = new Date(command.expires_at).getTime();
    const expectedMin = Date.now() + 110_000;
    const expectedMax = Date.now() + 130_000;
    expect(expiresAt).toBeGreaterThan(expectedMin);
    expect(expiresAt).toBeLessThan(expectedMax);
  });

  it('4. Resultado para comando ya completado', async () => {
    const { command } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'echo done',
    });

    const resultPayload = {
      command_id: command.id,
      agent_id: agentA.id,
      status: 'success' as const,
      output: 'done\n',
      exit_code: 0,
      started_at: '2026-02-15T10:00:00Z',
      completed_at: '2026-02-15T10:00:00.050Z',
      duration_ms: 50,
    };

    // First result succeeds
    const first = await processCommandResult(resultPayload, { pool, logger: silentLogger });
    expect(first.processed).toBe(true);

    // Second result is idempotent
    const second = await processCommandResult(resultPayload, { pool, logger: silentLogger });
    expect(second.processed).toBe(false);
    expect(second.reason).toBe('already_terminal');
  });

  it('5. Output truncado a 64KB', async () => {
    const { command } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'generate-big-output',
    });

    const bigOutput = 'x'.repeat(100 * 1024); // 100KB

    await processCommandResult(
      {
        command_id: command.id,
        agent_id: agentA.id,
        status: 'success',
        output: bigOutput,
        exit_code: 0,
        started_at: '2026-02-15T10:00:00Z',
        completed_at: '2026-02-15T10:00:01Z',
        duration_ms: 1000,
      },
      { pool, logger: silentLogger },
    );

    const { rows } = await pool.query('SELECT output FROM commands WHERE id = $1', [command.id]);
    const storedOutput = rows[0].output as string;
    // 64KB + truncation message
    expect(Buffer.from(storedOutput, 'utf-8').length).toBeLessThanOrEqual(64 * 1024 + 100);
    expect(storedOutput).toContain('[OUTPUT TRUNCATED');
  });

  it('6. Expiración de comandos pendientes', async () => {
    // Create command with ttl=1 second
    const { command } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'will-expire',
      ttl_seconds: 60, // minimum ttl from validation
    });

    // Manually set expires_at to past
    await pool.query(
      "UPDATE commands SET expires_at = NOW() - interval '1 second' WHERE id = $1",
      [command.id],
    );

    const expired = await expireCommands({ pool, logger: silentLogger, checkIntervalMs: 0 });
    expect(expired).toBeGreaterThanOrEqual(1);

    const { rows } = await pool.query('SELECT status FROM commands WHERE id = $1', [command.id]);
    expect(rows[0].status).toBe('expired');
  });

  it('7. Cancelación de comando pendiente', async () => {
    const { command } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'to-cancel',
    });

    const client = await pool.connect();
    try {
      const result = await cancelCommand(client, command.id);
      expect(result).toBe('cancelled');

      // Second cancellation
      const result2 = await cancelCommand(client, command.id);
      expect(result2).toBe('not_pending');
    } finally {
      client.release();
    }

    const { rows } = await pool.query('SELECT status FROM commands WHERE id = $1', [command.id]);
    expect(rows[0].status).toBe('cancelled');
  });

  it('8. Listado FIFO de pendientes', async () => {
    const commands = ['df -h', 'uptime', 'free -m'];
    for (const cmd of commands) {
      await enqueueCommand(queueDeps, {
        agent_id: agentA.id,
        tenant_id: INTEG_TENANT_A,
        command: cmd,
      });
    }

    const pending = await getPendingCommands(queueDeps, agentA.id);
    expect(pending).toHaveLength(3);
    expect(pending[0].command).toBe('df -h');
    expect(pending[1].command).toBe('uptime');
    expect(pending[2].command).toBe('free -m');
  });

  it('9. Aislamiento multi-tenant', async () => {
    const agentB = await seedAgent(pool, INTEG_TENANT_B, {
      name: 'srv-b-01',
      status: 'online',
    });

    await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'secret-command-a',
    });

    await enqueueCommand(queueDeps, {
      agent_id: agentB.id,
      tenant_id: INTEG_TENANT_B,
      command: 'secret-command-b',
    });

    // Tenant B should not see tenant A's commands
    const commandsB = await withTenantContext(pool, INTEG_TENANT_B, async (client) => {
      const res = await client.query('SELECT * FROM commands');
      return res.rows;
    });
    expect(commandsB).toHaveLength(1);
    expect(commandsB[0].command).toBe('secret-command-b');

    // Tenant A should not see tenant B's commands
    const commandsA = await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      const res = await client.query('SELECT * FROM commands');
      return res.rows;
    });
    expect(commandsA).toHaveLength(1);
    expect(commandsA[0].command).toBe('secret-command-a');
  });

  it('10. Comando con resultado failure', async () => {
    const { command } = await enqueueCommand(queueDeps, {
      agent_id: agentA.id,
      tenant_id: INTEG_TENANT_A,
      command: 'rm -rf /protected',
    });

    await processCommandResult(
      {
        command_id: command.id,
        agent_id: agentA.id,
        status: 'failure',
        output: '',
        exit_code: 1,
        error_message: 'Permission denied',
        started_at: '2026-02-15T10:00:00Z',
        completed_at: '2026-02-15T10:00:00.020Z',
        duration_ms: 20,
      },
      { pool, logger: silentLogger },
    );

    const { rows } = await pool.query('SELECT * FROM commands WHERE id = $1', [command.id]);
    expect(rows[0].status).toBe('failure');
    expect(rows[0].exit_code).toBe(1);
    expect(rows[0].error_message).toBe('Permission denied');
  });
});
