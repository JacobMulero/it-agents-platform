import {
  TOPIC_REGISTRATION,
  TOPIC_HEARTBEAT,
  TOPIC_COMMANDS,
  TOPIC_METRICS,
  TOPIC_INVENTORY,
  TOPIC_RESPONSES,
  SUB_REGISTRATION_HANDLER,
  SUB_HEARTBEAT_HANDLER,
  SUB_COMMANDS_AGENT,
  SUB_METRICS_HANDLER,
  SUB_INVENTORY_HANDLER,
  SUB_RESPONSES_HANDLER,
  SUB_DIAGNOSTIC_HANDLER,
  TTL_REGISTRATION_MS,
  TTL_HEARTBEAT_MS,
  TTL_COMMANDS_MS,
  TTL_METRICS_MS,
  TTL_INVENTORY_MS,
  TTL_RESPONSES_MS,
} from './constants.js';

export interface SubscriptionDefinition {
  readonly subscriptionName: string;
  readonly maxDeliveryCount: number;
}

export interface TopicDefinition {
  readonly topicName: string;
  readonly defaultMessageTtlMs: number;
  readonly subscriptions: readonly SubscriptionDefinition[];
}

/** Declarative topology for Azure Service Bus topics and subscriptions. */
export const TOPOLOGY: readonly TopicDefinition[] = [
  {
    topicName: TOPIC_REGISTRATION,
    defaultMessageTtlMs: TTL_REGISTRATION_MS,
    subscriptions: [
      { subscriptionName: SUB_REGISTRATION_HANDLER, maxDeliveryCount: 5 },
    ],
  },
  {
    topicName: TOPIC_HEARTBEAT,
    defaultMessageTtlMs: TTL_HEARTBEAT_MS,
    subscriptions: [
      { subscriptionName: SUB_HEARTBEAT_HANDLER, maxDeliveryCount: 3 },
    ],
  },
  {
    topicName: TOPIC_COMMANDS,
    defaultMessageTtlMs: TTL_COMMANDS_MS,
    subscriptions: [
      { subscriptionName: SUB_COMMANDS_AGENT, maxDeliveryCount: 10 },
    ],
  },
  {
    topicName: TOPIC_METRICS,
    defaultMessageTtlMs: TTL_METRICS_MS,
    subscriptions: [
      { subscriptionName: SUB_METRICS_HANDLER, maxDeliveryCount: 3 },
    ],
  },
  {
    topicName: TOPIC_INVENTORY,
    defaultMessageTtlMs: TTL_INVENTORY_MS,
    subscriptions: [
      { subscriptionName: SUB_INVENTORY_HANDLER, maxDeliveryCount: 3 },
    ],
  },
  {
    topicName: TOPIC_RESPONSES,
    defaultMessageTtlMs: TTL_RESPONSES_MS,
    subscriptions: [
      { subscriptionName: SUB_RESPONSES_HANDLER, maxDeliveryCount: 5 },
      { subscriptionName: 'agent-response-handler', maxDeliveryCount: 5 },
      { subscriptionName: SUB_DIAGNOSTIC_HANDLER, maxDeliveryCount: 3 },
    ],
  },
];
