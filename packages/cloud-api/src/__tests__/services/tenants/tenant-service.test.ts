import { describe, it, expect, vi } from 'vitest';
import { TenantService } from '../../../services/tenants/tenant-service.js';
import type { TenantServiceDeps } from '../../../services/tenants/tenant-service.js';

function createDeps(overrides: Partial<TenantServiceDeps> = {}): TenantServiceDeps {
  return {
    createTenant: vi.fn().mockResolvedValue({ id: 'tenant-1', name: 'Acme Corp' }),
    findByName: vi.fn().mockResolvedValue(null),
    findById: vi.fn().mockResolvedValue({ id: 'tenant-1', name: 'Acme Corp', settings: {} }),
    updateTenant: vi.fn().mockResolvedValue({ id: 'tenant-1' }),
    softDelete: vi.fn().mockResolvedValue(undefined),
    listTenants: vi.fn().mockResolvedValue([]),
    countAgents: vi.fn().mockResolvedValue(5),
    countAiUsage: vi.fn().mockResolvedValue(10),
    provision: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('tenant-service', () => {
  it('should create tenant with default limits when none provided', async () => {
    const deps = createDeps();
    const service = new TenantService(deps);

    const result = await service.create({ name: 'Acme Corp' });

    expect(result.id).toBe('tenant-1');
    expect(deps.createTenant).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Acme Corp',
        settings: expect.objectContaining({
          limits: expect.objectContaining({ max_agents: 10, retention_days: 7 }),
        }),
      }),
    );
    expect(deps.provision).toHaveBeenCalledWith('tenant-1');
  });

  it('should create tenant with custom limits', async () => {
    const deps = createDeps();
    const service = new TenantService(deps);

    await service.create({
      name: 'Big Corp',
      limits: {
        max_agents: 100,
        retention_days: 30,
        command_timeout_ms: 300000,
        ai_quota_monthly: 200,
        storage_mb: 10240,
        max_api_requests_per_minute: 2000,
        max_service_bus_messages_per_minute: 8000,
        max_heartbeats_per_minute: 5,
        max_metric_batches_per_minute: 20,
        max_command_results_per_minute: 40,
      },
    });

    expect(deps.createTenant).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({
          limits: expect.objectContaining({ max_agents: 100 }),
        }),
      }),
    );
  });

  it('should throw when tenant name already exists', async () => {
    const deps = createDeps({ findByName: vi.fn().mockResolvedValue({ id: 'existing' }) });
    const service = new TenantService(deps);

    await expect(service.create({ name: 'Acme Corp' })).rejects.toThrow('Tenant name already exists');
  });

  it('should throw on invalid limit ranges', async () => {
    const deps = createDeps();
    const service = new TenantService(deps);

    await expect(
      service.create({
        name: 'Bad Corp',
        limits: {
          max_agents: 0,
          retention_days: 7,
          command_timeout_ms: 300000,
          ai_quota_monthly: 50,
          storage_mb: 1024,
          max_api_requests_per_minute: 1000,
          max_service_bus_messages_per_minute: 5000,
          max_heartbeats_per_minute: 3,
          max_metric_batches_per_minute: 10,
          max_command_results_per_minute: 20,
        },
      }),
    ).rejects.toThrow('max_agents must be >= 1');
  });

  it('should soft delete tenant', async () => {
    const deps = createDeps();
    const service = new TenantService(deps);

    await service.remove('tenant-1');

    expect(deps.softDelete).toHaveBeenCalledWith('tenant-1');
  });

  it('should return tenant with usage info', async () => {
    const deps = createDeps({
      findById: vi.fn().mockResolvedValue({ id: 'tenant-1', name: 'Acme', settings: { limits: { max_agents: 50 } } }),
    });
    const service = new TenantService(deps);

    const result = await service.getById('tenant-1');

    expect(result.usage.agents_count).toBe(5);
    expect(result.usage.ai_usage_monthly).toBe(10);
  });
});
