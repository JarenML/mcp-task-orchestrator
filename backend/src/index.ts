import { validateConfig } from './config.js';
import { LlmClient } from './llm-client.js';
import { McpClient } from './mcp-client.js';
import { SessionStore } from './session.js';
import { ToolCallLogger } from './logger.js';
import { Orchestrator } from './orchestrator.js';
import { createApp } from './app.js';

/**
 * Backend service entry point.
 * Validates configuration, initializes all dependencies, and starts the Express server.
 */
async function main(): Promise<void> {
  // 1. Validate configuration (exits with error if env vars are missing)
  const config = validateConfig();
  
  // 2. Create LLM client
  const llmClient = new LlmClient({
    apiKey: config.llmApiKey,
    model: config.llmModel,
    baseUrl: config.llmBaseUrl,
  });

  // 3. Create MCP client
  const mcpClient = new McpClient(config.mcpServerUrl);

  // 4. Attempt to connect MCP client (log warning if it fails, continue without tools)
  try {
    await mcpClient.connect();
    console.log(`Connected to MCP Server at ${config.mcpServerUrl}`);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`Warning: Could not connect to MCP Server: ${msg}`);
    console.warn('Continuing without tool capabilities. The assistant will operate in text-only mode.');
  }

  // 5. Create session store, tool call logger, and orchestrator
  const sessionStore = new SessionStore();
  const toolCallLogger = new ToolCallLogger();
  const orchestrator = new Orchestrator(sessionStore, llmClient, mcpClient, toolCallLogger);

  // 6. Create and start Express server
  const app = createApp(orchestrator);

  app.listen(config.backendPort, () => {
    console.log(`Backend server listening on port ${config.backendPort}`);
    console.log(`Chat endpoint: POST http://localhost:${config.backendPort}/api/chat`);
  });
}

main().catch((error) => {
  console.error('Failed to start backend service:', error);
  process.exit(1);
});
