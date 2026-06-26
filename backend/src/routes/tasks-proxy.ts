import { Router, Request, Response, NextFunction } from 'express';
import { TaskApiClient, UpstreamUnavailableError, UpstreamErrorResponse } from '../task-api-client.js';
import { CreateTaskInputSchema, UpdateTaskInputSchema } from '../validation/schemas.js';

/**
 * Creates the Tasks Proxy router.
 * Mounts at /api/tasks and proxies all task operations to the external Task API.
 *
 * Routes:
 *   POST   /        — validate with Zod, forward to Task API, return 201
 *   GET    /        — forward to Task API, return list
 *   PATCH  /:id     — validate with Zod, forward to Task API, return updated task
 *
 * Error handling:
 *   - UpstreamUnavailableError → 502 { error, details }
 *   - UpstreamErrorResponse → forward statusCode with translated error format
 *   - Zod validation failure → passed to next() for global error handler
 */
export function createTasksProxyRouter(client: TaskApiClient): Router {
  const router = Router();

  /**
   * POST /api/tasks
   * Validates input with Zod, forwards to Task API, returns 201 with created task.
   */
  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    const result = CreateTaskInputSchema.safeParse(req.body);
    if (!result.success) {
      return next(result.error);
    }

    try {
      console.log(`[TaskProxy] POST /tasks - forwarding request`);
      const task = await client.createTask(result.data);
      console.log(`[TaskProxy] POST /tasks - upstream responded 201`);
      res.status(201).json(task);
    } catch (error) {
      handleUpstreamError(error, res);
    }
  });

  /**
   * GET /api/tasks
   * Forwards to Task API, returns list of tasks.
   */
  router.get('/', async (_req: Request, res: Response) => {
    try {
      console.log(`[TaskProxy] GET /tasks - forwarding request`);
      const tasks = await client.getTasks();
      console.log(`[TaskProxy] GET /tasks - upstream responded 200`);
      res.status(200).json(tasks);
    } catch (error) {
      handleUpstreamError(error, res);
    }
  });

  /**
   * PATCH /api/tasks/:id
   * Validates input with Zod, forwards to Task API, returns updated task.
   */
  router.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
    const result = UpdateTaskInputSchema.safeParse(req.body);
    if (!result.success) {
      return next(result.error);
    }

    try {
      const { id } = req.params;
      console.log(`[TaskProxy] PATCH /tasks/${id} - forwarding request`);
      const task = await client.updateTask(id, result.data);
      console.log(`[TaskProxy] PATCH /tasks/${id} - upstream responded 200`);
      res.status(200).json(task);
    } catch (error) {
      handleUpstreamError(error, res);
    }
  });

  return router;
}

/**
 * Handles upstream errors from the Task API client.
 * Translates UpstreamUnavailableError to 502 and UpstreamErrorResponse
 * to the same status code with a consistent error format.
 */
function handleUpstreamError(error: unknown, res: Response): void {
  if (error instanceof UpstreamUnavailableError) {
    console.log(`[TaskProxy] Upstream unavailable: ${error.message}`);
    res.status(502).json({
      error: 'Upstream service unavailable',
      details: error.message,
    });
    return;
  }

  if (error instanceof UpstreamErrorResponse) {
    console.log(`[TaskProxy] Upstream error: status ${error.statusCode}`);
    res.status(error.statusCode).json({
      error: 'Task API error',
      details: error.body,
    });
    return;
  }

  // Unknown error — should not happen, but handle gracefully
  console.log(`[TaskProxy] Unexpected error: ${error instanceof Error ? error.message : 'unknown'}`);
  res.status(500).json({
    error: 'Internal server error',
    details: 'An unexpected error occurred in the task proxy',
  });
}
