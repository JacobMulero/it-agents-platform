import { EventEmitter } from 'node:events';

export enum ConnectionState {
  Connected = 'connected',
  Disconnected = 'disconnected',
  Reconnecting = 'reconnecting',
}

export interface StateChangedEvent {
  from: ConnectionState;
  to: ConnectionState;
}

const VALID_TRANSITIONS: Record<ConnectionState, ConnectionState[]> = {
  [ConnectionState.Disconnected]: [ConnectionState.Reconnecting],
  [ConnectionState.Reconnecting]: [ConnectionState.Connected, ConnectionState.Disconnected],
  [ConnectionState.Connected]: [ConnectionState.Disconnected],
};

export class ConnectionStateMachine {
  private _state: ConnectionState = ConnectionState.Disconnected;
  private emitter = new EventEmitter();

  get state(): ConnectionState {
    return this._state;
  }

  transition(to: ConnectionState): void {
    if (to === this._state) {
      throw new Error(`Already in state: ${this._state}`);
    }

    const allowed = VALID_TRANSITIONS[this._state];
    if (!allowed.includes(to)) {
      throw new Error(`Invalid transition: ${this._state} -> ${to}`);
    }

    const from = this._state;
    this._state = to;
    this.emitter.emit('stateChanged', { from, to } satisfies StateChangedEvent);
  }

  on(event: 'stateChanged', handler: (e: StateChangedEvent) => void): void {
    this.emitter.on(event, handler);
  }

  off(event: 'stateChanged', handler: (e: StateChangedEvent) => void): void {
    this.emitter.off(event, handler);
  }
}
