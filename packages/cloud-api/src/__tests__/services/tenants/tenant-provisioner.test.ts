import { describe, it, expect, vi } from 'vitest';
import { TenantProvisioner } from '../../../services/tenants/tenant-provisioner.js';
import type { TenantProvisionerDeps } from '../../../services/tenants/tenant-provisioner.js';

function createDeps(overrides: Partial<TenantProvisionerDeps> = {}): TenantProvisionerDeps {
  return {
    createSubscription: vi.fn().mockResolvedValue(undefined),
    deleteSubscription: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

const TOPICS = ['agent-registration', 'agent-heartbeat', 'agent-commands', 'agent-metrics'];

describe('tenant-provisioner', () => {
  it('should create subscriptions for all 4 topics', async () => {
    const deps = createDeps();
    const provisioner = new TenantProvisioner(deps);

    await provisioner.provision('tenant-1');

    expect(deps.createSubscription).toHaveBeenCalledTimes(4);
    for (const topic of TOPICS) {
      expect(deps.createSubscription).toHaveBeenCalledWith(topic, 'tenant-1', expect.stringContaining('tenant-1'));
    }
  });

  it('should rollback created subscriptions on partial failure', async () => {
    const deps = createDeps({
      createSubscription: vi.fn()
        .mockResolvedValueOnce(undefined) // agent-registration OK
        .mockResolvedValueOnce(undefined) // agent-heartbeat OK
        .mockRejectedValueOnce(new Error('Service Bus error')), // agent-commands FAIL
    });
    const provisioner = new TenantProvisioner(deps);

    await expect(provisioner.provision('tenant-1')).rejects.toThrow('Provisioning failed');
    expect(deps.deleteSubscription).toHaveBeenCalledTimes(2); // rollback the 2 created
  });
});
