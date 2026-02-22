import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { ReportHistoryEntry, ReportSchedule } from '@it-agents/shared';

const SECTION_VALUES = [
  'health_summary',
  'top_alerts',
  'mttr_trends',
  'ai_actions',
  'inventory_changes',
  'vulnerabilities',
  'approval_summary',
] as const;

const sectionSchema = z.enum(SECTION_VALUES);
const frequencySchema = z.enum(['weekly', 'monthly']);

const scheduleSchema = z.object({
  frequency: frequencySchema,
  recipients: z.array(z.string().email()).min(1),
  sections: z.array(sectionSchema).min(1),
  day_of_week: z.number().int().min(0).max(6).optional(),
  day_of_month: z.number().int().min(1).max(31).optional(),
  active: z.boolean().optional(),
});

const generateSchema = z.object({
  sections: z.array(sectionSchema).min(1),
  recipients: z.array(z.string().email()).optional(),
});

function parseNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return undefined;
  return parsed;
}

export interface ReportsRouterDeps {
  createSchedule: (tenantId: string, input: {
    frequency: ReportSchedule['frequency'];
    recipients: string[];
    sections: ReportSchedule['sections'];
    day_of_week?: number | null;
    day_of_month?: number | null;
    active?: boolean;
  }) => Promise<ReportSchedule>;
  generateReport: (input: {
    tenantId: string;
    scheduleId?: string | null;
    frequency?: ReportHistoryEntry['frequency'];
    recipients: string[];
    sections: ReportHistoryEntry['sections'];
  }) => Promise<ReportHistoryEntry>;
  listHistory: (tenantId: string, filters: { limit?: number; offset?: number }) => Promise<{ rows: ReportHistoryEntry[]; total: number; limit: number; offset: number }>;
  getHistoryById: (tenantId: string, reportId: string) => Promise<ReportHistoryEntry | null>;
}

export function createReportsRouter(deps: ReportsRouterDeps): Router {
  const router = Router();

  // POST /reports/schedule
  router.post('/reports/schedule', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant' } });
      return;
    }

    const parsed = scheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid schedule payload' } });
      return;
    }

    const payload = parsed.data;
    if (payload.frequency === 'weekly' && payload.day_of_week === undefined) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'day_of_week is required for weekly schedules' } });
      return;
    }
    if (payload.frequency === 'monthly' && payload.day_of_month === undefined) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'day_of_month is required for monthly schedules' } });
      return;
    }

    try {
      const created = await deps.createSchedule(tenantId, {
        frequency: payload.frequency,
        recipients: payload.recipients,
        sections: payload.sections,
        day_of_week: payload.day_of_week ?? null,
        day_of_month: payload.day_of_month ?? null,
        active: payload.active,
      });
      res.status(201).json({ data: created });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create schedule' } });
    }
  });

  // POST /reports/generate
  router.post('/reports/generate', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant' } });
      return;
    }

    const parsed = generateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid generate payload' } });
      return;
    }

    try {
      const result = await deps.generateReport({
        tenantId,
        recipients: parsed.data.recipients ?? [],
        sections: parsed.data.sections,
      });
      res.status(201).json({ data: { id: result.id, pdf_url: result.pdf_url, generated_at: result.generated_at } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to generate report' } });
    }
  });

  // GET /reports/history
  router.get('/reports/history', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant' } });
      return;
    }

    const limit = parseNumber(req.query.limit as string | undefined);
    const offset = parseNumber(req.query.offset as string | undefined);

    try {
      const result = await deps.listHistory(tenantId, { limit, offset });
      res.json({ data: result.rows, meta: { total: result.total, limit: result.limit, offset: result.offset } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list report history' } });
    }
  });

  // GET /reports/history/:id/download
  router.get('/reports/history/:id/download', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant' } });
      return;
    }

    const reportId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    try {
      const entry = await deps.getHistoryById(tenantId, reportId);
      if (!entry) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Report not found' } });
        return;
      }
      const buffer = Buffer.from(entry.pdf_base64, 'base64');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=report-${reportId}.pdf`);
      res.status(200).send(buffer);
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to download report' } });
    }
  });

  return router;
}
