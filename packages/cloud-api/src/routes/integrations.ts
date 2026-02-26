import { Router, type Request, type Response } from 'express';
import type {
  ChatChannel,
  ChatIntegrationConfig,
  ChatIntegrationConfigInput,
  ChatEventChannelOverride,
  ChatEventType,
} from '@it-agents/shared';

const CHAT_EVENT_TYPES: ChatEventType[] = [
  'alert.critical',
  'approval.requested',
  'agent.offline',
  'incident.created',
];

const CHANNEL_MODES: ChatChannel[] = ['slack', 'teams', 'both', 'none'];

export interface IntegrationsRouterDeps {
  getConfig: (tenantId: string) => Promise<ChatIntegrationConfig>;
  updateConfig: (tenantId: string, updates: ChatIntegrationConfigInput) => Promise<ChatIntegrationConfig>;
  sendSlackTest: (tenantId: string) => Promise<{ status: string }>;
  sendTeamsTest: (tenantId: string) => Promise<{ status: string }>;
  handleSlackCommand: (tenantId: string, text: string) => Promise<{ text: string }>;
  handleTeamsCommand: (tenantId: string, text: string) => Promise<{ text: string }>;
  applyDecision: (input: {
    tenantId: string;
    approvalId: string;
    decision: 'approved' | 'rejected';
    decidedBy: string;
    comment?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  verifySlackSignature?: (req: Request) => boolean;
  verifyTeamsToken?: (req: Request) => boolean;
}

function validateConfig(body: unknown): { valid: true; value: ChatIntegrationConfigInput } | { valid: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be an object' };
  }

  const b = body as Record<string, unknown>;
  const updates: ChatIntegrationConfigInput = {};

  if ('slack_webhook_url' in b) {
    if (b.slack_webhook_url !== null && typeof b.slack_webhook_url !== 'string') {
      return { valid: false, error: 'slack_webhook_url must be string or null' };
    }
    updates.slack_webhook_url = b.slack_webhook_url as string | null;
  }

  if ('slack_channel' in b) {
    if (b.slack_channel !== null && typeof b.slack_channel !== 'string') {
      return { valid: false, error: 'slack_channel must be string or null' };
    }
    updates.slack_channel = b.slack_channel as string | null;
  }

  if ('slack_app_token' in b) {
    if (b.slack_app_token !== null && typeof b.slack_app_token !== 'string') {
      return { valid: false, error: 'slack_app_token must be string or null' };
    }
    updates.slack_app_token = b.slack_app_token as string | null;
  }

  if ('teams_webhook_url' in b) {
    if (b.teams_webhook_url !== null && typeof b.teams_webhook_url !== 'string') {
      return { valid: false, error: 'teams_webhook_url must be string or null' };
    }
    updates.teams_webhook_url = b.teams_webhook_url as string | null;
  }

  if ('teams_channel' in b) {
    if (b.teams_channel !== null && typeof b.teams_channel !== 'string') {
      return { valid: false, error: 'teams_channel must be string or null' };
    }
    updates.teams_channel = b.teams_channel as string | null;
  }

  if ('channel_mode' in b) {
    if (typeof b.channel_mode !== 'string' || !CHANNEL_MODES.includes(b.channel_mode as ChatChannel)) {
      return { valid: false, error: `channel_mode must be one of: ${CHANNEL_MODES.join(', ')}` };
    }
    updates.channel_mode = b.channel_mode as ChatChannel;
  }

  if ('event_channels' in b) {
    if (!b.event_channels || typeof b.event_channels !== 'object' || Array.isArray(b.event_channels)) {
      return { valid: false, error: 'event_channels must be an object' };
    }

    const overrides: Record<string, ChatEventChannelOverride> = {};
    for (const [key, value] of Object.entries(b.event_channels as Record<string, unknown>)) {
      if (!CHAT_EVENT_TYPES.includes(key as ChatEventType)) {
        return { valid: false, error: `event_channels has unsupported event: ${key}` };
      }
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { valid: false, error: `event_channels.${key} must be an object` };
      }
      const entry = value as Record<string, unknown>;
      const override: ChatEventChannelOverride = {};
      if ('channel_mode' in entry) {
        if (typeof entry.channel_mode !== 'string' || !CHANNEL_MODES.includes(entry.channel_mode as ChatChannel)) {
          return { valid: false, error: `event_channels.${key}.channel_mode invalid` };
        }
        override.channel_mode = entry.channel_mode as ChatChannel;
      }
      if ('slack_channel' in entry) {
        if (entry.slack_channel !== null && typeof entry.slack_channel !== 'string') {
          return { valid: false, error: `event_channels.${key}.slack_channel must be string or null` };
        }
        override.slack_channel = entry.slack_channel as string | null;
      }
      if ('teams_channel' in entry) {
        if (entry.teams_channel !== null && typeof entry.teams_channel !== 'string') {
          return { valid: false, error: `event_channels.${key}.teams_channel must be string or null` };
        }
        override.teams_channel = entry.teams_channel as string | null;
      }
      overrides[key] = override;
    }
    updates.event_channels = overrides;
  }

