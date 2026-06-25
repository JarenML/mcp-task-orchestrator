import express from 'express';
import { Orchestrator, McpClient } from './orchestrator/index.js';
import { createChatRouter } from './routes/chat.js';
import { createHealthRouter } from './routes/health.js';

/**
 * Dependencies required by the backend application.
 * The orchestrator is one of several components the app uses.
 */
export interface AppDependencies {
  orchestrator: Orchestrator;
  mcpClient: McpClient;
  startedAt: Date;
}

/**
 * Creates and configures the Express application.
 *
 * The backend is a service with its own concerns:
 *   - Health/status endpoints for observability
 *   - CORS handling
 *   - Request logging
 *   - Chat endpoint (which delegates to the orchestrator)
 *
 * The orchestrator is just one module the app uses — not its identity.
 */
export function createApp(deps: AppDependencies): express.Application {
  const app = express();

  // --- Middleware ---

  // JSON body parsing
  app.use(express.json());

  // CORS headers (allow all origins for development)
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  // Handle CORS preflight
  app.options('*', (_req, res) => {
    res.sendStatus(204);
  });

  // --- Routes ---

  // Health & status (service-level concern)
  const healthRouter = createHealthRouter({
    mcpClient: deps.mcpClient,
    startedAt: deps.startedAt,
  });
  app.use('/api', healthRouter);

  // Chat (delegates to orchestrator)
  const chatRouter = createChatRouter({
    orchestrator: deps.orchestrator,
  });
  app.use('/api', chatRouter);

  return app;
}
