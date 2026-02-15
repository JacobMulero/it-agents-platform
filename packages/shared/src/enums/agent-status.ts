/** Possible states for an agent in the platform */
export enum AgentStatusEnum {
  /** Active and sending heartbeats */
  ONLINE = 'online',
  /** No heartbeat received within TTL */
  OFFLINE = 'offline',
  /** Currently executing a command or task */
  BUSY = 'busy',
  /** Agent reported an error condition */
  ERROR = 'error',
  /** Manually paused by operator */
  MAINTENANCE = 'maintenance',
  /** Registered but not yet connected */
  PENDING = 'pending',
}
