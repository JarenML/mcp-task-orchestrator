import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Configuration interface for the Backend service.
 */
export interface Config {
  llmApiKey: string;
  llmModel: string;
  llmBaseUrl: string;
  mcpServerUrl: string;
  backendPort: number;
  notesDbPath: string;
  taskApiUrl: string;
  taskApiTimeoutMs: number;
}

/**
 * Load environment variables from .env files.
 * Tries the root .env first (one level up from backend/), then falls back to backend/.env.
 */
function loadEnv(): void {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  // Root .env is two levels up from src/ (backend/src/ -> backend/ -> root/)
  const rootEnvPath = path.resolve(__dirname, '../../.env');
  const localEnvPath = path.resolve(__dirname, '../.env');

  // Load root .env first (higher priority for monorepo setup)
  dotenv.config({ path: rootEnvPath });
  // Also load local .env (won't override already-set vars)
  dotenv.config({ path: localEnvPath });
}

/**
 * Validates that a required environment variable is defined and non-empty.
 * Logs a descriptive error and exits with non-zero code if missing.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    console.error(`Error: Missing required environment variable: ${name}`);
    process.exit(1);
  }
  return value.trim();
}

/**
 * Validates and returns the application configuration.
 * Loads .env files, checks all required environment variables, and exits
 * with a descriptive error if any are missing or invalid.
 */
export function validateConfig(): Config {
  loadEnv();

  const llmApiKey = requireEnv('LLM_API_KEY');
  const llmModel = requireEnv('LLM_MODEL');
  const llmBaseUrl = requireEnv('LLM_BASE_URL');
  const mcpServerUrl = requireEnv('MCP_SERVER_URL');
  const backendPortStr = requireEnv('BACKEND_PORT');

  const backendPort = Number(backendPortStr);
  if (isNaN(backendPort) || !Number.isInteger(backendPort) || backendPort <= 0) {
    console.error(`Error: Environment variable BACKEND_PORT must be a valid positive integer, got: "${backendPortStr}"`);
    process.exit(1);
  }

  const notesDbPath = requireEnv('NOTES_DB_PATH');
  const taskApiUrl = process.env.TASK_API_URL?.trim() || 'http://localhost:3002';
  const taskApiTimeoutMsStr = process.env.TASK_API_TIMEOUT_MS?.trim() || '5000';

  const taskApiTimeoutMs = Number(taskApiTimeoutMsStr);
  if (isNaN(taskApiTimeoutMs) || !Number.isInteger(taskApiTimeoutMs) || taskApiTimeoutMs <= 0) {
    console.error(`Error: Environment variable TASK_API_TIMEOUT_MS must be a valid positive integer, got: "${taskApiTimeoutMsStr}"`);
    process.exit(1);
  }

  return {
    llmApiKey,
    llmModel,
    llmBaseUrl,
    mcpServerUrl,
    backendPort,
    notesDbPath,
    taskApiUrl,
    taskApiTimeoutMs,
  };
}
