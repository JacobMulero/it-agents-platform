/** Supported metric types */
export type MetricType = 'gauge' | 'counter' | 'histogram';

/** Single metric data point */
export interface MetricPayload {
  /** Agent that collected the metric */
  readonly agent_id: string;
  /** Metric name (e.g. 'cpu_percent', 'disk_usage_percent') */
  name: string;
  /** Numeric value */
  value: number;
  /** Type of metric */
  type: MetricType;
  /** ISO 8601 timestamp */
  timestamp: string;
  /** Optional key-value labels for dimensions */
  labels?: Record<string, string>;
}

/** Individual metric within a batch (without agent_id/timestamp) */
export interface MetricEntry {
  /** Metric name */
  name: string;
  /** Numeric value */
  value: number;
  /** Type of metric */
  type: MetricType;
  /** Optional labels */
  labels?: Record<string, string>;
}

/** Batch of metrics sent together */
export interface MetricBatch {
  /** Agent that collected the metrics */
  readonly agent_id: string;
  /** ISO 8601 timestamp for the batch */
  timestamp: string;
  /** Collection of metrics */
  metrics: MetricEntry[];
}
