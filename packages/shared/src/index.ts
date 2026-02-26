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
  CommandType,
} from './types/command.js';

export type {
  MetricPayload,
  MetricEntry,
  MetricBatch,
  MetricType,
  MetricSource,
  MetricSample,
  MetricsBatch,
  CollectorConfig,
  CustomCollectorConfig,
} from './types/metric.js';
export type {
  ApprovalRequest,
  ApprovalDecision,
  ApprovalStatus,
  ApprovalPolicy,
  ApprovalPolicyAllowlistEntry,
  ApprovalPolicyConfig,
  RiskLevel,
} from './types/approval.js';
export type {
  TaskMode,
  TaskModel,
  TaskSchedule,
  RetryPolicy,
  ScheduledTask,
  TaskResultFinding,
  TaskResult,
  TaskScheduleFile,
} from './types/task.js';
export type {
  Runbook,
  RunbookStep,
  RunbookStepCondition,
  RunbookConditionType,
  RunbookFailureAction,
  RunbookTrigger,
  RunbookExecution,
  RunbookExecutionStatus,
  RunbookStepStatus,
  StepResult,
} from './types/runbooks.js';
export type {
  OperationalPeriod,
  OperationalGroupBy,
  OperationalMetricsTrendPoint,
  OperationalMetricsSummary,
  OperationalAgentBreakdownRow,
  OperationalAlertTypeBreakdownRow,
  OperationalRunbookBreakdownRow,
  OperationalBreakdownRow,
  OperationalMetricsBreakdown,
} from './types/operational-metrics.js';

export type {
  AuditActorType,
  AuditAction,
  AuditLogEntry,
  AuditLogFilters,
  ComplianceReport,
  ComplianceReportSummary,
} from './types/audit-log.js';
export type {
  AIDecisionType,
  AIDecisionLogEntry,
  AIDecisionFilters,
  AIDecisionFeedbackInput,
  AIDecisionStats,
  AIDecisionStatsRow,
} from './types/ai-decisions.js';

export type {
  InventoryServiceState,
  InventoryPortProtocol,
  InventoryPackage,
  InventoryService,
  InventoryPort,
  InventoryUser,
  InventoryCertificate,
  InventorySnapshotData,
  InventorySnapshotPayload,
  InventoryChangeType,
  InventoryItemType,
  InventoryChange,
} from './types/inventory.js';
export type {
  VulnerabilitySeverity,
  AgentVulnerability,
  VulnerabilityListItem,
  VulnerabilitySummary,
  VulnerabilitySearchResult,
} from './types/vulnerability.js';
export type {
  DependencyDiscoveryMethod,
  DependencyChangeType,
  ServiceDependencyInput,
  ServiceDependencyIngestionPayload,
  ServiceDependencyChange,
  ServiceDependencyEdge,
  ServiceDependencyNode,
  ServiceDependencyGraph,
} from './types/dependencies.js';

export type {
  NotificationDigestFrequency,
  NotificationPreferenceKey,
  NotificationPreferences,
  NotificationPreferencesUpdate,
  NotificationLogStatus,
  EmailProviderType,
  NotificationLogEntry,
  NotificationLogFilters,
  NotificationDigestSummary,
  NotificationDigest,
  PushSubscriptionKeys,
  PushSubscriptionPayload,
  PushSubscriptionRecord,
} from './types/notification.js';
export type {
  WebhookEventType,
  WebhookPayload,
  WebhookConfig,
  WebhookConfigInput,
  WebhookDeliveryLog,
} from './types/webhook.js';
export type {
  ChatChannel,
  ChatEventType,
  ChatEventChannelOverride,
  ChatEventChannelOverrides,
  ChatIntegrationConfig,
  ChatIntegrationConfigInput,
  ChatNotificationInput,
} from './types/chat-integration.js';
export type {
  ReportFrequency,
  ReportSection,
  ReportSchedule,
  ReportScheduleInput,
  ReportHistoryEntry,
  ReportHistoryFilters,
} from './types/report.js';
export type {
  Group,
  GroupInput,
  GroupSummary,
  AlertThresholdOverrides,
} from './types/group.js';
export type {
  SearchType,
  DiagnosticRecordStatus,
  SearchResultGroup,
  SearchAgentResult,
  SearchAlertResult,
  SearchCommandResult,
  SearchRunbookResult,
  SearchDiagnosticResult,
  GlobalSearchResults,
} from './types/search.js';

export type {
  AlertSeverity,
  AlertStatus,
  AlertRuleType,
  RemediationPolicy,
  RemediationStatus,
  AlertResolvedBy,
  ThresholdOperator,
  ThresholdCondition,
  AbsenceCondition,
  ChangeCondition,
  AlertCondition,
  AlertRule,
  CreateAlertRuleInput,
  Alert,
} from './types/alert.js';

export type {
  Incident,
  IncidentStatus,
} from './types/incident.js';

export type {
  WsEvent,
  WsEventType,
  AgentStatusChangedEvent,
  NewAlertEvent,
  ApprovalRequestedEvent,
  CommandCompletedEvent,
  IncidentCreatedEvent,
  IncidentUpdatedEvent,
  IncidentResolvedEvent,
  RecommendationExecutedEvent,
} from './types/ws-events.js';

export { AgentStatusEnum } from './enums/agent-status.js';

export { validateEnv } from './config/env-validator.js';

export type {
  DiagnosticAction,
  DiagnosticRootCause,
  DiagnosticResult,
  DiagnosticRequest,
  DiagnosticStatus,
  DiagnosticResponse,
  SectionStatus,
  DiagnosticSection,
  DetectedAnomaly,
  Recommendation,
  TrendDirection,
  HistoricalContext,
  DiagnosticReport,
  AgentDiagnosticRequest,
} from './types/diagnostics.js';

export { wildcardMatch } from './utils/wildcard-match.js';

export type {
  UserRole,
  User,
  InviteUserRequest,
  ChangeUserRoleRequest,
} from './types/user.js';

export type {
  UpdateStatus,
  UpdateNotification,
  UpdateStatusReport,
  AgentUpdate,
} from './types/update.js';

export type {
  TenantLimits,
  TenantSettings,
  Tenant,
} from './types/tenant.js';
export { DEFAULT_TENANT_LIMITS } from './types/tenant.js';
