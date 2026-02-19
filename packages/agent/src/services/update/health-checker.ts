export interface HealthCheckerDeps {
  isHeartbeatActive: () => boolean;
  isServiceBusConnected: () => boolean;
}

export interface HealthCheckResult {
  healthy: boolean;
  checks: {
    heartbeat: boolean;
    serviceBus: boolean;
  };
}

export class HealthChecker {
  constructor(private readonly deps: HealthCheckerDeps) {}

  check(): HealthCheckResult {
    const heartbeat = this.deps.isHeartbeatActive();
    const serviceBus = this.deps.isServiceBusConnected();

    return {
      healthy: heartbeat && serviceBus,
      checks: { heartbeat, serviceBus },
    };
  }
}
