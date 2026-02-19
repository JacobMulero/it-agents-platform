export interface CheckResult {
  name: string;
  status: 'healthy' | 'unhealthy';
  latency_ms: number;
  error?: string;
  details?: Record<string, unknown>;
}

export interface HealthCheck {
  execute(): Promise<CheckResult>;
}

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  checks: CheckResult[];
}

export class HealthCheckService {
  private checks: HealthCheck[];
  private readinessCheckNames: string[];

  constructor(checks: HealthCheck[], readinessCheckNames?: string[]) {
    this.checks = checks;
    this.readinessCheckNames = readinessCheckNames ?? [];
  }

  async checkAll(): Promise<HealthStatus> {
    const results = await Promise.all(this.checks.map((c) => c.execute()));
    return { status: this.aggregateStatus(results), checks: results };
  }

  async checkReadiness(): Promise<HealthStatus> {
    const readinessChecks = this.checks.filter((_, i) => {
      // We need to match by executing and checking name, but that's wasteful.
      // Instead, use a map approach - execute all readiness checks.
      return true; // will filter results after execution
    });

    const allResults = await Promise.all(this.checks.map((c) => c.execute()));
    const results = allResults.filter((r) =>
      this.readinessCheckNames.includes(r.name),
    );
    return { status: this.aggregateStatus(results), checks: results };
  }

  private aggregateStatus(
    results: CheckResult[],
  ): 'healthy' | 'degraded' | 'unhealthy' {
    const unhealthyCount = results.filter(
      (r) => r.status === 'unhealthy',
    ).length;

    if (unhealthyCount === 0) return 'healthy';
    if (unhealthyCount === results.length) return 'unhealthy';
    return 'degraded';
  }
}
