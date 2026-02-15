import { z } from 'zod';
import { validateEnv } from '@it-agents/shared';

const cloudApiConfigSchema = z.object({
  DATABASE_URL: z.string().min(1),
  AZURE_SERVICEBUS_CONNECTION_STRING: z.string().min(1),
  AZURE_TENANT_ID: z.string().min(1).optional(),
  AZURE_CLIENT_ID: z.string().min(1).optional(),
  PORT: z.coerce.number().int().positive().default(3001),
});

export type CloudApiConfig = z.infer<typeof cloudApiConfigSchema>;

export function loadCloudApiConfig(): CloudApiConfig {
  return validateEnv(cloudApiConfigSchema);
}
