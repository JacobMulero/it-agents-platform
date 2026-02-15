import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { expireCommands, startCommandExpiryJob } from '../../jobs/command-expiry-job.js';
import type { CommandExpiryDeps } from '../../jobs/command-expiry-job.js';

function createDeps(queryResult: { rowCount: number }): CommandExpiryDeps {
  return {
    pool: {
      query: vi.fn().mockResolvedValue(queryResult),
    } as unknown as import('pg').Pool,
    logger: { info: vi.fn(), error: vi.fn() },
    checkIntervalMs: 60_000,
  };
}

describe('command-expiry-job', () => {
  describe('expireCommands', () => {
    it('should expire pending commands with past expires_at', async () => {
      const deps = createDeps({ rowCount: 3 });

      const count = await expireCommands(deps);

      expect(count).toBe(3);
      const sql = (deps.pool.query as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
      expect(sql).toContain("status = 'expired'");
      expect(sql).toContain("status = 'pending'");
      expect(sql).toContain('expires_at < NOW()');
      expect(deps.logger.info).toHaveBeenCalled();
    });

    it('should not log when no commands expired', async () => {
      const deps = createDeps({ rowCount: 0 });

      const count = await expireCommands(deps);

      expect(count).toBe(0);
      expect(deps.logger.info).not.toHaveBeenCalled();
    });

    it('should only expire pending commands (not running)', async () => {
      const deps = createDeps({ rowCount: 0 });

      await expireCommands(deps);

      const sql = (deps.pool.query as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
      // The WHERE clause specifically targets 'pending' status
      expect(sql).toContain("WHERE status = 'pending'");
    });
  });

  describe('startCommandExpiryJob', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should run expiry check periodically and allow stop', async () => {
      const deps = createDeps({ rowCount: 1 });
      const job = startCommandExpiryJob(deps);

      expect(deps.logger.info).toHaveBeenCalledWith(
        expect.objectContaining({ checkIntervalMs: 60_000 }),
        'Command expiry job started',
      );

      await vi.advanceTimersByTimeAsync(60_000);
      expect(deps.pool.query).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(60_000);
      expect(deps.pool.query).toHaveBeenCalledTimes(2);

      job.stop();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(deps.pool.query).toHaveBeenCalledTimes(2); // no more calls after stop
    });
  });
});
