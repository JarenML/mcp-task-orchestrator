import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LlmClient, ToolDefinition } from '../src/orchestrator/llm-client.js';

describe('LlmClient', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  const config = {
    apiKey: 'test-key',
    model: 'grok-3',
    baseUrl: 'https://api.x.ai/v1',
  };

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should create client with provided config', () => {
      const client = new LlmClient(config);
      expect(client).toBeInstanceOf(LlmClient);
    });
  });

  describe('chat - text response', () => {
    it('should return a text response from the LLM', async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              role: 'assistant',
              content: 'Hello! How can I help?',
            },
          },
        ],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);
      const result = await client.chat([{ role: 'user', content: 'Hi' }]);

      expect(result.message.role).toBe('assistant');
      expect(result.message.content).toBe('Hello! How can I help?');
      expect(result.message.tool_calls).toBeUndefined();
    });

    it('should send correct request format to the API', async () => {
      const mockResponse = {
        choices: [{ message: { role: 'assistant', content: 'OK' } }],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);
      const messages = [{ role: 'user' as const, content: 'Hello' }];
      await client.chat(messages);

      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.x.ai/v1/chat/completions',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer test-key',
          },
        })
      );

      const callArgs = fetchSpy.mock.calls[0];
      const body = JSON.parse((callArgs[1] as RequestInit).body as string);
      expect(body.model).toBe('grok-3');
      expect(body.messages).toEqual(messages);
      expect(body.tools).toBeUndefined();
    });

    it('should include tools in request when provided', async () => {
      const mockResponse = {
        choices: [{ message: { role: 'assistant', content: 'OK' } }],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const tools: ToolDefinition[] = [
        {
          name: 'create_task',
          description: 'Create a new task',
          inputSchema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
            },
            required: ['title'],
          },
        },
      ];

      const client = new LlmClient(config);
      await client.chat([{ role: 'user', content: 'Create task' }], tools);

      const callArgs = fetchSpy.mock.calls[0];
      const body = JSON.parse((callArgs[1] as RequestInit).body as string);
      expect(body.tools).toEqual([
        {
          type: 'function',
          function: {
            name: 'create_task',
            description: 'Create a new task',
            parameters: {
              type: 'object',
              properties: { title: { type: 'string' } },
              required: ['title'],
            },
          },
        },
      ]);
    });
  });

  describe('chat - tool_calls response', () => {
    it('should parse tool_calls from the LLM response', async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [
                {
                  id: 'call_123',
                  type: 'function',
                  function: {
                    name: 'create_task',
                    arguments: '{"title":"Buy groceries"}',
                  },
                },
              ],
            },
          },
        ],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);
      const result = await client.chat([{ role: 'user', content: 'Create a task' }]);

      expect(result.message.role).toBe('assistant');
      expect(result.message.content).toBe('');
      expect(result.message.tool_calls).toHaveLength(1);
      expect(result.message.tool_calls![0]).toEqual({
        id: 'call_123',
        type: 'function',
        function: {
          name: 'create_task',
          arguments: '{"title":"Buy groceries"}',
        },
      });
    });

    it('should handle multiple tool_calls', async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'list_tasks', arguments: '{}' },
                },
                {
                  id: 'call_2',
                  type: 'function',
                  function: { name: 'create_task', arguments: '{"title":"Test"}' },
                },
              ],
            },
          },
        ],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);
      const result = await client.chat([{ role: 'user', content: 'test' }]);

      expect(result.message.tool_calls).toHaveLength(2);
      expect(result.message.tool_calls![0].function.name).toBe('list_tasks');
      expect(result.message.tool_calls![1].function.name).toBe('create_task');
    });
  });

  describe('chat - timeout', () => {
    it('should throw timeout error when request exceeds timeout', async () => {
      fetchSpy.mockImplementationOnce((_url, init) => {
        return new Promise((_, reject) => {
          const signal = (init as RequestInit).signal!;
          signal.addEventListener('abort', () => {
            const error = new Error('The operation was aborted');
            error.name = 'AbortError';
            reject(error);
          });
        });
      });

      // Use a very short timeout for testing
      const client = new LlmClient(config, 10);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('LLM request timed out');
    });
  });

  describe('chat - HTTP errors', () => {
    it('should throw error with status for non-OK responses', async () => {
      fetchSpy.mockResolvedValueOnce(new Response('Unauthorized', {
        status: 401,
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('LLM API returned HTTP 401: Unauthorized');
    });

    it('should throw error for 500 responses', async () => {
      fetchSpy.mockResolvedValueOnce(new Response('Internal Server Error', {
        status: 500,
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('LLM API returned HTTP 500: Internal Server Error');
    });

    it('should throw error for rate limiting (429)', async () => {
      fetchSpy.mockResolvedValueOnce(new Response('Rate limited', {
        status: 429,
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('LLM API returned HTTP 429: Rate limited');
    });
  });

  describe('chat - invalid responses', () => {
    it('should throw error for non-JSON response', async () => {
      fetchSpy.mockResolvedValueOnce(new Response('not json', {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('LLM returned invalid JSON response');
      expect(consoleErrorSpy).toHaveBeenCalledWith('LLM returned invalid JSON response');
    });

    it('should throw error for empty choices array', async () => {
      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('Invalid LLM response: missing or empty choices array');
    });

    it('should throw error for missing choices', async () => {
      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'test' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('Invalid LLM response: missing or empty choices array');
    });

    it('should throw error for missing message in choice', async () => {
      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ index: 0 }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('Invalid LLM response: missing message in first choice');
    });

    it('should throw error for tool_call missing id', async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [
                {
                  type: 'function',
                  function: { name: 'test', arguments: '{}' },
                },
              ],
            },
          },
        ],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('Invalid LLM response: tool_call missing id');
    });

    it('should throw error for tool_call with malformed function data', async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 123, arguments: '{}' },
                },
              ],
            },
          },
        ],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('Invalid LLM response: tool_call has malformed function data');
    });

    it('should throw error when response is not an object', async () => {
      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(null), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('Invalid LLM response: expected an object');
    });

    it('should throw error when message content is not a string', async () => {
      const mockResponse = {
        choices: [{ message: { role: 'assistant', content: 42 } }],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('Invalid LLM response: message content is not a string');
    });
  });

  describe('chat - network errors', () => {
    it('should wrap generic fetch errors', async () => {
      fetchSpy.mockRejectedValueOnce(new Error('DNS resolution failed'));

      const client = new LlmClient(config);

      await expect(client.chat([{ role: 'user', content: 'Hi' }]))
        .rejects.toThrow('LLM request failed: DNS resolution failed');
    });
  });

  describe('chat - tools with missing description', () => {
    it('should default description to empty string when not provided', async () => {
      const mockResponse = {
        choices: [{ message: { role: 'assistant', content: 'OK' } }],
      };

      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const tools: ToolDefinition[] = [
        {
          name: 'list_tasks',
          inputSchema: { type: 'object', properties: {} },
        },
      ];

      const client = new LlmClient(config);
      await client.chat([{ role: 'user', content: 'list' }], tools);

      const callArgs = fetchSpy.mock.calls[0];
      const body = JSON.parse((callArgs[1] as RequestInit).body as string);
      expect(body.tools[0].function.description).toBe('');
    });
  });
});
