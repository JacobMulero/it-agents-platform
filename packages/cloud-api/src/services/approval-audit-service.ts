import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';
import type { ApprovalRequestDto } from '../repositories/approval-request-repository.js';

export interface AuditServiceDeps {
  pool: pg.Pool;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

interface ActorInfo {
  id: string;
  email: string;
  displayName?: string;
}

export class ApprovalAuditService {
  private readonly deps: AuditServiceDeps;

  constructor(deps: AuditServiceDeps) {
    this.deps = deps;
  }

  async logCreated(request: ApprovalRequestDto): Promise<void> {
    await this.insertLog(request.tenant_id, {
      approvalRequestId: request.id,
      eventType: 'request_created',
      actorId: null,
      actorEmail: null,
      actorDisplayName: null,
      snapshot: { approval_request: request },
    });
  }

  async logDecision(request: ApprovalRequestDto, actor: ActorInfo): Promise<void> {
    await this.insertLog(request.tenant_id, {
      approvalRequestId: request.id,
      eventType: 'decision_made',
      actorId: actor.id,
      actorEmail: actor.email,
      actorDisplayName: actor.displayName ?? null,
      snapshot: { approval_request: request },
    });
  }

  async logExpired(request: ApprovalRequestDto): Promise<void> {
    await this.insertLog(request.tenant_id, {
      approvalRequestId: request.id,
      eventType: 'request_expired',
      actorId: null,
      actorEmail: null,
      actorDisplayName: null,
      snapshot: { approval_request: request },
    });
  }

  private async insertLog(
    tenantId: string,
    data: {
      approvalRequestId: string;
      eventType: string;
      actorId: string | null;
      actorEmail: string | null;
      actorDisplayName: string | null;
      snapshot: Record<string, unknown>;
    },
  ): Promise<void> {
    try {
      await withTenantContext(this.deps.pool, tenantId, async (client) => {
        await client.query(
          `INSERT INTO approval_audit_logs
             (tenant_id, approval_request_id, event_type, actor_id, actor_email, actor_display_name, snapshot)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            tenantId,
            data.approvalRequestId,
            data.eventType,
            data.actorId,
            data.actorEmail,
            data.actorDisplayName,
            JSON.stringify(data.snapshot),
          ],
        );
      });
    } catch (err) {
      this.deps.logger.error(`Failed to write audit log for ${data.approvalRequestId}:`, err);
    }
  }
}

export interface AuditLogFilters {
  from?: string;
  to?: string;
  agentId?: string;
  actorId?: string;
  eventType?: string;
  limit: number;
  offset: number;
}

export interface AuditLogRow {
  id: string;
  tenant_id: string;
  approval_request_id: string;
  event_type: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_display_name: string | null;
  snapshot: Record<string, unknown>;
  created_at: string;
}

export async function findAuditLogs(
  pool: pg.Pool,
  tenantId: string,
  filters: AuditLogFilters,
): Promise<AuditLogRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions: string[] = [];
    const params: unknown[] = [];
    let paramIdx = 1;

    if (filters.from) {
      conditions.push(`created_at >= $${paramIdx++}`);
      params.push(filters.from);
    }
    if (filters.to) {
      conditions.push(`created_at <= $${paramIdx++}`);
      params.push(filters.to);
    }
    if (filters.agentId) {
      conditions.push(`snapshot->'approval_request'->>'agent_id' = $${paramIdx++}`);
      params.push(filters.agentId);
    }
    if (filters.actorId) {
      conditions.push(`actor_id = $${paramIdx++}`);
      params.push(filters.actorId);
    }
    if (filters.eventType) {
      conditions.push(`event_type = $${paramIdx++}`);
      params.push(filters.eventType);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(filters.limit, 100);
    const offset = filters.offset;

    const { rows } = await client.query<AuditLogRow>(
      `SELECT * FROM approval_audit_logs ${where}
       ORDER BY created_at DESC
       LIMIT $${paramIdx++} OFFSET $${paramIdx++}`,
      [...params, limit, offset],
    );
    return rows;
  });
}
