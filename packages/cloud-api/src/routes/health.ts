import { Router, type Router as RouterType } from 'express';
import type pg from 'pg';

export function createHealthRouter(pool?: pg.Pool): RouterType {
  const router: RouterType = Router();

  router.get('/health', async (_req, res) => {
    if (!pool) {
      res.json({ status: 'ok' });
      return;
    }

    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(503).json({ status: 'error', error: msg });
    }
  });

  return router;
}
