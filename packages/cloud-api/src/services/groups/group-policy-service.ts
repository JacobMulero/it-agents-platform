import type pg from 'pg';
import type { ApprovalPolicyConfig, AlertThresholdOverrides } from '@it-agents/shared';
import { getApprovalPolicy, type ApprovalPolicyData } from '../approval-policy-service.js';
import {
  listApprovalPolicyOverridesForAgent,
  listAlertThresholdOverridesForAgent,
} from '../../repositories/group-repository.js';

const POLICY_RANK: Record<ApprovalPolicyConfig['mode'], number> = {
  autonomous: 0,
  'critical-only': 1,
  allowlist: 2,
  'always-ask': 3,
};

function intersectAllowlists(lists: Array<NonNullable<ApprovalPolicyConfig['allowlist']>>): ApprovalPolicyConfig['allowlist'] {
  if (lists.length === 0) return [];
  return lists.reduce((acc, list) => {
    if (acc.length === 0) return [];
    const actions = new Set(list.map((entry) => entry.action));
    return acc.filter((entry) => actions.has(entry.action));
  });
}

function mergeGroupPolicies(overrides: ApprovalPolicyConfig[]): ApprovalPolicyData {
  const maxRank = overrides.reduce((max, policy) => Math.max(max, POLICY_RANK[policy.mode]), -1);
  const topPolicies = overrides.filter((policy) => POLICY_RANK[policy.mode] === maxRank);
  const base = topPolicies[0];

  const timeout = overrides.reduce((min, policy) => Math.min(min, policy.default_timeout_minutes), base.default_timeout_minutes);

  if (base.mode === 'allowlist') {
    const allowlists = topPolicies.map((policy) => policy.allowlist ?? []);
    return {
      mode: 'allowlist',
      allowlist: intersectAllowlists(allowlists),
      default_timeout_minutes: timeout,
    };
  }

  return {
    mode: base.mode,
    default_timeout_minutes: timeout,
    allowlist: base.allowlist,
  };
}

function mergeThresholdOverrides(overrides: AlertThresholdOverrides[]): AlertThresholdOverrides {
  const merged: AlertThresholdOverrides = {};
  for (const override of overrides) {
    for (const [key, value] of Object.entries(override)) {
      if (typeof value !== 'number') continue;
      const current = merged[key as keyof AlertThresholdOverrides];
      if (current === undefined || value < current) {
        merged[key as keyof AlertThresholdOverrides] = value;
      }
    }
  }
  return merged;
}

export async function getEffectiveApprovalPolicyForAgent(deps: { pool: pg.Pool; tenantId: string; agentId: string }): Promise<ApprovalPolicyData> {
  const groupPolicies = await listApprovalPolicyOverridesForAgent(deps.pool, deps.tenantId, deps.agentId);
  if (groupPolicies.length > 0) {
    return mergeGroupPolicies(groupPolicies);
  }
  return getApprovalPolicy({ pool: deps.pool, tenantId: deps.tenantId });
}

export async function getAlertThresholdOverridesForAgent(deps: { pool: pg.Pool; tenantId: string; agentId: string }): Promise<AlertThresholdOverrides | null> {
  const overrides = await listAlertThresholdOverridesForAgent(deps.pool, deps.tenantId, deps.agentId);
  if (overrides.length === 0) return null;
  return mergeThresholdOverrides(overrides);
}
