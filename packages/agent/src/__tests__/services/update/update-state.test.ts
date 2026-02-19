import { describe, it, expect, vi } from 'vitest';
import { UpdateState } from '../../../services/update/update-state.js';
import type { UpdateStateDeps } from '../../../services/update/update-state.js';

function createDeps(overrides: Partial<UpdateStateDeps> = {}): UpdateStateDeps {
  return {
    writeJson: vi.fn().mockResolvedValue(undefined),
    readJson: vi.fn().mockResolvedValue(null),
    deleteFile: vi.fn().mockResolvedValue(undefined),
    statePath: '/home/user/.it-agents/update-state.json',
    ...overrides,
  };
}

describe('update-state', () => {
  it('should save state to disk', async () => {
    const deps = createDeps();
    const state = new UpdateState(deps);

    await state.save({
      status: 'applying',
      previous_version: '1.2.3',
      target_version: '1.3.0',
      started_at: '2026-02-19T10:00:00Z',
      backup_path: '/home/user/.it-agents/backup/1.2.3/',
    });

    expect(deps.writeJson).toHaveBeenCalledWith(
      '/home/user/.it-agents/update-state.json',
      expect.objectContaining({ status: 'applying', previous_version: '1.2.3' }),
    );
  });

  it('should load saved state from disk', async () => {
    const deps = createDeps({
      readJson: vi.fn().mockResolvedValue({
        status: 'applying',
        previous_version: '1.2.3',
        target_version: '1.3.0',
        started_at: '2026-02-19T10:00:00Z',
        backup_path: '/home/user/.it-agents/backup/1.2.3/',
      }),
    });
    const state = new UpdateState(deps);

    const loaded = await state.load();

    expect(loaded).not.toBeNull();
    expect(loaded?.status).toBe('applying');
    expect(loaded?.previous_version).toBe('1.2.3');
  });

  it('should return null when no state file exists', async () => {
    const deps = createDeps();
    const state = new UpdateState(deps);

    const loaded = await state.load();

    expect(loaded).toBeNull();
  });

  it('should clear state file', async () => {
    const deps = createDeps();
    const state = new UpdateState(deps);

    await state.clear();

    expect(deps.deleteFile).toHaveBeenCalledWith('/home/user/.it-agents/update-state.json');
  });
});
