import { describe, it, expect } from 'vitest';
import { TOPOLOGY } from '../../../infra/service-bus/topology.js';
import {
  TOPIC_REGISTRATION,
  TOPIC_HEARTBEAT,
  TOPIC_COMMANDS,
  TOPIC_METRICS,
  TOPIC_INVENTORY,
  TOPIC_RESPONSES,
} from '../../../infra/service-bus/constants.js';

describe('Service Bus topology', () => {
  it('should define exactly 6 topics', () => {
    expect(TOPOLOGY).toHaveLength(6);
  });

  it('should define the correct topic names', () => {
    const topicNames = TOPOLOGY.map((t) => t.topicName);
    expect(topicNames).toContain('agent-registration');
    expect(topicNames).toContain('agent-heartbeat');
    expect(topicNames).toContain('agent-commands');
    expect(topicNames).toContain('agent-metrics');
    expect(topicNames).toContain('agent-inventory');
    expect(topicNames).toContain('agent-responses');
  });

  it('each topic should have at least 1 subscription', () => {
    for (const topic of TOPOLOGY) {
      expect(topic.subscriptions.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('each subscription should have MaxDeliveryCount > 0', () => {
    for (const topic of TOPOLOGY) {
      for (const sub of topic.subscriptions) {
        expect(sub.maxDeliveryCount).toBeGreaterThan(0);
      }
    }
  });

  it('each topic should have TTL > 0', () => {
    for (const topic of TOPOLOGY) {
      expect(topic.defaultMessageTtlMs).toBeGreaterThan(0);
    }
  });

  it('constants should export correct topic names', () => {
    expect(TOPIC_REGISTRATION).toBe('agent-registration');
    expect(TOPIC_HEARTBEAT).toBe('agent-heartbeat');
    expect(TOPIC_COMMANDS).toBe('agent-commands');
    expect(TOPIC_METRICS).toBe('agent-metrics');
    expect(TOPIC_INVENTORY).toBe('agent-inventory');
    expect(TOPIC_RESPONSES).toBe('agent-responses');
  });

  it('should have specific MaxDeliveryCount per subscription type', () => {
    const getMaxDelivery = (topicName: string) => {
      const topic = TOPOLOGY.find((t) => t.topicName === topicName);
      return topic?.subscriptions[0]?.maxDeliveryCount;
    };

    expect(getMaxDelivery('agent-registration')).toBe(5);
    expect(getMaxDelivery('agent-heartbeat')).toBe(3);
    expect(getMaxDelivery('agent-commands')).toBe(10);
    expect(getMaxDelivery('agent-metrics')).toBe(3);
    expect(getMaxDelivery('agent-inventory')).toBe(3);
    expect(getMaxDelivery('agent-responses')).toBe(5);
  });
});
