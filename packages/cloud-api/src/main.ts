import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ServiceBusClient, ServiceBusAdministrationClient, type ServiceBusSender } from '@azure/service-bus';
import { createPool } from './db/connection.js';
import { runMigrations } from './db/migrate.js';
import { createApp } from './server.js';
import { provisionTopology } from './infra/service-bus/provisioner.js';
import { startRegistrationListener } from './services/registration/registration-processor.js';
import { startResultHandler } from './handlers/command-result-handler.js';
import { startCommandExpiryJob } from './jobs/command-expiry-job.js';
import { startTtlChecker } from './services/heartbeat/ttl-checker.js';
import { startHeartbeatListener } from './listeners/heartbeat-listener.js';
import { TOPIC_RESPONSES } from './infra/service-bus/constants.js';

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

  // 3. Provision Service Bus topology
  const sbAdminClient = new ServiceBusAdministrationClient(sbConnectionString);
  await provisionTopology(sbAdminClient);
  logger.info('Service Bus topology provisioned');

  // 4. Create Service Bus client with reusable sender pool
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

  // 5. Start HTTP server with all routes
  const app = createApp(pool, {
    publishToServiceBus: async (topicName: string, message: Record<string, unknown>) => {
      const sender = getSender(topicName);
      await sender.sendMessages({ body: message });
    },
    logger,
  });

  const server = app.listen(port, () => {
    logger.info(`HTTP server listening on port ${port}`);
  });

  // 6. Start Service Bus listeners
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

  // 7. Start background jobs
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
