import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Create mock functions at module level
const mockConnect = vi.fn();
const mockListTools = vi.fn();
const mockCallTool = vi.fn();
const mockTransportClose = vi.fn();

// Mock the MCP SDK modules
vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: vi.fn().mockImplementation(() => ({
    connect: mockConnect,
    listTools: mockListTools,
    callTool: mockCallTool,
  })),
}));

vi.mock('@modelcontextprotocol/sdk/client/streamableHttp.js', () => ({
  StreamableHTTPClientTransport: vi.fn().mockImplementation(() => ({
    close: mockTransportClose,
  })),
}));

// Import after mocks are set up
import { McpClient } from '../src/orchestrator/mcp-client.js';

describe('McpClient', () => {
  let mcpClient: McpClient;
  const testUrl = 'http://localhost:3003/mcp';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mcpClient = new McpClient(testUrl, { maxAttempts: 3, intervalMs: 5000 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('constructor', () => {
    it('creates an McpClient instance with the given URL', () => {
      expect(mcpClient).toBeInstanceOf(McpClient);
      expect(mcpClient.isConnected()).toBe(false);
      expect(mcpClient.getTools()).toEqual([]);
    });
  });

  describe('connect', () => {
    it('connects to MCP Server and discovers tools on first attempt', async () => {
      const mockTools = [
        {
          name: 'create_task',
          description: 'Create a new task',
          inputSchema: {
            type: 'object',
            properties: { title: { type: 'string' } },
            required: ['title'],
          },
        },
        {
          name: 'list_tasks',
          description: 'List all tasks',
          inputSchema: { type: 'object' },
        },
      ];

      mockConnect.mockResolvedValueOnce(undefined);
      mockListTools.mockResolvedValueOnce({ tools: mockTools });

      await mcpClient.connect();

      expect(mcpClient.isConnected()).toBe(true);
      expect(mcpClient.getTools()).toHaveLength(2);
      expect(mcpClient.getTools()[0].name).toBe('create_task');
      expect(mcpClient.getTools()[1].name).toBe('list_tasks');
    });

    it('retries connection on failure up to maxAttempts', async () => {
      // Fail first two attempts, succeed on third
      mockConnect
        .mockRejectedValueOnce(new Error('Connection refused'))
        .mockRejectedValueOnce(new Error('Connection refused'))
        .mockResolvedValueOnce(undefined);

      mockListTools.mockResolvedValueOnce({ tools: [] });

      const connectPromise = mcpClient.connect();

      // Advance timers for the retry delays
      await vi.advanceTimersByTimeAsync(5000); // first retry delay
      await vi.advanceTimersByTimeAsync(5000); // second retry delay

      await connectPromise;

      expect(mcpClient.isConnected()).toBe(true);
      expect(mockConnect).toHaveBeenCalledTimes(3);
    });

    it('throws error after all retry attempts are exhausted', async () => {
      mockConnect
        .mockRejectedValueOnce(new Error('Connection refused'))
        .mockRejectedValueOnce(new Error('Connection refused'))
        .mockRejectedValueOnce(new Error('Connection refused'));

      const connectPromise = mcpClient.connect().catch((e: Error) => e);

      // Advance timers for all retry delays
      await vi.advanceTimersByTimeAsync(10000);

      const thrownError = await connectPromise;

      expect(thrownError).toBeInstanceOf(Error);
      expect((thrownError as Error).message).toMatch(
        /Failed to connect to MCP Server.*after 3 attempts.*Connection refused/
      );
      expect(mcpClient.isConnected()).toBe(false);
    });

    it('retries when listTools fails', async () => {
      // First attempt: connect succeeds but listTools fails
      mockConnect
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined);

      mockListTools
        .mockRejectedValueOnce(new Error('listTools timeout'))
        .mockResolvedValueOnce({ tools: [{ name: 'test_tool', inputSchema: { type: 'object' } }] });

      const connectPromise = mcpClient.connect();

      await vi.advanceTimersByTimeAsync(5000);

      await connectPromise;

      expect(mcpClient.isConnected()).toBe(true);
      expect(mcpClient.getTools()).toHaveLength(1);
    });

    it('waits 5 seconds between retry attempts', async () => {
      mockConnect
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValueOnce(undefined);
      mockListTools.mockResolvedValueOnce({ tools: [] });

      const connectPromise = mcpClient.connect();

      // Before 5s, should still be on first attempt only
      await vi.advanceTimersByTimeAsync(4999);
      expect(mockConnect).toHaveBeenCalledTimes(1);

      // At 5s, second attempt begins
      await vi.advanceTimersByTimeAsync(1);

      await connectPromise;
      expect(mockConnect).toHaveBeenCalledTimes(2);
    });
  });

  describe('getTools', () => {
    it('returns empty array before connection', () => {
      expect(mcpClient.getTools()).toEqual([]);
    });

    it('returns cached tools after successful connection', async () => {
      const tools = [
        {
          name: 'create_task',
          description: 'Create a task',
          inputSchema: {
            type: 'object',
            properties: { title: { type: 'string' } },
            required: ['title'],
          },
        },
      ];

      mockConnect.mockResolvedValueOnce(undefined);
      mockListTools.mockResolvedValueOnce({ tools });

      await mcpClient.connect();

      const result = mcpClient.getTools();
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        name: 'create_task',
        description: 'Create a task',
        inputSchema: {
          type: 'object',
          properties: { title: { type: 'string' } },
          required: ['title'],
        },
      });
    });
  });

  describe('callTool', () => {
    beforeEach(async () => {
      mockConnect.mockResolvedValueOnce(undefined);
      mockListTools.mockResolvedValueOnce({
        tools: [{ name: 'create_task', inputSchema: { type: 'object' } }],
      });
      await mcpClient.connect();
    });

    it('executes a tool call and returns the result', async () => {
      const expectedResult = {
        content: [{ type: 'text', text: 'Task created with ID: abc-123' }],
      };

      mockCallTool.mockResolvedValueOnce(expectedResult);

      const result = await mcpClient.callTool('create_task', { title: 'Test task' });

      expect(result).toEqual(expectedResult);
      expect(mockCallTool).toHaveBeenCalledWith(
        { name: 'create_task', arguments: { title: 'Test task' } },
        undefined,
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    it('throws error when not connected', async () => {
      const disconnectedClient = new McpClient(testUrl);

      await expect(
        disconnectedClient.callTool('create_task', { title: 'Test' })
      ).rejects.toThrow('MCP Client is not connected');
    });

    it('throws timeout error after 15 seconds', async () => {
      // Simulate a call that never resolves until aborted
      mockCallTool.mockImplementationOnce(
        (_params: unknown, _schema: unknown, options: { signal: AbortSignal }) => {
          return new Promise((_, reject) => {
            options.signal.addEventListener('abort', () => {
              reject(new Error('aborted'));
            });
          });
        }
      );

      const callPromise = mcpClient.callTool('create_task', { title: 'Test' }).catch((e: Error) => e);

      // Advance past the 15s timeout
      await vi.advanceTimersByTimeAsync(15000);

      const thrownError = await callPromise;

      expect(thrownError).toBeInstanceOf(Error);
      expect((thrownError as Error).message).toMatch(/timed out after 15000ms/);
    });

    it('returns error results from the MCP Server', async () => {
      const errorResult = {
        content: [{ type: 'text', text: 'Task not found' }],
        isError: true,
      };

      mockCallTool.mockResolvedValueOnce(errorResult);

      const result = await mcpClient.callTool('complete_task', { taskId: 'nonexistent' });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe('Task not found');
    });

    it('propagates unexpected errors from tool execution', async () => {
      mockCallTool.mockRejectedValueOnce(new Error('Network error'));

      await expect(
        mcpClient.callTool('create_task', { title: 'Test' })
      ).rejects.toThrow('Network error');
    });
  });

  describe('isConnected', () => {
    it('returns false initially', () => {
      expect(mcpClient.isConnected()).toBe(false);
    });

    it('returns true after successful connection', async () => {
      mockConnect.mockResolvedValueOnce(undefined);
      mockListTools.mockResolvedValueOnce({ tools: [] });

      await mcpClient.connect();
      expect(mcpClient.isConnected()).toBe(true);
    });

    it('returns false after disconnect', async () => {
      mockConnect.mockResolvedValueOnce(undefined);
      mockListTools.mockResolvedValueOnce({ tools: [] });

      await mcpClient.connect();
      await mcpClient.disconnect();
      expect(mcpClient.isConnected()).toBe(false);
    });

    it('returns false after failed connection attempts', async () => {
      mockConnect.mockRejectedValue(new Error('fail'));

      const connectPromise = mcpClient.connect().catch(() => {/* expected */});
      await vi.advanceTimersByTimeAsync(10000);
      await connectPromise;

      expect(mcpClient.isConnected()).toBe(false);
    });
  });

  describe('disconnect', () => {
    it('closes the transport and marks as disconnected', async () => {
      mockConnect.mockResolvedValueOnce(undefined);
      mockListTools.mockResolvedValueOnce({ tools: [] });

      await mcpClient.connect();
      expect(mcpClient.isConnected()).toBe(true);

      await mcpClient.disconnect();
      expect(mcpClient.isConnected()).toBe(false);
      expect(mockTransportClose).toHaveBeenCalled();
    });

    it('can be called when not connected without error', async () => {
      await expect(mcpClient.disconnect()).resolves.toBeUndefined();
    });
  });
});
