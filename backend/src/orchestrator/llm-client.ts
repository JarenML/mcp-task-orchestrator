import { LLMMessage, ToolCall } from './session.js';

/**
 * Tool definition in MCP format, converted to OpenAI format before sending to LLM.
 */
export interface ToolDefinition {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

/**
 * Configuration for the LLM client.
 */
export interface LlmClientConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

/**
 * Represents the parsed LLM response — either text content or tool calls.
 */
export interface LlmResponse {
  message: LLMMessage;
}

/**
 * Callback invoked for each token received during streaming.
 */
export type OnTokenCallback = (token: string) => void;

/**
 * LLM client that communicates with xAI/Grok using the OpenAI-compatible API.
 * Uses native fetch() with AbortController for timeout handling.
 * Supports both non-streaming (for tool calls) and streaming (for final responses).
 */
export class LlmClient {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: LlmClientConfig, timeoutMs = 25000) {
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.baseUrl = config.baseUrl;
    this.timeoutMs = timeoutMs;
  }

  /**
   * Send messages and optional tool definitions to the LLM (non-streaming).
   * Returns the parsed assistant response (text or tool_calls).
   * Use this when you need tool_calls detection (first LLM call in the flow).
   */
  async chat(messages: LLMMessage[], tools?: ToolDefinition[]): Promise<LlmResponse> {
    const url = `${this.baseUrl}/chat/completions`;

    const body: Record<string, unknown> = {
      model: this.model,
      messages,
    };

    if (tools && tools.length > 0) {
      body.tools = tools.map((tool) => ({
        type: 'function' as const,
        function: {
          name: tool.name,
          description: tool.description ?? '',
          parameters: tool.inputSchema,
        },
      }));
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error: unknown) {
      clearTimeout(timeout);
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('LLM request timed out');
      }
      throw new Error(`LLM request failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const errorBody = await response.text().catch(() => 'unknown');
      throw new Error(
        `LLM API returned HTTP ${response.status}: ${errorBody}`
      );
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      console.error('LLM returned invalid JSON response');
      throw new Error('LLM returned invalid JSON response');
    }

    return this.parseResponse(data);
  }

  /**
   * Send messages to the LLM with streaming enabled.
   * Calls onToken for each text chunk received, then returns the full LlmResponse.
   * Does NOT support tools — use non-streaming chat() for tool detection.
   */
  async chatStream(messages: LLMMessage[], onToken: OnTokenCallback): Promise<LlmResponse> {
    const url = `${this.baseUrl}/chat/completions`;

    const body: Record<string, unknown> = {
      model: this.model,
      messages,
      stream: true,
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error: unknown) {
      clearTimeout(timeout);
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('LLM streaming request timed out');
      }
      throw new Error(`LLM streaming request failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const errorBody = await response.text().catch(() => 'unknown');
      throw new Error(
        `LLM API returned HTTP ${response.status}: ${errorBody}`
      );
    }

    if (!response.body) {
      throw new Error('LLM streaming response has no body');
    }

    // Read the SSE stream from the LLM
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // Process complete SSE lines
        const lines = buffer.split('\n');
        buffer = lines.pop() || ''; // Keep incomplete line in buffer

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);

            // [DONE] signals end of stream
            if (data === '[DONE]') continue;

            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices?.[0]?.delta;

              if (delta?.content) {
                fullContent += delta.content;
                onToken(delta.content);
              }
            } catch {
              // Skip malformed JSON lines
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    return {
      message: {
        role: 'assistant',
        content: fullContent,
      },
    };
  }

  /**
   * Parse the raw LLM API response into a structured LlmResponse.
   * Expects OpenAI-compatible response format.
   */
  private parseResponse(data: unknown): LlmResponse {
    if (!data || typeof data !== 'object') {
      console.error('Invalid LLM response: not an object', data);
      throw new Error('Invalid LLM response: expected an object');
    }

    const response = data as Record<string, unknown>;

    if (!Array.isArray(response.choices) || response.choices.length === 0) {
      console.error('Invalid LLM response: missing or empty choices array', data);
      throw new Error('Invalid LLM response: missing or empty choices array');
    }

    const choice = response.choices[0] as Record<string, unknown>;
    const messageData = choice.message as Record<string, unknown> | undefined;

    if (!messageData || typeof messageData !== 'object') {
      console.error('Invalid LLM response: missing message in first choice', data);
      throw new Error('Invalid LLM response: missing message in first choice');
    }

    // Check for tool_calls
    if (Array.isArray(messageData.tool_calls) && messageData.tool_calls.length > 0) {
      const toolCalls: ToolCall[] = messageData.tool_calls.map((tc: unknown) => {
        const call = tc as Record<string, unknown>;
        const fn = call.function as Record<string, unknown> | undefined;

        if (!call.id || typeof call.id !== 'string') {
          console.error('Invalid tool_call: missing id', tc);
          throw new Error('Invalid LLM response: tool_call missing id');
        }

        if (!fn || typeof fn !== 'object' || typeof fn.name !== 'string' || typeof fn.arguments !== 'string') {
          console.error('Invalid tool_call: malformed function data', tc);
          throw new Error('Invalid LLM response: tool_call has malformed function data');
        }

        return {
          id: call.id as string,
          type: 'function' as const,
          function: {
            name: fn.name as string,
            arguments: fn.arguments as string,
          },
        };
      });

      return {
        message: {
          role: 'assistant',
          content: (messageData.content as string) ?? '',
          tool_calls: toolCalls,
        },
      };
    }

    // Text response
    const content = messageData.content;
    if (typeof content !== 'string') {
      console.error('Invalid LLM response: message content is not a string', data);
      throw new Error('Invalid LLM response: message content is not a string');
    }

    return {
      message: {
        role: 'assistant',
        content,
      },
    };
  }
}
