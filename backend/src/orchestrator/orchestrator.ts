import { SessionStore, LLMMessage } from './session.js';
import { LlmClient, ToolDefinition, OnTokenCallback } from './llm-client.js';
import { McpClient, McpToolDefinition } from './mcp-client.js';

/**
 * Logger interface for tool call logging.
 * Accepts a ToolCallLogger implementation via dependency injection.
 */
export interface ToolCallLoggerInterface {
  logToolCall(entry: {
    timestamp: string;
    toolName: string;
    parameters: Record<string, unknown>;
    result: 'success' | 'error';
    durationMs: number;
    errorMessage?: string;
  }): void;
}

/**
 * Result of a chat interaction.
 */
export interface ChatResult {
  response: string;
  sessionId: string;
}

/**
 * Overall timeout for the entire chat flow (30 seconds).
 */
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Orchestrator that combines session management, LLM client, and MCP client
 * to implement the full chat flow with tool execution.
 *
 * Flow:
 *   user msg → session → LLM(history + tools) →
 *     text response → stream tokens to caller
 *     tool_calls → execute each via MCP → add results to session → LLM(history) → stream tokens
 */
export class Orchestrator {
  private readonly sessionStore: SessionStore;
  private readonly llmClient: LlmClient;
  private readonly mcpClient: McpClient;
  private readonly logger: ToolCallLoggerInterface;
  private readonly timeoutMs: number;

  constructor(
    sessionStore: SessionStore,
    llmClient: LlmClient,
    mcpClient: McpClient,
    logger: ToolCallLoggerInterface,
    timeoutMs: number = DEFAULT_TIMEOUT_MS
  ) {
    this.sessionStore = sessionStore;
    this.llmClient = llmClient;
    this.mcpClient = mcpClient;
    this.logger = logger;
    this.timeoutMs = timeoutMs;
  }

  /**
   * Process a user chat message (non-streaming, kept for backwards compatibility).
   */
  async chat(message: string, sessionId?: string): Promise<ChatResult> {
    let fullResponse = '';
    const result = await this.chatStream(message, sessionId, (token) => {
      fullResponse += token;
    });
    return { response: fullResponse, sessionId: result.sessionId };
  }

  /**
   * Process a user chat message with streaming support.
   *
   * Flow:
   * 1. Get or create session, add user message
   * 2. Call LLM (non-streaming) with tools to detect tool_calls
   * 3. If tool_calls: execute via MCP, then stream final LLM response
   * 4. If no tool_calls: stream the LLM response directly
   *
   * The onToken callback is invoked for each text chunk from the LLM.
   * Returns sessionId when complete.
   */
  async chatStream(
    message: string,
    sessionId: string | undefined,
    onToken: OnTokenCallback
  ): Promise<{ sessionId: string }> {
    return this.withTimeout(async (signal) => {
      // 1. Get or create session
      const session = this.sessionStore.getOrCreate(sessionId);

      // 2. Add user message to session
      const userMessage: LLMMessage = { role: 'user', content: message };
      this.sessionStore.addMessage(session.id, userMessage);

      // 3. Get tools from MCP client (empty array if not connected)
      const tools = this.getAvailableTools();

      // 4. Get session history
      const history = [...this.sessionStore.getHistory(session.id)];

      this.checkAborted(signal);

      // If no tools available, stream directly (no need for tool_call detection)
      if (tools.length === 0) {
        const streamResponse = await this.llmClient.chatStream(history, onToken);
        this.sessionStore.addMessage(session.id, streamResponse.message);
        return { sessionId: session.id };
      }

      // Tools available — first call must be non-streaming to detect tool_calls
      const llmResponse = await this.llmClient.chat(history, tools);

      this.checkAborted(signal);

      // 5. Check if LLM returned tool_calls
      if (llmResponse.message.tool_calls && llmResponse.message.tool_calls.length > 0) {
        // Add assistant message with tool_calls to session
        this.sessionStore.addMessage(session.id, llmResponse.message);

        // 6. Execute each tool call via MCP client
        for (const toolCall of llmResponse.message.tool_calls) {
          this.checkAborted(signal);

          const toolName = toolCall.function.name;
          let args: Record<string, unknown>;
          try {
            const parsed = JSON.parse(toolCall.function.arguments);
            args = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
          } catch {
            args = {};
          }

          const startTime = Date.now();
          let toolResultContent: string;
          let resultStatus: 'success' | 'error' = 'success';
          let errorMessage: string | undefined;

          try {
            const result = await this.mcpClient.callTool(toolName, args);

            if (result.isError) {
              resultStatus = 'error';
              toolResultContent = result.content
                .map((c) => c.text ?? JSON.stringify(c))
                .join('\n');
              errorMessage = toolResultContent;
            } else {
              toolResultContent = result.content
                .map((c) => c.text ?? JSON.stringify(c))
                .join('\n');
            }
          } catch (error) {
            resultStatus = 'error';
            errorMessage = error instanceof Error ? error.message : String(error);
            toolResultContent = `Error executing tool "${toolName}": ${errorMessage}`;
          }

          const durationMs = Date.now() - startTime;

          // Log the tool call
          this.logger.logToolCall({
            timestamp: new Date().toISOString(),
            toolName,
            parameters: args,
            result: resultStatus,
            durationMs,
            errorMessage,
          });

          // Add tool result to session as a "tool" message
          const toolMessage: LLMMessage = {
            role: 'tool',
            content: toolResultContent,
            tool_call_id: toolCall.id,
          };
          this.sessionStore.addMessage(session.id, toolMessage);
        }

        this.checkAborted(signal);

        // Stream final LLM response after tool execution
        const updatedHistory = [...this.sessionStore.getHistory(session.id)];
        const finalResponse = await this.llmClient.chatStream(updatedHistory, onToken);

        // Add final assistant response to session
        this.sessionStore.addMessage(session.id, finalResponse.message);

        return { sessionId: session.id };
      }

      // Tools available but LLM chose not to use them.
      // Re-call with streaming for better UX (the non-streaming response is discarded).
      const streamResponse = await this.llmClient.chatStream(history, onToken);
      this.sessionStore.addMessage(session.id, streamResponse.message);

      return { sessionId: session.id };
    });
  }

  /**
   * Get available tools from MCP client, converted to LLM ToolDefinition format.
   * Returns empty array if MCP is not connected (graceful degradation).
   */
  private getAvailableTools(): ToolDefinition[] {
    if (!this.mcpClient.isConnected()) {
      return [];
    }

    const mcpTools: McpToolDefinition[] = this.mcpClient.getTools();
    return mcpTools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema as Record<string, unknown>,
    }));
  }

  /**
   * Wraps an async operation with an overall timeout.
   * If the timeout is exceeded, rejects with a timeout error.
   */
  private async withTimeout<T>(
    fn: (signal: AbortSignal) => Promise<T>
  ): Promise<T> {
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout>;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        reject(new Error('Request timed out after 30 seconds'));
      }, this.timeoutMs);
    });

    try {
      const result = await Promise.race([fn(controller.signal), timeoutPromise]);
      return result;
    } finally {
      clearTimeout(timeoutId!);
    }
  }

  /**
   * Check if the abort signal has been triggered and throw if so.
   */
  private checkAborted(signal: AbortSignal): void {
    if (signal.aborted) {
      throw new Error('Request timed out after 30 seconds');
    }
  }
}
