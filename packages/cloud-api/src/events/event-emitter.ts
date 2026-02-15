import { EventEmitter } from 'node:events';
import type { AppEvents } from './event-types.js';

type EventName = keyof AppEvents;

class TypedEventEmitter {
  private emitter = new EventEmitter();

  emit<K extends EventName>(event: K, payload: AppEvents[K]): void {
    this.emitter.emit(event, payload);
  }

  on<K extends EventName>(event: K, handler: (payload: AppEvents[K]) => void): void {
    this.emitter.on(event, handler);
  }

  off<K extends EventName>(event: K, handler: (payload: AppEvents[K]) => void): void {
    this.emitter.off(event, handler);
  }

  removeAllListeners(): void {
    this.emitter.removeAllListeners();
  }
}

export const appEvents = new TypedEventEmitter();
