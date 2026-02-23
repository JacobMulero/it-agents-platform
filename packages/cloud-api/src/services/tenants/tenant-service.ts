import { DEFAULT_TENANT_LIMITS } from '@it-agents/shared';
import type { TenantLimits, TenantSettings } from '@it-agents/shared';

export interface TenantServiceDeps {
  createTenant: (data: { name: string; settings: TenantSettings }) => Promise<{ id: string; name: string }>;
  findByName: (name: string) => Promise<{ id: string } | null>;
  findById: (id: string) => Promise<Record<string, unknown> | null>;
  updateTenant: (id: string, data: Record<string, unknown>) => Promise<{ id: string }>;
  softDelete: (id: string) => Promise<void>;
  listTenants: () => Promise<unknown[]>;
  countAgents: (tenantId: string) => Promise<number>;
  countAiUsage: (tenantId: string) => Promise<number>;
  provision: (tenantId: string) => Promise<void>;
  upsertTenantLimits?: (tenantId: string, limits: TenantLimits) => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

interface CreateInput {
  name: string;
  limits?: TenantLimits;
}

export class TenantService {
  constructor(private readonly deps: TenantServiceDeps) {}

  async create(input: CreateInput): Promise<{ id: string; name: string }> {
    const existing = await this.deps.findByName(input.name);
    if (existing) {
      throw new Error('Tenant name already exists');
    }

    const limits = input.limits ?? DEFAULT_TENANT_LIMITS;
    this.validateLimits(limits);

    const settings: TenantSettings = {
      limits,
      approval_policy: 'always-ask',
      alert_defaults: {
        cpu_threshold: 90,
        memory_threshold: 90,
        disk_threshold: 85,
      },
      incident_correlation_window_minutes: 5,
    };

    const tenant = await this.deps.createTenant({ name: input.name, settings });
    await this.deps.provision(tenant.id);
    if (this.deps.upsertTenantLimits) {
      await this.deps.upsertTenantLimits(tenant.id, limits);
    }

    this.deps.logger.info('Tenant created', { tenantId: tenant.id, name: input.name });
    return tenant;
  }

  async getById(id: string): Promise<Record<string, unknown> & { usage: { agents_count: number; ai_usage_monthly: number } }> {
    const tenant = await this.deps.findById(id);
    if (!tenant) {
      throw new Error('Tenant not found');
    }

    const agentsCount = await this.deps.countAgents(id);
    const aiUsage = await this.deps.countAiUsage(id);

    return {
      ...tenant,
      usage: {
        agents_count: agentsCount,
        ai_usage_monthly: aiUsage,
      },
    };
  }

  async update(id: string, data: Record<string, unknown>): Promise<{ id: string }> {
    if (data.limits) {
      this.validateLimits(data.limits as TenantLimits);
      if (this.deps.upsertTenantLimits) {
        await this.deps.upsertTenantLimits(id, data.limits as TenantLimits);
      }
    }
    return this.deps.updateTenant(id, data);
  }

  async remove(id: string): Promise<void> {
    await this.deps.softDelete(id);
    this.deps.logger.info('Tenant disabled', { tenantId: id });
  }

  async list(): Promise<unknown[]> {
    return this.deps.listTenants();
  }

  private validateLimits(limits: TenantLimits): void {
    if (limits.max_agents < 1) throw new Error('max_agents must be >= 1');
    if (limits.retention_days < 1 || limits.retention_days > 365) throw new Error('retention_days must be between 1 and 365');
    if (limits.command_timeout_ms < 5000 || limits.command_timeout_ms > 600000) throw new Error('command_timeout_ms must be between 5000 and 600000');
    if (limits.ai_quota_monthly < 0) throw new Error('ai_quota_monthly must be >= 0');
    if (limits.storage_mb < 100) throw new Error('storage_mb must be >= 100');
    if (limits.max_api_requests_per_minute < 1) throw new Error('max_api_requests_per_minute must be >= 1');
    if (limits.max_service_bus_messages_per_minute < 1) throw new Error('max_service_bus_messages_per_minute must be >= 1');
    if (limits.max_heartbeats_per_minute < 1) throw new Error('max_heartbeats_per_minute must be >= 1');
    if (limits.max_metric_batches_per_minute < 1) throw new Error('max_metric_batches_per_minute must be >= 1');
    if (limits.max_command_results_per_minute < 1) throw new Error('max_command_results_per_minute must be >= 1');
  }
}
