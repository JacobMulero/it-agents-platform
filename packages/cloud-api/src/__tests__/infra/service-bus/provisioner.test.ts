import { describe, it, expect, vi, beforeEach } from 'vitest';
import { provisionTopology } from '../../../infra/service-bus/provisioner.js';
import { TOPOLOGY } from '../../../infra/service-bus/topology.js';

function createMockAdminClient(options?: {
  existingTopics?: string[];
  existingSubscriptions?: Map<string, string[]>;
}) {
  const existingTopics = options?.existingTopics ?? [];
  const existingSubscriptions = options?.existingSubscriptions ?? new Map();

  return {
    createTopic: vi.fn().mockResolvedValue(undefined),
    createSubscription: vi.fn().mockResolvedValue(undefined),
    topicExists: vi.fn().mockImplementation(async (name: string) => {
      return existingTopics.includes(name);
    }),
    subscriptionExists: vi
      .fn()
      .mockImplementation(async (topicName: string, subName: string) => {
        return existingSubscriptions.get(topicName)?.includes(subName) ?? false;
      }),
  };
}

describe('provisioner', () => {
  it('should create all topics and subscriptions when none exist', async () => {
    const mockAdmin = createMockAdminClient();

    await provisionTopology(mockAdmin as never);

    expect(mockAdmin.createTopic).toHaveBeenCalledTimes(6);
    // Total subscriptions across all topics
    const totalSubs = TOPOLOGY.reduce(
      (acc, t) => acc + t.subscriptions.length,
      0,
    );
    expect(mockAdmin.createSubscription).toHaveBeenCalledTimes(totalSubs);
  });

  it('should not recreate topics that already exist (idempotent)', async () => {
    const mockAdmin = createMockAdminClient({
      existingTopics: [
        'agent-registration',
        'agent-heartbeat',
        'agent-commands',
        'agent-metrics',
        'agent-inventory',
        'agent-responses',
      ],
      existingSubscriptions: new Map([
        ['agent-registration', ['cloud-registration-handler']],
        ['agent-heartbeat', ['cloud-heartbeat-handler']],
        ['agent-commands', ['agent-commands-handler']],
        ['agent-metrics', ['cloud-metrics-handler']],
        ['agent-inventory', ['cloud-inventory-handler']],
        ['agent-responses', ['cloud-response-handler', 'agent-response-handler', 'cloud-diagnostic-handler']],
      ]),
    });

    await provisionTopology(mockAdmin as never);

    expect(mockAdmin.createTopic).not.toHaveBeenCalled();
    expect(mockAdmin.createSubscription).not.toHaveBeenCalled();
  });

  it('should only create missing subscriptions', async () => {
    const mockAdmin = createMockAdminClient({
      existingTopics: ['agent-registration'],
      existingSubscriptions: new Map(),
    });

    // Only registration topic exists, but subscription doesn't
    mockAdmin.topicExists.mockImplementation(async (name: string) => {
      return name === 'agent-registration';
    });

    await provisionTopology(mockAdmin as never);

    // 5 missing topics should be created
    expect(mockAdmin.createTopic).toHaveBeenCalledTimes(5);
    // All subscriptions should be created (1 per existing topic + 2 for agent-responses)
    const totalSubs = TOPOLOGY.reduce((acc, t) => acc + t.subscriptions.length, 0);
    expect(mockAdmin.createSubscription).toHaveBeenCalledTimes(totalSubs);
  });

  it('should continue provisioning if one topic fails', async () => {
    const mockAdmin = createMockAdminClient();
    mockAdmin.createTopic
      .mockResolvedValueOnce(undefined) // first topic succeeds
      .mockRejectedValueOnce(new Error('Azure error')) // second fails
      .mockResolvedValue(undefined); // rest succeed

    // Should not throw
    await expect(provisionTopology(mockAdmin as never)).resolves.not.toThrow();

    // Should still attempt all 6 topics
    expect(mockAdmin.createTopic).toHaveBeenCalledTimes(6);
  });
});
