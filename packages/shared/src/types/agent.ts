import type { AgentStatusEnum } from '../enums/agent-status.js';
import type { GroupSummary } from './group.js';

/** Complete information about a registered agent */
export interface AgentInfo {
  /** Unique agent identifier (UUID) */
  readonly id: string;
  /** Tenant this agent belongs to */
  readonly tenant_id: string;
  /** Human-readable agent name */
  name: string;
  /** Unique device fingerprint */
  readonly fingerprint: string;
  /** Current agent status */
  status: AgentStatusEnum;
  /** Agent software version */
  version: string;
  /** Operating system name */
  os: string;
  /** Machine hostname */
  hostname: string;
  /** ISO 8601 timestamp of last heartbeat */
  last_heartbeat_at: string | null;
  /** ISO 8601 timestamp of registration */
  readonly registered_at: string;
  /** Optional groups this agent belongs to */
  groups?: GroupSummary[];
}

/** Payload sent by agent to register with the cloud */
export interface AgentRegistrationRequest {
  /** Unique device fingerprint */
  readonly fingerprint: string;
  /** Machine hostname */
  hostname: string;
  /** Operating system name */
  os: string;
  /** OS version string */
  os_version: string;
  /** Agent software version */
  agent_version: string;
  /** Optional requested name for the agent */
  requested_name?: string;
}

/** Response from cloud after successful agent registration */
export interface AgentRegistrationResponse {
  /** Assigned agent ID (UUID) */
  readonly agent_id: string;
  /** API key for future authentication */
  readonly api_key: string;
  /** Assigned tenant ID */
  readonly tenant_id: string;
  /** Assigned agent name */
  name: string;
}
