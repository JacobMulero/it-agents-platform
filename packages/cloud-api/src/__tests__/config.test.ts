import { describe, it, expect, afterEach } from 'vitest';

describe('Cloud API config', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('should throw when required variables are missing', async () => {
    delete process.env.DATABASE_URL;
    delete process.env.AZURE_SERVICEBUS_CONNECTION_STRING;

    const { loadCloudApiConfig } = await import('../config/index.js');
    expect(() => loadCloudApiConfig()).toThrow('DATABASE_URL');
  });

  it('should return typed config when all variables are set', async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/itAgents';
    process.env.AZURE_SERVICEBUS_CONNECTION_STRING = 'Endpoint=sb://test.servicebus.windows.net/';
    process.env.AZURE_TENANT_ID = 'tenant-id-123';
    process.env.AZURE_CLIENT_ID = 'client-id-456';
    process.env.PORT = '3001';

    const { loadCloudApiConfig } = await import('../config/index.js');
    const config = loadCloudApiConfig();
    expect(config.DATABASE_URL).toContain('postgresql');
    expect(config.PORT).toBe(3001);
  });
});
