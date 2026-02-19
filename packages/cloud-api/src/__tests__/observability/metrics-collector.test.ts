import { describe, it, expect, beforeEach } from 'vitest';
import { MetricsCollector } from '../../observability/metrics-collector.js';

describe('MetricsCollector', () => {
  let collector: MetricsCollector;

  beforeEach(() => {
    collector = new MetricsCollector();
    collector.reset();
  });

  it('should increment request counter', () => {
    collector.recordRequest('GET', '/agents', 200);
    collector.recordRequest('GET', '/agents', 200);

    const metrics = collector.getMetrics();
    expect(metrics).toContain('http_requests_total');
    expect(metrics).toContain('method="GET"');
    expect(metrics).toContain('route="/agents"');
    expect(metrics).toContain('status_code="200"');
  });

  it('should record request duration', () => {
    collector.recordDuration('GET', '/agents', 42);

    const metrics = collector.getMetrics();
    expect(metrics).toContain('http_request_duration_ms');
  });

  it('should track active requests gauge', () => {
    collector.incrementActiveRequests();
    collector.incrementActiveRequests();
    collector.decrementActiveRequests();

    const metrics = collector.getMetrics();
    expect(metrics).toContain('http_active_requests');
  });

  it('should expose metrics in Prometheus text format', () => {
    collector.recordRequest('POST', '/commands', 201);
    const metrics = collector.getMetrics();

    // Prometheus format has # HELP and # TYPE lines
    expect(metrics).toContain('# HELP');
    expect(metrics).toContain('# TYPE');
  });
});
