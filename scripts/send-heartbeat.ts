import { ServiceBusClient } from '@azure/service-bus';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const connStr = process.env.AZURE_SERVICEBUS_CONNECTION_STRING!;
  const agentId = process.argv[2];
  const tenantId = process.argv[3] || '7bc317d8-8b33-4c44-aa12-5e1e382f3590';

  if (!agentId) {
    console.error('Usage: send-heartbeat.ts <agent_id> [tenant_id]');
    process.exit(1);
  }

  const sbClient = new ServiceBusClient(connStr);
  const sender = sbClient.createSender('agent-heartbeat');

  const heartbeat = {
    agent_id: agentId,
    tenant_id: tenantId,
    timestamp: new Date().toISOString(),
    metrics: {
      cpu_percent: +(Math.random() * 60 + 10).toFixed(1),
      memory_used_mb: Math.floor(Math.random() * 8000 + 2000),
      memory_total_mb: 16384,
      uptime_seconds: Math.floor(Math.random() * 864000 + 3600),
    },
  };

  await sender.sendMessages({ body: heartbeat });
  console.log(`Heartbeat sent for ${agentId} (cpu: ${heartbeat.metrics.cpu_percent}%, mem: ${heartbeat.metrics.memory_used_mb}MB)`);

  await sender.close();
  await sbClient.close();
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
