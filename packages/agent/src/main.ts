import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { randomUUID } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load .env from monorepo root
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
import { createServiceBusManager } from './services/service-bus/service-bus-client.js';
import { getHardwareInfo } from './services/fingerprint/hardware-info.js';
import { generateFingerprint } from './services/fingerprint/fingerprint-generator.js';
import { loadFingerprint, saveFingerprint } from './services/fingerprint/storage.js';
import { registerAgent } from './services/registration/registration-service.js';
import { createHeartbeatService } from './services/heartbeat/heartbeat-service.js';
import { handleCommand } from './services/command-executor/command-handler.js';
import { createIdempotencyStore } from './services/command-executor/idempotency-store.js';
import { DiagnosticHandler } from './services/diagnostics/index.js';
import { exec } from 'node:child_process';
import { writeFile, rm } from 'node:fs/promises';
import { promisify } from 'node:util';
import type { CommandPayload, CommandResult, AgentDiagnosticRequest, DiagnosticReport } from '@it-agents/shared';

const execPromise = promisify(exec);

const logger = {
  info: (...args: unknown[]) => console.log('[agent]', ...args),
  warn: (...args: unknown[]) => console.warn('[agent]', ...args),
  error: (...args: unknown[]) => console.error('[agent]', ...args),
  debug: (...args: unknown[]) => console.debug('[agent]', ...args),
};

const DATA_DIR = path.join(os.homedir(), '.it-agents');
const FINGERPRINT_PATH = path.join(DATA_DIR, 'fingerprint');
const CREDENTIALS_PATH = path.join(DATA_DIR, 'credentials.enc');

async function main() {
  const sbConnectionString = process.env.AZURE_SERVICEBUS_CONNECTION_STRING;
  const registrationToken = process.env.REGISTRATION_TOKEN;

  if (!sbConnectionString) {
    logger.error('AZURE_SERVICEBUS_CONNECTION_STRING is required');
    process.exit(1);
  }
  if (!registrationToken) {
    logger.error('REGISTRATION_TOKEN is required (get one from cloud-api POST /registration-tokens)');
    process.exit(1);
  }

  // 1. Generate or load fingerprint
  let fingerprint = loadFingerprint(FINGERPRINT_PATH);
  if (!fingerprint) {
    const hwInfo = await getHardwareInfo();
    fingerprint = generateFingerprint(hwInfo);
    saveFingerprint(FINGERPRINT_PATH, fingerprint);
    logger.info('Generated new fingerprint');
  } else {
    logger.info('Loaded existing fingerprint');
  }

  // 2. Create Service Bus manager
  const sbManager = createServiceBusManager(sbConnectionString);

  // 3. Register agent (with correlationId to avoid race conditions)
  const registrationSender = sbManager.createSender('agent-registration');
  const responseReceiver = sbManager.createReceiver('agent-responses', 'agent-response-handler');

  logger.info('Starting registration...');

  // Generate unique correlationId for this registration
  const registrationCorrelationId = randomUUID();

  const credentials = await registerAgent({
    fingerprint,
    credentialsPath: CREDENTIALS_PATH,
    registrationToken,
    sendRegistration: async (msg) => {
      await registrationSender.sendMessages({
        body: msg,
        correlationId: registrationCorrelationId,
      });
    },
    waitForResponse: () => {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Registration response timeout (30s)'));
        }, 30_000);

        responseReceiver.subscribe({
          processMessage: async (message) => {
            // Filter: only process responses for OUR registration request
            if (message.correlationId !== registrationCorrelationId) {
              logger.debug({ expected: registrationCorrelationId, got: message.correlationId }, 'Ignoring response with different correlationId');
              return;
            }

            clearTimeout(timeout);
            const body = message.body as Record<string, unknown>;
            if (body.error) {
              reject(new Error(`REGISTRATION_REJECTED: ${body.message ?? body.error}`));
            } else {
              resolve(body as unknown as import('@it-agents/shared').AgentRegistrationResponse);
            }
          },
          processError: async (args) => {
            logger.error({ error: args.error.message }, 'Registration response error');
          },
        });
      });
    },
    logger,
  });

  logger.info({ agentId: credentials.agent_id, name: credentials.name }, 'Agent registered');

  // 4. Start heartbeat service
  const heartbeatSender = sbManager.createSender('agent-heartbeat');
  const heartbeat = createHeartbeatService({
    agentId: credentials.agent_id,
    tenantId: credentials.tenant_id,
    intervalMs: 30_000,
    send: async (payload) => {
      await heartbeatSender.sendMessages({
        body: { ...payload, tenant_id: credentials.tenant_id },
      });
    },
    logger,
  });
  heartbeat.start();

  // 5. Listen for commands and diagnostics
  const commandReceiver = sbManager.createReceiver('agent-commands', 'agent-commands-handler');
  const resultSender = sbManager.createSender('agent-responses');
  const idempotencyStore = createIdempotencyStore();

  // Create diagnostic handler with opencode integration
  const diagnosticHandler = new DiagnosticHandler({
    executePrompt: async (prompt: string): Promise<string> => {
      const tmpFile = path.join(os.tmpdir(), `diag-${randomUUID()}.txt`);
      await writeFile(tmpFile, prompt, 'utf8');
      try {
        const { stdout } = await execPromise(`opencode run --non-interactive "${tmpFile}"`, {
          timeout: 120_000,
        });
        return stdout;
      } finally {
        await rm(tmpFile, { force: true });
      }
    },
    sendResponse: async (correlationId: string, report: DiagnosticReport): Promise<void> => {
      await resultSender.sendMessages({
        body: { type: 'diagnostic_response', ...report },
        correlationId,
      });
    },
    logger,
  });

  commandReceiver.subscribe({
    processMessage: async (message) => {
      const body = message.body as Record<string, unknown>;

      // Route diagnostic requests (identified by correlation_id field)
      if ('correlation_id' in body && body.type === 'diagnostic_request') {
        const request = body as unknown as AgentDiagnosticRequest;
        if (request.agent_id !== credentials.agent_id) return;
        await diagnosticHandler.handle(request);
        return;
      }

      // Regular command handling
      const payload = body as unknown as CommandPayload;

      // Filter: only process commands for this agent
      if (payload.agent_id !== credentials.agent_id) return;

      await handleCommand(payload, {
        idempotencyStore,
        sendResult: async (result: CommandResult) => {
          await resultSender.sendMessages({ body: result });
        },
        onBusy: () => logger.info('Agent busy executing command'),
        onIdle: () => logger.info('Agent idle'),
        logger,
      });
    },
    processError: async (args) => {
      logger.error({ error: args.error.message }, 'Command receiver error');
    },
  });

  logger.info('Listening for commands and diagnostics...');

  // Graceful shutdown
  async function shutdown() {
    logger.info('Shutting down...');
    heartbeat.stop();
    idempotencyStore.cleanup();
    await sbManager.shutdown();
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
