/**
 * HTTP client for communicating with the external Task API service.
 * Wraps native fetch with timeout handling via AbortController and
 * structured error translation for use by the tasks proxy router.
 */

export interface TaskApiClientConfig {
  baseUrl: string;
  timeoutMs: number;
}

/**
 * Error thrown when the Task API is unreachable or the request times out.
 * The proxy router should translate this into a 502 response.
 */
export class UpstreamUnavailableError extends Error {
  public readonly isUpstreamUnavailable = true;

  constructor(message: string) {
    super(message);
    this.name = 'UpstreamUnavailableError';
  }
}

/**
 * Error thrown when the Task API returns a non-2xx response.
 * Carries the upstream HTTP status and response body so the proxy
 * router can translate it into the BFF's consistent error format.
 */
export class UpstreamErrorResponse extends Error {
  public readonly statusCode: number;
  public readonly body: unknown;

  constructor(statusCode: number, body: unknown) {
    super(`Upstream responded with status ${statusCode}`);
    this.name = 'UpstreamErrorResponse';
    this.statusCode = statusCode;
    this.body = body;
  }
}

export interface CreateTaskInput {
  title: string;
  description?: string;
}

export interface UpdateTaskInput {
  status: 'completed';
}

export class TaskApiClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: TaskApiClientConfig) {
    // Remove trailing slash from baseUrl for consistent URL construction
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs;
  }

  /**
   * Create a new task via the Task API.
   */
  async createTask(input: CreateTaskInput): Promise<unknown> {
    return this.request('POST', '/tasks', input);
  }

  /**
   * Get all tasks from the Task API.
   * The upstream returns { tasks: [...] }, so we extract the array.
   */
  async getTasks(): Promise<unknown[]> {
    const result = await this.request('GET', '/tasks');
    // The Task API returns { tasks: [...] } — extract the array
    if (result && typeof result === 'object' && 'tasks' in result && Array.isArray((result as { tasks: unknown[] }).tasks)) {
      return (result as { tasks: unknown[] }).tasks;
    }
    // Fallback: if it's already an array, return as-is
    if (Array.isArray(result)) {
      return result;
    }
    return [];
  }

  /**
   * Update a task by ID via the Task API.
   */
  async updateTask(id: string, input: UpdateTaskInput): Promise<unknown> {
    return this.request('PATCH', `/tasks/${id}`, input);
  }

  /**
   * Internal method that performs the actual HTTP request with timeout and error handling.
   */
  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const options: RequestInit = {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      };

      if (body !== undefined) {
        options.body = JSON.stringify(body);
      }

      const response = await fetch(url, options);

      if (!response.ok) {
        let responseBody: unknown;
        try {
          responseBody = await response.json();
        } catch {
          responseBody = await response.text().catch(() => null);
        }
        throw new UpstreamErrorResponse(response.status, responseBody);
      }

      return await response.json();
    } catch (error: unknown) {
      // Re-throw our own error types as-is
      if (error instanceof UpstreamErrorResponse) {
        throw error;
      }

      // AbortError means timeout
      if (error instanceof Error && error.name === 'AbortError') {
        throw new UpstreamUnavailableError(
          `Task API at ${this.baseUrl} timed out after ${this.timeoutMs}ms`
        );
      }

      // Network errors (ECONNREFUSED, DNS failures, etc.)
      if (error instanceof TypeError || (error instanceof Error && 'code' in error)) {
        throw new UpstreamUnavailableError(
          `Task API at ${this.baseUrl} is not responding`
        );
      }

      // Unknown error — wrap as upstream unavailable
      throw new UpstreamUnavailableError(
        `Task API at ${this.baseUrl} is not responding`
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
