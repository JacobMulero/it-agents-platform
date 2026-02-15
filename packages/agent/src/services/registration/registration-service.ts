import type { AgentRegistrationResponse } from '@it-agents/shared';
import { saveCredentials, loadCredentials, credentialsExist } from './credentials-store.js';
import type { StoredCredentials } from './credentials-store.js';
import { collectOsMetadata } from './os-metadata.js';

export interface RegistrationMessage {
  registration_token: string;
  fingerprint: string;
  hostname: string;
  os: string;
  os_version: string;
  agent_version: string;
  requested_name?: string;
}

export interface RegistrationDeps {
  fingerprint: string;
  credentialsPath: string;
  registrationToken: string;
  sendRegistration: (msg: RegistrationMessage) => Promise<void>;
  waitForResponse: () => Promise<AgentRegistrationResponse>;
  logger: { info: Function; error: Function; warn: Function };
  maxRetries?: number;
  retryDelayMs?: number;
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_RETRY_DELAY_MS = 5000;
const AGENT_VERSION = '1.0.0';

export async function registerAgent(
  deps: RegistrationDeps,
): Promise<StoredCredentials> {
  const { fingerprint, credentialsPath, logger } = deps;

  // Check if already registered
  if (credentialsExist(credentialsPath)) {
    try {
      const stored = loadCredentials(credentialsPath, fingerprint);
      logger.info({ agentId: stored.agent_id }, 'Loaded existing credentials');
      return stored;
    } catch {
      logger.warn('Stored credentials corrupted, will re-register');
    }
  }

  // Need to register
  const metadata = collectOsMetadata();
  const maxRetries = deps.maxRetries ?? DEFAULT_MAX_RETRIES;
  const retryDelayMs = deps.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  const message: RegistrationMessage = {
    registration_token: deps.registrationToken,
    fingerprint,
    hostname: metadata.hostname,
    os: metadata.platform,
    os_version: metadata.release,
    agent_version: AGENT_VERSION,
  };

  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      logger.info({ attempt, maxRetries }, 'Sending registration request');
      await deps.sendRegistration(message);

      const response = await deps.waitForResponse();

      const credentials: StoredCredentials = {
        agent_id: response.agent_id,
        api_key: response.api_key,
        tenant_id: response.tenant_id,
        name: response.name,
      };

      saveCredentials(credentialsPath, credentials, fingerprint);
      logger.info({ agentId: response.agent_id }, 'Registration successful');

      return credentials;
    } catch (error) {
      lastError = error as Error;
      const isRejection = lastError.message.includes('REGISTRATION_REJECTED');

      if (isRejection) {
        // Rejections are terminal - don't retry
        throw lastError;
      }

      logger.error({ attempt, error: lastError.message }, 'Registration attempt failed');

      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }

  throw lastError!;
}
