import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CustomPromptCollector } from '../../../../services/metrics/collectors/custom-prompt-collector.js';
import type { CustomCollectorConfig } from '@it-agents/shared';
import type { IAiBatchCollectorClient } from '../../../../services/metrics/collectors/ai-batch-collector.js';

const CTX = { agentId: 'agent-test', tenantId: 'tenant-test' };

const BASE_CONFIG: CustomCollectorConfig = {
  name: 'docker-services',
  prompt: 'List active Docker containers',
  interval_seconds: 60,
  timeout_seconds: 30,
  model: 'default',
  enabled: true,
};

function makeClient(output: string): IAiBatchCollectorClient {
  return {
    session: {
      create: vi.fn().mockResolvedValue({ id: 'session-1' }),
      prompt: vi.fn().mockResolvedValue({ output }),
    },
  };
}

describe('CustomPromptCollector', () => {
  it('should parse valid JSON from OpenCode and return MetricSamples with source custom', async () => {
    const json = JSON.stringify({ containers: [{ name: 'nginx', status: 'Up' }] });
    const collector = new CustomPromptCollector(CTX, makeClient(json), BASE_CONFIG);
    const samples = await collector.collect();
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.every((s) => s.source === 'custom')).toBe(true);
    expect(samples.every((s) => s.agent_id === CTX.agentId)).toBe(true);
  });

  it('should return empty array and log error when OpenCode fails', async () => {
    const errorClient: IAiBatchCollectorClient = {
      session: {
        create: vi.fn().mockRejectedValue(new Error('OpenCode unavailable')),
        prompt: vi.fn(),
      },
    };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const collector = new CustomPromptCollector(CTX, errorClient, BASE_CONFIG);
    const samples = await collector.collect();
    expect(samples).toEqual([]);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('should return empty array and log warn when response does not match response_schema', async () => {
    const json = JSON.stringify({ unexpected_field: 'value' });
    const configWithSchema: CustomCollectorConfig = {
      ...BASE_CONFIG,
      response_schema: { required_field: 'string' },
    };
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const collector = new CustomPromptCollector(CTX, makeClient(json), configWithSchema);
    const samples = await collector.collect();
    expect(samples).toEqual([]);
    expect(warnSpy.mock.calls.length + errorSpy.mock.calls.length).toBeGreaterThan(0);
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it('should return empty array and log error when prompt times out', async () => {
    const slowClient: IAiBatchCollectorClient = {
      session: {
        create: vi.fn().mockResolvedValue({ id: 'session-1' }),
        prompt: vi.fn().mockImplementation(() => new Promise(() => {})),
      },
    };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const shortConfig: CustomCollectorConfig = { ...BASE_CONFIG, timeout_seconds: 0.05 };
    const collector = new CustomPromptCollector(CTX, slowClient, shortConfig);
    const samples = await collector.collect();
    expect(samples).toEqual([]);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('should include the tenant prompt and read-only instruction in the sent prompt', async () => {
    const json = JSON.stringify({ result: 'ok' });
    const client = makeClient(json);
    const collector = new CustomPromptCollector(CTX, client, BASE_CONFIG);
    await collector.collect();
    const promptCall = (client.session.prompt as ReturnType<typeof vi.fn>).mock.calls[0];
    const sentText: string = promptCall[0].body.parts[0].text;
    expect(sentText).toContain('List active Docker containers');
    expect(sentText.toLowerCase()).toMatch(/solo|read.?only|no modif/i);
  });
});
