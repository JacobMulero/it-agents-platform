import type { TaskResult } from '@it-agents/shared';

const EMPTY_RESULT: Omit<TaskResult, 'summary'> = {
  findings: [],
  actions_taken: [],
  recommendations: [],
};

export function parseTaskResult(raw: string): TaskResult {
  const jsonStr = extractJson(raw);

  try {
    const parsed = JSON.parse(jsonStr);
    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary : jsonStr,
      findings: Array.isArray(parsed.findings) ? parsed.findings : [],
      actions_taken: Array.isArray(parsed.actions_taken) ? parsed.actions_taken : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
    };
  } catch {
    return { summary: raw.trim(), ...EMPTY_RESULT };
  }
}

function extractJson(text: string): string {
  const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }
  return text;
}
