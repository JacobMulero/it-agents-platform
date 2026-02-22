// Topic names
export const TOPIC_REGISTRATION = 'agent-registration';
export const TOPIC_HEARTBEAT = 'agent-heartbeat';
export const TOPIC_COMMANDS = 'agent-commands';
export const TOPIC_METRICS = 'agent-metrics';
export const TOPIC_INVENTORY = 'agent-inventory';
export const TOPIC_RESPONSES = 'agent-responses';

// Subscription names
export const SUB_REGISTRATION_HANDLER = 'cloud-registration-handler';
export const SUB_HEARTBEAT_HANDLER = 'cloud-heartbeat-handler';
export const SUB_COMMANDS_AGENT = 'agent-commands-handler';
export const SUB_METRICS_HANDLER = 'cloud-metrics-handler';
export const SUB_INVENTORY_HANDLER = 'cloud-inventory-handler';
export const SUB_RESPONSES_HANDLER = 'cloud-response-handler';
export const SUB_DIAGNOSTIC_HANDLER = 'cloud-diagnostic-handler';

// TTLs in milliseconds
export const TTL_REGISTRATION_MS = 60 * 60 * 1000; // 1 hour
export const TTL_HEARTBEAT_MS = 2 * 60 * 1000; // 2 minutes
export const TTL_COMMANDS_MS = 60 * 60 * 1000; // 1 hour
export const TTL_METRICS_MS = 5 * 60 * 1000; // 5 minutes
export const TTL_INVENTORY_MS = 10 * 60 * 1000; // 10 minutes
export const TTL_RESPONSES_MS = 60 * 60 * 1000; // 1 hour
