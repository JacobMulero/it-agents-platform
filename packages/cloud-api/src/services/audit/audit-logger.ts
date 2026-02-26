import type pg from 'pg';
import type { AuditAction, AuditActorType } from '@it-agents/shared';
import { insertAuditLog } from '../../repositories/audit-log-repository.js';

export interface AuditLoggerDeps {
  pool: pg.Pool;
  logger: { info: Function; error: Function };
}

export function createAuditLogger(deps: AuditLoggerDeps) {
  async function log(input: {
    tenantId: string;
    actorType: AuditActorType;
    actorId: string | null;
    action: AuditAction;
    resourceType: string;
    resourceId: string | null;
    details?: Record<string, unknown>;
    ipAddress?: string | null;
    userAgent?: string | null;
  }): Promise<void> {
    try {
      await insertAuditLog(deps.pool, input.tenantId, {
        actor_type: input.actorType,
        actor_id: input.actorId,
        action: input.action,
        resource_type: input.resourceType,
        resource_id: input.resourceId,
        details: input.details,
        ip_address: input.ipAddress,
        user_agent: input.userAgent,
      });
    } catch (error) {
      // Audit logging should never break the main operation
      deps.logger.error({ error: (error as Error).message }, 'Failed to write audit log');
    }
  }

  return { log };
}
