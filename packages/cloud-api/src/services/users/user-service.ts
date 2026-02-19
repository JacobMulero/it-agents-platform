import type { EntraIdUser } from './entra-id-client.js';

export interface UserServiceDeps {
  findEntraUser: (email: string) => Promise<EntraIdUser | null>;
  createUser: (tenantId: string, entraId: string, email: string, displayName: string, role: string) => Promise<{ id: string; email: string; role: string }>;
  findUserByEmail: (tenantId: string, email: string) => Promise<{ id: string } | null>;
  updateUserRole: (userId: string, role: string) => Promise<{ id: string; role: string }>;
  deleteUser: (userId: string) => Promise<void>;
  countAdmins: (tenantId: string) => Promise<number>;
  getUserRole: (userId: string) => Promise<string | null>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class UserService {
  constructor(private readonly deps: UserServiceDeps) {}

  async invite(tenantId: string, email: string, role: string): Promise<{ id: string; email: string; role: string }> {
    const entraUser = await this.deps.findEntraUser(email);
    if (!entraUser) {
      throw new Error(`User ${email} not found in Azure Entra ID`);
    }

    const existing = await this.deps.findUserByEmail(tenantId, email);
    if (existing) {
      throw new Error(`User ${email} already exists in this tenant`);
    }

    const user = await this.deps.createUser(tenantId, entraUser.entraId, email, entraUser.displayName, role);
    this.deps.logger.info('User invited', { email, role, tenantId });
    return user;
  }

  async changeRole(tenantId: string, userId: string, newRole: string): Promise<{ id: string; role: string }> {
    await this.ensureNotLastAdmin(tenantId, userId);
    const result = await this.deps.updateUserRole(userId, newRole);
    this.deps.logger.info('User role changed', { userId, newRole });
    return result;
  }

  async remove(tenantId: string, userId: string): Promise<void> {
    await this.ensureNotLastAdmin(tenantId, userId);
    await this.deps.deleteUser(userId);
    this.deps.logger.info('User removed', { userId, tenantId });
  }

  private async ensureNotLastAdmin(tenantId: string, userId: string): Promise<void> {
    const currentRole = await this.deps.getUserRole(userId);
    if (currentRole === 'admin') {
      const adminCount = await this.deps.countAdmins(tenantId);
      if (adminCount <= 1) {
        throw new Error('Cannot modify the last admin of the tenant');
      }
    }
  }
}
