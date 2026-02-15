import type { ServiceBusSender } from '@azure/service-bus';

export interface TypedSender<T> {
  send(payload: T): Promise<void>;
}

export function createTypedSender<T>(
  sbSender: ServiceBusSender,
): TypedSender<T> {
  return {
    async send(payload: T): Promise<void> {
      await sbSender.sendMessages({ body: payload });
    },
  };
}
