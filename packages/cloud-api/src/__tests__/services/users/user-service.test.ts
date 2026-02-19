import { describe, it, expect, vi } from 'vitest';
import { UserService } from '../../../services/users/user-service.js';
import type { UserServiceDeps } from '../../../services/users/user-service.js';

function createDeps(overrides: Partial<UserServiceDeps> = {}): UserServiceDeps {
  return {
    findEntraUser: vi.fn().mockResolvedValue({ entraId: 'entra-123', email: 'user@co.com', displayName: 'User' }),
    createUser: vi.fn().mockResolvedValue({ id: 'user-1', email: 'user@co.com', role: 'operator' }),
    findUserByEmail: vi.fn().mockResolvedValue(null),
    updateUserRole: vi.fn().mockResolvedValue({ id: 'user-1', role: 'viewer' }),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    countAdmins: vi.fn().mockResolvedValue(2),
    getUserRole: vi.fn().mockResolvedValue('admin'),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('user-service', () => {
  it('should invite user when email exists in Entra ID', async () => {
    const deps = createDeps();
    const service = new UserService(deps);
    const result = await service.invite('tenant-1', 'user@co.com', 'operator');

    expect(deps.findEntraUser).toHaveBeenCalledWith('user@co.com');
    expect(deps.createUser).toHaveBeenCalled();
    expect(result.email).toBe('user@co.com');
  });

  it('should throw when email not found in Entra ID', async () => {
    const deps = createDeps({
      findEntraUser: vi.fn().mockResolvedValue(null),
    });
    const service = new UserService(deps);

    await expect(service.invite('tenant-1', 'unknown@co.com', 'operator'))
      .rejects.toThrow('not found in Azure Entra ID');
  });

  it('should throw when user already exists in tenant', async () => {
    const deps = createDeps({
      findUserByEmail: vi.fn().mockResolvedValue({ id: 'existing' }),
    });
    const service = new UserService(deps);

    await expect(service.invite('tenant-1', 'user@co.com', 'operator'))
      .rejects.toThrow('already exists');
  });

  it('should throw when trying to change role of last admin', async () => {
    const deps = createDeps({
      countAdmins: vi.fn().mockResolvedValue(1),
      getUserRole: vi.fn().mockResolvedValue('admin'),
    });
    const service = new UserService(deps);

    await expect(service.changeRole('tenant-1', 'user-1', 'viewer'))
      .rejects.toThrow('last admin');
  });

  it('should throw when trying to delete last admin', async () => {
    const deps = createDeps({
      countAdmins: vi.fn().mockResolvedValue(1),
      getUserRole: vi.fn().mockResolvedValue('admin'),
    });
    const service = new UserService(deps);

    await expect(service.remove('tenant-1', 'user-1'))
      .rejects.toThrow('last admin');
  });

  it('should allow changing role when multiple admins exist', async () => {
    const deps = createDeps();
    const service = new UserService(deps);
    const result = await service.changeRole('tenant-1', 'user-1', 'viewer');

    expect(deps.updateUserRole).toHaveBeenCalledWith('user-1', 'viewer');
    expect(result.role).toBe('viewer');
  });
});
