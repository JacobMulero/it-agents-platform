import type { HealthCheck, CheckResult } from '../health-check-service.js';

export interface ServiceBusCheckDeps {
  adminClient: { getTopicRuntimeProperties: (topic: string) => Promise<unknown> };
  topicName?: string;
  timeoutMs?: number;
}

export class ServiceBusCheck implements HealthCheck {
  private adminClient: ServiceBusCheckDeps['adminClient'];
  private topicName: string;
  private timeoutMs: number;

  constructor(deps: ServiceBusCheckDeps) {
    this.adminClient = deps.adminClient;
    this.topicName = deps.topicName ?? 'agent-commands';
    this.timeoutMs = deps.timeoutMs ?? 5000;
  }

  async execute(): Promise<CheckResult> {
    const start = Date.now();
    try {
      await Promise.race([
        this.adminClient.getTopicRuntimeProperties(this.topicName),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Health check timeout')), this.timeoutMs),
        ),
      ]);

      return {
        name: 'service-bus',
        status: 'healthy',
        latency_ms: Date.now() - start,
      };
    } catch (err: any) {
      return {
        name: 'service-bus',
        status: 'unhealthy',
        latency_ms: Date.now() - start,
        error: err.message,
      };
    }
  }
}
