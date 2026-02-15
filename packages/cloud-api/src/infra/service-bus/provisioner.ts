import type { ServiceBusAdministrationClient } from '@azure/service-bus';
import { TOPOLOGY } from './topology.js';

export async function provisionTopology(
  adminClient: ServiceBusAdministrationClient,
): Promise<void> {
  for (const topicDef of TOPOLOGY) {
    try {
      const topicExists = await adminClient.topicExists(topicDef.topicName);
      if (!topicExists) {
        await adminClient.createTopic(topicDef.topicName, {
          defaultMessageTimeToLive: `PT${topicDef.defaultMessageTtlMs / 1000}S`,
        });
        console.log(`[provisioner] Created topic: ${topicDef.topicName}`);
      }

      for (const subDef of topicDef.subscriptions) {
        const subExists = await adminClient.subscriptionExists(
          topicDef.topicName,
          subDef.subscriptionName,
        );
        if (!subExists) {
          await adminClient.createSubscription(
            topicDef.topicName,
            subDef.subscriptionName,
            {
              maxDeliveryCount: subDef.maxDeliveryCount,
              deadLetteringOnMessageExpiration: true,
            },
          );
          console.log(
            `[provisioner] Created subscription: ${topicDef.topicName}/${subDef.subscriptionName}`,
          );
        }
      }
    } catch (error) {
      console.error(
        `[provisioner] Error provisioning ${topicDef.topicName}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
}
