import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ServiceBusCheck } from '../../../health/checks/service-bus-check.js';

describe('ServiceBusCheck', () => {
  const mockClient = {
    getTopicRuntimeProperties: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return healthy when Service Bus is reachable', async () => {
    mockClient.getTopicRuntimeProperties.mockResolvedValue({
      name: 'agent-commands',
      subscriptionCount: 2,
    });

    const check = new ServiceBusCheck({ adminClient: mockClient as any });
    const result = await check.execute();

    expect(result.name).toBe('service-bus');
    expect(result.status).toBe('healthy');
    expect(result.latency_ms).toBeGreaterThanOrEqual(0);
  });

  it('should return unhealthy when Service Bus is unreachable', async () => {
    mockClient.getTopicRuntimeProperties.mockRejectedValue(
      new Error('Service Bus unavailable'),
    );

    const check = new ServiceBusCheck({ adminClient: mockClient as any });
    const result = await check.execute();

    expect(result.name).toBe('service-bus');
    expect(result.status).toBe('unhealthy');
    expect(result.error).toBe('Service Bus unavailable');
  });
});