  return { valid: true, value: updates };
}

const DECISION_STATUS_MAP: Record<string, number> = {
  not_found: 404,
  request_expired: 409,
  already_decided: 409,
};

export function createIntegrationsRouter(deps: IntegrationsRouterDeps): Router {
  const router = Router();

  router.get('/tenant/settings/chat-integrations', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const config = await deps.getConfig(tenantId);
      res.json({ data: config });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to load chat integrations' } });
    }
  });

  router.put('/tenant/settings/chat-integrations', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    if (req.userRole !== 'admin') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin role required' } });
      return;
    }

    const validation = validateConfig(req.body);
    if (!validation.valid) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validation.error } });
      return;
    }

    try {
      const updated = await deps.updateConfig(tenantId, validation.value);
      res.json({ data: updated });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update chat integrations' } });
    }
  });

  router.post('/integrations/slack/test', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await deps.sendSlackTest(tenantId);
      if (result.status === 'missing_config') {
        res.status(400).json({ error: { code: 'CONFIG_MISSING', message: 'Slack webhook not configured' } });
        return;
      }
      res.json({ data: { status: result.status } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Slack test failed' } });
    }
  });

  router.post('/integrations/teams/test', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await deps.sendTeamsTest(tenantId);
      if (result.status === 'missing_config') {
        res.status(400).json({ error: { code: 'CONFIG_MISSING', message: 'Teams webhook not configured' } });
        return;
      }
      res.json({ data: { status: result.status } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Teams test failed' } });
    }
  });

  router.post('/integrations/slack/commands', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    if (deps.verifySlackSignature && !deps.verifySlackSignature(req)) {
      res.status(401).json({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid Slack signature' } });
      return;
    }

    const text = (req.body?.text ?? req.body?.command ?? '').toString();
    if (!text) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Missing command text' } });
      return;
    }

    try {
      const result = await deps.handleSlackCommand(tenantId, text);
      res.json({ data: { text: result.text } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Slack command failed' } });
    }
  });

  router.post('/integrations/teams/commands', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    if (deps.verifyTeamsToken && !deps.verifyTeamsToken(req)) {
      res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'Invalid Teams token' } });
      return;
    }

    const text = (req.body?.text ?? req.body?.command ?? '').toString();
    if (!text) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Missing command text' } });
      return;
    }

    try {
      const result = await deps.handleTeamsCommand(tenantId, text);
      res.json({ data: { text: result.text } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Teams command failed' } });
    }
  });

  router.post('/integrations/slack/actions', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    if (deps.verifySlackSignature && !deps.verifySlackSignature(req)) {
      res.status(401).json({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid Slack signature' } });
      return;
    }

    const approvalId = req.body?.approval_id as string | undefined;
    const decision = req.body?.decision as 'approved' | 'rejected' | undefined;
    const decidedBy = req.userId ?? (req.body?.user_id as string | undefined);
    const comment = req.body?.comment as string | undefined;

    if (!approvalId || (decision !== 'approved' && decision !== 'rejected')) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'approval_id and decision required' } });
      return;
    }

    if (!decidedBy) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'decidedBy required' } });
      return;
    }

    try {
      const result = await deps.applyDecision({ tenantId, approvalId, decision, decidedBy, comment });
      if (!result.ok) {
        const status = DECISION_STATUS_MAP[result.message] ?? 409;
        res.status(status).json({ error: { code: result.message, message: 'Approval decision failed' } });
        return;
      }
      res.json({ data: { status: decision, message: result.message } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Slack action failed' } });
    }
  });

  router.post('/integrations/teams/actions', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    if (deps.verifyTeamsToken && !deps.verifyTeamsToken(req)) {
      res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'Invalid Teams token' } });
      return;
    }

    const approvalId = req.body?.approval_id as string | undefined;
    const decision = req.body?.decision as 'approved' | 'rejected' | undefined;
    const decidedBy = req.userId ?? (req.body?.user_id as string | undefined);
    const comment = req.body?.comment as string | undefined;

    if (!approvalId || (decision !== 'approved' && decision !== 'rejected')) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'approval_id and decision required' } });
      return;
    }

    if (!decidedBy) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'decidedBy required' } });
      return;
    }

    try {
      const result = await deps.applyDecision({ tenantId, approvalId, decision, decidedBy, comment });
      if (!result.ok) {
        const status = DECISION_STATUS_MAP[result.message] ?? 409;
        res.status(status).json({ error: { code: result.message, message: 'Approval decision failed' } });
        return;
      }
      res.json({ data: { status: decision, message: result.message } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Teams action failed' } });
    }
  });

  return router;
}
