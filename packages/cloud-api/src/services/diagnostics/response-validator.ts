import type { DiagnosticResult, RiskLevel } from '@it-agents/shared';

const DANGEROUS_PATTERNS = [
  /\brm\s+-rf\b/,
  /\breboot\b/,
  /\bshutdown\b/,
  /\bformat\b/,
  /\bdrop\s+(database|table)\b/i,
  /\bmkfs\b/,
  /\bdd\s+if=/,
];

export interface ValidationResult {
  valid: boolean;
  result?: DiagnosticResult;
  errors: string[];
  warnings: string[];
}

export function validateDiagnosticResponse(result: DiagnosticResult): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (result.root_cause.confidence < 0 || result.root_cause.confidence > 1) {
    errors.push(`confidence must be between 0 and 1, got ${result.root_cause.confidence}`);
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  const corrected = structuredClone(result);

  for (const action of corrected.recommended_actions) {
    if (action.command && isDangerous(action.command) && isLowRisk(action.risk_level)) {
      warnings.push(
        `Elevated risk_level for dangerous command "${action.command}" from "${action.risk_level}" to "critical"`,
      );
      action.risk_level = 'critical';
    }
  }

  return { valid: true, result: corrected, errors, warnings };
}

function isDangerous(command: string): boolean {
  return DANGEROUS_PATTERNS.some((p) => p.test(command));
}

function isLowRisk(level: RiskLevel): boolean {
  return level === 'low' || level === 'medium';
}
