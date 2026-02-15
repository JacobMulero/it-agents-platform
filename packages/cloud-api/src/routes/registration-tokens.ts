import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';
import { generateRegistrationToken } from '../services/registration/token-generator.js';

export function createRegistrationTokensRouter(pool: pg.Pool): RouterType {
  const router: RouterType = Router();

  // POST /registration-tokens - Create a new registration token
  router.post('/registration-tokens', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const {
      type = 'one-use',
      max_uses,
      expires_in_hours = 24,
      label,
    } = req.body;

    if (!['one-use', 'multi-use'].includes(type)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'type must be one-use or multi-use' } });
      return;
    }

    const effectiveMaxUses = type === 'one-use' ? 1 : (max_uses ?? 10);
    const { plain, hash } = generateRegistrationToken();

    try {
      const token = await withTenantContext(pool, tenantId, async (client) => {
        const result = await client.query(
          `INSERT INTO registration_tokens (tenant_id, token_hash, type, max_uses, expires_at, label, created_by)
           VALUES ($1, $2, $3, $4, NOW() + ($5 || ' hours')::interval, $6, $7)
           RETURNING id, type, max_uses, use_count, expires_at, label, created_at`,
          [tenantId, hash, type, effectiveMaxUses, String(expires_in_hours), label ?? null, req.userId ?? null],
        );
        return result.rows[0];
      });

      res.status(201).json({
        data: {
          ...token,
          token: plain, // Only exposed on creation
        },
      });
    } catch (error) {
      console.error('[registration-tokens] Error creating token:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create token' } });
    }
  });

  // GET /registration-tokens - List tokens for the tenant
  router.get('/registration-tokens', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const tokens = await withTenantContext(pool, tenantId, async (client) => {
        const result = await client.query(
          `SELECT id, type, max_uses, use_count, expires_at, label, revoked, created_at,
                  (revoked = false AND expires_at > NOW() AND use_count < max_uses) AS is_active
           FROM registration_tokens
           ORDER BY created_at DESC`,
        );
        return result.rows;
      });

      res.json({ data: tokens });
    } catch (error) {
      console.error('[registration-tokens] Error listing tokens:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list tokens' } });
    }
  });

  // DELETE /registration-tokens/:id - Revoke a token
  router.delete('/registration-tokens/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await withTenantContext(pool, tenantId, async (client) => {
        const res = await client.query(
          `UPDATE registration_tokens SET revoked = true, revoked_at = NOW()
           WHERE id = $1 AND revoked = false
           RETURNING id`,
          [req.params.id],
        );
        return res.rows[0] ?? null;
      });

      if (!result) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Token not found' } });
        return;
      }

      res.status(204).send();
    } catch (error) {
      console.error('[registration-tokens] Error revoking token:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to revoke token' } });
    }
  });

  return router;
}
