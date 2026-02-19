import type { Pool } from 'pg';
import type { HealthCheck, CheckResult } from '../health-check-service.js';

export interface DatabaseCheckDeps {
  pool: Pool;
  timeoutMs?: number;
}

export class DatabaseCheck implements HealthCheck {
  private pool: Pool;
  private timeoutMs: number;

  constructor(deps: DatabaseCheckDeps) {
    this.pool = deps.pool;
    this.timeoutMs = deps.timeoutMs ?? 5000;
  }

  async execute(): Promise<CheckResult> {
    const start = Date.now();
    try {
      const result = await Promise.race([
        this.pool.query('SELECT 1'),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Health check timeout')), this.timeoutMs),
        ),
      ]);

      return {
        name: 'database',
        status: 'healthy',
        latency_ms: Date.now() - start,
        details: {
          total_connections: (this.pool as any).totalCount ?? 0,
          idle_connections: (this.pool as any).idleCount ?? 0,
          waiting_requests: (this.pool as any).waitingCount ?? 0,
        },
      };
    } catch (err: any) {
      return {
        name: 'database',
        status: 'unhealthy',
        latency_ms: Date.now() - start,
        error: err.message?.includes('timeout') ? 'Health check timeout' : err.message,
      };
    }
  }
}
