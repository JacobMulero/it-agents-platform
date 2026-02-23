interface Counter {
  labels: Record<string, string>;
  value: number;
}

interface HistogramObservation {
  labels: Record<string, string>;
  sum: number;
  count: number;
  buckets: Map<number, number>;
}

export class MetricsCollector {
  private requestCounters: Counter[] = [];
  private durationObservations: HistogramObservation[] = [];
  private rateLimitCounters: Counter[] = [];
  private rateLimitTenants = new Set<string>();
  private activeRequests = 0;
  private static readonly BUCKETS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

  reset(): void {
    this.requestCounters = [];
    this.durationObservations = [];
    this.rateLimitCounters = [];
    this.rateLimitTenants = new Set<string>();
    this.activeRequests = 0;
  }

  recordRequest(method: string, route: string, statusCode: number): void {
    const existing = this.requestCounters.find(
      (c) =>
        c.labels.method === method &&
        c.labels.route === route &&
        c.labels.status_code === String(statusCode),
    );
    if (existing) {
      existing.value++;
    } else {
      this.requestCounters.push({
        labels: { method, route, status_code: String(statusCode) },
        value: 1,
      });
    }
  }

  recordDuration(method: string, route: string, durationMs: number): void {
    const existing = this.durationObservations.find(
      (o) => o.labels.method === method && o.labels.route === route,
    );
    if (existing) {
      existing.sum += durationMs;
      existing.count++;
      for (const bucket of MetricsCollector.BUCKETS) {
        if (durationMs <= bucket) {
          existing.buckets.set(bucket, (existing.buckets.get(bucket) ?? 0) + 1);
        }
      }
    } else {
      const buckets = new Map<number, number>();
      for (const bucket of MetricsCollector.BUCKETS) {
        buckets.set(bucket, durationMs <= bucket ? 1 : 0);
      }
      this.durationObservations.push({
        labels: { method, route },
        sum: durationMs,
        count: 1,
        buckets,
      });
    }
  }

  incrementActiveRequests(): void {
    this.activeRequests++;
  }

  decrementActiveRequests(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
  }

  recordRateLimitHit(tenantId: string, key: string): void {
    const existing = this.rateLimitCounters.find(
      (c) => c.labels.tenant_id === tenantId && c.labels.key === key,
    );
    if (existing) {
      existing.value++;
    } else {
      this.rateLimitCounters.push({
        labels: { tenant_id: tenantId, key },
        value: 1,
      });
    }
    this.rateLimitTenants.add(tenantId);
  }

  getMetrics(): string {
    const lines: string[] = [];

    // http_requests_total
    lines.push('# HELP http_requests_total Total number of HTTP requests');
    lines.push('# TYPE http_requests_total counter');
    for (const counter of this.requestCounters) {
      const labels = Object.entries(counter.labels)
        .map(([k, v]) => `${k}="${v}"`)
        .join(',');
      lines.push(`http_requests_total{${labels}} ${counter.value}`);
    }

    // http_request_duration_ms
    lines.push('# HELP http_request_duration_ms HTTP request duration in milliseconds');
    lines.push('# TYPE http_request_duration_ms histogram');
    for (const obs of this.durationObservations) {
      const labels = Object.entries(obs.labels)
        .map(([k, v]) => `${k}="${v}"`)
        .join(',');
      for (const [bucket, count] of obs.buckets) {
        lines.push(`http_request_duration_ms_bucket{${labels},le="${bucket}"} ${count}`);
      }
      lines.push(`http_request_duration_ms_sum{${labels}} ${obs.sum}`);
      lines.push(`http_request_duration_ms_count{${labels}} ${obs.count}`);
    }

    // http_active_requests
    lines.push('# HELP http_active_requests Number of active HTTP requests');
    lines.push('# TYPE http_active_requests gauge');
    lines.push(`http_active_requests ${this.activeRequests}`);

    // rate_limit_hits
    lines.push('# HELP rate_limit_hits Total number of rate limit hits');
    lines.push('# TYPE rate_limit_hits counter');
    for (const counter of this.rateLimitCounters) {
      const labels = Object.entries(counter.labels)
        .map(([k, v]) => `${k}="${v}"`)
        .join(',');
      lines.push(`rate_limit_hits{${labels}} ${counter.value}`);
    }

    // rate_limit_tenant_id
    lines.push('# HELP rate_limit_tenant_id Tenants that triggered rate limiting');
    lines.push('# TYPE rate_limit_tenant_id gauge');
    for (const tenantId of this.rateLimitTenants) {
      lines.push(`rate_limit_tenant_id{tenant_id="${tenantId}"} 1`);
    }

    return lines.join('\n');
  }
}
