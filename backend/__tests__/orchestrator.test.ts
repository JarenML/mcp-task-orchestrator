import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Orchestrator } from '../src/orchestrator/orchestrator.js';
import { ToolCallLoggerInterface as ToolCallLogger } from '../src/orchestrator/orchestrator.js';
import { SessionStore } from '../src/orchestrator/session.js';
import { LlmClient } from '../src/orchestrator/llm-client.js';
import { McpClient } from '../src/orchestrator/mcp-client.js';

// Create mock implementations
function createMockLlmClient() {
  return {
    chat: vi.fn(),
    chatStream: vi.fn().mockImplementation(
      async (_messages: unknown[], onToken: (token: string) => void) => {
        const content = 'mocked response';
        onToken(content);
        return { message: { role: 'assistant', content } };
      }
    ),
  } as unknown as LlmClient;
}

function createMockMcpClient(connected = true) {
  return {
    isConnected: vi.fn().mockReturnValue(connected),
    getTools: vi.fn().mockReturnValue([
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
        inputSchema: { type: 'object', properties: {} },
      },
    ]),
    callTool: vi.fn(),
  } as unknown as McpClient;
}

function createMockLogger(): ToolCallLogger {
  return {
    logToolCall: vi.fn(),
  };
}

describe('Orchestrator', () => {
  let sessionStore: SessionStore;
  let llmClient: ReturnType<typeof createMockLlmClient>;
  let mcpClient: ReturnType<typeof createMockMcpClient>;
  let logger: ToolCallLogger;
  let orchestrator: Orchestrator;

  beforeEach(() => {
    sessionStore = new SessionStore();
    llmClient = createMockLlmClient();
    mcpClient = createMockMcpClient();
    logger = createMockLogger();
    orchestrator = new Orchestrator(sessionStore, llmClient as unknown as LlmClient, mcpClient as unknown as McpClient, logger);
  });

  describe('chat - text response (no tool calls)', () => {
    it('should return text response when LLM responds without tool_calls', async () => {
      // First call (non-streaming) detects no tool_calls
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: { role: 'assistant', content: 'Hello! How can I help you?' },
      });
      // Second call (streaming) delivers the actual response
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Hello! How can I help you?');
          return { message: { role: 'assistant', content: 'Hello! How can I help you?' } };
        }
      );

      const result = await orchestrator.chat('Hi there');

      expect(result.response).toBe('Hello! How can I help you?');
      expect(result.sessionId).toBeDefined();
    });

    it('should create a new session when no sessionId is provided', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: { role: 'assistant', content: 'Hi' },
      });
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Hi');
          return { message: { role: 'assistant', content: 'Hi' } };
        }
      );

      const result = await orchestrator.chat('Hello');

      expect(result.sessionId).toBeDefined();
      expect(result.sessionId.length).toBeGreaterThan(0);
    });

    it('should reuse existing session when sessionId is provided', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValue({
        message: { role: 'assistant', content: 'Response' },
      });
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementation(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Response');
          return { message: { role: 'assistant', content: 'Response' } };
        }
      );

      const result1 = await orchestrator.chat('First message');
      const result2 = await orchestrator.chat('Second message', result1.sessionId);

      expect(result2.sessionId).toBe(result1.sessionId);
    });

    it('should add user message to session history', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: { role: 'assistant', content: 'Hi' },
      });
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Hi');
          return { message: { role: 'assistant', content: 'Hi' } };
        }
      );

      const result = await orchestrator.chat('Hello world');
      const history = sessionStore.getHistory(result.sessionId);

      expect(history[1]).toEqual({ role: 'user', content: 'Hello world' });
    });

    it('should add assistant response to session history', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: { role: 'assistant', content: 'Hi there!' },
      });
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Hi there!');
          return { message: { role: 'assistant', content: 'Hi there!' } };
        }
      );

      const result = await orchestrator.chat('Hello');
      const history = sessionStore.getHistory(result.sessionId);

      expect(history[2]).toEqual({ role: 'assistant', content: 'Hi there!' });
    });

    it('should pass tools to LLM when MCP is connected', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: { role: 'assistant', content: 'OK' },
      });
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('OK');
          return { message: { role: 'assistant', content: 'OK' } };
        }
      );

      await orchestrator.chat('Hello');

      expect(llmClient.chat).toHaveBeenCalledWith(
        expect.any(Array),
        expect.arrayContaining([
          expect.objectContaining({ name: 'create_task' }),
          expect.objectContaining({ name: 'list_tasks' }),
        ])
      );
    });
  });

  describe('chat - MCP unavailable (graceful degradation)', () => {
    it('should call LLM without tools when MCP is not connected', async () => {
      const disconnectedMcpClient = createMockMcpClient(false);
      const orch = new Orchestrator(
        sessionStore,
        llmClient as unknown as LlmClient,
        disconnectedMcpClient as unknown as McpClient,
        logger
      );

      // When MCP is disconnected, chatStream is used directly (no tool detection needed)
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('I can help with general questions.');
          return { message: { role: 'assistant', content: 'I can help with general questions.' } };
        }
      );

      const result = await orch.chat('Create a task');

      expect(result.response).toBe('I can help with general questions.');
      // LLM.chat should NOT be called (no tool detection needed)
      expect(llmClient.chat).not.toHaveBeenCalled();
      // chatStream should be called instead
      expect(llmClient.chatStream).toHaveBeenCalledWith(
        expect.any(Array),
        expect.any(Function)
      );
    });
  });

  describe('chat - tool execution flow', () => {
    it('should execute tool call and return final LLM response', async () => {
      // First LLM call returns tool_call
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: {
                name: 'create_task',
                arguments: '{"title":"Buy groceries"}',
              },
            },
          ],
        },
      });

      // MCP tool execution returns success
      (mcpClient.callTool as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        content: [{ type: 'text', text: 'Task created with ID: abc-123' }],
        isError: false,
      });

      // Second LLM call (streaming) returns final text response
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('I created a task "Buy groceries" for you.');
          return { message: { role: 'assistant', content: 'I created a task "Buy groceries" for you.' } };
        }
      );

      const result = await orchestrator.chat('Create a task called Buy groceries');

      expect(result.response).toBe('I created a task "Buy groceries" for you.');
      expect(mcpClient.callTool).toHaveBeenCalledWith('create_task', { title: 'Buy groceries' });
    });

    it('should add tool result to session as tool message with correct tool_call_id', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_42',
              type: 'function',
              function: { name: 'list_tasks', arguments: '{}' },
            },
          ],
        },
      });

      (mcpClient.callTool as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        content: [{ type: 'text', text: '1. Buy groceries (pending)' }],
        isError: false,
      });

      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Here are your tasks.');
          return { message: { role: 'assistant', content: 'Here are your tasks.' } };
        }
      );

      const result = await orchestrator.chat('Show my tasks');
      const history = sessionStore.getHistory(result.sessionId);

      // Find the tool message
      const toolMessage = history.find(
        (m) => m.role === 'tool' && m.tool_call_id === 'call_42'
      );
      expect(toolMessage).toBeDefined();
      expect(toolMessage!.content).toBe('1. Buy groceries (pending)');
    });

    it('should handle multiple tool calls in sequence', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'create_task', arguments: '{"title":"Task 1"}' },
            },
            {
              id: 'call_2',
              type: 'function',
              function: { name: 'create_task', arguments: '{"title":"Task 2"}' },
            },
          ],
        },
      });

      (mcpClient.callTool as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          content: [{ type: 'text', text: 'Created task-1' }],
          isError: false,
        })
        .mockResolvedValueOnce({
          content: [{ type: 'text', text: 'Created task-2' }],
          isError: false,
        });

      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Created both tasks.');
          return { message: { role: 'assistant', content: 'Created both tasks.' } };
        }
      );

      const result = await orchestrator.chat('Create two tasks');

      expect(result.response).toBe('Created both tasks.');
      expect(mcpClient.callTool).toHaveBeenCalledTimes(2);
    });

    it('should log each tool call', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'create_task', arguments: '{"title":"Test"}' },
            },
          ],
        },
      });

      (mcpClient.callTool as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        content: [{ type: 'text', text: 'Done' }],
        isError: false,
      });

      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Created.');
          return { message: { role: 'assistant', content: 'Created.' } };
        }
      );

      await orchestrator.chat('Create a task');

      expect(logger.logToolCall).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: 'create_task',
          parameters: { title: 'Test' },
          result: 'success',
          durationMs: expect.any(Number),
          timestamp: expect.any(String),
        })
      );
    });
  });

  describe('chat - tool execution errors', () => {
    it('should send error info to LLM as tool result when tool execution fails', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'complete_task', arguments: '{"taskId":"nonexistent"}' },
            },
          ],
        },
      });

      // Tool call throws an error
      (mcpClient.callTool as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('Tool call "complete_task" timed out after 15000ms')
      );

      // LLM streaming receives the error and generates explanatory response
      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Sorry, the tool timed out. Please try again.');
          return { message: { role: 'assistant', content: 'Sorry, the tool timed out. Please try again.' } };
        }
      );

      const result = await orchestrator.chat('Complete task nonexistent');

      expect(result.response).toBe('Sorry, the tool timed out. Please try again.');

      // Verify error was logged
      expect(logger.logToolCall).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: 'complete_task',
          result: 'error',
          errorMessage: expect.stringContaining('timed out'),
        })
      );
    });

    it('should handle MCP tool returning isError=true', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'complete_task', arguments: '{"taskId":"bad-id"}' },
            },
          ],
        },
      });

      (mcpClient.callTool as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        content: [{ type: 'text', text: 'Task not found: bad-id' }],
        isError: true,
      });

      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('That task was not found.');
          return { message: { role: 'assistant', content: 'That task was not found.' } };
        }
      );

      const result = await orchestrator.chat('Complete task bad-id');

      expect(result.response).toBe('That task was not found.');
      expect(logger.logToolCall).toHaveBeenCalledWith(
        expect.objectContaining({
          result: 'error',
          errorMessage: 'Task not found: bad-id',
        })
      );
    });

    it('should handle malformed tool arguments gracefully', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'create_task', arguments: 'not json at all' },
            },
          ],
        },
      });

      (mcpClient.callTool as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        content: [{ type: 'text', text: 'Created task' }],
        isError: false,
      });

      (llmClient.chatStream as ReturnType<typeof vi.fn>).mockImplementationOnce(
        async (_messages: unknown[], onToken: (token: string) => void) => {
          onToken('Done');
          return { message: { role: 'assistant', content: 'Done' } };
        }
      );

      const result = await orchestrator.chat('Create a task');

      // Should not throw, falls back to empty args
      expect(result.response).toBe('Done');
      expect(mcpClient.callTool).toHaveBeenCalledWith('create_task', {});
    });
  });

  describe('chat - timeout', () => {
    it('should throw timeout error when chat exceeds overall timeout', async () => {
      // Create an orchestrator with a very short timeout (50ms) for testing
      const shortTimeoutOrchestrator = new Orchestrator(
        sessionStore,
        llmClient as unknown as LlmClient,
        mcpClient as unknown as McpClient,
        logger,
        50 // 50ms timeout
      );

      // LLM chat takes longer than the timeout
      (llmClient.chat as ReturnType<typeof vi.fn>).mockImplementationOnce(
        () => new Promise((resolve) => setTimeout(resolve, 200))
      );

      await expect(shortTimeoutOrchestrator.chat('Hello'))
        .rejects.toThrow('Request timed out after 30 seconds');
    });
  });

  describe('chat - session history accumulation', () => {
    it('should accumulate messages across multiple chat calls', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          message: { role: 'assistant', content: 'First response' },
        })
        .mockResolvedValueOnce({
          message: { role: 'assistant', content: 'Second response' },
        });

      (llmClient.chatStream as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(
          async (_messages: unknown[], onToken: (token: string) => void) => {
            onToken('First response');
            return { message: { role: 'assistant', content: 'First response' } };
          }
        )
        .mockImplementationOnce(
          async (_messages: unknown[], onToken: (token: string) => void) => {
            onToken('Second response');
            return { message: { role: 'assistant', content: 'Second response' } };
          }
        );

      const result1 = await orchestrator.chat('First message');
      await orchestrator.chat('Second message', result1.sessionId);

      const history = sessionStore.getHistory(result1.sessionId);
      expect(history).toHaveLength(5); // system, user, assistant, user, assistant
      expect(history[1]).toEqual({ role: 'user', content: 'First message' });
      expect(history[2]).toEqual({ role: 'assistant', content: 'First response' });
      expect(history[3]).toEqual({ role: 'user', content: 'Second message' });
      expect(history[4]).toEqual({ role: 'assistant', content: 'Second response' });
    });

    it('should pass full history to LLM on subsequent calls', async () => {
      (llmClient.chat as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          message: { role: 'assistant', content: 'First' },
        })
        .mockResolvedValueOnce({
          message: { role: 'assistant', content: 'Second' },
        });

      (llmClient.chatStream as ReturnType<typeof vi.fn>)
        .mockImplementationOnce(
          async (_messages: unknown[], onToken: (token: string) => void) => {
            onToken('First');
            return { message: { role: 'assistant', content: 'First' } };
          }
        )
        .mockImplementationOnce(
          async (_messages: unknown[], onToken: (token: string) => void) => {
            onToken('Second');
            return { message: { role: 'assistant', content: 'Second' } };
          }
        );

      const result1 = await orchestrator.chat('Hello');
      await orchestrator.chat('Again', result1.sessionId);

      // The second non-streaming LLM call should include all previous messages
      const secondCall = (llmClient.chat as ReturnType<typeof vi.fn>).mock.calls[1];
      const messages = secondCall[0];
      expect(messages).toHaveLength(4); // system, user1, assistant1, user2
      expect(messages[0].role).toBe('system');
      expect(messages[1].content).toBe('Hello');
      expect(messages[2].content).toBe('First');
      expect(messages[3].content).toBe('Again');
    });
  });
});
