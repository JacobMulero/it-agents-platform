import type { RiskLevel } from '@it-agents/shared';
import { wildcardMatch } from '@it-agents/shared';

interface AllowlistEntry {
  action: string;
  description: string;
}

export interface PolicyConfig {
  mode: 'always-ask' | 'allowlist' | 'critical-only' | 'autonomous';
  allowlist?: AllowlistEntry[];
  default_timeout_minutes: number;
}

interface EvaluationResult {
  needsApproval: boolean;
  reason: string;
}

const RISK_ORDER: Record<RiskLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export function shouldRequestApproval(
  action: string,
  riskLevel: RiskLevel,
  policy: PolicyConfig,
): EvaluationResult {
  switch (policy.mode) {
    case 'autonomous':
      return { needsApproval: false, reason: 'Policy: autonomous' };

    case 'always-ask':
      return { needsApproval: true, reason: 'Policy: always-ask' };

    case 'critical-only':
      if (RISK_ORDER[riskLevel] >= RISK_ORDER['high']) {
        return { needsApproval: true, reason: `Policy: critical-only, risk=${riskLevel}` };
      }
      return { needsApproval: false, reason: `Policy: critical-only, risk=${riskLevel} below threshold` };

    case 'allowlist': {
      const entries = policy.allowlist ?? [];
      const matched = entries.some((entry) => wildcardMatch(entry.action, action));
      if (matched) {
        return { needsApproval: false, reason: `Policy: allowlist, action matched` };
      }
      return { needsApproval: true, reason: `Policy: allowlist, action not in allowlist` };
    }
  }
}
