import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

import { ServiceBusClient, ServiceBusAdministrationClient, type ServiceBusSender } from '@azure/service-bus';
import { WebSocketServer } from 'ws';
import { createPool } from './db/connection.js';
import { runMigrations } from './db/migrate.js';
import { createApp } from './server.js';
import { provisionTopology } from './infra/service-bus/provisioner.js';
import { startRegistrationListener } from './services/registration/registration-processor.js';
import { startResultHandler } from './handlers/command-result-handler.js';
import { startCommandExpiryJob } from './jobs/command-expiry-job.js';
import { startTtlChecker } from './services/heartbeat/ttl-checker.js';
import { startHeartbeatListener } from './listeners/heartbeat-listener.js';
import { TOPIC_RESPONSES, SUB_DIAGNOSTIC_HANDLER } from './infra/service-bus/constants.js';
import type { DiagnosticReport } from '@it-agents/shared';
import { saveDiagnosticResult, saveActions } from './repositories/diagnostic-repository.js';
import { WsHandler } from './websocket/ws-handler.js';
import { authenticateWsConnection } from './websocket/ws-auth.js';
import { appEvents } from './events/event-emitter.js';
import type { WsEvent } from '@it-agents/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load .env from monorepo root
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const logger = {
  info: (...args: unknown[]) => console.log('[cloud-api]', ...args),
  warn: (...args: unknown[]) => console.warn('[cloud-api]', ...args),
  error: (...args: unknown[]) => console.error('[cloud-api]', ...args),
  debug: (...args: unknown[]) => console.debug('[cloud-api]', ...args),
};

