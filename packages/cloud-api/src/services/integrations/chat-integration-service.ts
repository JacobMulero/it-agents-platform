import type pg from 'pg';
import type {
  ChatChannel,
  ChatEventType,
  ChatIntegrationConfig,
  ChatIntegrationConfigInput,
  ChatNotificationInput,
  ChatEventChannelOverrides,
} from '@it-agents/shared';
import {
  getOrCreateChatIntegrationConfig,
  updateChatIntegrationConfig,
} from '../../repositories/chat-integration-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { processDecision } from '../approval-flow-service.js';
import { findApprovalById, updateDecision } from '../../repositories/approval-request-repository.js';

export interface SlackBlock {
  type: string;
  text?: { type: string; text: string };
  elements?: Array<Record<string, unknown>>;
}

export interface SlackMessage {
  text: string;
  channel?: string;
  blocks?: SlackBlock[];
  attachments?: Array<{ color?: string }>;
}

export interface TeamsAdaptiveCard {
  type: 'AdaptiveCard';
  version: string;
  body: Array<Record<string, unknown>>;
  actions: Array<Record<string, unknown>>;
}

export interface ChatIntegrationServiceDeps {
  pool: pg.Pool;
  logger: { info?: (...args: unknown[]) => void; warn?: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  fetchFn?: typeof fetch;
}

const SUPPORTED_EVENTS: ChatEventType[] = [
  'alert.critical',
  'approval.requested',
  'agent.offline',
  'incident.created',
];

const SEVERITY_COLORS: Record<string, string> = {
  critical: '#e01e5a',
  high: '#ff8c00',
  medium: '#f2c744',
  low: '#2eb67d',
  info: '#3aa3e3',
};

function resolveChannelMode(
  config: ChatIntegrationConfig,
  eventType: ChatEventType,
): ChatChannel {
  const override = (config.event_channels ?? {})[eventType];
  if (override?.channel_mode) return override.channel_mode;
  return config.channel_mode ?? 'none';
}

function resolveSlackChannel(
  config: ChatIntegrationConfig,
  eventType: ChatEventType,
): string | undefined {
  const override = (config.event_channels ?? {})[eventType];
  return override?.slack_channel ?? config.slack_channel ?? undefined;
}

function resolveTeamsChannel(
  config: ChatIntegrationConfig,
  eventType: ChatEventType,
): string | undefined {
  const override = (config.event_channels ?? {})[eventType];
  return override?.teams_channel ?? config.teams_channel ?? undefined;
}

function severityColor(severity?: string): string {
  if (!severity) return SEVERITY_COLORS.info;
  return SEVERITY_COLORS[severity] ?? SEVERITY_COLORS.info;
}

export function buildSlackMessage(input: ChatNotificationInput & { channel?: string }): SlackMessage {
  const color = severityColor(input.severity);
  const blocks: SlackBlock[] = [
    {
      type: 'section',
      text: { type: 'mrkdwn', text: `*${input.title}*\n${input.detail}` },
    },
    {
      type: 'context',
      elements: [{ type: 'mrkdwn', text: `*Severidad:* ${input.severity ?? 'info'}` }],
    },
    {
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Ver en dashboard' },
          url: input.action_url,
        },
      ],
    },
  ];

  if (input.approval_id) {
    const actions = blocks.find((block) => block.type === 'actions');
    if (actions?.elements) {
      actions.elements.push(
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Approve' },
          action_id: 'approve',
          value: input.approval_id,
          style: 'primary',
        },
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Reject' },
          action_id: 'reject',
          value: input.approval_id,
          style: 'danger',
        },
      );
    }
  }

  return {
    text: `${input.title} - ${input.detail}`,
    channel: input.channel,
    blocks,
    attachments: [{ color }],
  };
}

