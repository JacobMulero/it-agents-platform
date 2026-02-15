import type { ServiceBusReceiver, ProcessErrorArgs } from '@azure/service-bus';

export type MessageHandler<T> = (payload: T) => void | Promise<void>;
export type ErrorHandler = (args: ProcessErrorArgs) => void;

const defaultErrorHandler: ErrorHandler = (args) => {
  console.error('[service-bus] receiver error:', args.error);
};

export function createTypedReceiver<T>(
  sbReceiver: ServiceBusReceiver,
  handler: MessageHandler<T>,
  onError: ErrorHandler = defaultErrorHandler,
): void {
  sbReceiver.subscribe({
    processMessage: async (message) => {
      await handler(message.body as T);
    },
    processError: async (args) => {
      onError(args);
    },
  });
}
