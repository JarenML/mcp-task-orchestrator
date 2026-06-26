import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTasksProxyRouter } from '../src/routes/tasks-proxy.js';
import { TaskApiClient, UpstreamUnavailableError, UpstreamErrorResponse } from '../src/task-api-client.js';
import { errorHandler } from '../src/middleware/error-handler.js';

/**
 * Creates a mock TaskApiClient with all methods stubbed.
 */
function createMockClient() {
  return {
    createTask: vi.fn(),
    getTasks: vi.fn(),
    updateTask: vi.fn(),
  } as unknown as TaskApiClient;
}

/**
 * Creates a minimal Express app with the tasks-proxy router and error handler
 * for integration testing.
 */
function createTestApp(client: TaskApiClient): express.Application {
  const app = express();
  app.use(express.json());
  app.use('/api/tasks', createTasksProxyRouter(client));
  app.use(errorHandler);
  return app;
}

describe('Tasks Proxy Routes - Integration Tests', () => {
  let app: express.Application;
  let mockClient: TaskApiClient;

  beforeEach(() => {
    mockClient = createMockClient();
    app = createTestApp(mockClient);
  });

  describe('POST /api/tasks', () => {
    it('creates a task and returns 201 with the created task', async () => {
      const mockTask = { id: '1', title: 'New Task', description: 'A task', status: 'pending' };
      (mockClient.createTask as ReturnType<typeof vi.fn>).mockResolvedValue(mockTask);

      const res = await request(app)
        .post('/api/tasks')
        .send({ title: 'New Task', description: 'A task' });

      expect(res.status).toBe(201);
      expect(res.body).toEqual(mockTask);
      expect(mockClient.createTask).toHaveBeenCalledWith({ title: 'New Task', description: 'A task' });
    });

    it('creates a task without description', async () => {
      const mockTask = { id: '2', title: 'Simple', status: 'pending' };
      (mockClient.createTask as ReturnType<typeof vi.fn>).mockResolvedValue(mockTask);

      const res = await request(app)
        .post('/api/tasks')
        .send({ title: 'Simple' });

      expect(res.status).toBe(201);
      expect(res.body).toEqual(mockTask);
      expect(mockClient.createTask).toHaveBeenCalledWith({ title: 'Simple' });
    });

    it('returns 400 for empty title', async () => {
      const res = await request(app)
        .post('/api/tasks')
        .send({ title: '' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(mockClient.createTask).not.toHaveBeenCalled();
    });

    it('returns 400 for whitespace-only title', async () => {
      const res = await request(app)
        .post('/api/tasks')
        .send({ title: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(mockClient.createTask).not.toHaveBeenCalled();
    });

    it('returns 400 for title exceeding 200 characters', async () => {
      const res = await request(app)
        .post('/api/tasks')
        .send({ title: 'a'.repeat(201) });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(mockClient.createTask).not.toHaveBeenCalled();
    });

    it('returns 400 for missing title', async () => {
      const res = await request(app)
        .post('/api/tasks')
        .send({ description: 'No title here' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(mockClient.createTask).not.toHaveBeenCalled();
    });

    it('returns 502 when upstream is unavailable', async () => {
      (mockClient.createTask as ReturnType<typeof vi.fn>).mockRejectedValue(
        new UpstreamUnavailableError('Task API at http://localhost:3002 is not responding')
      );

      const res = await request(app)
        .post('/api/tasks')
        .send({ title: 'Valid Task' });

      expect(res.status).toBe(502);
      expect(res.body).toEqual({
        error: 'Upstream service unavailable',
        details: 'Task API at http://localhost:3002 is not responding',
      });
    });

    it('forwards upstream error status and translates body', async () => {
      (mockClient.createTask as ReturnType<typeof vi.fn>).mockRejectedValue(
        new UpstreamErrorResponse(422, { message: 'Unprocessable entity' })
      );

      const res = await request(app)
        .post('/api/tasks')
        .send({ title: 'Valid Task' });

      expect(res.status).toBe(422);
      expect(res.body).toEqual({
        error: 'Task API error',
        details: { message: 'Unprocessable entity' },
      });
    });
  });

  describe('GET /api/tasks', () => {
    it('returns the list of tasks from upstream', async () => {
      const mockTasks = [
        { id: '1', title: 'Task A', status: 'pending' },
        { id: '2', title: 'Task B', status: 'completed' },
      ];
      (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue(mockTasks);

      const res = await request(app).get('/api/tasks');

      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockTasks);
      expect(mockClient.getTasks).toHaveBeenCalled();
    });

    it('returns empty array when upstream returns no tasks', async () => {
      (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      const res = await request(app).get('/api/tasks');

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it('returns 502 when upstream is unavailable', async () => {
      (mockClient.getTasks as ReturnType<typeof vi.fn>).mockRejectedValue(
        new UpstreamUnavailableError('Task API at http://localhost:3002 timed out after 5000ms')
      );

      const res = await request(app).get('/api/tasks');

      expect(res.status).toBe(502);
      expect(res.body).toEqual({
        error: 'Upstream service unavailable',
        details: 'Task API at http://localhost:3002 timed out after 5000ms',
      });
    });

    it('forwards upstream 500 error', async () => {
      (mockClient.getTasks as ReturnType<typeof vi.fn>).mockRejectedValue(
        new UpstreamErrorResponse(500, { error: 'Internal server error' })
      );

      const res = await request(app).get('/api/tasks');

      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        error: 'Task API error',
        details: { error: 'Internal server error' },
      });
    });
  });

  describe('PATCH /api/tasks/:id', () => {
    it('updates a task and returns the updated task', async () => {
      const mockTask = { id: 'abc-123', title: 'Task', status: 'completed' };
      (mockClient.updateTask as ReturnType<typeof vi.fn>).mockResolvedValue(mockTask);

      const res = await request(app)
        .patch('/api/tasks/abc-123')
        .send({ status: 'completed' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockTask);
      expect(mockClient.updateTask).toHaveBeenCalledWith('abc-123', { status: 'completed' });
    });

    it('returns 400 for invalid status value', async () => {
      const res = await request(app)
        .patch('/api/tasks/abc-123')
        .send({ status: 'invalid' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(mockClient.updateTask).not.toHaveBeenCalled();
    });

    it('returns 400 for missing status field', async () => {
      const res = await request(app)
        .patch('/api/tasks/abc-123')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(mockClient.updateTask).not.toHaveBeenCalled();
    });

    it('returns 400 for status set to pending', async () => {
      const res = await request(app)
        .patch('/api/tasks/abc-123')
        .send({ status: 'pending' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(mockClient.updateTask).not.toHaveBeenCalled();
    });

    it('returns 502 when upstream is unavailable', async () => {
      (mockClient.updateTask as ReturnType<typeof vi.fn>).mockRejectedValue(
        new UpstreamUnavailableError('Task API at http://localhost:3002 is not responding')
      );

      const res = await request(app)
        .patch('/api/tasks/abc-123')
        .send({ status: 'completed' });

      expect(res.status).toBe(502);
      expect(res.body).toEqual({
        error: 'Upstream service unavailable',
        details: 'Task API at http://localhost:3002 is not responding',
      });
    });

    it('forwards upstream 404 error for non-existent task', async () => {
      (mockClient.updateTask as ReturnType<typeof vi.fn>).mockRejectedValue(
        new UpstreamErrorResponse(404, { error: 'Task not found' })
      );

      const res = await request(app)
        .patch('/api/tasks/nonexistent')
        .send({ status: 'completed' });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: 'Task API error',
        details: { error: 'Task not found' },
      });
    });

    it('forwards upstream 500 error', async () => {
      (mockClient.updateTask as ReturnType<typeof vi.fn>).mockRejectedValue(
        new UpstreamErrorResponse(500, { error: 'Database error' })
      );

      const res = await request(app)
        .patch('/api/tasks/abc-123')
        .send({ status: 'completed' });

      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        error: 'Task API error',
        details: { error: 'Database error' },
      });
    });
  });

  describe('Logging', () => {
    it('logs upstream requests with [TaskProxy] prefix', async () => {
      const consoleSpy = vi.spyOn(console, 'log');
      (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      await request(app).get('/api/tasks');

      const logCalls = consoleSpy.mock.calls.map((call) => call[0]);
      expect(logCalls.some((msg: string) => msg.includes('[TaskProxy]') && msg.includes('GET /tasks'))).toBe(true);
      expect(logCalls.some((msg: string) => msg.includes('[TaskProxy]') && msg.includes('upstream responded 200'))).toBe(true);

      consoleSpy.mockRestore();
    });

    it('logs upstream unavailable errors with [TaskProxy] prefix', async () => {
      const consoleSpy = vi.spyOn(console, 'log');
      (mockClient.getTasks as ReturnType<typeof vi.fn>).mockRejectedValue(
        new UpstreamUnavailableError('Task API at http://localhost:3002 is not responding')
      );

      await request(app).get('/api/tasks');

      const logCalls = consoleSpy.mock.calls.map((call) => call[0]);
      expect(logCalls.some((msg: string) => msg.includes('[TaskProxy]') && msg.includes('Upstream unavailable'))).toBe(true);

      consoleSpy.mockRestore();
    });
  });
});
