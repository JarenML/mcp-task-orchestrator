import { validateConfig } from './config.js';
import {
  LlmClient,
  McpClient,
  SessionStore,
  ToolCallLogger,
  Orchestrator,
} from './orchestrator/index.js';
import { createApp } from './app.js';
import { initializeNotesDatabase } from './notes-database.js';
import { TaskApiClient } from './task-api-client.js';

/**
 * Backend service entry point.
 *
 * The backend is a standalone BFF service that:
 *   - Exposes health/status endpoints
 *   - Exposes a chat endpoint that delegates to the orchestrator
 *   - Provides a Notes CRUD API backed by SQLite
 *   - Proxies task operations to the external Task API
 *   - Provides a dashboard aggregation endpoint
 *   - Manages its own lifecycle and dependency wiring
 */
async function main(): Promise<void> {
  const startedAt = new Date();

  // 1. Validate configuration (exits with error if env vars are missing)
  const config = validateConfig();

  // 2. Initialize the notes database (creates file and schema if needed)
  initializeNotesDatabase(config.notesDbPath);
  console.log(`Notes database initialized at ${config.notesDbPath}`);

  // 3. Create Task API client
  const taskApiClient = new TaskApiClient({
    baseUrl: config.taskApiUrl,
    timeoutMs: config.taskApiTimeoutMs,
  });
  console.log(`Task API client configured for ${config.taskApiUrl} (timeout: ${config.taskApiTimeoutMs}ms)`);

  // 4. Create orchestrator dependencies
  const llmClient = new LlmClient({
    apiKey: config.llmApiKey,
    model: config.llmModel,
    baseUrl: config.llmBaseUrl,
  });

  const mcpClient = new McpClient(config.mcpServerUrl);

  // 5. Attempt to connect MCP client (log warning if it fails, continue without tools)
  try {
    await mcpClient.connect();
    console.log(`Connected to MCP Server at ${config.mcpServerUrl}`);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`Warning: Could not connect to MCP Server: ${msg}`);
    console.warn('Continuing without tool capabilities. The assistant will operate in text-only mode.');
  }

  // 6. Wire up the orchestrator (one component of the backend)
  const sessionStore = new SessionStore();
  const toolCallLogger = new ToolCallLogger();
  const orchestrator = new Orchestrator(sessionStore, llmClient, mcpClient, toolCallLogger);

  // 7. Create the backend application
  const app = createApp({
    orchestrator,
    mcpClient,
    startedAt,
    taskApiClient,
  });

  // 8. Start listening
  app.listen(config.backendPort, () => {
    console.log(`Backend server listening on port ${config.backendPort}`);
    console.log(`  Health:     GET  http://localhost:${config.backendPort}/api/health`);
    console.log(`  Status:     GET  http://localhost:${config.backendPort}/api/status`);
    console.log(`  Chat:       POST http://localhost:${config.backendPort}/api/chat`);
    console.log(`  Notes:      CRUD http://localhost:${config.backendPort}/api/notes`);
    console.log(`  Tasks:      CRUD http://localhost:${config.backendPort}/api/tasks`);
    console.log(`  Dashboard:  GET  http://localhost:${config.backendPort}/api/dashboard`);
  });
}

main().catch((error) => {
  console.error('Failed to start backend service:', error);
  process.exit(1);
});
