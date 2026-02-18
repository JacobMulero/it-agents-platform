import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AiBatchCollector } from '../../../../services/metrics/collectors/ai-batch-collector.js';
import type { IAiBatchCollectorClient } from '../../../../services/metrics/collectors/ai-batch-collector.js';

const CTX = { agentId: 'agent-test', tenantId: 'tenant-test' };

function makeClient(output: string): IAiBatchCollectorClient {
  return {
    session: {
      create: vi.fn().mockResolvedValue({ id: 'session-1' }),
      prompt: vi.fn().mockResolvedValue({ output }),
    },
  };
}

const VALID_DISK_SERVICES_JSON = JSON.stringify({
  disk: {
    disks: [{ path: '/', total_bytes: 100, used_bytes: 50, free_bytes: 50, percent_used: 50, anomalies: [] }],
  },
  services: {
    services: [{ name: 'nginx', status: 'running', pid: 1234, anomalies: [] }],
  },
});

describe('AiBatchCollector', () => {
  let client: IAiBatchCollectorClient;

  beforeEach(() => {
    client = makeClient(VALID_DISK_SERVICES_JSON);
  });

  it('should return MetricSamples with source ai from valid JSON response', async () => {
    const collector = new AiBatchCollector(CTX, client, {
      categories: ['disk', 'services'],
      timeout_ms: 5000,
    });
    const samples = await collector.collect();
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.every((s) => s.source === 'ai')).toBe(true);
    expect(samples.every((s) => s.agent_id === CTX.agentId)).toBe(true);
    expect(samples.every((s) => s.tenant_id === CTX.tenantId)).toBe(true);
  });

  it('should extract JSON wrapped in markdown code fences', async () => {
    const fencedOutput = '```json\n' + VALID_DISK_SERVICES_JSON + '\n```';
    const fencedClient = makeClient(fencedOutput);
    const collector = new AiBatchCollector(CTX, fencedClient, {
      categories: ['disk', 'services'],
      timeout_ms: 5000,
    });
    const samples = await collector.collect();
    expect(samples.length).toBeGreaterThan(0);
  });

  it('should return disk samples and log warn when network is missing from response', async () => {
    const partialJson = JSON.stringify({ disk: { disks: [{ path: '/', total_bytes: 100, used_bytes: 50, free_bytes: 50, percent_used: 50, anomalies: [] }] } });
    const partialClient = makeClient(partialJson);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const collector = new AiBatchCollector(CTX, partialClient, {
      categories: ['disk', 'network'],
      timeout_ms: 5000,
    });
    const samples = await collector.collect();
    // Should have disk samples
    expect(samples.some((s) => s.name.startsWith('disk.'))).toBe(true);
    // Should have logged a warning about missing network
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('network'));
    warnSpy.mockRestore();
  });

  it('should return empty array and log error on timeout', async () => {
    const slowClient: IAiBatchCollectorClient = {
      session: {
        create: vi.fn().mockResolvedValue({ id: 'session-1' }),
        prompt: vi.fn().mockImplementation(() => new Promise(() => {})), // never resolves
      },
    };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const collector = new AiBatchCollector(CTX, slowClient, {
      categories: ['disk'],
      timeout_ms: 50,
    });
    const samples = await collector.collect();
    expect(samples).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('timeout'));
    errorSpy.mockRestore();
  });

  it('should return empty array and log error on invalid JSON response', async () => {
    const badClient = makeClient('this is not json at all');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const collector = new AiBatchCollector(CTX, badClient, {
      categories: ['disk'],
      timeout_ms: 5000,
    });
    const samples = await collector.collect();
    expect(samples).toEqual([]);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('should include read-only instruction in the prompt sent to OpenCode', async () => {
    const collector = new AiBatchCollector(CTX, client, {
      categories: ['disk'],
      timeout_ms: 5000,
    });
    await collector.collect();
    const promptCall = (client.session.prompt as ReturnType<typeof vi.fn>).mock.calls[0];
    const sentText: string = promptCall[0].body.parts[0].text;
    expect(sentText.toLowerCase()).toMatch(/solo|read.?only|no modif/i);
  });

  it('should not include network in the prompt when categories is only disk and services', async () => {
    const collector = new AiBatchCollector(CTX, client, {
      categories: ['disk', 'services'],
      timeout_ms: 5000,
    });
    await collector.collect();
    const promptCall = (client.session.prompt as ReturnType<typeof vi.fn>).mock.calls[0];
    const sentText: string = promptCall[0].body.parts[0].text;
    expect(sentText).not.toContain('network');
  });
});
