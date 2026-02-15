import {
  ServiceBusClient,
  type ServiceBusSender,
  type ServiceBusReceiver,
} from '@azure/service-bus';

export interface ServiceBusManager {
  createSender(topicName: string): ServiceBusSender;
  createReceiver(
    topicName: string,
    subscriptionName: string,
  ): ServiceBusReceiver;
  shutdown(): Promise<void>;
}

export function createServiceBusManager(
  connectionString: string,
): ServiceBusManager {
  const client = new ServiceBusClient(connectionString);
  const senders: ServiceBusSender[] = [];
  const receivers: ServiceBusReceiver[] = [];

  return {
    createSender(topicName: string): ServiceBusSender {
      const sender = client.createSender(topicName);
      senders.push(sender);
      return sender;
    },

    createReceiver(
      topicName: string,
      subscriptionName: string,
    ): ServiceBusReceiver {
      const receiver = client.createReceiver(topicName, subscriptionName);
      receivers.push(receiver);
      return receiver;
    },

    async shutdown(): Promise<void> {
      for (const sender of senders) {
        await sender.close();
      }
      for (const receiver of receivers) {
        await receiver.close();
      }
      await client.close();
    },
  };
}
