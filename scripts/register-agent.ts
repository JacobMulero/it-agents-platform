import { ServiceBusClient } from '@azure/service-bus';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const connStr = process.env.AZURE_SERVICEBUS_CONNECTION_STRING!;
  const token = process.argv[2];
  const hostname = process.argv[3] || 'srv-prod-web-01.empresa.local';
  const os = process.argv[4] || 'linux';
  const osVersion = process.argv[5] || 'Ubuntu 22.04.4 LTS';

  if (!token) {
    console.error('Usage: register-agent.ts <token> [hostname] [os] [os_version]');
    process.exit(1);
  }

  const fingerprint = `sha256:${crypto.randomBytes(20).toString('hex')}`;

  const sbClient = new ServiceBusClient(connStr);
  const sender = sbClient.createSender('agent-registration');

  const registrationMessage = {
    registration_token: token,
    fingerprint,
    hostname,
    os,
    os_version: osVersion,
    agent_version: '1.0.0',
  };

  console.log(`Registrando ${hostname}...`);
  await sender.sendMessages({
    body: registrationMessage,
    correlationId: `reg-${Date.now()}`,
  });

  const receiver = sbClient.createReceiver('agent-responses', 'agent-response-handler');
  const messages = await receiver.receiveMessages(1, { maxWaitTimeInMs: 15000 });

  if (messages.length > 0) {
    const body = messages[0].body;
    console.log(`OK -> agent_id: ${body.agent_id}, name: ${body.name}`);
    await receiver.completeMessage(messages[0]);
  } else {
    console.log('ERROR: Sin respuesta (timeout 15s)');
  }

  await sender.close();
  await receiver.close();
  await sbClient.close();
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