export function buildTeamsCard(input: ChatNotificationInput): TeamsAdaptiveCard {
  const severity = input.severity ?? 'info';
  const body = [
    {
      type: 'TextBlock',
      text: input.title,
      size: 'Large',
      weight: 'Bolder',
      wrap: true,
    },
    {
      type: 'TextBlock',
      text: input.detail,
      wrap: true,
      spacing: 'Small',
    },
    {
      type: 'TextBlock',
      text: `Severidad: ${severity}`,
      wrap: true,
      spacing: 'Small',
    },
  ];

  const actions: Array<Record<string, unknown>> = [
    {
      type: 'Action.OpenUrl',
      title: 'Ver en dashboard',
      url: input.action_url,
    },
  ];

  if (input.approval_id) {
    actions.push(
      {
        type: 'Action.Submit',
        title: 'Approve',
        data: { approval_id: input.approval_id, decision: 'approved' },
      },
      {
        type: 'Action.Submit',
        title: 'Reject',
        data: { approval_id: input.approval_id, decision: 'rejected' },
      },
    );
  }

  return {
    type: 'AdaptiveCard',
    version: '1.4',
    body,
    actions,
  };
}

function wrapTeamsMessage(card: TeamsAdaptiveCard, channel?: string) {
  return {
    type: 'message',
    channel,
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: card,
      },
    ],
  };
}

function defaultEventChannels(): ChatEventChannelOverrides {
  return {};
}

