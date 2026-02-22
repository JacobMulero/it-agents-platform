import { it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import {
  setupIntegrationDb,
  seedTenant,
  cleanupTenant,
  silentLogger,
  createMockSendResponse,
  INTEG_TENANT_A,
  INTEG_TENANT_B,
} from '../helpers/integration-setup.js';
import {
  processRegistration,
  type RegistrationMessage,
  type ProcessorDeps,
} from '../../services/registration/registration-processor.js';
import { generateRegistrationToken } from '../../services/registration/token-generator.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { describeIfDb } from '../helpers/db-availability.js';

const LINUX_SERVER: Omit<RegistrationMessage, 'registration_token'> = {
  fingerprint: 'sha256:a1b2c3d4e5f60718293a4b5c6d7e8f9001122334',
  hostname: 'srv-prod-web-01.empresa.local',
  os: 'linux',
  os_version: 'Ubuntu 22.04.3 LTS',
  agent_version: '1.0.0',
};

const WINDOWS_SERVER: Omit<RegistrationMessage, 'registration_token'> = {
  fingerprint: 'sha256:f9e8d7c6b5a4031829475061728394a5b6c7d8e9',
  hostname: 'DC-SQL-03.contoso.internal',
  os: 'windows',
  os_version: 'Windows Server 2022',
  agent_version: '1.0.0',
};

describeIfDb('integration: registration-flow', () => {
  let pool: pg.Pool;
  let sendResponse: ReturnType<typeof createMockSendResponse>;
  let deps: ProcessorDeps;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Integ Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Integ Tenant B' });
  });

  beforeEach(async () => {
    sendResponse = createMockSendResponse();
    deps = { pool, sendResponse, logger: silentLogger };
    // Clean agents, configs, tokens between tests
    const client = await pool.connect();
    try {
      await client.query('DELETE FROM commands WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
      await client.query('DELETE FROM agent_configurations WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
      await client.query('DELETE FROM agents WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
      await client.query('DELETE FROM registration_tokens WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  async function insertToken(
    tenantId: string,
    opts: { maxUses?: number; type?: string; expiresAt?: string; revoked?: boolean } = {},
  ): Promise<{ plain: string; hash: string; id: string }> {
    const token = generateRegistrationToken();
    const type = opts.type ?? 'one-use';
    const maxUses = opts.maxUses ?? 1;
    const expiresAt = opts.expiresAt ?? new Date(Date.now() + 3600_000).toISOString();
    const revoked = opts.revoked ?? false;

    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO registration_tokens (tenant_id, token_hash, type, max_uses, use_count, expires_at, revoked)
       VALUES ($1, $2, $3, $4, 0, $5, $6)
       RETURNING id`,
      [tenantId, token.hash, type, maxUses, expiresAt, revoked],
    );
    return { plain: token.plain, hash: token.hash, id: rows[0].id };
  }

  it('1. Registro exitoso de servidor Linux', async () => {
    const token = await insertToken(INTEG_TENANT_A);

    const result = await processRegistration(
      { ...LINUX_SERVER, registration_token: token.plain },
      deps,
    );

    expect(result.success).toBe(true);
    if (!result.success) return;

    // Verify agent in DB
    const { rows: agents } = await pool.query(
      'SELECT * FROM agents WHERE id = $1',
      [result.agent_id],
    );
    expect(agents).toHaveLength(1);
    expect(agents[0].status).toBe('pending');
    expect(agents[0].hostname).toBe(LINUX_SERVER.hostname);

    // Verify agent_configurations created
    const { rows: configs } = await pool.query(
      'SELECT * FROM agent_configurations WHERE agent_id = $1',
      [result.agent_id],
    );
    expect(configs).toHaveLength(1);
    expect(configs[0].heartbeat_interval_ms).toBe(30000);

    // Verify token use_count incremented
    const { rows: tokens } = await pool.query(
      'SELECT use_count FROM registration_tokens WHERE id = $1',
      [token.id],
    );
    expect(tokens[0].use_count).toBe(1);

    // Verify sendResponse called with agent data
    expect(sendResponse).toHaveBeenCalledTimes(1);
    const payload = sendResponse.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.agent_id).toBe(result.agent_id);
    expect(payload.api_key).toBeDefined();
    expect(payload.tenant_id).toBe(INTEG_TENANT_A);
    expect(payload.name).toBe(LINUX_SERVER.hostname);
  });

  it('2. Registro idempotente (retry del mismo servidor)', async () => {
    // Use multi-use token because token validation happens BEFORE fingerprint check
    const token = await insertToken(INTEG_TENANT_A, { type: 'multi-use', maxUses: 2 });

    const msg: RegistrationMessage = { ...LINUX_SERVER, registration_token: token.plain };
    const first = await processRegistration(msg, deps);
    expect(first.success).toBe(true);

    const second = await processRegistration(msg, deps);
    expect(second.success).toBe(true);
    if (!first.success || !second.success) return;
    expect(second.agent_id).toBe(first.agent_id);

    // Only 1 agent in DB
    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS count FROM agents WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );
    expect(rows[0].count).toBe(1);

    // use_count not incremented on idempotent call (only first registration increments)
    const { rows: tokens } = await pool.query(
      'SELECT use_count FROM registration_tokens WHERE id = $1',
      [token.id],
    );
    expect(tokens[0].use_count).toBe(1);
  });

  it('3. Token one-use ya consumido', async () => {
    const token = await insertToken(INTEG_TENANT_A, { maxUses: 1 });

    // First registration succeeds
    const first = await processRegistration(
      { ...LINUX_SERVER, registration_token: token.plain },
      deps,
    );
    expect(first.success).toBe(true);

    // Second registration with different fingerprint fails
    const second = await processRegistration(
      { ...WINDOWS_SERVER, registration_token: token.plain },
      deps,
    );
    expect(second.success).toBe(false);
    if (second.success) return;
    expect(second.reason).toBe('TOKEN_ALREADY_USED');

    // Only 1 agent created
    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS count FROM agents WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );
    expect(rows[0].count).toBe(1);
  });

  it('4. Token multi-use (3 servidores distintos)', async () => {
    const token = await insertToken(INTEG_TENANT_A, { type: 'multi-use', maxUses: 3 });

    const fingerprints = [
      'sha256:multi01aabbccdd0011223344556677',
      'sha256:multi02aabbccdd0011223344556677',
      'sha256:multi03aabbccdd0011223344556677',
    ];

    for (let i = 0; i < 3; i++) {
      const result = await processRegistration(
        {
          registration_token: token.plain,
          fingerprint: fingerprints[i],
          hostname: `srv-multi-${i + 1}.empresa.local`,
          os: 'linux',
          os_version: 'Ubuntu 22.04',
          agent_version: '1.0.0',
        },
        deps,
      );
      expect(result.success).toBe(true);
    }

    // use_count = 3
    const { rows: tokens } = await pool.query(
      'SELECT use_count FROM registration_tokens WHERE id = $1',
      [token.id],
    );
    expect(tokens[0].use_count).toBe(3);

    // Fourth should fail
    const fourth = await processRegistration(
      {
        registration_token: token.plain,
        fingerprint: 'sha256:multi04aabbccdd0011223344556677',
        hostname: 'srv-multi-4.empresa.local',
        os: 'linux',
        os_version: 'Ubuntu 22.04',
        agent_version: '1.0.0',
      },
      deps,
    );
    expect(fourth.success).toBe(false);
    if (fourth.success) return;
    expect(fourth.reason).toBe('TOKEN_MAX_USES_REACHED');
  });

  it('5. Token expirado', async () => {
    const token = await insertToken(INTEG_TENANT_A, {
      expiresAt: new Date(Date.now() - 3600_000).toISOString(),
    });

    const result = await processRegistration(
      { ...LINUX_SERVER, registration_token: token.plain },
      deps,
    );
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe('TOKEN_EXPIRED');

    // No agent created
    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS count FROM agents WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );
    expect(rows[0].count).toBe(0);
  });

  it('6. Token revocado', async () => {
    const token = await insertToken(INTEG_TENANT_A, { revoked: true });

    const result = await processRegistration(
      { ...LINUX_SERVER, registration_token: token.plain },
      deps,
    );
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe('TOKEN_REVOKED');

    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS count FROM agents WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );
    expect(rows[0].count).toBe(0);
  });

  it('7. Tenant alcanza max_agents', async () => {
    // Update tenant to max_agents=2
    await pool.query('UPDATE tenants SET max_agents = 2 WHERE id = $1', [INTEG_TENANT_A]);

    // Seed 2 existing agents directly
    for (let i = 0; i < 2; i++) {
      await pool.query(
        `INSERT INTO agents (tenant_id, name, fingerprint, status)
         VALUES ($1, $2, $3, 'online')`,
        [INTEG_TENANT_A, `existing-${i}`, `sha256:existing${i}aabbccdd001122`],
      );
    }

    const token = await insertToken(INTEG_TENANT_A);
    const result = await processRegistration(
      { ...LINUX_SERVER, registration_token: token.plain },
      deps,
    );
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe('AGENT_LIMIT_REACHED');

    // Reset max_agents
    await pool.query('UPDATE tenants SET max_agents = 10 WHERE id = $1', [INTEG_TENANT_A]);
  });

  it('8. Aislamiento multi-tenant (RLS)', async () => {
    const tokenA = await insertToken(INTEG_TENANT_A);
    const tokenB = await insertToken(INTEG_TENANT_B);

    const resultA = await processRegistration(
      { ...LINUX_SERVER, registration_token: tokenA.plain },
      deps,
    );
    expect(resultA.success).toBe(true);

    const resultB = await processRegistration(
      { ...WINDOWS_SERVER, registration_token: tokenB.plain },
      deps,
    );
    expect(resultB.success).toBe(true);

    // Tenant A context should not see tenant B's agent
    const agentsA = await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      const res = await client.query('SELECT id FROM agents');
      return res.rows;
    });
    expect(agentsA).toHaveLength(1);
    if (resultA.success) {
      expect(agentsA[0].id).toBe(resultA.agent_id);
    }

    // Tenant B context should not see tenant A's agent
    const agentsB = await withTenantContext(pool, INTEG_TENANT_B, async (client) => {
      const res = await client.query('SELECT id FROM agents');
      return res.rows;
    });
    expect(agentsB).toHaveLength(1);
    if (resultB.success) {
      expect(agentsB[0].id).toBe(resultB.agent_id);
    }
  });

  it('9. Transaccionalidad: agent + config + token update en una transacción', async () => {
    const token = await insertToken(INTEG_TENANT_A);

    const result = await processRegistration(
      { ...LINUX_SERVER, registration_token: token.plain },
      deps,
    );
    expect(result.success).toBe(true);
    if (!result.success) return;

    // All 3 entities exist together
    const { rows: agents } = await pool.query('SELECT id FROM agents WHERE id = $1', [result.agent_id]);
    const { rows: configs } = await pool.query('SELECT id FROM agent_configurations WHERE agent_id = $1', [result.agent_id]);
    const { rows: tokens } = await pool.query('SELECT use_count FROM registration_tokens WHERE id = $1', [token.id]);

    expect(agents).toHaveLength(1);
    expect(configs).toHaveLength(1);
    expect(tokens[0].use_count).toBe(1);
  });
});
