import { ConnectionStateMachine, ConnectionState } from './connection-state-machine.js';

export interface ReconnectionDeps {
  connect: () => Promise<void>;
  heartbeat: { pause: () => void; resume: () => void };
  sendStatusReport: () => Promise<void>;
  requestPendingCommands: () => Promise<void>;
  logger: { info: Function; warn: Function; error: Function };
  maxRetries: number;
  baseDelayMs: number;
  capDelayMs: number;
  jitterMaxMs: number;
}

export interface ReconnectionService {
  handleDisconnect(): Promise<void>;
  stateMachine: ConnectionStateMachine;
}

function calculateDelay(
  attempt: number,
  baseMs: number,
  capMs: number,
  jitterMaxMs: number,
): number {
  const exponential = Math.min(capMs, baseMs * Math.pow(2, attempt));
  const jitter = Math.random() * jitterMaxMs;
  return exponential + jitter;
}

export function createReconnectionService(deps: ReconnectionDeps): ReconnectionService {
  const stateMachine = new ConnectionStateMachine();

  async function handleDisconnect(): Promise<void> {
    deps.heartbeat.pause();
    stateMachine.transition(ConnectionState.Reconnecting);

    const { connect, logger, maxRetries, baseDelayMs, capDelayMs, jitterMaxMs } = deps;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const delay = calculateDelay(attempt, baseDelayMs, capDelayMs, jitterMaxMs);
      logger.info({ attempt: attempt + 1, maxRetries, delayMs: Math.round(delay) }, 'Reconnection attempt');

      await new Promise((resolve) => setTimeout(resolve, delay));

      try {
        await connect();

        // Successful reconnection
        stateMachine.transition(ConnectionState.Connected);
        logger.info('Reconnected successfully');

        await deps.sendStatusReport();
        await deps.requestPendingCommands();
        deps.heartbeat.resume();

        return;
      } catch (error) {
        logger.warn({ attempt: attempt + 1, error: (error as Error).message }, 'Reconnection attempt failed');
      }
    }

    // All retries exhausted
    stateMachine.transition(ConnectionState.Disconnected);
    deps.logger.error({ maxRetries }, 'All reconnection attempts failed');
  }

  return { handleDisconnect, stateMachine };
}
