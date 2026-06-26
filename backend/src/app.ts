import express from 'express';
import { Orchestrator, McpClient } from './orchestrator/index.js';
import { createChatRouter } from './routes/chat.js';
import { createHealthRouter } from './routes/health.js';
import { createNotesRouter } from './routes/notes.js';
import { createTasksProxyRouter } from './routes/tasks-proxy.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { requestLogger } from './middleware/request-logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { TaskApiClient } from './task-api-client.js';

/**
 * Dependencies required by the backend application.
 * The orchestrator is one of several components the app uses.
 */
export interface AppDependencies {
  orchestrator: Orchestrator;
  mcpClient: McpClient;
  startedAt: Date;
  taskApiClient: TaskApiClient;
}

/**
 * Creates and configures the Express application.
 *
 * The backend is a BFF service with:
 *   - Health/status endpoints for observability
 *   - CORS handling
 *   - Request logging with duration tracking
 *   - Notes CRUD API (SQLite-backed)
 *   - Tasks proxy to the external Task API
 *   - Dashboard aggregation endpoint
 *   - Chat endpoint (which delegates to the orchestrator)
 *   - Global error handler for consistent error format
 *
 * Middleware stack order:
 *   1. Request logger (start timer)
 *   2. JSON body parser
 *   3. CORS headers + preflight
 *   4. Routes (health, chat, notes, tasks-proxy, dashboard)
 *   5. Global error handler (catches malformed JSON, Zod errors, other errors)
 */
export function createApp(deps: AppDependencies): express.Application {
  const app = express();

  // --- Middleware ---

  // 1. Request logger (start timer before anything else)
  app.use(requestLogger);

  // 2. JSON body parsing
  app.use(express.json());

  // 3. CORS headers (allow all origins for development)
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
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

  // Notes CRUD API (SQLite-backed)
  const notesRouter = createNotesRouter();
  app.use('/api/notes', notesRouter);

  // Tasks proxy (forwards to external Task API)
  const tasksProxyRouter = createTasksProxyRouter(deps.taskApiClient);
  app.use('/api/tasks', tasksProxyRouter);

  // Dashboard aggregation (notes + tasks summary)
  const dashboardRouter = createDashboardRouter(deps.taskApiClient);
  app.use('/api/dashboard', dashboardRouter);

  // --- Global Error Handler ---
  // Must be registered last to catch all unhandled errors
  app.use(errorHandler);

  return app;
}
