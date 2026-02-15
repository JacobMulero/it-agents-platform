import { describe, it, expect, vi } from 'vitest';
import {
  ConnectionStateMachine,
  ConnectionState,
} from '../../../services/reconnection/connection-state-machine.js';

describe('connection-state-machine', () => {
  it('should start in disconnected state', () => {
    const sm = new ConnectionStateMachine();
    expect(sm.state).toBe(ConnectionState.Disconnected);
  });

  it('should transition disconnected -> reconnecting -> connected', () => {
    const sm = new ConnectionStateMachine();

    sm.transition(ConnectionState.Reconnecting);
    expect(sm.state).toBe(ConnectionState.Reconnecting);

    sm.transition(ConnectionState.Connected);
    expect(sm.state).toBe(ConnectionState.Connected);
  });

  it('should allow connected -> disconnected transition', () => {
    const sm = new ConnectionStateMachine();
    sm.transition(ConnectionState.Reconnecting);
    sm.transition(ConnectionState.Connected);

    sm.transition(ConnectionState.Disconnected);
    expect(sm.state).toBe(ConnectionState.Disconnected);
  });

  it('should emit stateChanged events with from/to', () => {
    const sm = new ConnectionStateMachine();
    const handler = vi.fn();
    sm.on('stateChanged', handler);

    sm.transition(ConnectionState.Reconnecting);

    expect(handler).toHaveBeenCalledWith({
      from: ConnectionState.Disconnected,
      to: ConnectionState.Reconnecting,
    });
  });

  it('should throw on same-state transition', () => {
    const sm = new ConnectionStateMachine();

    expect(() => sm.transition(ConnectionState.Disconnected)).toThrow();
  });

  it('should allow reconnecting -> disconnected (failed reconnection)', () => {
    const sm = new ConnectionStateMachine();
    sm.transition(ConnectionState.Reconnecting);

    sm.transition(ConnectionState.Disconnected);
    expect(sm.state).toBe(ConnectionState.Disconnected);
  });
});
