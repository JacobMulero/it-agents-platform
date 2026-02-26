import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';
import { updateAgentName } from '../repositories/agent-repository.js';

export function createAgentsRouter(pool: pg.Pool): RouterType {
  const router: RouterType = Router();

  router.get('/agents', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'No tenant context' },
      });
      return;
    }

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize as string) || 20));
    const offset = (page - 1) * pageSize;
    const groupFilter = req.query.group as string | undefined;

    try {
      const [agents, countResult] = await withTenantContext(
        pool,
        tenantId,
        async (client) => {
          const params: unknown[] = [tenantId];
          let idx = 2;
          let groupClause = '';

          if (groupFilter) {
            groupClause = `AND EXISTS (\n              SELECT 1 FROM agent_groups agf\n              JOIN groups gf ON gf.id = agf.group_id\n              WHERE agf.tenant_id = $1 AND agf.agent_id = a.id AND gf.name = $${idx}\n            )`;
            params.push(groupFilter);
            idx++;
          }

          const countRes = await client.query<{ total: number }>(
            `SELECT COUNT(*)::int AS total FROM agents a WHERE a.tenant_id = $1 ${groupClause}`,
            params,
          );

          const limitIdx = idx++;
          const offsetIdx = idx;
          const agentsRes = await client.query(
            `SELECT a.id, a.tenant_id, a.name, a.hostname, a.fingerprint,
                    COALESCE(a.os_info->>'os', '') AS os,
                    a.version, a.status, a.last_heartbeat_at,
                    a.ip_address,
                    a.created_at AS registered_at,
                    a.updated_at,
              COALESCE(
                jsonb_agg(DISTINCT jsonb_build_object('id', g.id, 'name', g.name, 'tags', g.tags))
                  FILTER (WHERE g.id IS NOT NULL),
                '[]'
              ) AS groups
             FROM agents a
             LEFT JOIN agent_groups ag ON ag.agent_id = a.id AND ag.tenant_id = $1
             LEFT JOIN groups g ON g.id = ag.group_id
             WHERE a.tenant_id = $1 ${groupClause}
             GROUP BY a.id
             ORDER BY a.created_at DESC
             LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
            [...params, pageSize, offset],
          );
          return [agentsRes.rows, countRes.rows[0]] as const;
        },
      );

      res.json({
        data: agents,
        meta: { total: countResult.total, page, pageSize },
      });
    } catch (error) {
      console.error('[agents] Error listing agents:', error);
      res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Failed to list agents' },
      });
    }
  });

  router.get('/agents/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'No tenant context' },
      });
      return;
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const agentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!UUID_RE.test(agentId)) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Agent not found' },
      });
      return;
    }

    try {
      const agent = await withTenantContext(pool, tenantId, async (client) => {
        const result = await client.query(
          `SELECT a.id, a.tenant_id, a.name, a.hostname, a.fingerprint,
                  COALESCE(a.os_info->>'os', '') AS os,
                  a.version, a.status, a.last_heartbeat_at,
                  a.ip_address,
                  a.created_at AS registered_at,
                  a.updated_at,
            COALESCE(
              jsonb_agg(DISTINCT jsonb_build_object('id', g.id, 'name', g.name, 'tags', g.tags))
                FILTER (WHERE g.id IS NOT NULL),
              '[]'
            ) AS groups
           FROM agents a
           LEFT JOIN agent_groups ag ON ag.agent_id = a.id AND ag.tenant_id = $2
           LEFT JOIN groups g ON g.id = ag.group_id
           WHERE a.id = $1
           GROUP BY a.id`,
          [agentId, tenantId],
        );
        return result.rows[0] ?? null;
      });

      if (!agent) {
        res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Agent not found' },
        });
        return;
      }

      res.json({ data: agent });
    } catch (error) {
      console.error('[agents] Error getting agent:', error);
      res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Failed to get agent' },
      });
    }
  });

  router.patch('/agents/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'No tenant context' },
      });
      return;
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const agentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!UUID_RE.test(agentId)) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Agent not found' },
      });
      return;
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!rawName || rawName.length > 255) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Name must be between 1 and 255 characters' },
      });
      return;
    }

    try {
      const updated = await withTenantContext(pool, tenantId, async (client) => {
        return updateAgentName(client, agentId, rawName);
      });

      if (!updated) {
        res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Agent not found' },
        });
        return;
      }

      res.json({ data: { id: agentId, name: rawName } });
    } catch (error) {
      console.error('[agents] Error updating agent name:', error);
      res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Failed to update agent' },
      });
    }
  });

  return router;
}
