import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { getDatabase } from '../database.js';

/**
 * Zod schema for POST /tasks request body.
 * Title is required (1-255 chars), description is optional.
 */
const createTaskSchema = z.object({
  title: z.string().min(1, 'Title is required and must be at least 1 character').max(255, 'Title must be at most 255 characters'),
  description: z.string().optional(),
});

/**
 * Zod schema for PATCH /tasks/:id request body.
 * Only allows setting status to "completed".
 */
const updateTaskSchema = z.object({
  status: z.literal('completed', {
    errorMap: () => ({ message: 'Status must be "completed"' }),
  }),
});

const router = Router();

/**
 * POST /tasks
 * Creates a new task with a UUID, status "pending", and createdAt timestamp.
 * Returns 201 with the full task object.
 */
router.post('/', (req: Request, res: Response) => {
  const parseResult = createTaskSchema.safeParse(req.body);

  if (!parseResult.success) {
    res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  const { title, description } = parseResult.data;
  const id = uuidv4();
  const createdAt = new Date().toISOString();

  const db = getDatabase();
  db.prepare(
    'INSERT INTO tasks (id, title, description, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, title, description ?? null, 'pending', createdAt, null);

  res.status(201).json({
    id,
    title,
    description: description ?? null,
    status: 'pending',
    createdAt,
    completedAt: null,
  });
});

/**
 * GET /tasks
 * Returns all tasks ordered by created_at DESC (newest first).
 */
router.get('/', (_req: Request, res: Response) => {
  const db = getDatabase();
  const rows = db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all() as Array<{
    id: string;
    title: string;
    description: string | null;
    status: string;
    created_at: string;
    completed_at: string | null;
  }>;

  const tasks = rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  }));

  res.json({ tasks });
});

/**
 * PATCH /tasks/:id
 * Updates a task's status to "completed" and sets completedAt.
 * Returns 404 if the task is not found.
 */
router.patch('/:id', (req: Request, res: Response) => {
  const { id } = req.params;

  const parseResult = updateTaskSchema.safeParse(req.body);

  if (!parseResult.success) {
    res.status(400).json({
      error: 'Validation failed',
      details: parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  const db = getDatabase();

  // Check if task exists
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as {
    id: string;
    title: string;
    description: string | null;
    status: string;
    created_at: string;
    completed_at: string | null;
  } | undefined;

  if (!existing) {
    res.status(404).json({
      error: 'Task not found',
      details: `No task found with id: ${id}`,
    });
    return;
  }

  const completedAt = new Date().toISOString();
  db.prepare('UPDATE tasks SET status = ?, completed_at = ? WHERE id = ?').run('completed', completedAt, id);

  res.json({
    id: existing.id,
    title: existing.title,
    description: existing.description,
    status: 'completed',
    createdAt: existing.created_at,
    completedAt,
  });
});

export default router;
