import { Router, type Request, type Response } from 'express';
import type { SearchType } from '@it-agents/shared';
import type { GlobalSearchOptions } from '../services/search/search-service.js';

const ALLOWED_TYPES: SearchType[] = ['agents', 'alerts', 'commands', 'runbooks', 'diagnostics'];

function parseTypes(value: string | undefined): SearchType[] {
  if (!value) return [...ALLOWED_TYPES];
  const types = value.split(',').map((entry) => entry.trim()).filter(Boolean) as SearchType[];
  const unique = Array.from(new Set(types));
  return unique.length ? unique : [...ALLOWED_TYPES];
}

function isValidIsoDate(value: string): boolean {
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
}

function parseDateRange(value: string | undefined): { from?: string; to?: string } | null {
  if (!value) return null;
  const [fromRaw, toRaw] = value.split(',');
  const from = fromRaw?.trim() || undefined;
  const to = toRaw?.trim() || undefined;

  if (from && !isValidIsoDate(from)) return null;
  if (to && !isValidIsoDate(to)) return null;

  if (!from && !to) return null;
  return { from, to };
}

export interface SearchRouterDeps {
  globalSearch: (tenantId: string, options: GlobalSearchOptions) => Promise<unknown>;
}

export function createSearchRouter(deps: SearchRouterDeps): Router {
  const router = Router();

  router.get('/search', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const types = parseTypes(req.query.types as string | undefined);
    const invalidType = types.find((type) => !ALLOWED_TYPES.includes(type));
    if (invalidType) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: `types must be ${ALLOWED_TYPES.join(', ')}` } });
      return;
    }

    const dateRange = parseDateRange(req.query.date_range as string | undefined);
    if ((req.query.date_range as string | undefined) && !dateRange) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'date_range must be ISO range: from,to' } });
      return;
    }

    const limitRaw = req.query.limit as string | undefined;
    let limit: number | undefined;
    if (limitRaw) {
      const parsed = Number(limitRaw);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'limit must be a positive number' } });
        return;
      }
      limit = parsed;
    }

    const options: GlobalSearchOptions = {
      query: (req.query.q as string | undefined) ?? null,
      types,
      limit,
      filters: {
        date_range: dateRange ?? undefined,
        status: req.query.status as string | undefined,
        severity: req.query.severity as string | undefined,
        agent_id: req.query.agent_id as string | undefined,
        group_id: req.query.group_id as string | undefined,
        group: req.query.group as string | undefined,
      },
    };

    try {
      const data = await deps.globalSearch(tenantId, options);
      res.json({ data });
    } catch (error) {
      console.error('[search] Error executing search:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to execute search' } });
    }
  });

  return router;
}
