import type { HeartbeatPayload } from '@it-agents/shared';
import { getSystemMetrics } from './system-metrics.js';

export interface HeartbeatServiceDeps {
  agentId: string;
  tenantId: string;
  intervalMs: number;
  send: (payload: HeartbeatPayload) => Promise<void>;
  logger: { info: Function; warn: Function; debug: Function };
}

export interface HeartbeatService {
  start(): void;
  stop(): void;
  pause(): void;
  resume(): void;
}

export function createHeartbeatService(deps: HeartbeatServiceDeps): HeartbeatService {
  const { agentId, intervalMs, send, logger } = deps;
  let timer: ReturnType<typeof setInterval> | null = null;
  let paused = false;

  async function tick(): Promise<void> {
    if (paused) return;

    try {
      const metrics = await getSystemMetrics();
      const payload: HeartbeatPayload = {
        agent_id: agentId,
        timestamp: new Date().toISOString(),
        metrics,
      };

      await send(payload);
      logger.debug({ agentId }, 'Heartbeat sent');
    } catch (error) {
      logger.warn({ error: (error as Error).message }, 'Heartbeat send failed');
    }
  }

  return {
    start() {
      if (timer) return;
      logger.info({ intervalMs }, 'Heartbeat service started');
      timer = setInterval(tick, intervalMs);
    },

    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      paused = false;
      logger.info('Heartbeat service stopped');
    },

    pause() {
      paused = true;
      logger.info('Heartbeat service paused');
    },

    resume() {
      paused = false;
      logger.info('Heartbeat service resumed');
    },
  };
}
