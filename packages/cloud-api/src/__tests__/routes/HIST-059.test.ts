import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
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
import { ingestInventorySnapshot } from '../../services/inventory/inventory-service.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { createRunbook } from '../../repositories/runbook-repository.js';
import {
  buildCpeCandidates,
  scanTenantVulnerabilities,
  type CveRecord,
} from '../../services/vulnerabilities/vulnerability-service.js';
import {
  startVulnerabilityScanJob,
  DEFAULT_VULNERABILITY_SCAN_INTERVAL_MS,
} from '../../jobs/vulnerability-scan-job.js';

const BASE_SNAPSHOT = {
  packages: [
    { name: 'nginx', version: '1.0.0', source: 'apt' },
  ],
  services: [],
  ports: [],
  users: [],
  certificates: [],
};

async function cleanupVulnerabilityData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM alerts WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agent_vulnerabilities WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM vulnerability_runbooks WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM cve_cache WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM inventory_changes WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM inventory_snapshots WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM runbooks WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

function makeCve(cpe: string, overrides: Partial<CveRecord> = {}): CveRecord {
  return {
    cve_id: overrides.cve_id ?? 'CVE-2025-0001',
    description: overrides.description ?? 'Test vulnerability',
    cvss_score: overrides.cvss_score ?? 9.8,
    severity: overrides.severity ?? 'critical',
    affected_cpes: overrides.affected_cpes ?? [cpe],
    fix_available: overrides.fix_available ?? true,
  };
}

