import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createRunbook,
  executeRunbook,
} from '../../../services/runbooks/runbook-service.js';
import type { RunbookServiceDeps } from '../../../services/runbooks/runbook-service.js';
import type { RunbookRow, RunbookExecutionRow } from '../../../repositories/runbook-repository.js';

const TENANT_ID = '00000000-0000-0000-0000-000000000001';
const RUNBOOK_ID = '33000000-0000-0000-0000-000000000001';
const EXEC_ID = '44000000-0000-0000-0000-000000000001';
const AGENT_ID = '11000000-0000-0000-0000-000000000001';

const BASE_RUNBOOK: RunbookRow = {
  id: RUNBOOK_ID,
  tenant_id: TENANT_ID,
  name: 'Disk cleanup',
  description: 'Clean temp files',
  steps: [
    {
      order: 1,
      name: 'Check disk',
      prompt: 'df -h',
      success_condition: 'exit_code == 0',
      on_failure: 'stop',
      max_retries: 3,
      timeout_seconds: 300,
      requires_approval: false,
      condition: { type: 'always' },
    },
  ],
  enabled: true,
  created_at: '2026-02-15T00:00:00Z',
  updated_at: '2026-02-15T00:00:00Z',
};

const BASE_EXECUTION: RunbookExecutionRow = {
  id: EXEC_ID,
  runbook_id: RUNBOOK_ID,
  agent_id: AGENT_ID,
  tenant_id: TENANT_ID,
  trigger: 'manual',
  trigger_id: null,
  status: 'running',
  current_step: 0,
  step_results: [],
  started_at: '2026-02-15T00:00:00Z',
  completed_at: null,
};

vi.mock('../../../repositories/runbook-repository.js', () => ({
  createRunbook: vi.fn(),
  findRunbookById: vi.fn(),
  listRunbooks: vi.fn(),
  updateRunbook: vi.fn(),
  deleteRunbook: vi.fn(),
  createRunbookExecution: vi.fn(),
  findActiveRunbookExecutionByAgent: vi.fn(),
}));

import {
  createRunbook as createRunbookRepo,
  findRunbookById,
  createRunbookExecution,
  findActiveRunbookExecutionByAgent,
} from '../../../repositories/runbook-repository.js';

function createDeps(): RunbookServiceDeps {
  const mockClient = {
    query: vi.fn().mockResolvedValue({ rows: [{ id: AGENT_ID }] }),
    release: vi.fn(),
  };
  return {
    pool: {
      connect: vi.fn().mockResolvedValue(mockClient),
    } as unknown as import('pg').Pool,
    publishToServiceBus: vi.fn(async () => {}),
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
    engine: {
      runExecution: vi.fn(async () => {}),
    },
  };
}

describe('HIST-053 runbook-service', () => {
  let deps: RunbookServiceDeps;

  beforeEach(() => {
    deps = createDeps();
    vi.clearAllMocks();
  });

  it('should apply default step values on create', async () => {
    (createRunbookRepo as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_RUNBOOK);

    await createRunbook(deps, {
      tenantId: TENANT_ID,
      name: 'Defaults',
      description: 'Defaults check',
      steps: [
        {
          order: 1,
          name: 'Step',
          prompt: 'echo ok',
          on_failure: 'stop',
        },
      ],
      enabled: true,
    });

    expect(createRunbookRepo).toHaveBeenCalledWith(
      deps.pool,
      TENANT_ID,
      expect.objectContaining({
        steps: [
          expect.objectContaining({
            max_retries: 3,
            timeout_seconds: 300,
            requires_approval: false,
            condition: { type: 'always' },
          }),
        ],
      }),
    );
  });

  it('should validate minimum steps and prompt', async () => {
    const invalid = await createRunbook(deps, {
      tenantId: TENANT_ID,
      name: 'Invalid',
      steps: [],
      enabled: true,
    });

    expect(invalid.error).toBe('VALIDATION_ERROR');

    const invalidPrompt = await createRunbook(deps, {
      tenantId: TENANT_ID,
      name: 'Invalid',
      steps: [
        {
          order: 1,
          name: 'Step',
          prompt: '',
          on_failure: 'stop',
        },
      ],
      enabled: true,
    });

    expect(invalidPrompt.error).toBe('VALIDATION_ERROR');
  });

  it('should return AGENT_BUSY when another execution is running', async () => {
    (findRunbookById as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_RUNBOOK);
    (findActiveRunbookExecutionByAgent as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_EXECUTION);

    const result = await executeRunbook(deps, {
      tenantId: TENANT_ID,
      runbookId: RUNBOOK_ID,
      agentId: AGENT_ID,
    });

    expect(result.error).toBe('AGENT_BUSY');
  });

  it('should create execution and trigger engine asynchronously', async () => {
    (findRunbookById as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_RUNBOOK);
    (findActiveRunbookExecutionByAgent as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (createRunbookExecution as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_EXECUTION);

    const result = await executeRunbook(deps, {
      tenantId: TENANT_ID,
      runbookId: RUNBOOK_ID,
      agentId: AGENT_ID,
    });

    expect(result.execution?.id).toBe(EXEC_ID);
    expect(deps.engine?.runExecution).toHaveBeenCalled();
  });
});