async function main() {
  const port = parseInt(process.env.CLOUD_API_PORT ?? '3001', 10);
  const dbUrl = process.env.DATABASE_URL ??
    `postgresql://${process.env.POSTGRES_USER ?? 'it_agents'}:${process.env.POSTGRES_PASSWORD ?? 'it_agents_dev_2026'}@${process.env.POSTGRES_HOST ?? 'localhost'}:${process.env.POSTGRES_PORT ?? '5432'}/${process.env.POSTGRES_DB ?? 'it_agents'}`;
  const sbConnectionString = process.env.AZURE_SERVICEBUS_CONNECTION_STRING;

  if (!sbConnectionString) {
    logger.error('AZURE_SERVICEBUS_CONNECTION_STRING is required');
    process.exit(1);
  }

  // 1. Database
  const pool = createPool(dbUrl);
  logger.info('Database pool created');

  // 2. Run migrations
  const migrationsDir = path.join(__dirname, 'db', 'migrations');
  const applied = await runMigrations(pool, { migrationsDir });
  if (applied.length > 0) {
    logger.info(`Applied ${applied.length} migrations: ${applied.join(', ')}`);
  } else {
    logger.info('No pending migrations');
  }

  // 3. Seed dev data (only in development)
  if (process.env.NODE_ENV === 'development') {
    const { seedDevData } = await import('./db/seed-dev.js');
    await seedDevData(pool, logger);
  }

  // 4. Provision Service Bus topology
  const sbAdminClient = new ServiceBusAdministrationClient(sbConnectionString);
  await provisionTopology(sbAdminClient);
  logger.info('Service Bus topology provisioned');

  // Map to track pending diagnostic requests: diagnosticId → tenantId
  const pendingDiagnostics = new Map<string, string>();

  // 5. Create Service Bus client with reusable sender pool
  const sbClient = new ServiceBusClient(sbConnectionString);
  const senderCache = new Map<string, ServiceBusSender>();

  function getSender(topicName: string): ServiceBusSender {
    let sender = senderCache.get(topicName);
    if (!sender) {
      sender = sbClient.createSender(topicName);
      senderCache.set(topicName, sender);
    }
    return sender;
  }

  const responseSender = getSender(TOPIC_RESPONSES);

  // 6. Start HTTP server with all routes
  const app = createApp(pool, {
    publishToServiceBus: async (topicName: string, message: Record<string, unknown>) => {
      const sender = getSender(topicName);
      await sender.sendMessages({ body: message });
    },
    logger,
    pendingDiagnostics,
  });

  const server = createServer(app);

  // WebSocket handler
  const wsHandler = new WsHandler();
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://localhost`);
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, async (ws) => {
      const token = url.searchParams.get('token') ?? '';
      const authResult = await authenticateWsConnection(token, {
        verifyToken: async (t) => {
          const parts = t.split('.');
          if (parts.length < 2) throw new Error('Invalid token');
          const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString()) as {
            tid?: string;
            oid?: string;
          };
          if (!payload.tid) throw new Error('Missing tenant claim');
          return { tenant_id: payload.tid, sub: payload.oid ?? '' };
        },
      });

      if (!authResult.authenticated) {
        ws.close(authResult.code, authResult.reason);
        return;
      }

      const connectionId = crypto.randomUUID();
      wsHandler.addClient(connectionId, {
        tenantId: authResult.tenantId,
        send: (data) => ws.send(data),
      });

      ws.on('close', () => wsHandler.removeClient(connectionId));
    });
  });

  // Bridge appEvents to WebSocket clients
  appEvents.on('command_completed', (payload) => {
    const event: WsEvent = {
      type: 'command_completed',
      commandId: payload.command_id,
      agentId: payload.agent_id,
      status: payload.status,
      exitCode: 0,
      duration: 0,
      timestamp: payload.timestamp,
    };
    wsHandler.broadcast(payload.tenant_id, event);
  });

  appEvents.on('agent_status_changed', (payload) => {
    const event: WsEvent = {
      type: 'agent_status_changed',
      agentId: payload.agent_id,
      oldStatus: payload.from,
      newStatus: payload.to,
      timestamp: payload.timestamp,
    };
    wsHandler.broadcast(payload.tenant_id, event);
  });

  server.listen(port, () => {
    logger.info(`HTTP server listening on port ${port}`);
  });

  // 7. Start Service Bus listeners
  const registrationListener = startRegistrationListener({
    pool,
    serviceBusConnectionString: sbConnectionString,
    sendResponse: async (_tenantId: string, payload: unknown, correlationId?: string) => {
      await responseSender.sendMessages({
        body: payload,
        correlationId,
      });
    },
    logger,
  });
  logger.info('Registration listener started');

  const resultHandler = startResultHandler(
    sbClient as unknown as import('./handlers/command-result-handler.js').ServiceBusClient,
    { pool, logger },
  );

  const heartbeatListener = startHeartbeatListener(sbClient, { pool, logger });

  // Diagnostic response listener: receives DiagnosticReport from agents
  const diagnosticResponseReceiver = sbClient.createReceiver(TOPIC_RESPONSES, SUB_DIAGNOSTIC_HANDLER);
  diagnosticResponseReceiver.subscribe({
    processMessage: async (message) => {
      const body = message.body as Record<string, unknown>;
      if (body.type !== 'diagnostic_response') return; // skip non-diagnostic messages
      const diagnosticId = (message.correlationId ?? body.correlation_id) as string | undefined;
      if (!diagnosticId) {
        logger.warn('Diagnostic response missing correlationId, skipping');
        return;
      }
      const tenantId = pendingDiagnostics.get(diagnosticId);
      if (!tenantId) {
        logger.warn('No pending diagnostic for id', diagnosticId);
        return;
      }
      pendingDiagnostics.delete(diagnosticId);
      try {
        const report = body as unknown as DiagnosticReport;
        await saveDiagnosticResult(pool, tenantId, diagnosticId, report);
        if (report.recommendations?.length > 0) {
          await saveActions(pool, diagnosticId, tenantId, report.recommendations);
        }
        logger.info('Diagnostic result saved', { diagnosticId });
      } catch (err) {
        logger.error('Failed to save diagnostic result', err);
      }
    },
    processError: async (args) => {
      logger.error('Diagnostic response receiver error', args.error.message);
    },
  });
  logger.info('Diagnostic response listener started');

  // 8. Start background jobs
  const expiryJob = startCommandExpiryJob({
    pool,
    logger,
    checkIntervalMs: 60_000,
  });

  const ttlChecker = startTtlChecker({
    pool,
    logger,
    ttlSeconds: 90,
    checkIntervalMs: 30_000,
  });

  // Graceful shutdown
  async function shutdown() {
    logger.info('Shutting down...');
    wss.close();
    server.close();
    registrationListener.close();
    await resultHandler.stop();
    heartbeatListener.close();
    expiryJob.stop();
    ttlChecker.stop();
    for (const sender of senderCache.values()) {
      await sender.close();
    }
    await sbClient.close();
    await pool.end();
    logger.info('Shutdown complete');
    process.exit(0);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  logger.error('Fatal error:', error);
  process.exit(1);
});
