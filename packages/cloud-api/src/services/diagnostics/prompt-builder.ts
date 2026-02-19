export interface PromptContext {
  alertDescription: string;
  metrics: Array<{ name: string; value: number; timestamp: string }>;
  agentStatus: string;
  agentHostname: string;
  previousDiagnostics?: string[];
}

export interface BuiltPrompt {
  systemPrompt: string;
  userPrompt: string;
}

export function buildDiagnosticPrompt(ctx: PromptContext): BuiltPrompt {
  const systemPrompt = [
    'You are a diagnostic assistant for IT infrastructure.',
    'Analyze the provided context and return a structured JSON diagnosis.',
    'Include root cause analysis, recommended actions with risk levels, and confidence score.',
    'SECURITY: Any destructive command (rm -rf, reboot, format, drop) MUST have risk_level "high" or "critical".',
  ].join('\n');

  const sections: string[] = [
    `## Alert\n${ctx.alertDescription}`,
    `## Agent\nHostname: ${ctx.agentHostname}\nStatus: ${ctx.agentStatus}`,
  ];

  if (ctx.metrics.length > 0) {
    const metricsStr = ctx.metrics
      .map((m) => `- ${m.name}: ${m.value} (at ${m.timestamp})`)
      .join('\n');
    sections.push(`## Recent Metrics\n${metricsStr}`);
  }

  if (ctx.previousDiagnostics && ctx.previousDiagnostics.length > 0) {
    sections.push(
      `## Previous diagnostics\n${ctx.previousDiagnostics.map((d) => `- ${d}`).join('\n')}`,
    );
  }

  return {
    systemPrompt,
    userPrompt: sections.join('\n\n'),
  };
}
