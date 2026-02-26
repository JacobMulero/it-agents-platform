import express from 'express';
import type pg from 'pg';
import { requestId } from './middleware/request-id.js';
import { errorHandler } from './middleware/error-handler.js';
import { createHealthRouter } from './routes/health.js';
import { createAgentsRouter } from './routes/agents.js';
import { createRegistrationTokensRouter } from './routes/registration-tokens.js';
import { createCommandsRouter } from './routes/commands.js';
import { createTasksRouter } from './routes/task-routes.js';
import { createTemplatesRouter } from './routes/template-routes.js';
import { createApprovalRequestsRouter } from './routes/approval-requests.js';
import { createAuditRouter } from './routes/audit-routes.js';
import { createAuditLogRouter } from './routes/audit-log.js';
import { createAIDecisionsRouter } from './routes/ai-decisions.js';
import { createAlertsRouter } from './routes/alerts.js';
import { createAlertRulesRouter } from './routes/alert-rules.js';
import { createIncidentsRouter } from './routes/incidents.js';
import { createMetricsRouter } from './routes/metrics.js';
import { createOperationalMetricsRouter } from './routes/operational-metrics.js';
import { createInventoryRouter } from './routes/inventory.js';
import { createVulnerabilitiesRouter } from './routes/vulnerabilities.js';
import { createDependenciesRouter } from './routes/dependencies.js';
import { createTenantSettingsRouter } from './routes/tenant-settings-routes.js';
import { createDiagnosticsRouter } from './routes/diagnostics.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createWebhooksRouter } from './routes/webhooks.js';
import { createReportsRouter } from './routes/reports.js';
import { createIntegrationsRouter } from './routes/integrations.js';
import { createGroupsRouter } from './routes/groups.js';
import { createSearchRouter } from './routes/search.js';
import { createTenantUsageRouter } from './routes/tenant-usage.js';
import { createTenantsRouter } from './routes/tenants.js';
import { createUsersRouter } from './routes/users.js';
import { createUpdatesRouter } from './routes/updates.js';
import { createRateLimitMiddleware } from './middleware/rate-limit.js';
import { executeDiagnosticRecommendation } from './services/diagnostics/recommendation-execution-service.js';
import { createRunbooksRouter } from './routes/runbooks.js';
import { createRunbookExecutionEngine, createDefaultCommandExecutor } from './services/runbooks/runbook-execution-engine.js';
import { findRunbookById, findRunbookExecutionById, updateRunbookExecution } from './repositories/runbook-repository.js';
import {
  createDiagnostic,
  updateDiagnosticStatus,
  hasActiveDiagnostic,
  getDiagnostic,
  listDiagnosticsForAgent,
  updateActionStatus as updateDiagnosticActionStatus,
} from './repositories/diagnostic-repository.js';
import { findPendingByTenant, findApprovalById } from './repositories/approval-request-repository.js';
import { processDecision } from './services/approval-flow-service.js';
import { findAuditLogs } from './services/approval-audit-service.js';
import { listAuditLogs, exportAuditLogs } from './repositories/audit-log-repository.js';
import { listAIDecisions, exportAIDecisions, updateAIDecisionFeedback, getAIDecisionStats } from './repositories/ai-decision-repository.js';
import { listAlerts, findAlertById, updateAlert } from './repositories/alerts-repository.js';
import { insertAlertRule, listAlertRules, findAlertRuleById, updateAlertRule, deleteAlertRule } from './repositories/alert-rules-repository.js';
import { queryMetrics } from './repositories/metrics-repository.js';
import { getLatestSnapshotWithSummary, listInventoryChangeHistory, searchInventory } from './services/inventory/inventory-service.js';
import { listAgentVulnerabilities, listTenantVulnerabilities, getVulnerabilitySummary, searchVulnerabilityByCve } from './repositories/vulnerability-repository.js';
import { getDependencyGraph, getAgentDependencies, getImpactAnalysis, createManualDependency } from './services/dependencies/dependency-service.js';
import { getOperationalMetricsSummary, exportOperationalMetricsCsv } from './services/metrics/operational-metrics-service.js';
import { getApprovalPolicy, updateApprovalPolicy } from './services/approval-policy-service.js';
import { listIncidents, getIncidentDetail, acknowledgeIncident } from './services/incidents/incident-service.js';
import { buildComplianceReport } from './services/audit-log-service.js';
import { createNotificationService } from './services/notifications/notification-service.js';
import { createPushNotificationService } from './services/notifications/push-notification-service.js';
import { createReportService } from './services/reports/report-service.js';
import { createChatIntegrationService } from './services/integrations/chat-integration-service.js';
import { globalSearch } from './services/search/search-service.js';
import { withTenantContext } from './db/tenant-context.js';
import type { CommandQueueDeps } from './services/command-queue-service.js';
import type { ScheduledTaskServiceDeps } from './services/scheduled-task-service.js';
import type { ExecuteTemplateServiceDeps } from './services/prompt-template-service.js';
import { createReportSchedule, getReportHistoryById, listReportHistory } from './repositories/report-repository.js';
import { RateLimitService } from './services/rate-limits/rate-limit-service.js';

