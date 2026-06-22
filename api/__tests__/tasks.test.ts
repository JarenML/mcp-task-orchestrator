import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { initializeDatabase, getDatabase } from '../src/database.js';
import tasksRouter from '../src/routes/tasks.js';

/**
 * Creates a test Express app with the tasks router mounted.
 */
function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/tasks', tasksRouter);
  return app;
}

describe('POST /tasks', () => {
  let testDir: string;
  let app: express.Express;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-tasks-test-'));
    process.env.DATABASE_PATH = path.join(testDir, 'test.db');
    initializeDatabase();
    app = createTestApp();
  });

  afterEach(() => {
    try {
      getDatabase().close();
    } catch { /* ignore */ }
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should create a task with title only and return 201', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'My first task' })
      .expect(201);

    expect(res.body).toMatchObject({
      title: 'My first task',
      description: null,
      status: 'pending',
      completedAt: null,
    });
    expect(res.body.id).toBeDefined();
    expect(res.body.createdAt).toBeDefined();
    // Verify ISO 8601 format
    expect(new Date(res.body.createdAt).toISOString()).toBe(res.body.createdAt);
  });

  it('should create a task with title and description', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'Task with desc', description: 'A detailed description' })
      .expect(201);

    expect(res.body.title).toBe('Task with desc');
    expect(res.body.description).toBe('A detailed description');
  });

  it('should return 400 when title is missing', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({})
      .expect(400);

    expect(res.body.error).toBe('Validation failed');
    expect(res.body.details).toBeDefined();
  });

  it('should return 400 when title is empty string', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: '' })
      .expect(400);

    expect(res.body.error).toBe('Validation failed');
  });

  it('should return 400 when title exceeds 255 characters', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'a'.repeat(256) })
      .expect(400);

    expect(res.body.error).toBe('Validation failed');
  });

  it('should accept a title with exactly 255 characters', async () => {
    const title = 'a'.repeat(255);
    const res = await request(app)
      .post('/tasks')
      .send({ title })
      .expect(201);

    expect(res.body.title).toBe(title);
  });

  it('should generate a UUID for the task id', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'UUID test' })
      .expect(201);

    // UUID v4 format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    expect(res.body.id).toMatch(uuidRegex);
  });
});

describe('GET /tasks', () => {
  let testDir: string;
  let app: express.Express;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-tasks-test-'));
    process.env.DATABASE_PATH = path.join(testDir, 'test.db');
    initializeDatabase();
    app = createTestApp();
  });

  afterEach(() => {
    try {
      getDatabase().close();
    } catch { /* ignore */ }
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should return empty tasks array when no tasks exist', async () => {
    const res = await request(app)
      .get('/tasks')
      .expect(200);

    expect(res.body.tasks).toEqual([]);
  });

  it('should return all tasks ordered by createdAt DESC', async () => {
    // Create tasks with slight delay to ensure different timestamps
    await request(app).post('/tasks').send({ title: 'First task' });
    await request(app).post('/tasks').send({ title: 'Second task' });
    await request(app).post('/tasks').send({ title: 'Third task' });

    const res = await request(app)
      .get('/tasks')
      .expect(200);

    expect(res.body.tasks).toHaveLength(3);
    // Newest first
    expect(res.body.tasks[0].title).toBe('Third task');
    expect(res.body.tasks[1].title).toBe('Second task');
    expect(res.body.tasks[2].title).toBe('First task');
  });

  it('should return tasks with correct field mapping', async () => {
    await request(app).post('/tasks').send({ title: 'Field test', description: 'desc' });

    const res = await request(app)
      .get('/tasks')
      .expect(200);

    const task = res.body.tasks[0];
    expect(task).toHaveProperty('id');
    expect(task).toHaveProperty('title', 'Field test');
    expect(task).toHaveProperty('description', 'desc');
    expect(task).toHaveProperty('status', 'pending');
    expect(task).toHaveProperty('createdAt');
    expect(task).toHaveProperty('completedAt');
  });
});

describe('PATCH /tasks/:id', () => {
  let testDir: string;
  let app: express.Express;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-tasks-test-'));
    process.env.DATABASE_PATH = path.join(testDir, 'test.db');
    initializeDatabase();
    app = createTestApp();
  });

  afterEach(() => {
    try {
      getDatabase().close();
    } catch { /* ignore */ }
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should complete a pending task and return updated object', async () => {
    const createRes = await request(app)
      .post('/tasks')
      .send({ title: 'Complete me' });
    const taskId = createRes.body.id;

    const res = await request(app)
      .patch(`/tasks/${taskId}`)
      .send({ status: 'completed' })
      .expect(200);

    expect(res.body.id).toBe(taskId);
    expect(res.body.status).toBe('completed');
    expect(res.body.completedAt).toBeDefined();
    expect(new Date(res.body.completedAt).toISOString()).toBe(res.body.completedAt);
  });

  it('should return 404 for non-existent task id', async () => {
    const res = await request(app)
      .patch('/tasks/00000000-0000-4000-8000-000000000000')
      .send({ status: 'completed' })
      .expect(404);

    expect(res.body.error).toBe('Task not found');
  });

  it('should return 400 for invalid status value', async () => {
    const createRes = await request(app)
      .post('/tasks')
      .send({ title: 'Bad status' });
    const taskId = createRes.body.id;

    const res = await request(app)
      .patch(`/tasks/${taskId}`)
      .send({ status: 'cancelled' })
      .expect(400);

    expect(res.body.error).toBe('Validation failed');
  });

  it('should return 400 when body is empty', async () => {
    const createRes = await request(app)
      .post('/tasks')
      .send({ title: 'No body' });
    const taskId = createRes.body.id;

    const res = await request(app)
      .patch(`/tasks/${taskId}`)
      .send({})
      .expect(400);

    expect(res.body.error).toBe('Validation failed');
  });

  it('should persist the completion in the database', async () => {
    const createRes = await request(app)
      .post('/tasks')
      .send({ title: 'Persist test' });
    const taskId = createRes.body.id;

    await request(app)
      .patch(`/tasks/${taskId}`)
      .send({ status: 'completed' });

    // Verify via GET
    const listRes = await request(app).get('/tasks');
    const task = listRes.body.tasks.find((t: { id: string }) => t.id === taskId);
    expect(task.status).toBe('completed');
    expect(task.completedAt).toBeDefined();
  });
});
