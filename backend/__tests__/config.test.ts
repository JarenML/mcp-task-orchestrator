import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock dotenv so loadEnv() doesn't re-populate env vars from .env files
vi.mock('dotenv', () => ({
  default: { config: vi.fn() },
  config: vi.fn(),
}));

describe('config - validateConfig', () => {
  const originalEnv = process.env;
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it('should return valid config when all env vars are set', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');
    const config = validateConfig();

    expect(config.llmApiKey).toBe('test-api-key');
    expect(config.llmModel).toBe('grok-3');
    expect(config.llmBaseUrl).toBe('https://api.x.ai/v1');
    expect(config.mcpServerUrl).toBe('http://localhost:3003/mcp');
    expect(config.backendPort).toBe(3001);
    expect(config.notesDbPath).toBe('./data/notes.db');
    expect(config.taskApiUrl).toBe('http://localhost:3002');
    expect(config.taskApiTimeoutMs).toBe(5000);
  });

  it('should exit with error when LLM_API_KEY is missing', async () => {
    delete process.env.LLM_API_KEY;
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: LLM_API_KEY'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when LLM_MODEL is missing', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    delete process.env.LLM_MODEL;
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: LLM_MODEL'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when LLM_BASE_URL is missing', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    delete process.env.LLM_BASE_URL;
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: LLM_BASE_URL'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when MCP_SERVER_URL is missing', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    delete process.env.MCP_SERVER_URL;
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: MCP_SERVER_URL'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when BACKEND_PORT is missing', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    delete process.env.BACKEND_PORT;
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: BACKEND_PORT'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when BACKEND_PORT is not a valid number', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = 'abc';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Environment variable BACKEND_PORT must be a valid positive integer, got: "abc"'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when BACKEND_PORT is negative', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '-5';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Environment variable BACKEND_PORT must be a valid positive integer, got: "-5"'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when BACKEND_PORT is a decimal', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3.5';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Environment variable BACKEND_PORT must be a valid positive integer, got: "3.5"'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when LLM_API_KEY is empty string', async () => {
    process.env.LLM_API_KEY = '';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: LLM_API_KEY'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when LLM_API_KEY is whitespace only', async () => {
    process.env.LLM_API_KEY = '   ';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: LLM_API_KEY'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when NOTES_DB_PATH is missing', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    delete process.env.NOTES_DB_PATH;

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: NOTES_DB_PATH'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should default TASK_API_URL to http://localhost:3002 when not set', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';
    delete process.env.TASK_API_URL;

    const { validateConfig } = await import('../src/config.js');
    const config = validateConfig();

    expect(config.taskApiUrl).toBe('http://localhost:3002');
  });

  it('should use TASK_API_URL when set', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';
    process.env.TASK_API_URL = 'http://tasks.example.com:4000';

    const { validateConfig } = await import('../src/config.js');
    const config = validateConfig();

    expect(config.taskApiUrl).toBe('http://tasks.example.com:4000');
  });

  it('should default TASK_API_TIMEOUT_MS to 5000 when not set', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';
    delete process.env.TASK_API_TIMEOUT_MS;

    const { validateConfig } = await import('../src/config.js');
    const config = validateConfig();

    expect(config.taskApiTimeoutMs).toBe(5000);
  });

  it('should use TASK_API_TIMEOUT_MS when set', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';
    process.env.TASK_API_TIMEOUT_MS = '10000';

    const { validateConfig } = await import('../src/config.js');
    const config = validateConfig();

    expect(config.taskApiTimeoutMs).toBe(10000);
  });

  it('should exit with error when TASK_API_TIMEOUT_MS is not a valid number', async () => {
    process.env.LLM_API_KEY = 'test-api-key';
    process.env.LLM_MODEL = 'grok-3';
    process.env.LLM_BASE_URL = 'https://api.x.ai/v1';
    process.env.MCP_SERVER_URL = 'http://localhost:3003/mcp';
    process.env.BACKEND_PORT = '3001';
    process.env.NOTES_DB_PATH = './data/notes.db';
    process.env.TASK_API_TIMEOUT_MS = 'abc';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Environment variable TASK_API_TIMEOUT_MS must be a valid positive integer, got: "abc"'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
