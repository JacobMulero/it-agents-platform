import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { registerAgent } from '../../../services/registration/registration-service.js';
import type { RegistrationDeps } from '../../../services/registration/registration-service.js';
import type { StoredCredentials } from '../../../services/registration/credentials-store.js';

const TEST_DIR = path.join(os.tmpdir(), `it-agents-reg-test-${process.pid}`);
const CREDS_PATH = path.join(TEST_DIR, 'credentials.json');
const FINGERPRINT = 'a'.repeat(64);

const SAMPLE_RESPONSE = {
  agent_id: '11111111-2222-3333-4444-555555555555',
  api_key: 'test-api-key-plain',
  tenant_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  name: 'test-agent',
};

function createMockDeps(overrides: Partial<RegistrationDeps> = {}): RegistrationDeps {
  return {
    fingerprint: FINGERPRINT,
    credentialsPath: CREDS_PATH,
    registrationToken: 'test-registration-token',
    sendRegistration: vi.fn(async () => {}),
    waitForResponse: vi.fn(async () => SAMPLE_RESPONSE),
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
    ...overrides,
  };
}

describe('registration-service', () => {
  beforeEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true });
    }
  });

  it('should send registration request when no credentials exist', async () => {
    const deps = createMockDeps();

    await registerAgent(deps);

    expect(deps.sendRegistration).toHaveBeenCalledWith(
      expect.objectContaining({
        registration_token: 'test-registration-token',
        fingerprint: FINGERPRINT,
        hostname: expect.any(String),
        os: expect.any(String),
        os_version: expect.any(String),
        agent_version: expect.any(String),
      }),
    );
  });

  it('should store credentials after successful registration', async () => {
    const deps = createMockDeps();

    const result = await registerAgent(deps);

    expect(result).toEqual(SAMPLE_RESPONSE);
    // Credentials file should exist
    expect(fs.existsSync(CREDS_PATH)).toBe(true);
  });

  it('should return stored credentials without sending request when already registered', async () => {
    // First: register to create credentials
    const deps1 = createMockDeps();
    await registerAgent(deps1);

    // Second: should detect credentials and skip registration
    const deps2 = createMockDeps();
    const result = await registerAgent(deps2);

    expect(deps2.sendRegistration).not.toHaveBeenCalled();
    expect(result).toEqual(SAMPLE_RESPONSE);
  });

  it('should throw on cloud rejection error', async () => {
    const deps = createMockDeps({
      waitForResponse: vi.fn(async () => {
        throw new Error('REGISTRATION_REJECTED: TOKEN_NOT_FOUND');
      }),
    });

    await expect(registerAgent(deps)).rejects.toThrow('REGISTRATION_REJECTED');
  });

  it('should retry on timeout and fail after max attempts', async () => {
    let callCount = 0;
    const deps = createMockDeps({
      waitForResponse: vi.fn(async () => {
        callCount++;
        throw new Error('TIMEOUT');
      }),
      maxRetries: 3,
      retryDelayMs: 10, // fast for tests
    });

    await expect(registerAgent(deps)).rejects.toThrow('TIMEOUT');
    // sendRegistration should be called 3 times (initial + 2 retries)
    expect(deps.sendRegistration).toHaveBeenCalledTimes(3);
  });
});
