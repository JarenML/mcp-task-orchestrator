import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { initializeDatabase, getDatabase } from '../src/database.js';
import app from '../src/app.js';

describe('app - GET /health', () => {
  let testDir: string;
  let testDbPath: string;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-app-test-'));
    testDbPath = path.join(testDir, 'test-tasks.db');
    process.env.DATABASE_PATH = testDbPath;
    initializeDatabase();
  });

  afterEach(() => {
    try {
      const db = getDatabase();
      db.close();
    } catch {
      // Database might not be initialized
    }
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should return 200 with ok status when database is connected', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
    expect(res.body.timestamp).toBeDefined();
    // Verify timestamp is valid ISO 8601
    expect(new Date(res.body.timestamp).toISOString()).toBe(res.body.timestamp);
  });

  it('should include a valid ISO 8601 timestamp', async () => {
    const before = new Date().toISOString();
    const res = await request(app).get('/health');
    const after = new Date().toISOString();

    expect(res.body.timestamp >= before).toBe(true);
    expect(res.body.timestamp <= after).toBe(true);
  });
});

describe('app - JSON parse error handling', () => {
  let testDir: string;
  let testDbPath: string;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-app-test-'));
    testDbPath = path.join(testDir, 'test-tasks.db');
    process.env.DATABASE_PATH = testDbPath;
    initializeDatabase();
  });

  afterEach(() => {
    try {
      const db = getDatabase();
      db.close();
    } catch {
      // Database might not be initialized
    }
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should return 400 for malformed JSON body', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Content-Type', 'application/json')
      .send('{ invalid json }');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Malformed JSON');
    expect(res.body.details).toBeDefined();
  });

  it('should return 400 for incomplete JSON body', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Content-Type', 'application/json')
      .send('{"title": "test"');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Malformed JSON');
  });
});

describe('app - Express setup', () => {
  let testDir: string;
  let testDbPath: string;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-app-test-'));
    testDbPath = path.join(testDir, 'test-tasks.db');
    process.env.DATABASE_PATH = testDbPath;
    initializeDatabase();
  });

  afterEach(() => {
    try {
      const db = getDatabase();
      db.close();
    } catch {
      // Database might not be initialized
    }
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should parse valid JSON bodies correctly', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ title: 'Test task' }));

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Test task');
  });

  it('should mount tasks router at /tasks', async () => {
    const res = await request(app).get('/tasks');

    expect(res.status).toBe(200);
    expect(res.body.tasks).toBeDefined();
    expect(Array.isArray(res.body.tasks)).toBe(true);
  });
});