describeIfDb('HIST-059: deteccion de vulnerabilidades CVE', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Vuln Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Vuln Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupVulnerabilityData(pool, INTEG_TENANT_A);
    await cleanupVulnerabilityData(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('Job periodico: default diario para escaneo de CVEs', async () => {
    const scanFn = vi.fn(async () => {});
    const intervalSpy = vi.spyOn(global, 'setInterval');

    const job = startVulnerabilityScanJob({ logger: silentLogger, scanFn });

    expect(intervalSpy).toHaveBeenCalledWith(expect.any(Function), DEFAULT_VULNERABILITY_SCAN_INTERVAL_MS);

    job.stop();
    intervalSpy.mockRestore();
  });

  it('Fuente NVD con cache local evita llamadas repetidas', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    const cpe = buildCpeCandidates('nginx', '1.0.0')[0];
    const fetcher = vi.fn(async () => [makeCve(cpe)]);

    await scanTenantVulnerabilities({ pool, logger: silentLogger, fetchCvesByCpe: fetcher }, INTEG_TENANT_A);
    await scanTenantVulnerabilities({ pool, logger: silentLogger, fetchCvesByCpe: fetcher }, INTEG_TENANT_A);

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('Matching por CPE: paquete + version -> CPE -> CVE', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    const expectedCpe = buildCpeCandidates('nginx', '1.0.0')[0];
    const fetcher = vi.fn(async () => [makeCve(expectedCpe)]);

    await scanTenantVulnerabilities({ pool, logger: silentLogger, fetchCvesByCpe: fetcher }, INTEG_TENANT_A);

    expect(fetcher).toHaveBeenCalledWith(expectedCpe);
  });

  it('Almacena cada CVE con campos requeridos', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    const cpe = buildCpeCandidates('nginx', '1.0.0')[0];
    const fetcher = vi.fn(async () => [
      makeCve(cpe, {
        cve_id: 'CVE-2025-1111',
        description: 'Critical nginx issue',
        cvss_score: 9.1,
        severity: 'critical',
        fix_available: true,
      }),
    ]);

    await scanTenantVulnerabilities({ pool, logger: silentLogger, fetchCvesByCpe: fetcher }, INTEG_TENANT_A);

    const { rows } = await pool.query<{
      cve_id: string;
      description: string | null;
      cvss_score: number;
      severity: string;
      package_name: string;
      package_version: string;
      fix_available: boolean;
    }>(
      `SELECT cve_id, description, cvss_score, severity, package_name, package_version, fix_available
       FROM agent_vulnerabilities WHERE tenant_id = $1`,
      [INTEG_TENANT_A],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      cve_id: 'CVE-2025-1111',
      description: 'Critical nginx issue',
      cvss_score: 9.1,
      severity: 'critical',
      package_name: 'nginx',
      package_version: '1.0.0',
      fix_available: true,
    });
  });

  it('API: GET /agents/:id/vulnerabilities ordena por CVSS score', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      await client.query(
        `INSERT INTO agent_vulnerabilities
           (tenant_id, agent_id, cve_id, package_name, package_version, cvss_score, severity, description, fix_available)
         VALUES
           ($1, $2, 'CVE-2025-LOW', 'curl', '1.0', 4.0, 'medium', 'Low', false),
           ($1, $2, 'CVE-2025-HIGH', 'nginx', '1.0', 9.0, 'critical', 'High', true)`,
        [INTEG_TENANT_A, agent.id],
      );
    });

    const res = await request(app)
      .get(`/agents/${agent.id}/vulnerabilities`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data[0].cve_id).toBe('CVE-2025-HIGH');
    expect(res.body.data[1].cve_id).toBe('CVE-2025-LOW');
  });

  it('API: GET /vulnerabilities/summary devuelve resumen cross-fleet', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      await client.query(
        `INSERT INTO agent_vulnerabilities
           (tenant_id, agent_id, cve_id, package_name, package_version, cvss_score, severity, description, fix_available)
         VALUES
           ($1, $2, 'CVE-2025-1111', 'nginx', '1.0', 9.1, 'critical', 'Critical', true),
           ($1, $2, 'CVE-2025-2222', 'openssl', '3.0', 7.5, 'high', 'High', true),
           ($1, $3, 'CVE-2025-1111', 'nginx', '1.0', 9.1, 'critical', 'Critical', true)`,
        [INTEG_TENANT_A, agentA.id, agentB.id],
      );
    });

    const res = await request(app)
      .get('/vulnerabilities/summary')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.totals.critical).toBe(2);
    expect(res.body.data.totals.high).toBe(1);
    expect(res.body.data.top_agents.length).toBeGreaterThan(0);
    expect(res.body.data.top_cves[0].cve_id).toBe('CVE-2025-1111');
  });

  it('API: GET /vulnerabilities/search?cve= devuelve cuantos agents tienen el CVE', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      await client.query(
        `INSERT INTO agent_vulnerabilities
           (tenant_id, agent_id, cve_id, package_name, package_version, cvss_score, severity, description, fix_available)
         VALUES
           ($1, $2, 'CVE-2025-3333', 'nginx', '1.0', 8.0, 'high', 'High', true),
           ($1, $3, 'CVE-2025-3333', 'nginx', '1.0', 8.0, 'high', 'High', true)`,
        [INTEG_TENANT_A, agentA.id, agentB.id],
      );
    });

    const res = await request(app)
      .get('/vulnerabilities/search?cve=CVE-2025-3333')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.cve_id).toBe('CVE-2025-3333');
    expect(res.body.data.agent_count).toBe(2);
  });

  it('Vinculacion opcional con runbooks por CVE', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbook = await createRunbook(pool, INTEG_TENANT_A, {
      name: 'Patch nginx',
      steps: [{ type: 'command', command: 'apt-get upgrade nginx', timeout_seconds: 300 }],
    });

    await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      await client.query(
        `INSERT INTO vulnerability_runbooks (tenant_id, cve_id, runbook_id)
         VALUES ($1, 'CVE-2025-4444', $2)`,
        [INTEG_TENANT_A, runbook.id],
      );
    });

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    const cpe = buildCpeCandidates('nginx', '1.0.0')[0];
    const fetcher = vi.fn(async () => [makeCve(cpe, { cve_id: 'CVE-2025-4444', cvss_score: 7.0, severity: 'high' })]);

    await scanTenantVulnerabilities({ pool, logger: silentLogger, fetchCvesByCpe: fetcher }, INTEG_TENANT_A);

    const res = await request(app)
      .get(`/agents/${agent.id}/vulnerabilities`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data[0].runbook_id).toBe(runbook.id);
  });

  it('Alerta automatica cuando CVSS >= 9.0 (critico)', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    const cpe = buildCpeCandidates('nginx', '1.0.0')[0];
    const fetcher = vi.fn(async () => [makeCve(cpe, { cve_id: 'CVE-2025-9999', cvss_score: 9.5, severity: 'critical' })]);

    await scanTenantVulnerabilities({ pool, logger: silentLogger, fetchCvesByCpe: fetcher }, INTEG_TENANT_A);

    const { rows } = await pool.query<{ severity: string; metric_name: string; message: string }>(
      'SELECT severity, metric_name, message FROM alerts WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].severity).toBe('critical');
    expect(rows[0].metric_name).toBe('vulnerability.cvss');
    expect(rows[0].message).toContain('CVE-2025-9999');
  });

  it('RLS: cada tenant solo ve CVEs de sus agents', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_B, { status: 'online' });

    await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      await client.query(
        `INSERT INTO agent_vulnerabilities
           (tenant_id, agent_id, cve_id, package_name, package_version, cvss_score, severity, description, fix_available)
         VALUES ($1, $2, 'CVE-2025-AAAA', 'nginx', '1.0', 7.0, 'high', 'High', true)`,
        [INTEG_TENANT_A, agentA.id],
      );
    });

    await withTenantContext(pool, INTEG_TENANT_B, async (client) => {
      await client.query(
        `INSERT INTO agent_vulnerabilities
           (tenant_id, agent_id, cve_id, package_name, package_version, cvss_score, severity, description, fix_available)
         VALUES ($1, $2, 'CVE-2025-BBBB', 'nginx', '1.0', 7.0, 'high', 'High', true)`,
        [INTEG_TENANT_B, agentB.id],
      );
    });

    const res = await request(app)
      .get('/vulnerabilities/summary')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.totals.high).toBe(1);
    expect(res.body.data.top_cves.some((row: { cve_id: string }) => row.cve_id === 'CVE-2025-BBBB')).toBe(false);
  });
});
