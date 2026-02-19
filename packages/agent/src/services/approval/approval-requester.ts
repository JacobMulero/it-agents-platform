import { randomUUID } from 'node:crypto';
import type { RiskLevel } from '@it-agents/shared';

export interface ApprovalRequestInput {
  action: string;
  context: Record<string, unknown>;
  riskLevel: RiskLevel;
  timeoutMinutes: number;
}

export interface ApprovalDecisionResult {
  decision: 'approved' | 'rejected' | 'timeout';
  decidedBy?: string;
  comment?: string;
}

interface ReceivedDecision {
  decision: 'approved' | 'rejected';
  decided_by: string;
  comment?: string;
}

interface PendingRequest {
  resolve: (result: ApprovalDecisionResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface RequesterDeps {
  send: (message: Record<string, unknown>) => Promise<void>;
  logger: { info: (msg: string) => void; warn: (msg: string) => void; error: (msg: string) => void };
  agentId: string;
  tenantId: string;
}

export class ApprovalRequester {
  private pending = new Map<string, PendingRequest>();
  private readonly deps: RequesterDeps;

  constructor(deps: RequesterDeps) {
    this.deps = deps;
  }

  async requestApproval(input: ApprovalRequestInput): Promise<ApprovalDecisionResult> {
    const requestId = randomUUID();
    const message = {
      type: 'approval_request',
      request_id: requestId,
      agent_id: this.deps.agentId,
      tenant_id: this.deps.tenantId,
      action: input.action,
      context: input.context,
      risk_level: input.riskLevel,
      timeout_minutes: input.timeoutMinutes,
    };

    await this.deps.send(message);

    return new Promise<ApprovalDecisionResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        this.deps.logger.warn(`Approval request ${requestId} timed out locally`);
        resolve({ decision: 'timeout' });
      }, input.timeoutMinutes * 60 * 1000);

      this.pending.set(requestId, { resolve, timer });
    });
  }

  receiveDecision(requestId: string, decision: ReceivedDecision): void {
    const pending = this.pending.get(requestId);
    if (!pending) {
      this.deps.logger.warn(`Received late decision for request ${requestId}, ignoring`);
      return;
    }

    clearTimeout(pending.timer);
    this.pending.delete(requestId);
    pending.resolve({
      decision: decision.decision,
      decidedBy: decision.decided_by,
      comment: decision.comment,
    });
  }

  dispose(): void {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
    }
    this.pending.clear();
  }
}