export interface AppDeps {
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: Function; warn?: Function; error: Function };
  pendingDiagnostics?: Map<string, string>; // diagnosticId → tenantId
  rateLimiter?: RateLimitService;
  emailProviderFactory?: (tenantId: string) => Promise<import('./services/notifications/notification-service.js').EmailProvider>;
}

export function createApp(pool?: pg.Pool, deps?: AppDeps): express.Application {
  const app = express();

  app.use(express.json());
  app.use(requestId);

  // Public routes (no auth)
  app.use(createHealthRouter(pool));

  // If pool is provided, mount tenant-aware routes
  if (pool && deps) {
    // Tenant resolution: from JWT claim (tid), Bearer token decode, or x-tenant-id header (dev/testing)
    app.use((req, _res, next) => {
      if (req.auth?.tid) {
        req.tenantId = req.auth.tid;
      } else {
        // Try to extract tenant from Bearer token payload (no signature verification in dev)
        const authHeader = req.headers.authorization;
        if (authHeader?.startsWith('Bearer ')) {
          try {
            const payload = JSON.parse(
              Buffer.from(authHeader.slice(7).split('.')[1], 'base64url').toString(),
            );
            if (payload.tid) {
              req.tenantId = payload.tid;
              req.auth = { oid: payload.oid ?? '', tid: payload.tid, email: payload.preferred_username ?? '' };
            }
          } catch {
            // ignore decode errors, fall through to header
          }
        }
        if (!req.tenantId) {
          const tenantHeader = req.headers['x-tenant-id'] as string | undefined;
          if (tenantHeader) {
            req.tenantId = tenantHeader;
          }
        }
        const userHeader = req.headers['x-user-id'] as string | undefined;
        if (userHeader) {
          req.userId = userHeader;
        }
        // Dev/testing bypass for userRole via x-user-role header
        const roleHeader = req.headers['x-user-role'] as string | undefined;
        if (roleHeader && ['admin', 'operator', 'viewer'].includes(roleHeader)) {
          req.userRole = roleHeader;
        }
      }
      next();
    });

    // User role resolution: lookup role from DB based on authenticated user
    app.use(async (req, _res, next) => {
      if (req.userRole || !req.tenantId || !req.auth?.oid || !pool) {
        next();
        return;
      }
      try {
        const role = await withTenantContext(pool, req.tenantId, async (client) => {
          const result = await client.query<{ role: string }>(
            'SELECT role FROM users WHERE entra_id = $1 LIMIT 1',
            [req.auth!.oid],
          );
          return result.rows[0]?.role ?? null;
        });
        if (role) req.userRole = role;
      } catch {
        // If DB lookup fails, leave userRole unset (routes will deny admin access)
      }
      next();
    });

    app.use(async (req, _res, next) => {
      if (req.userId || !req.tenantId || !req.auth?.oid || !pool) {
        next();
        return;
      }
      try {
        const userId = await withTenantContext(pool, req.tenantId, async (client) => {
          const result = await client.query<{ id: string }>(
            'SELECT id FROM users WHERE entra_id = $1 LIMIT 1',
            [req.auth!.oid],
          );
          return result.rows[0]?.id ?? null;
        });
        if (userId) req.userId = userId;
      } catch {
        // ignore user lookup failures
      }
      next();
    });

    const rateLimiter = deps.rateLimiter ?? new RateLimitService({
      pool,
      logger: {
        info: deps.logger.info,
        warn: deps.logger.warn ?? deps.logger.info,
        error: deps.logger.error,
      },
    });

    app.use(createRateLimitMiddleware(rateLimiter));

    const queueDeps: CommandQueueDeps = {
      pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: deps.logger,
    };

    const taskServiceDeps: ScheduledTaskServiceDeps = {
      pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: deps.logger as ScheduledTaskServiceDeps['logger'],
    };

    const templateServiceDeps: ExecuteTemplateServiceDeps = {
      pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: deps.logger as ExecuteTemplateServiceDeps['logger'],
    };

    const runbookLogger = {
      info: deps.logger.info,
      error: deps.logger.error,
      warn: (deps.logger as { warn?: Function }).warn ?? deps.logger.info,
    };

    const runbookEngine = createRunbookExecutionEngine({
      store: {
        getExecution: (tenantId, executionId) => findRunbookExecutionById(pool, tenantId, executionId),
        updateExecution: (tenantId, executionId, updates) => updateRunbookExecution(pool, tenantId, executionId, updates),
        getRunbook: (tenantId, runbookId) => findRunbookById(pool, tenantId, runbookId),
      },
      commandExecutor: createDefaultCommandExecutor({
        pool,
        publishToServiceBus: deps.publishToServiceBus,
        logger: runbookLogger,
      }),
      logger: runbookLogger,
    });

    // Core routes
    app.use(createAgentsRouter(pool));
    app.use(createRegistrationTokensRouter(pool));
    app.use(createCommandsRouter(pool, queueDeps));
    app.use(createGroupsRouter({ pool, queueDeps, logger: deps.logger }));
    app.use(createTasksRouter(taskServiceDeps));
    app.use(createTemplatesRouter(templateServiceDeps));
    app.use(createRunbooksRouter({
      pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: runbookLogger,
    }));
    app.use(createSearchRouter({
      globalSearch: (tenantId, options) => globalSearch(pool, tenantId, options),
    }));

    // Approval routes
    app.use(createApprovalRequestsRouter({
      findPendingByTenant: (tenantId, opts) => findPendingByTenant(pool, tenantId, opts),
      findApprovalById: (tenantId, id) => findApprovalById(pool, tenantId, id),
      processDecision: async (req) => {
        const result = await processDecision(
          {
            updateDecision: async (tenantId, requestId, input) => {
              const { updateDecision } = await import('./repositories/approval-request-repository.js');
              return updateDecision(pool, tenantId, requestId, input);
            },
            findApprovalById: (tenantId, requestId) => findApprovalById(pool, tenantId, requestId),
            publishToServiceBus: deps.publishToServiceBus,
            logger: deps.logger as { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void },
          },
          req,
        );

        if (result.ok && result.data?.context?.execution_id) {
          await runbookEngine.resumeExecution({
            tenantId: req.tenantId,
            executionId: String(result.data.context.execution_id),
            decision: req.decision,
          });
        }

        if (result.ok && req.decision === 'approved') {
          try {
            const context = result.data.context as Record<string, unknown>;
            const diagnosticId = context?.diagnostic_id as string | undefined;
            const recommendationIndexRaw = context?.recommendation_index as number | string | undefined;
            const agentId = context?.agent_id as string | undefined;

            if (diagnosticId && agentId && recommendationIndexRaw !== undefined) {
              const recommendationIndex = typeof recommendationIndexRaw === 'number'
                ? recommendationIndexRaw
                : parseInt(String(recommendationIndexRaw), 10);

              if (!Number.isNaN(recommendationIndex)) {
                await executeDiagnosticRecommendation(
                  {
                    pool,
                    publishToServiceBus: deps.publishToServiceBus,
                    logger: deps.logger as { info: Function; warn: Function; error: Function },
                  },
                  {
                    tenantId: req.tenantId,
                    diagnosticId,
                    recommendationIndex,
                    agentId,
                    skipApproval: true,
                  },
                );
              }
            }
          } catch (err) {
            deps.logger.error({ err }, 'Failed to execute approved diagnostic recommendation');
          }
        }

        return result;
      },
    }));

    // Audit routes
    app.use(createAuditRouter({
      findAuditLogs: (tenantId, filters) => findAuditLogs(pool, tenantId, filters),
    }));

    app.use(createAuditLogRouter({
      listAuditLogs: (tenantId, filters) => listAuditLogs(pool, tenantId, filters),
      exportAuditLogs: (tenantId, filters) => exportAuditLogs(pool, tenantId, filters),
      buildComplianceReport: (tenantId, period) => buildComplianceReport(pool, tenantId, period),
    }));

    // AI decision log routes
    app.use(createAIDecisionsRouter({
      listAIDecisions: (tenantId, filters) => listAIDecisions(pool, tenantId, filters),
      exportAIDecisions: (tenantId, filters) => exportAIDecisions(pool, tenantId, filters),
      updateFeedback: (tenantId, id, input) => updateAIDecisionFeedback(pool, tenantId, id, input),
      getStats: (tenantId, filters) => getAIDecisionStats(pool, tenantId, filters),
    }));

    // Alert routes
    app.use(createAlertsRouter({
      listAlerts: (tenantId, opts) => listAlerts(pool, tenantId, opts),
      findAlert: (tenantId, id) => findAlertById(pool, tenantId, id),
      acknowledgeAlert: (tenantId, id) => updateAlert(pool, tenantId, id, { status: 'acknowledged' }),
    }));

    // Incidents routes
    app.use(createIncidentsRouter({
      listIncidents: (tenantId, opts) => listIncidents({ pool }, tenantId, opts),
      getIncidentDetail: (tenantId, id) => getIncidentDetail({ pool }, tenantId, id),
      acknowledgeIncident: (tenantId, id) => acknowledgeIncident({ pool }, tenantId, id),
    }));

    // Alert rules routes
    app.use(createAlertRulesRouter({
      insertRule: (tenantId, input) => insertAlertRule(pool, tenantId, input),
      listRules: (tenantId) => listAlertRules(pool, tenantId),
      findRule: (tenantId, id) => findAlertRuleById(pool, tenantId, id),
      updateRule: (tenantId, id, input) => updateAlertRule(pool, tenantId, id, input),
      deleteRule: (tenantId, id) => deleteAlertRule(pool, tenantId, id),
    }));

    // Metrics routes
    app.use(createMetricsRouter({
      queryMetrics: (tenantId, opts) => queryMetrics(pool, tenantId, opts),
      agentExists: async (agentId, tenantId) => {
        const result = await withTenantContext(pool, tenantId, async (client) => {
          const res = await client.query('SELECT 1 FROM agents WHERE id = $1', [agentId]);
          return (res.rowCount ?? 0) > 0;
        });
        return result;
      },
    }));

    // Inventory routes
    const inventoryLogger = {
      info: deps.logger.info as (msg: string | object, ...args: unknown[]) => void,
      warn: ((deps.logger as { warn?: Function }).warn ?? deps.logger.info) as (msg: string | object, ...args: unknown[]) => void,
      error: deps.logger.error as (msg: string | object, ...args: unknown[]) => void,
    };

    app.use(createInventoryRouter({
      getLatestSnapshot: (tenantId, agentId) => getLatestSnapshotWithSummary(
        { pool, logger: inventoryLogger },
        tenantId,
        agentId,
      ),
      listChangeHistory: (tenantId, agentId, opts) => listInventoryChangeHistory(
        { pool, logger: inventoryLogger },
        tenantId,
        agentId,
        opts,
      ),
      searchInventory: (tenantId, term) => searchInventory(
        { pool, logger: inventoryLogger },
        tenantId,
        term,
      ),
    }));

    // Vulnerabilities routes
    app.use(createVulnerabilitiesRouter({
      listAgentVulnerabilities: (tenantId, agentId) => listAgentVulnerabilities(pool, tenantId, agentId),
      listTenantVulnerabilities: (tenantId, opts) => listTenantVulnerabilities(pool, tenantId, opts),
      getSummary: (tenantId) => getVulnerabilitySummary(pool, tenantId),
      searchByCve: (tenantId, cveId) => searchVulnerabilityByCve(pool, tenantId, cveId),
    }));

    // Dependencies routes
    const dependencyLogger = {
      info: deps.logger.info as (msg: string | object, ...args: unknown[]) => void,
      warn: ((deps.logger as { warn?: Function }).warn ?? deps.logger.info) as (msg: string | object, ...args: unknown[]) => void,
      error: deps.logger.error as (msg: string | object, ...args: unknown[]) => void,
    };

    app.use(createDependenciesRouter({
      getDependencyGraph: (tenantId) => getDependencyGraph({ pool, logger: dependencyLogger }, tenantId),
      getAgentDependencies: (tenantId, agentId) => getAgentDependencies({ pool, logger: dependencyLogger }, tenantId, agentId),
      getImpactAnalysis: (tenantId, agentId) => getImpactAnalysis({ pool, logger: dependencyLogger }, tenantId, agentId),
      createManualDependency: (tenantId, input) => createManualDependency({ pool, logger: dependencyLogger }, tenantId, input),
    }));

    // Operational metrics routes
    app.use(createOperationalMetricsRouter({
      getOperationalMetrics: (tenantId, period, groupBy, group) => getOperationalMetricsSummary(
        { pool },
        { tenantId, period, groupBy, group },
      ),
      exportOperationalMetricsCsv: (tenantId, period) => exportOperationalMetricsCsv(
        { pool },
        { tenantId, period },
      ),
    }));

    // Diagnostics routes
    app.use(createDiagnosticsRouter({
      runDiagnostic: async (tenantId, agentId, alertId) => {
        const hasActive = await hasActiveDiagnostic(pool, tenantId, agentId);
        if (hasActive) return { status: 'conflict' };

        const record = await createDiagnostic(pool, tenantId, agentId, alertId);
        if (deps.pendingDiagnostics) {
          deps.pendingDiagnostics.set(record.id, tenantId);
        }

        try {
          await deps.publishToServiceBus('agent-commands', {
            type: 'diagnostic_request',
            correlation_id: record.id,
            agent_id: agentId,
          });
          return { status: 'success', diagnosticId: record.id };
        } catch {
          await updateDiagnosticStatus(pool, tenantId, record.id, 'failed');
          return { status: 'failed' };
        }
      },
      listDiagnostics: (tenantId, agentId) => listDiagnosticsForAgent(pool, tenantId, agentId),
      getDiagnostic: (tenantId, id) => getDiagnostic(pool, tenantId, id),
      updateActionStatus: (tenantId, diagnosticId, actionIdx, status, modifiedCommand) =>
        updateDiagnosticActionStatus(pool, tenantId, diagnosticId, actionIdx, status, modifiedCommand),
      executeRecommendation: (tenantId, diagnosticId, recommendationIndex, agentId) =>
        executeDiagnosticRecommendation(
          {
            pool,
            publishToServiceBus: deps.publishToServiceBus,
            logger: deps.logger as { info: Function; warn: Function; error: Function },
          },
          { tenantId, diagnosticId, recommendationIndex, agentId },
        ),
    }));

    // Tenant settings routes
    app.use(createTenantSettingsRouter({
      getPolicy: (tenantId) => getApprovalPolicy({ pool, tenantId }),
      updatePolicy: (tenantId, policy) => updateApprovalPolicy({
        pool,
        tenantId,
        policy,
        publish: async (msg) => { await deps.publishToServiceBus('tenant-settings', msg); },
        logger: deps.logger as { info: (msg: string) => void; warn: (msg: string) => void; error: (msg: string) => void },
      }),
      getAiProvider: async (tenantId) => {
        return withTenantContext(pool, tenantId, async (client) => {
          const res = await client.query<{ ai_provider_config: unknown }>(
            'SELECT ai_provider_config FROM tenants WHERE id = $1',
            [tenantId],
          );
          if (res.rowCount === 0 || res.rows[0].ai_provider_config == null) {
            return null;
          }
          return res.rows[0].ai_provider_config as import('./routes/tenant-settings-routes.js').AiProviderConfig;
        });
      },
      updateAiProvider: async (tenantId, config) => {
        return withTenantContext(pool, tenantId, async (client) => {
          await client.query(
            'UPDATE tenants SET ai_provider_config = $1 WHERE id = $2',
            [JSON.stringify(config), tenantId],
          );
          return config;
        });
      },
    }));

    const notificationService = createNotificationService({
      pool,
      logger: deps.logger as { info: Function; warn?: Function; error: Function },
      emailProviderFactory: deps.emailProviderFactory,
    });
    const pushNotificationService = createPushNotificationService({
      pool,
      logger: deps.logger as { info?: Function; warn?: Function; error?: Function },
    });

    app.use(createNotificationsRouter({
      getPreferences: (tenantId, userId) => notificationService.getPreferences(tenantId, userId),
      updatePreferences: (tenantId, userId, updates) => notificationService.updatePreferences(tenantId, userId, updates),
      sendTestEmail: (tenantId, userId) => notificationService.sendTestEmail(tenantId, userId),
      listLogs: (tenantId, filters) => notificationService.listLogs(tenantId, filters),
      unsubscribe: (tenantId, token) => notificationService.unsubscribe(tenantId, token),
      getPushPublicKey: () => pushNotificationService.getPublicKey(),
      registerPushSubscription: (tenantId, userId, subscription) =>
        pushNotificationService.registerSubscription(tenantId, userId, subscription),
      listPushSubscriptions: (tenantId, userId) => pushNotificationService.listSubscriptions(tenantId, userId),
      removePushSubscription: (tenantId, userId, endpoint) =>
        pushNotificationService.removeSubscription(tenantId, userId, endpoint),
      sendTestPush: (tenantId, userId) => pushNotificationService.sendTestPush(tenantId, userId),
    }));

    const chatIntegrationService = createChatIntegrationService({
      pool,
      logger: deps.logger as { info?: (...args: unknown[]) => void; warn?: (...args: unknown[]) => void; error: (...args: unknown[]) => void },
      publishToServiceBus: deps.publishToServiceBus,
    });

    app.use(createIntegrationsRouter({
      getConfig: (tenantId) => chatIntegrationService.getConfig(tenantId),
      updateConfig: (tenantId, updates) => chatIntegrationService.updateConfig(tenantId, updates),
      sendSlackTest: (tenantId) => chatIntegrationService.sendSlackTest(tenantId),
      sendTeamsTest: (tenantId) => chatIntegrationService.sendTeamsTest(tenantId),
      handleSlackCommand: (tenantId, text) => chatIntegrationService.handleSlackCommand(tenantId, text),
      handleTeamsCommand: (tenantId, text) => chatIntegrationService.handleTeamsCommand(tenantId, text),
      applyDecision: (input) => chatIntegrationService.applyDecision(input),
    }));

    const reportService = createReportService({
      pool,
      logger: deps.logger as { info: Function; warn?: Function; error: Function },
    });

    app.use(createReportsRouter({
      createSchedule: (tenantId, input) => createReportSchedule(pool, tenantId, input),
      generateReport: (input) => reportService.generateReport(input),
      listHistory: (tenantId, filters) => listReportHistory(pool, tenantId, filters),
      getHistoryById: (tenantId, reportId) => getReportHistoryById(pool, tenantId, reportId),
    }));

    app.use(createWebhooksRouter({ pool, logger: deps.logger }));

    app.use(createTenantUsageRouter({
      getUsage: (tenantId) => rateLimiter.getTenantUsage(tenantId),
    }));

    // Tenant management routes
    app.use(createTenantsRouter({
      create: async (input) => withTenantContext(pool, 'system', async (client) => {
        const { rows } = await client.query<{ id: string; name: string }>(
          'INSERT INTO tenants (name, limits) VALUES ($1, $2) RETURNING id, name',
          [input.name, JSON.stringify(input.limits ?? {})],
        );
        return rows[0];
      }),
      list: async () => {
        const { rows } = await pool.query('SELECT id, name, created_at FROM tenants ORDER BY name');
        return rows;
      },
      getById: async (id) => withTenantContext(pool, id, async (client) => {
        const { rows } = await client.query('SELECT * FROM tenants WHERE id = $1', [id]);
        if (rows.length === 0) throw new Error('Tenant not found');
        return rows[0];
      }),
      update: async (id, data) => withTenantContext(pool, id, async (client) => {
        await client.query('UPDATE tenants SET name = COALESCE($1, name), settings = COALESCE($2, settings) WHERE id = $3', [data.name, data.settings ? JSON.stringify(data.settings) : null, id]);
        return { id };
      }),
      remove: async (id) => { await pool.query('DELETE FROM tenants WHERE id = $1', [id]); },
    }));

    // User management routes
    app.use(createUsersRouter({
      invite: async (tenantId, email, role) => withTenantContext(pool, tenantId, async (client) => {
        const { rows } = await client.query<{ id: string; email: string; role: string }>(
          'INSERT INTO users (tenant_id, email, role) VALUES ($1, $2, $3) RETURNING id, email, role',
          [tenantId, email, role],
        );
        return rows[0];
      }),
      listUsers: async (tenantId) => withTenantContext(pool, tenantId, async (client) => {
        const { rows } = await client.query('SELECT id, email, role, created_at FROM users WHERE tenant_id = $1', [tenantId]);
        return rows;
      }),
      changeRole: async (tenantId, userId, newRole) => withTenantContext(pool, tenantId, async (client) => {
        await client.query('UPDATE users SET role = $1 WHERE id = $2 AND tenant_id = $3', [newRole, userId, tenantId]);
        return { id: userId, role: newRole };
      }),
      remove: async (tenantId, userId) => withTenantContext(pool, tenantId, async (client) => {
        await client.query('DELETE FROM users WHERE id = $1 AND tenant_id = $2', [userId, tenantId]);
      }),
      getMe: async (tenantId, userId) => withTenantContext(pool, tenantId, async (client) => {
        const { rows } = await client.query('SELECT * FROM users WHERE id = $1 AND tenant_id = $2', [userId, tenantId]);
        return rows[0] ?? null;
      }),
    }));

    // Agent update routes
    app.use(createUpdatesRouter({
      triggerUpdate: async (tenantId, agentId, input) => withTenantContext(pool, tenantId, async (client) => {
        const agent = await client.query('SELECT id FROM agents WHERE id = $1 AND tenant_id = $2', [agentId, tenantId]);
        if (agent.rows.length === 0) throw new Error('Agent not found');
        const { rows } = await client.query<{ id: string }>(
          `INSERT INTO agent_updates (tenant_id, agent_id, version, download_url, checksum_sha256, status)
           VALUES ($1, $2, $3, $4, $5, 'pending') RETURNING id`,
          [tenantId, agentId, input.version, input.downloadUrl, input.checksumSha256],
        );
        await deps.publishToServiceBus('agent-commands', { type: 'update', agent_id: agentId, update_id: rows[0].id });
        return { updateId: rows[0].id };
      }),
      triggerBulkUpdate: async (tenantId, agentIds, input) => {
        if (agentIds.length > 100) throw new Error('Bulk update limited to 100 agents');
        const results = await Promise.all(
          agentIds.map(async (agentId) => {
            try {
              const result = await withTenantContext(pool, tenantId, async (client) => {
                const { rows } = await client.query<{ id: string }>(
                  `INSERT INTO agent_updates (tenant_id, agent_id, version, download_url, checksum_sha256, status)
                   VALUES ($1, $2, $3, $4, $5, 'pending') RETURNING id`,
                  [tenantId, agentId, input.version, input.downloadUrl, input.checksumSha256],
                );
                return { agent_id: agentId, update_id: rows[0].id, status: 'queued' };
              });
              return result;
            } catch {
              return { agent_id: agentId, update_id: null, status: 'failed' };
            }
          }),
        );
        return { results };
      },
      processStatusReport: async (updateId, status, errorMessage) => {
        await pool.query(
          'UPDATE agent_updates SET status = $1, error_message = $2, updated_at = NOW() WHERE id = $3',
          [status, errorMessage ?? null, updateId],
        );
      },
      getUpdates: async (tenantId, agentId) => withTenantContext(pool, tenantId, async (client) => {
        const { rows } = await client.query(
          'SELECT * FROM agent_updates WHERE tenant_id = $1 AND agent_id = $2 ORDER BY created_at DESC LIMIT 20',
          [tenantId, agentId],
        );
        return rows;
      }),
    }));
  }

  // Error handler
  app.use(errorHandler);

  return app;
}
