const TOPICS = ['agent-registration', 'agent-heartbeat', 'agent-commands', 'agent-metrics'];

export interface TenantProvisionerDeps {
  createSubscription: (topic: string, tenantId: string, filterExpression: string) => Promise<void>;
  deleteSubscription: (topic: string, tenantId: string) => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class TenantProvisioner {
  constructor(private readonly deps: TenantProvisionerDeps) {}

  async provision(tenantId: string): Promise<void> {
    const created: string[] = [];

    for (const topic of TOPICS) {
      try {
        await this.deps.createSubscription(topic, tenantId, `tenant_id = '${tenantId}'`);
        created.push(topic);
        this.deps.logger.info('Subscription created', { topic, tenantId });
      } catch (error) {
        // Rollback created subscriptions
        this.deps.logger.error('Subscription creation failed, rolling back', { topic, tenantId, error });
        for (const createdTopic of created) {
          await this.deps.deleteSubscription(createdTopic, tenantId);
        }
        throw new Error(`Provisioning failed: ${topic}`);
      }
    }
  }
}
