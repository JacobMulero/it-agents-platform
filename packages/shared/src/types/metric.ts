/** Supported metric types */
export type MetricType = 'gauge' | 'counter' | 'histogram';

/** How the metric was obtained */
export type MetricSource = 'native' | 'ai' | 'custom';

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

/** Single metric data point with source info (collector level) */
export interface MetricSample {
  name: string;
  value: number;
  unit: string;
  timestamp: string;
  agent_id: string;
  tenant_id: string;
  source: MetricSource;
  tags?: Record<string, string>;
  anomalies?: string[];
}

/** Batch sent from agent to cloud via Service Bus */
export interface MetricsBatch {
  agent_id: string;
  tenant_id: string;
  collected_at: string;
  samples: MetricSample[];
}

/** Base config for level 1/2 collectors */
export interface CollectorConfig {
  enabled: boolean;
  interval_seconds: number;
  timeout_seconds: number;
  model?: string;
}

/** Config for custom tenant collectors (level 3) */
export interface CustomCollectorConfig {
  name: string;
  prompt: string;
  response_schema?: Record<string, unknown>;
  interval_seconds: number;
  timeout_seconds: number;
  model: string;
  enabled: boolean;
}
