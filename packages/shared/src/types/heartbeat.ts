/** Basic health metrics included in each heartbeat */
export interface HeartbeatMetrics {
  /** CPU usage percentage (0-100) */
  cpu_percent: number;
  /** Memory usage percentage (0-100) */
  memory_percent: number;
  /** Root disk usage percentage (0-100) */
  disk_percent: number;
  /** Total network bytes transferred (rx + tx) since boot */
  network_bytes: number;
  /** System uptime in seconds */
  uptime_seconds: number;
}

/** Payload sent by agent as periodic heartbeat */
export interface HeartbeatPayload {
  /** Agent identifier */
  readonly agent_id: string;
  /** ISO 8601 timestamp */
  timestamp: string;
  /** Basic health metrics */
  metrics: HeartbeatMetrics;
}
