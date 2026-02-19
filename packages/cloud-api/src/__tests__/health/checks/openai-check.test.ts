import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OpenAICheck } from '../../../health/checks/openai-check.js';

describe('OpenAICheck', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return healthy when OpenAI endpoint responds', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200 });

    const check = new OpenAICheck({
      endpoint: 'https://foundry.cognitiveservices.azure.com/',
      apiKey: 'test-key',
      fetch: mockFetch,
    });
    const result = await check.execute();

    expect(result.name).toBe('openai');
    expect(result.status).toBe('healthy');
    expect(result.latency_ms).toBeGreaterThanOrEqual(0);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://foundry.cognitiveservices.azure.com/openai/models?api-version=2024-10-21',
      expect.objectContaining({
        headers: { 'api-key': 'test-key' },
      }),
    );
  });

  it('should return unhealthy when OpenAI endpoint fails', async () => {
    mockFetch.mockRejectedValue(new Error('Network error'));

    const check = new OpenAICheck({
      endpoint: 'https://foundry.cognitiveservices.azure.com/',
      apiKey: 'test-key',
      fetch: mockFetch,
    });
    const result = await check.execute();

    expect(result.name).toBe('openai');
    expect(result.status).toBe('unhealthy');
    expect(result.error).toBe('Network error');
  });
});
