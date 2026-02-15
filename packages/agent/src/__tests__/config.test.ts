import { describe, it, expect, afterEach } from 'vitest';

describe('Agent config', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('should throw when required variables are missing', async () => {
    delete process.env.AZURE_SERVICEBUS_CONNECTION_STRING;
    delete process.env.AGENT_NAME;

    const { loadAgentConfig } = await import('../config/index.js');
    expect(() => loadAgentConfig()).toThrow('AZURE_SERVICEBUS_CONNECTION_STRING');
  });

  it('should return typed config when all variables are set', async () => {
    process.env.AZURE_SERVICEBUS_CONNECTION_STRING = 'Endpoint=sb://test.servicebus.windows.net/';
    process.env.AGENT_NAME = 'test-agent';
    process.env.REGISTRATION_TOKEN = 'token-123';

    const { loadAgentConfig } = await import('../config/index.js');
    const config = loadAgentConfig();
    expect(config.AZURE_SERVICEBUS_CONNECTION_STRING).toContain('servicebus');
    expect(config.AGENT_NAME).toBe('test-agent');
  });
});
