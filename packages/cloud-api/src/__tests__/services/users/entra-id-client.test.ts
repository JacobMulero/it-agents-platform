import { describe, it, expect, vi } from 'vitest';
import { EntraIdClient } from '../../../services/users/entra-id-client.js';
import type { EntraIdClientDeps } from '../../../services/users/entra-id-client.js';

function createDeps(overrides: Partial<EntraIdClientDeps> = {}): EntraIdClientDeps {
  return {
    graphApiGet: vi.fn().mockResolvedValue({
      value: [{ id: 'entra-123', mail: 'user@co.com', displayName: 'User Name' }],
    }),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('entra-id-client', () => {
  it('should return user data when email found', async () => {
    const deps = createDeps();
    const client = new EntraIdClient(deps);
    const result = await client.findByEmail('user@co.com');

    expect(result).toEqual({
      entraId: 'entra-123',
      email: 'user@co.com',
      displayName: 'User Name',
    });
  });

  it('should return null when email not found', async () => {
    const deps = createDeps({
      graphApiGet: vi.fn().mockResolvedValue({ value: [] }),
    });
    const client = new EntraIdClient(deps);
    const result = await client.findByEmail('nonexistent@co.com');

    expect(result).toBeNull();
  });
});
