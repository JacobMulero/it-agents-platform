import type { UpdateStatus } from '@it-agents/shared';

export interface UpdateServiceDeps {
  findAgent: (tenantId: string, agentId: string) => Promise<{ id: string; status: string } | null>;
  createUpdateRecord: (tenantId: string, agentId: string, data: {
    version: string;
    download_url: string;
    checksum_sha256: string;
    status: UpdateStatus;
  }) => Promise<{ id: string }>;
  sendServiceBusMessage: (agentId: string, message: Record<string, unknown>) => Promise<void>;
  updateStatus: (updateId: string, status: UpdateStatus, errorMessage?: string) => Promise<void>;
  listUpdates: (tenantId: string, agentId: string) => Promise<unknown[]>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

interface UpdateInput {
  version: string;
  downloadUrl: string;
  checksumSha256: string;
}

interface BulkResult {
  agent_id: string;
  status: 'notified' | 'failed';
  update_id?: string;
  error?: string;
}

export class UpdateService {
  constructor(private readonly deps: UpdateServiceDeps) {}

  async triggerUpdate(tenantId: string, agentId: string, input: UpdateInput): Promise<{ updateId: string }> {
    const agent = await this.deps.findAgent(tenantId, agentId);
    if (!agent) {
      throw new Error('Agent not found');
    }

    const record = await this.deps.createUpdateRecord(tenantId, agentId, {
      version: input.version,
      download_url: input.downloadUrl,
      checksum_sha256: input.checksumSha256,
      status: 'notified',
    });

    await this.deps.sendServiceBusMessage(agentId, {
      type: 'agent_update',
      update_id: record.id,
      version: input.version,
      download_url: input.downloadUrl,
      checksum_sha256: input.checksumSha256,
      timestamp: new Date().toISOString(),
    });

    this.deps.logger.info('Update triggered', { agentId, version: input.version, updateId: record.id });
    return { updateId: record.id };
  }

  async triggerBulkUpdate(
    tenantId: string,
    agentIds: string[],
    input: UpdateInput,
  ): Promise<{ results: BulkResult[] }> {
    if (agentIds.length > 100) {
      throw new Error('Bulk update limited to 100 agents');
    }

    const results = await Promise.all(
      agentIds.map(async (agentId): Promise<BulkResult> => {
        try {
          const { updateId } = await this.triggerUpdate(tenantId, agentId, input);
          return { agent_id: agentId, status: 'notified', update_id: updateId };
        } catch (error: unknown) {
          const msg = error instanceof Error ? error.message : 'Unknown error';
          return { agent_id: agentId, status: 'failed', error: msg };
        }
      }),
    );

    return { results };
  }

  async processStatusReport(updateId: string, status: UpdateStatus, errorMessage?: string): Promise<void> {
    await this.deps.updateStatus(updateId, status, errorMessage);
    this.deps.logger.info('Update status reported', { updateId, status });
  }

  async getUpdates(tenantId: string, agentId: string): Promise<unknown[]> {
    return this.deps.listUpdates(tenantId, agentId);
  }
}
