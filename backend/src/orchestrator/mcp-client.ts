import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

/**
 * Tool definition as returned by MCP Server's listTools().
 */
export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema: {
    type: 'object';
    properties?: Record<string, object>;
    required?: string[];
    [key: string]: unknown;
  };
}

/**
 * Result of a tool call execution.
 */
export interface McpToolResult {
  content: Array<{
    type: string;
    text?: string;
    [key: string]: unknown;
  }>;
  isError?: boolean;
}

/**
 * Retry configuration for MCP Server connection attempts.
 */
interface RetryConfig {
  maxAttempts: number;
  intervalMs: number;
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 3,
  intervalMs: 5000,
};

const TOOL_CALL_TIMEOUT_MS = 15_000;

/**
 * MCP Client that connects to an MCP Server via Streamable HTTP transport.
 * Handles tool discovery, caching, reconnection logic, and tool execution.
 */
export class McpClient {
  private client: Client;
  private transport: StreamableHTTPClientTransport | null = null;
  private serverUrl: string;
  private retryConfig: RetryConfig;
  private cachedTools: McpToolDefinition[] = [];
  private connected = false;

  constructor(serverUrl: string, retryConfig: RetryConfig = DEFAULT_RETRY_CONFIG) {
    this.serverUrl = serverUrl;
    this.retryConfig = retryConfig;
    this.client = new Client({
      name: 'agentic-system-backend',
      version: '1.0.0',
    });
  }

  /**
   * Establishes connection to the MCP Server and discovers available tools.
   * Retries up to maxAttempts times with intervalMs delay between attempts
   * if the connection or tool discovery fails.
   */
  async connect(): Promise<void> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= this.retryConfig.maxAttempts; attempt++) {
      try {
        // Create a fresh transport for each attempt
        this.transport = new StreamableHTTPClientTransport(
          new URL(this.serverUrl)
        );

        await this.client.connect(this.transport);

        // Discover and cache available tools
        const { tools } = await this.client.listTools();
        this.cachedTools = tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        }));

        this.connected = true;
        return;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // If not the last attempt, wait before retrying
        if (attempt < this.retryConfig.maxAttempts) {
          await this.delay(this.retryConfig.intervalMs);

          // Re-create the client for a fresh connection attempt
          this.client = new Client({
            name: 'agentic-system-backend',
            version: '1.0.0',
          });
        }
      }
    }

    // All retries exhausted
    this.connected = false;
    throw new Error(
      `Failed to connect to MCP Server at ${this.serverUrl} after ${this.retryConfig.maxAttempts} attempts: ${lastError?.message}`
    );
  }

  /**
   * Returns cached tool definitions discovered from the MCP Server.
   * These can be sent to the LLM as available function definitions.
   */
  getTools(): McpToolDefinition[] {
    return this.cachedTools;
  }

  /**
   * Executes a tool call on the MCP Server with a 15-second timeout.
   * @param name - The tool name to call
   * @param args - The arguments to pass to the tool
   * @returns The tool execution result
   */
  async callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
    if (!this.connected) {
      throw new Error('MCP Client is not connected. Call connect() first.');
    }

    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), TOOL_CALL_TIMEOUT_MS);

    try {
      const result = await this.client.callTool(
        { name, arguments: args },
        undefined,
        { signal: abortController.signal }
      );

      return result as McpToolResult;
    } catch (error) {
      if (abortController.signal.aborted) {
        throw new Error(`Tool call "${name}" timed out after ${TOOL_CALL_TIMEOUT_MS}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Returns whether the client is currently connected to the MCP Server.
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Disconnects from the MCP Server and cleans up resources.
   */
  async disconnect(): Promise<void> {
    if (this.transport) {
      await this.transport.close();
      this.transport = null;
    }
    this.connected = false;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
