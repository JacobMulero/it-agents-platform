export const PLATFORM_NAME = 'it-agents-platform';

export type {
  AgentInfo,
  AgentRegistrationRequest,
  AgentRegistrationResponse,
} from './types/agent.js';
export type { HeartbeatPayload, HeartbeatMetrics } from './types/heartbeat.js';
export type {
  CommandPayload,
  CommandResult,
  CommandStatus,
} from './types/command.js';

export { AgentStatusEnum } from './enums/agent-status.js';
