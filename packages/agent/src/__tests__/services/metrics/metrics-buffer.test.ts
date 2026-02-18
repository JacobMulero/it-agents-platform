import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MetricsBuffer } from '../../../services/metrics/metrics-buffer.js';
import type { MetricSample } from '@it-agents/shared';

function makeSample(name: string, timestamp: string): MetricSample {
  return {
    name,
    value: 1,
    unit: 'test',
    timestamp,
    agent_id: 'agent-1',
    tenant_id: 'tenant-1',
    source: 'native',
  };
}

describe('MetricsBuffer', () => {
  let tmpDir: string;
  let buffer: MetricsBuffer;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'metrics-buffer-test-'));
    buffer = new MetricsBuffer({ dir: tmpDir, max_hours: 1, max_size_mb: 50 });
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('should flush samples in chronological order after adding', async () => {
    const now = Date.now();
    const s1 = makeSample('metric.a', new Date(now + 1000).toISOString());
    const s2 = makeSample('metric.b', new Date(now + 2000).toISOString());
    const s3 = makeSample('metric.c', new Date(now).toISOString());
    await buffer.add([s1, s2, s3]);
    const flushed = await buffer.flush();
    expect(flushed.length).toBe(3);
    expect(flushed[0].name).toBe('metric.c');
    expect(flushed[1].name).toBe('metric.a');
    expect(flushed[2].name).toBe('metric.b');
  });

  it('should clear the buffer after flush', async () => {
    await buffer.add([makeSample('m1', new Date().toISOString())]);
    await buffer.flush();
    const second = await buffer.flush();
    expect(second).toEqual([]);
  });

  it('should discard oldest samples and log warn when buffer exceeds max size', async () => {
    const tinyBuffer = new MetricsBuffer({ dir: tmpDir, max_hours: 1, max_size_mb: 0.0001 });
    const warnSpy: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnSpy.push(args.join(' '));

    const samples = Array.from({ length: 100 }, (_, i) =>
      makeSample(`m${i}`, new Date(Date.now() + i * 1000).toISOString()),
    );
    await tinyBuffer.add(samples);

    console.warn = originalWarn;
    expect(warnSpy.some((m) => m.toLowerCase().includes('size') || m.toLowerCase().includes('limit') || m.toLowerCase().includes('discard'))).toBe(true);
  });

  it('should discard expired samples older than max_hours on flush', async () => {
    const expiredTs = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(); // 2 hours ago
    const freshTs = new Date().toISOString();
    const shortBuffer = new MetricsBuffer({ dir: tmpDir, max_hours: 1, max_size_mb: 50 });
    await shortBuffer.add([
      makeSample('expired', expiredTs),
      makeSample('fresh', freshTs),
    ]);
    const flushed = await shortBuffer.flush();
    expect(flushed.some((s) => s.name === 'expired')).toBe(false);
    expect(flushed.some((s) => s.name === 'fresh')).toBe(true);
  });

  it('should not crash when write fails (simulated by using a non-writable path)', async () => {
    const badBuffer = new MetricsBuffer({ dir: '/nonexistent/path/xyz', max_hours: 1, max_size_mb: 50 });
    const errorSpy: string[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => errorSpy.push(args.join(' '));
    await badBuffer.add([makeSample('m1', new Date().toISOString())]);
    console.error = originalError;
    expect(errorSpy.length).toBeGreaterThan(0);
  });
});
