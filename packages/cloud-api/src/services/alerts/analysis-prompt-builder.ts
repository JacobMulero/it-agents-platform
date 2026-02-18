export interface PromptContext {
  alert_name: string;
  metric_name: string;
  condition: string;
  duration: string;
  metric_value: number;
}

const DEFAULT_PROMPT = `Alert "{{alert_name}}" has been triggered.

Metric: {{metric_name}}
Condition: {{condition}}
Duration: {{duration}}
Current value: {{metric_value}}

Please analyze the situation and provide:
1. Likely root cause
2. Impact assessment
3. Recommended actions`;

export function buildAnalysisPrompt(
  customPrompt: string | null,
  context: PromptContext,
): string {
  const template = customPrompt ?? DEFAULT_PROMPT;
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    const value = context[key as keyof PromptContext];
    return value !== undefined ? String(value) : match;
  });
}
