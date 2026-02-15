import express from 'express';
import type pg from 'pg';
import { requestId } from './middleware/request-id.js';
import { errorHandler } from './middleware/error-handler.js';
import { healthRouter } from './routes/health.js';
import { createAgentsRouter } from './routes/agents.js';
import { createRegistrationTokensRouter } from './routes/registration-tokens.js';
import { createCommandsRouter } from './routes/commands.js';
import { createTasksRouter } from './routes/task-routes.js';
import { createTemplatesRouter } from './routes/template-routes.js';
import type { CommandQueueDeps } from './services/command-queue-service.js';
import type { ScheduledTaskServiceDeps } from './services/scheduled-task-service.js';
import type { ExecuteTemplateServiceDeps } from './services/prompt-template-service.js';

export interface AppDeps {
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: Function; error: Function };
}

export function createApp(pool?: pg.Pool, deps?: AppDeps): express.Application {
  const app = express();

  app.use(express.json());
  app.use(requestId);

  // Public routes (no auth)
  app.use(healthRouter);

  // If pool is provided, mount tenant-aware routes
  if (pool && deps) {
    // Dev tenant middleware: inject tenantId from header or use default
    app.use((req, _res, next) => {
      const tenantHeader = req.headers['x-tenant-id'] as string | undefined;
      if (tenantHeader) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (req as any).tenantId = tenantHeader;
      }
      next();
    });

    const queueDeps: CommandQueueDeps = {
      pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: deps.logger,
    };

    const taskServiceDeps: ScheduledTaskServiceDeps = {
      pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: deps.logger as ScheduledTaskServiceDeps['logger'],
    };

    app.use(createAgentsRouter(pool));
    app.use(createRegistrationTokensRouter(pool));
    app.use(createCommandsRouter(pool, queueDeps));
    app.use(createTasksRouter(taskServiceDeps));

    const templateServiceDeps: ExecuteTemplateServiceDeps = {
      pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: deps.logger as ExecuteTemplateServiceDeps['logger'],
    };
    app.use(createTemplatesRouter(templateServiceDeps));
  }

  // Error handler
  app.use(errorHandler);

  return app;
}
