import type { ScheduledTask, TaskResult } from '@it-agents/shared';
import { buildPromptContext, type PromptContext } from './prompt-context-builder.js';
import { parseTaskResult } from './result-parser.js';

export interface TaskRunResult {
  task_id: string;
  status: 'success' | 'failure' | 'skipped';
  mode: string;
  model: string;
  prompt_version: number;
  duration_ms: number;
  result: TaskResult;
  error?: string;
}

export interface TaskRunnerDeps {
  executePrompt: (context: PromptContext, timeoutSeconds: number) => Promise<string>;
  reportResult: (result: TaskRunResult) => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export interface TaskRunner {
  run(task: ScheduledTask): Promise<TaskRunResult>;
}

const EMPTY_RESULT: TaskResult = { summary: '', findings: [], actions_taken: [], recommendations: [] };

export function createTaskRunner(deps: TaskRunnerDeps): TaskRunner {
  const running = new Set<string>();

  return {
    async run(task: ScheduledTask): Promise<TaskRunResult> {
      if (running.has(task.id)) {
        deps.logger.warn(`[task-runner] Task ${task.id} (${task.name}) already running, skipping`);
        return {
          task_id: task.id,
          status: 'skipped',
          mode: task.mode,
          model: task.model,
          prompt_version: task.prompt_version,
          duration_ms: 0,
          result: EMPTY_RESULT,
        };
      }

      running.add(task.id);
      const start = Date.now();

      try {
        const context = buildPromptContext({
          prompt: task.prompt,
          mode: task.mode,
          model: task.model,
        });

        const rawOutput = await deps.executePrompt(context, task.timeout_seconds);
        const parsedResult = parseTaskResult(rawOutput);
        const duration_ms = Date.now() - start;

        const runResult: TaskRunResult = {
          task_id: task.id,
          status: 'success',
          mode: task.mode,
          model: task.model,
          prompt_version: task.prompt_version,
          duration_ms,
          result: parsedResult,
        };

        await deps.reportResult(runResult);
        return runResult;
      } catch (err: unknown) {
        const duration_ms = Date.now() - start;
        const errorMsg = err instanceof Error ? err.message : String(err);

        const runResult: TaskRunResult = {
          task_id: task.id,
          status: 'failure',
          mode: task.mode,
          model: task.model,
          prompt_version: task.prompt_version,
          duration_ms,
          result: EMPTY_RESULT,
          error: errorMsg,
        };

        deps.logger.error(`[task-runner] Task ${task.id} failed:`, errorMsg);
        await deps.reportResult(runResult);
        return runResult;
      } finally {
        running.delete(task.id);
      }
    },
  };
}
