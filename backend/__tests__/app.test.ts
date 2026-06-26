import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createApp } from '../src/app.js';
import { Orchestrator, McpClient } from '../src/orchestrator/index.js';
import { TaskApiClient } from '../src/task-api-client.js';
import { initializeNotesDatabase, closeNotesDatabase } from '../src/notes-database.js';
import http from 'node:http';

function createMockMcpClient() {
  return {
    isConnected: vi.fn().mockReturnValue(true),
    getTools: vi.fn().mockReturnValue([]),
    callTool: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  } as unknown as McpClient;
}

function createMockTaskApiClient() {
  return new TaskApiClient({
    baseUrl: 'http://localhost:3099',
    timeoutMs: 5000,
  });
}

function createMockOrchestrator(overrides: Partial<Orchestrator> = {}) {
  return {
    chat: vi.fn().mockResolvedValue({ response: 'Hello!', sessionId: 'session-123' }),
    chatStream: vi.fn().mockImplementation(
      async (_message: string, _sessionId: string | undefined, onToken: (token: string) => void) => {
        onToken('Hello!');
        return { sessionId: 'session-123' };
      }
    ),
    ...overrides,
  } as unknown as Orchestrator;
}

/**
 * Helper to make requests to the test server and collect SSE events.
 */
async function postChat(
  server: http.Server,
  body: unknown
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  const address = server.address() as { port: number };
  const res = await fetch(`http://localhost:${address.port}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers.entries()),
    body: text,
  };
}

describe('Express App - POST /api/chat', () => {
  let server: http.Server;
  let mockOrchestrator: Orchestrator;

  beforeEach(() => {
    // Initialize in-memory notes database for tests
    initializeNotesDatabase(':memory:');

    mockOrchestrator = createMockOrchestrator();
    const app = createApp({
      orchestrator: mockOrchestrator,
      mcpClient: createMockMcpClient(),
      startedAt: new Date(),
      taskApiClient: createMockTaskApiClient(),
    });
    server = app.listen(0); // random port
  });

  afterEach(() => {
    server.close();
    closeNotesDatabase();
  });

  it('rejects missing message with 400', async () => {
    const result = await postChat(server, {});
    expect(result.status).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'message must be a non-empty string' });
  });

  it('rejects empty string message with 400', async () => {
    const result = await postChat(server, { message: '' });
    expect(result.status).toBe(400);
  });

  it('rejects whitespace-only message with 400', async () => {
    const result = await postChat(server, { message: '   ' });
    expect(result.status).toBe(400);
  });

  it('rejects non-string message with 400', async () => {
    const result = await postChat(server, { message: 123 });
    expect(result.status).toBe(400);
  });

  it('returns SSE headers for valid request', async () => {
    const result = await postChat(server, { message: 'Hello' });
    expect(result.status).toBe(200);
    expect(result.headers['content-type']).toBe('text/event-stream');
    expect(result.headers['cache-control']).toBe('no-cache');
    expect(result.headers['connection']).toBe('keep-alive');
  });

  it('streams token and done events for a successful chat', async () => {
    const result = await postChat(server, { message: 'Hello' });
    expect(result.body).toContain('event: token\ndata: Hello!\n\n');
    expect(result.body).toContain('event: done\ndata: {"sessionId":"session-123"}\n\n');
  });

  it('passes message and sessionId to orchestrator', async () => {
    await postChat(server, { message: 'Hi there', sessionId: 'existing-session' });
    expect((mockOrchestrator.chatStream as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith('Hi there', 'existing-session', expect.any(Function));
  });

  it('passes message without sessionId when not provided', async () => {
    await postChat(server, { message: 'New chat' });
    expect((mockOrchestrator.chatStream as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith('New chat', undefined, expect.any(Function));
  });

  it('streams error event when orchestrator throws', async () => {
    const errorOrchestrator = createMockOrchestrator({
      chatStream: vi.fn().mockRejectedValue(new Error('Request timed out after 30 seconds')),
    } as unknown as Partial<Orchestrator>);
    server.close();
    const app = createApp({
      orchestrator: errorOrchestrator,
      mcpClient: createMockMcpClient(),
      startedAt: new Date(),
      taskApiClient: createMockTaskApiClient(),
    });
    server = app.listen(0);

    const result = await postChat(server, { message: 'Hello' });
    expect(result.body).toContain('event: error\ndata: {"error":"Request timed out after 30 seconds"}\n\n');
    expect(result.body).not.toContain('event: token');
    expect(result.body).not.toContain('event: done');
  });

  it('handles CORS preflight requests', async () => {
    const address = server.address() as { port: number };
    const res = await fetch(`http://localhost:${address.port}/api/chat`, {
      method: 'OPTIONS',
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });
});
