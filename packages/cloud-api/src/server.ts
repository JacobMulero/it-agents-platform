import express from 'express';
import { requestId } from './middleware/request-id.js';
import { errorHandler } from './middleware/error-handler.js';
import { healthRouter } from './routes/health.js';

export function createApp(): express.Application {
  const app = express();

  app.use(express.json());
  app.use(requestId);

  // Public routes (no auth)
  app.use(healthRouter);

  // Error handler
  app.use(errorHandler);

  return app;
}
