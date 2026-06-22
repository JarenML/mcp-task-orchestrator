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
    // Reset modules so each test gets a fresh import
    vi.resetModules();
    // Clone env to avoid mutation across tests
    process.env = { ...originalEnv };
    // Mock process.exit to prevent actual exit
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
    process.env.DATABASE_PATH = './data/tasks.db';
    process.env.API_PORT = '3002';

    const { validateConfig } = await import('../src/config.js');
    const config = validateConfig();

    expect(config.databasePath).toBe('./data/tasks.db');
    expect(config.apiPort).toBe(3002);
  });

  it('should exit with error when DATABASE_PATH is missing', async () => {
    delete process.env.DATABASE_PATH;
    process.env.API_PORT = '3002';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: DATABASE_PATH'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when API_PORT is missing', async () => {
    process.env.DATABASE_PATH = './data/tasks.db';
    delete process.env.API_PORT;

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: API_PORT'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when API_PORT is not a valid number', async () => {
    process.env.DATABASE_PATH = './data/tasks.db';
    process.env.API_PORT = 'abc';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Environment variable API_PORT must be a valid positive integer, got: "abc"'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when DATABASE_PATH is empty string', async () => {
    process.env.DATABASE_PATH = '';
    process.env.API_PORT = '3002';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: DATABASE_PATH'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when DATABASE_PATH is whitespace only', async () => {
    process.env.DATABASE_PATH = '   ';
    process.env.API_PORT = '3002';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Missing required environment variable: DATABASE_PATH'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when API_PORT is negative', async () => {
    process.env.DATABASE_PATH = './data/tasks.db';
    process.env.API_PORT = '-1';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Environment variable API_PORT must be a valid positive integer, got: "-1"'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should exit with error when API_PORT is a decimal', async () => {
    process.env.DATABASE_PATH = './data/tasks.db';
    process.env.API_PORT = '3.5';

    const { validateConfig } = await import('../src/config.js');

    expect(() => validateConfig()).toThrow('process.exit called');
    expect(errorSpy).toHaveBeenCalledWith(
      'Error: Environment variable API_PORT must be a valid positive integer, got: "3.5"'
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
