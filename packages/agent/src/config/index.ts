import { z } from 'zod';
import { validateEnv } from '@it-agents/shared';

const agentConfigSchema = z.object({
  AZURE_SERVICEBUS_CONNECTION_STRING: z.string().min(1),
  AGENT_NAME: z.string().min(1).default('unnamed-agent'),
  REGISTRATION_TOKEN: z.string().min(1).optional(),
});

export type AgentConfig = z.infer<typeof agentConfigSchema>;

export function loadAgentConfig(): AgentConfig {
  return validateEnv(agentConfigSchema);
}
