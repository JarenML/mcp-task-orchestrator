import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  TaskApiClient,
  UpstreamUnavailableError,
  UpstreamErrorResponse,
} from '../src/task-api-client.js';

describe('TaskApiClient', () => {
  let client: TaskApiClient;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    client = new TaskApiClient({
      baseUrl: 'http://localhost:3002',
      timeoutMs: 5000,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('createTask', () => {
    it('should POST to /tasks with title and description', async () => {
      const mockTask = { id: '1', title: 'Test', description: 'Desc', status: 'pending' };
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockTask),
      });

      const result = await client.createTask({ title: 'Test', description: 'Desc' });

      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3002/tasks',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Test', description: 'Desc' }),
        })
      );
      expect(result).toEqual(mockTask);
    });

    it('should POST to /tasks with title only when no description', async () => {
      const mockTask = { id: '2', title: 'Task', status: 'pending' };
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockTask),
      });

      const result = await client.createTask({ title: 'Task' });

      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3002/tasks',
        expect.objectContaining({
          body: JSON.stringify({ title: 'Task' }),
        })
      );
      expect(result).toEqual(mockTask);
    });
  });

  describe('getTasks', () => {
    it('should GET /tasks and return the task list extracted from response', async () => {
      const mockTasks = [
        { id: '1', title: 'Task 1', status: 'pending' },
        { id: '2', title: 'Task 2', status: 'completed' },
      ];
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ tasks: mockTasks }),
      });

      const result = await client.getTasks();

      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3002/tasks',
        expect.objectContaining({
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        })
      );
      expect(result).toEqual(mockTasks);
    });

    it('should not include a body in GET requests', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ tasks: [] }),
      });

      await client.getTasks();

      const callArgs = fetchMock.mock.calls[0][1];
      expect(callArgs.body).toBeUndefined();
    });
  });

  describe('updateTask', () => {
    it('should PATCH /tasks/:id with status update', async () => {
      const mockTask = { id: 'abc-123', title: 'Task', status: 'completed' };
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockTask),
      });

      const result = await client.updateTask('abc-123', { status: 'completed' });

      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3002/tasks/abc-123',
        expect.objectContaining({
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'completed' }),
        })
      );
      expect(result).toEqual(mockTask);
    });
  });

  describe('timeout handling', () => {
    it('should throw UpstreamUnavailableError on timeout', async () => {
      fetchMock.mockImplementation((_url: string, options: RequestInit) => {
        return new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => {
            const abortError = new Error('The operation was aborted');
            abortError.name = 'AbortError';
            reject(abortError);
          });
        });
      });

      // Use a short timeout client to trigger the abort quickly
      const shortClient = new TaskApiClient({
        baseUrl: 'http://localhost:3002',
        timeoutMs: 10,
      });

      await expect(shortClient.getTasks()).rejects.toThrow(UpstreamUnavailableError);
      await expect(
        new TaskApiClient({ baseUrl: 'http://localhost:3002', timeoutMs: 10 })
          .getTasks()
          .catch((e) => {
            expect(e.isUpstreamUnavailable).toBe(true);
            expect(e.message).toContain('timed out');
            throw e;
          })
      ).rejects.toThrow();
    });
  });

  describe('network error handling', () => {
    it('should throw UpstreamUnavailableError on network failure (TypeError)', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      await expect(client.getTasks()).rejects.toThrow(UpstreamUnavailableError);
      await expect(client.getTasks().catch((e) => {
        expect(e.isUpstreamUnavailable).toBe(true);
        expect(e.message).toContain('is not responding');
        throw e;
      })).rejects.toThrow();
    });

    it('should throw UpstreamUnavailableError on connection refused', async () => {
      const connError = new Error('connect ECONNREFUSED');
      (connError as any).code = 'ECONNREFUSED';
      fetchMock.mockRejectedValue(connError);

      await expect(client.createTask({ title: 'Test' })).rejects.toThrow(
        UpstreamUnavailableError
      );
    });

    it('should set isUpstreamUnavailable flag on network errors', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      try {
        await client.getTasks();
      } catch (error) {
        expect(error).toBeInstanceOf(UpstreamUnavailableError);
        expect((error as UpstreamUnavailableError).isUpstreamUnavailable).toBe(true);
      }
    });
  });

  describe('upstream error responses', () => {
    it('should throw UpstreamErrorResponse on 4xx with JSON body', async () => {
      const errorBody = { error: 'Validation failed', details: 'Title is required' };
      fetchMock.mockResolvedValue({
        ok: false,
        status: 400,
        json: () => Promise.resolve(errorBody),
      });

      try {
        await client.createTask({ title: '' });
      } catch (error) {
        expect(error).toBeInstanceOf(UpstreamErrorResponse);
        const upstreamError = error as UpstreamErrorResponse;
        expect(upstreamError.statusCode).toBe(400);
        expect(upstreamError.body).toEqual(errorBody);
      }
    });

    it('should throw UpstreamErrorResponse on 404', async () => {
      const errorBody = { error: 'Task not found' };
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: () => Promise.resolve(errorBody),
      });

      await expect(client.updateTask('nonexistent', { status: 'completed' }))
        .rejects.toThrow(UpstreamErrorResponse);
    });

    it('should throw UpstreamErrorResponse on 500', async () => {
      const errorBody = { error: 'Internal server error' };
      fetchMock.mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.resolve(errorBody),
      });

      await expect(client.getTasks()).rejects.toThrow(UpstreamErrorResponse);

      try {
        await client.getTasks();
      } catch (error) {
        expect((error as UpstreamErrorResponse).statusCode).toBe(500);
        expect((error as UpstreamErrorResponse).body).toEqual(errorBody);
      }
    });

    it('should handle non-JSON error response body', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 503,
        json: () => Promise.reject(new Error('Invalid JSON')),
        text: () => Promise.resolve('Service Unavailable'),
      });

      try {
        await client.getTasks();
      } catch (error) {
        expect(error).toBeInstanceOf(UpstreamErrorResponse);
        const upstreamError = error as UpstreamErrorResponse;
        expect(upstreamError.statusCode).toBe(503);
        expect(upstreamError.body).toBe('Service Unavailable');
      }
    });
  });

  describe('configuration', () => {
    it('should strip trailing slash from baseUrl', async () => {
      const clientWithSlash = new TaskApiClient({
        baseUrl: 'http://localhost:3002/',
        timeoutMs: 5000,
      });
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ tasks: [] }),
      });

      await clientWithSlash.getTasks();

      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3002/tasks',
        expect.anything()
      );
    });

    it('should use the configured baseUrl', async () => {
      const customClient = new TaskApiClient({
        baseUrl: 'http://tasks.example.com:4000',
        timeoutMs: 3000,
      });
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ tasks: [] }),
      });

      await customClient.getTasks();

      expect(fetchMock).toHaveBeenCalledWith(
        'http://tasks.example.com:4000/tasks',
        expect.anything()
      );
    });

    it('should pass AbortController signal to fetch', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ tasks: [] }),
      });

      await client.getTasks();

      const callArgs = fetchMock.mock.calls[0][1];
      expect(callArgs.signal).toBeInstanceOf(AbortSignal);
    });
  });
});
