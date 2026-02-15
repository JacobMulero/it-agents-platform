import { describe, it, expect, vi, beforeEach } from 'vitest';
import type pg from 'pg';
import { processRegistration } from '../../../services/registration/registration-processor.js';
import type {
  RegistrationMessage,
  ProcessorDeps,
} from '../../../services/registration/registration-processor.js';
import type { RegistrationTokenRow } from '../../../services/registration/registration-validator.js';

// --- Helpers ---

const TENANT_ID = '11111111-2222-3333-4444-555555555555';
const TOKEN_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const AGENT_ID = 'cccccccc-dddd-eeee-ffff-000000000000';

function makeMessage(overrides: Partial<RegistrationMessage> = {}): RegistrationMessage {
  return {
    registration_token: 'plain-token-value',
    fingerprint: 'fp-abc-123',
    hostname: 'srv-01',
    os: 'linux',
    os_version: '22.04',
    agent_version: '1.0.0',
    ...overrides,
  };
}

function makeToken(overrides: Partial<RegistrationTokenRow> = {}): RegistrationTokenRow {
  return {
    id: TOKEN_ID,
    tenant_id: TENANT_ID,
    token_hash: 'hashed-token',
    type: 'one-use',
    max_uses: 1,
    use_count: 0,
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    revoked: false,
    ...overrides,
  };
}

/**
 * Query router: matches SQL text against patterns in order.
 * More specific patterns must be added before generic ones.
 */
function createQueryRouter() {
  const routes: Array<{ pattern: string; result: { rows: unknown[] } }> = [];
  const calls: Array<{ text: string; values?: unknown[] }> = [];

  function route(text: string, values?: unknown[]): { rows: unknown[] } {
    calls.push({ text, values });

    if (text.startsWith('BEGIN') || text.startsWith('COMMIT') || text.startsWith('ROLLBACK') || text.startsWith('SET LOCAL')) {
      return { rows: [] };
    }

    for (const r of routes) {
      if (text.includes(r.pattern)) return r.result;
    }
    return { rows: [] };
  }

  function add(pattern: string, rows: unknown[]) {
    routes.push({ pattern, result: { rows } });
  }

  return { route, add, calls };
}

function createMocks(router: ReturnType<typeof createQueryRouter>) {
  const client = {
    query: vi.fn(async (text: string, values?: unknown[]) => router.route(text, values)),
    release: vi.fn(),
  } as unknown as pg.PoolClient;

  const pool = {
    query: vi.fn(async (text: string, values?: unknown[]) => router.route(text, values)),
    connect: vi.fn(async () => client),
  } as unknown as pg.Pool;

  const deps: ProcessorDeps = {
    pool,
    sendResponse: vi.fn(async () => {}),
    logger: { info: vi.fn(), error: vi.fn() },
  };

  return { client, pool, deps };
}

// --- Tests ---

