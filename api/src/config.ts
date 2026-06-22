import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Configuration interface for the Custom API service.
 */
export interface Config {
  databasePath: string;
  apiPort: number;
}

/**
 * Load environment variables from .env files.
 * Tries the root .env first (one level up from api/), then falls back to api/.env.
 */
function loadEnv(): void {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  // Root .env is two levels up from src/ (api/src/ -> api/ -> root/)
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

  const databasePath = requireEnv('DATABASE_PATH');
  const apiPortStr = requireEnv('API_PORT');

  const apiPort = Number(apiPortStr);
  if (isNaN(apiPort) || !Number.isInteger(apiPort) || apiPort <= 0) {
    console.error(`Error: Environment variable API_PORT must be a valid positive integer, got: "${apiPortStr}"`);
    process.exit(1);
  }

  return {
    databasePath,
    apiPort,
  };
}
