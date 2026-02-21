import type { ApprovalRequestDto, DecisionInput } from '../repositories/approval-request-repository.js';

export interface ApprovalFlowDeps {
  updateDecision: (tenantId: string, requestId: string, input: DecisionInput) => Promise<ApprovalRequestDto | null>;
  findApprovalById: (tenantId: string, requestId: string) => Promise<ApprovalRequestDto | null>;
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

interface DecisionRequest {
  tenantId: string;
  requestId: string;
  decision: 'approved' | 'rejected';
  decidedBy: string;
  comment?: string;
}

type ProcessResult =
  | { ok: true; data: ApprovalRequestDto }
  | { ok: false; error: 'not_found' | 'request_expired' | 'already_decided' };

export async function processDecision(
  deps: ApprovalFlowDeps,
  req: DecisionRequest,
): Promise<ProcessResult> {
  const { updateDecision, findApprovalById, publishToServiceBus, logger } = deps;

  // E4: Pre-validate before atomic update to enforce timeout_at (even if expiry job hasn't run)
  const current = await findApprovalById(req.tenantId, req.requestId);
  if (!current) {
    return { ok: false, error: 'not_found' };
  }
  if (current.status === 'expired') {
    return { ok: false, error: 'request_expired' };
  }
  if (current.status !== 'pending') {
    return { ok: false, error: 'already_decided' };
  }
  // Check wall-clock expiration even if status is still 'pending'
  if (current.timeout_at && new Date() > new Date(current.timeout_at)) {
    return { ok: false, error: 'request_expired' };
  }

  // Try atomic update first (WHERE status = 'pending')
  const updated = await updateDecision(req.tenantId, req.requestId, {
    status: req.decision,
    decided_by: req.decidedBy,
    decision_comment: req.comment,
  });

  if (!updated) {
    // Determine the reason
    const existing = await findApprovalById(req.tenantId, req.requestId);
    if (!existing) {
      return { ok: false, error: 'not_found' };
    }
    if (existing.status === 'expired') {
      return { ok: false, error: 'request_expired' };
    }
    return { ok: false, error: 'already_decided' };
  }

  // Best-effort: notify agent via Service Bus
  try {
    await publishToServiceBus('agent-commands', {
      type: 'approval_decision',
      request_id: req.requestId,
      decision: req.decision,
      decided_by: req.decidedBy,
      comment: req.comment,
    });
  } catch (err) {
    logger.error(`Failed to publish approval decision to SB for ${req.requestId}:`, err);
  }

  logger.info(`Decision ${req.decision} applied to approval ${req.requestId} by ${req.decidedBy}`);
  return { ok: true, data: updated };
}