describe('processRegistration', () => {
  let router: ReturnType<typeof createQueryRouter>;
  let mocks: ReturnType<typeof createMocks>;

  beforeEach(() => {
    router = createQueryRouter();
    mocks = createMocks(router);
  });

  it('should create agent with pending status, generate API key, and respond with agent_id + api_key + config', async () => {
    router.add('FROM registration_tokens WHERE token_hash', [makeToken()]);
    router.add('AND fingerprint', []);                  // findAgentByFingerprint → none
    router.add('FROM tenants WHERE id', [{ id: TENANT_ID, name: 'Test Tenant', max_agents: 10 }]);
    router.add('COUNT(*)', [{ count: '2' }]);
    router.add('INSERT INTO agents', [{ id: AGENT_ID, tenant_id: TENANT_ID, fingerprint: 'fp-abc-123' }]);
    router.add('INSERT INTO agent_configurations', [{ id: 'config-id' }]);
    router.add('UPDATE registration_tokens SET use_count', []);

    const result = await processRegistration(makeMessage(), mocks.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.agent_id).toBe(AGENT_ID);
      expect(result.tenant_id).toBe(TENANT_ID);
    }

    expect(mocks.deps.sendResponse).toHaveBeenCalledWith(
      TENANT_ID,
      expect.objectContaining({
        agent_id: AGENT_ID,
        api_key: expect.any(String),
        tenant_id: TENANT_ID,
        name: 'srv-01',
      }),
      undefined,
    );
  });

  it('should return error when token is invalid', async () => {
    router.add('FROM registration_tokens WHERE token_hash', []);  // not found

    const result = await processRegistration(makeMessage(), mocks.deps);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.reason).toBe('TOKEN_NOT_FOUND');
    }

    const insertCalls = router.calls.filter(c => c.text.includes('INSERT INTO agents'));
    expect(insertCalls).toHaveLength(0);
  });

  it('should return existing agent data for duplicate fingerprint (idempotency)', async () => {
    router.add('FROM registration_tokens WHERE token_hash', [makeToken()]);
    router.add('AND fingerprint', [{ id: AGENT_ID, tenant_id: TENANT_ID, fingerprint: 'fp-abc-123' }]);

    const result = await processRegistration(makeMessage(), mocks.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.agent_id).toBe(AGENT_ID);
      expect(result.tenant_id).toBe(TENANT_ID);
    }

    const insertCalls = router.calls.filter(c => c.text.includes('INSERT INTO agents'));
    expect(insertCalls).toHaveLength(0);
  });

  it('should reject when tenant has reached max_agents limit', async () => {
    router.add('FROM registration_tokens WHERE token_hash', [makeToken()]);
    router.add('AND fingerprint', []);                  // no existing agent
    router.add('FROM tenants WHERE id', [{ id: TENANT_ID, name: 'Test Tenant', max_agents: 5 }]);
    router.add('COUNT(*)', [{ count: '5' }]);

    const result = await processRegistration(makeMessage(), mocks.deps);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.reason).toBe('AGENT_LIMIT_REACHED');
    }
  });

  it('should propagate database errors for retry', async () => {
    // Override client.query to throw on fingerprint lookup (inside transaction)
    const clientQuery = mocks.client.query as ReturnType<typeof vi.fn>;
    clientQuery.mockImplementation(async (text: string, values?: unknown[]) => {
      if (text.startsWith('BEGIN') || text.startsWith('SET LOCAL') || text.startsWith('ROLLBACK')) {
        return { rows: [] };
      }
      if (text.includes('AND fingerprint')) {
        throw new Error('connection lost');
      }
      return { rows: [] };
    });

    // Pool-level token lookup uses its own mock (still using router)
    router.add('FROM registration_tokens WHERE token_hash', [makeToken()]);

    await expect(processRegistration(makeMessage(), mocks.deps)).rejects.toThrow('connection lost');
  });

  it('should rollback transaction if agent_configurations insert fails', async () => {
    // Use router for pool-level query
    router.add('FROM registration_tokens WHERE token_hash', [makeToken()]);

    // Override client to handle all queries but fail on agent_configurations
    const clientQuery = mocks.client.query as ReturnType<typeof vi.fn>;
    clientQuery.mockImplementation(async (text: string, values?: unknown[]) => {
      if (text.startsWith('BEGIN') || text.startsWith('COMMIT') || text.startsWith('ROLLBACK') || text.startsWith('SET LOCAL')) {
        router.calls.push({ text, values });
        return { rows: [] };
      }
      if (text.includes('INSERT INTO agent_configurations')) {
        router.calls.push({ text, values });
        throw new Error('agent_configurations insert failed');
      }
      return router.route(text, values);
    });

    router.add('AND fingerprint', []);
    router.add('FROM tenants WHERE id', [{ id: TENANT_ID, name: 'Test Tenant', max_agents: 10 }]);
    router.add('COUNT(*)', [{ count: '2' }]);
    router.add('INSERT INTO agents', [{ id: AGENT_ID, tenant_id: TENANT_ID, fingerprint: 'fp-abc-123' }]);

    await expect(processRegistration(makeMessage(), mocks.deps)).rejects.toThrow(
      'agent_configurations insert failed',
    );

    // Verify ROLLBACK was called
    const rollbackCalls = router.calls.filter(c => c.text.startsWith('ROLLBACK'));
    expect(rollbackCalls.length).toBeGreaterThanOrEqual(1);
  });
});
