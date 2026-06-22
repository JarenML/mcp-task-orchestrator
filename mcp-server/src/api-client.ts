/**
 * HTTP client for the Custom API.
 * Uses native fetch() (Node 18+) to communicate with the task management API.
 */

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: "pending" | "completed";
  createdAt: string;
  completedAt: string | null;
}

export interface ApiErrorResponse {
  error: string;
  details?: string;
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public details?: string
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    // Remove trailing slash if present
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  /**
   * Create a new task via POST /tasks.
   */
  async createTask(
    title: string,
    description?: string
  ): Promise<Task> {
    const body: { title: string; description?: string } = { title };
    if (description !== undefined) {
      body.description = description;
    }

    const response = await fetch(`${this.baseUrl}/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      await this.handleErrorResponse(response);
    }

    return (await response.json()) as Task;
  }

  /**
   * List all tasks via GET /tasks.
   */
  async listTasks(): Promise<Task[]> {
    const response = await fetch(`${this.baseUrl}/tasks`, {
      method: "GET",
      headers: { "Accept": "application/json" },
    });

    if (!response.ok) {
      await this.handleErrorResponse(response);
    }

    const data = (await response.json()) as { tasks: Task[] };
    return data.tasks;
  }

  /**
   * Complete a task via PATCH /tasks/:id.
   */
  async completeTask(taskId: string): Promise<Task> {
    const response = await fetch(`${this.baseUrl}/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "completed" }),
    });

    if (!response.ok) {
      await this.handleErrorResponse(response);
    }

    return (await response.json()) as Task;
  }

  /**
   * Parse error response and throw ApiClientError.
   */
  private async handleErrorResponse(response: Response): Promise<never> {
    let errorMessage = `API request failed with status ${response.status}`;
    let details: string | undefined;

    try {
      const errorBody = (await response.json()) as ApiErrorResponse;
      if (errorBody.error) {
        errorMessage = errorBody.error;
      }
      details = errorBody.details;
    } catch {
      // If we can't parse the error body, use the status text
      errorMessage = `API request failed: ${response.status} ${response.statusText}`;
    }

    throw new ApiClientError(errorMessage, response.status, details);
  }
}