export function createChatIntegrationService(deps: ChatIntegrationServiceDeps) {
  // Resolve fetchFn at call time to allow test stubs (e.g., vi.stubGlobal) to work
  function getFetch(): typeof fetch {
    return deps.fetchFn ?? globalThis.fetch;
  }

  async function getConfig(tenantId: string): Promise<ChatIntegrationConfig> {
    const config = await getOrCreateChatIntegrationConfig(deps.pool, tenantId);
    return {
      ...config,
      event_channels: config.event_channels ?? defaultEventChannels(),
    };
  }

  async function updateConfig(tenantId: string, updates: ChatIntegrationConfigInput): Promise<ChatIntegrationConfig> {
    const updated = await updateChatIntegrationConfig(deps.pool, tenantId, updates);
    return {
      ...updated,
      event_channels: updated.event_channels ?? defaultEventChannels(),
    };
  }

  async function sendSlackPayload(url: string, payload: SlackMessage): Promise<{ ok: boolean; status: number }>{
    const fn = getFetch();
    if (!fn) throw new Error('fetch not available');
    const res = await fn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { ok: res.ok, status: res.status };
  }

  async function sendTeamsPayload(url: string, payload: ReturnType<typeof wrapTeamsMessage>): Promise<{ ok: boolean; status: number }>{
    const fn = getFetch();
    if (!fn) throw new Error('fetch not available');
    const res = await fn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { ok: res.ok, status: res.status };
  }

  async function sendNotification(input: ChatNotificationInput): Promise<{ status: string }>{
    if (!SUPPORTED_EVENTS.includes(input.event_type)) {
      return { status: 'unsupported_event' };
    }

    const config = await getConfig(input.tenantId);
    const channelMode = resolveChannelMode(config, input.event_type);

    if (channelMode === 'none') return { status: 'skipped' };

    const promises: Array<Promise<unknown>> = [];

    if ((channelMode === 'slack' || channelMode === 'both') && config.slack_webhook_url) {
      const channel = resolveSlackChannel(config, input.event_type);
      const payload = buildSlackMessage({ ...input, channel });
      promises.push(sendSlackPayload(config.slack_webhook_url, payload));
    }

    if ((channelMode === 'teams' || channelMode === 'both') && config.teams_webhook_url) {
      const channel = resolveTeamsChannel(config, input.event_type);
      const card = buildTeamsCard(input);
      const payload = wrapTeamsMessage(card, channel);
      promises.push(sendTeamsPayload(config.teams_webhook_url, payload));
    }

    if (promises.length === 0) return { status: 'missing_config' };

    try {
      await Promise.all(promises);
      return { status: 'sent' };
    } catch (error) {
      deps.logger.error?.('[chat-integrations] Failed to send notification', error);
      return { status: 'failed' };
    }
  }

  async function sendSlackTest(tenantId: string): Promise<{ status: string }>{
    const config = await getConfig(tenantId);
    if (!config.slack_webhook_url) return { status: 'missing_config' };

    const payload = buildSlackMessage({
      tenantId,
      event_type: 'alert.critical',
      title: 'Test Slack integration',
      detail: 'Mensaje de prueba',
      severity: 'info',
      action_url: 'https://dashboard.test',
    });

    const result = await sendSlackPayload(config.slack_webhook_url, payload);
    return { status: result.ok ? 'sent' : 'failed' };
  }

  async function sendTeamsTest(tenantId: string): Promise<{ status: string }>{
    const config = await getConfig(tenantId);
    if (!config.teams_webhook_url) return { status: 'missing_config' };

    const card = buildTeamsCard({
      tenantId,
      event_type: 'alert.critical',
      title: 'Test Teams integration',
      detail: 'Mensaje de prueba',
      severity: 'info',
      action_url: 'https://dashboard.test',
    });

    const payload = wrapTeamsMessage(card, config.teams_channel ?? undefined);
    const result = await sendTeamsPayload(config.teams_webhook_url, payload);
    return { status: result.ok ? 'sent' : 'failed' };
  }

  async function getAgentStatusSummary(tenantId: string): Promise<string> {
    const rows = await withTenantContext(deps.pool, tenantId, async (client) => {
      const { rows: summary } = await client.query<{ status: string; total: number }>(
        'SELECT status, COUNT(*)::int AS total FROM agents WHERE tenant_id = $1 GROUP BY status',
        [tenantId],
      );
      return summary;
    });

    if (rows.length === 0) return 'Agents: no data';

    const parts = rows.map((row) => `${row.status}: ${row.total}`);
    return `Agents status -> ${parts.join(', ')}`;
  }

  async function applyDecision(input: {
    tenantId: string;
    approvalId: string;
    decision: 'approved' | 'rejected';
    decidedBy: string;
    comment?: string;
  }): Promise<{ ok: boolean; message: string }>{
    const result = await processDecision(
      {
        updateDecision: (tenantId, requestId, decision) => updateDecision(deps.pool, tenantId, requestId, decision),
        findApprovalById: (tenantId, requestId) => findApprovalById(deps.pool, tenantId, requestId),
        publishToServiceBus: deps.publishToServiceBus,
        logger: deps.logger as { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void },
      },
      {
        tenantId: input.tenantId,
        requestId: input.approvalId,
        decision: input.decision,
        decidedBy: input.decidedBy,
        comment: input.comment,
      },
    );

    if (!result.ok) {
      return { ok: false, message: result.error };
    }

    return { ok: true, message: `Approval ${input.approvalId} ${input.decision}` };
  }

  async function handleSlackCommand(tenantId: string, text: string): Promise<{ text: string }>{
    const trimmed = text.trim();
    if (trimmed.startsWith('status')) {
      const summary = await getAgentStatusSummary(tenantId);
      return { text: summary };
    }

    if (trimmed.startsWith('approve')) {
      const parts = trimmed.split(' ');
      const approvalId = parts[1];
      if (!approvalId) return { text: 'Missing approval id' };
      return { text: `Use interactive actions for approval ${approvalId}` };
    }

    return { text: 'Comando no reconocido' };
  }

  async function handleTeamsCommand(tenantId: string, text: string): Promise<{ text: string }>{
    return handleSlackCommand(tenantId, text);
  }

  return {
    getConfig,
    updateConfig,
    sendNotification,
    sendSlackTest,
    sendTeamsTest,
    handleSlackCommand,
    handleTeamsCommand,
    applyDecision,
  };
}
