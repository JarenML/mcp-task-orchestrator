import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDashboardRouter } from '../src/routes/dashboard.js';
import { TaskApiClient, UpstreamUnavailableError, UpstreamErrorResponse } from '../src/task-api-client.js';
import * as notesDb from '../src/notes-database.js';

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
 * Creates a minimal Express app with the dashboard router for integration testing.
 */
function createTestApp(client: TaskApiClient): express.Application {
  const app = express();
  app.use(express.json());
  app.use('/api/dashboard', createDashboardRouter(client));
  return app;
}

/**
 * Helper to create a mock note with given properties.
 */
function createMockNote(overrides: Partial<notesDb.Note> = {}): notesDb.Note {
  return {
    id: overrides.id ?? 'note-1',
    title: overrides.title ?? 'Test Note',
    content: overrides.content ?? 'Test content',
    tags: overrides.tags ?? [],
    createdAt: overrides.createdAt ?? '2024-01-01 12:00:00',
    updatedAt: overrides.updatedAt ?? '2024-01-01 12:00:00',
  };
}

/**
 * Helper to create a mock task with given properties.
 */
function createMockTask(overrides: Record<string, unknown> = {}) {
  return {
    id: overrides.id ?? 'task-1',
    title: overrides.title ?? 'Test Task',
    description: overrides.description ?? null,
    status: overrides.status ?? 'pending',
    createdAt: overrides.createdAt ?? '2024-01-01 12:00:00',
    completedAt: overrides.completedAt ?? null,
  };
}

describe('Dashboard Routes - Integration Tests', () => {
  let app: express.Application;
  let mockClient: TaskApiClient;

  beforeEach(() => {
    mockClient = createMockClient();
    app = createTestApp(mockClient);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('GET /api/dashboard', () => {
    describe('Both sources available', () => {
      it('returns combined notes and tasks data', async () => {
        const mockNotes = [
          createMockNote({ id: 'n1', title: 'Note 1', createdAt: '2024-01-03 12:00:00' }),
          createMockNote({ id: 'n2', title: 'Note 2', createdAt: '2024-01-02 12:00:00' }),
        ];
        const mockTasks = [
          createMockTask({ id: 't1', title: 'Task 1', status: 'pending', createdAt: '2024-01-03 12:00:00' }),
          createMockTask({ id: 't2', title: 'Task 2', status: 'completed', createdAt: '2024-01-02 12:00:00' }),
          createMockTask({ id: 't3', title: 'Task 3', status: 'pending', createdAt: '2024-01-01 12:00:00' }),
        ];

        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue(mockNotes);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue(mockTasks);

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body.notes.total).toBe(2);
        expect(res.body.notes.recent).toHaveLength(2);
        expect(res.body.tasks.total).toBe(3);
        expect(res.body.tasks.pending).toBe(2);
        expect(res.body.tasks.completed).toBe(1);
        expect(res.body.tasks.recent).toHaveLength(3);
        expect(res.body.tasks.available).toBe(true);
      });

      it('returns tasks sorted by createdAt descending', async () => {
        const mockTasks = [
          createMockTask({ id: 't1', title: 'Old', createdAt: '2024-01-01 12:00:00' }),
          createMockTask({ id: 't2', title: 'New', createdAt: '2024-01-03 12:00:00' }),
          createMockTask({ id: 't3', title: 'Mid', createdAt: '2024-01-02 12:00:00' }),
        ];

        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue([]);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue(mockTasks);

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body.tasks.recent[0].title).toBe('New');
        expect(res.body.tasks.recent[1].title).toBe('Mid');
        expect(res.body.tasks.recent[2].title).toBe('Old');
      });
    });

    describe('Task API unavailable (graceful degradation)', () => {
      it('returns notes with tasks.available false when UpstreamUnavailableError', async () => {
        const mockNotes = [
          createMockNote({ id: 'n1', title: 'Note 1' }),
        ];

        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue(mockNotes);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockRejectedValue(
          new UpstreamUnavailableError('Task API at http://localhost:3002 is not responding')
        );

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body.notes.total).toBe(1);
        expect(res.body.notes.recent).toHaveLength(1);
        expect(res.body.tasks.available).toBe(false);
        expect(res.body.tasks.total).toBe(0);
        expect(res.body.tasks.pending).toBe(0);
        expect(res.body.tasks.completed).toBe(0);
        expect(res.body.tasks.recent).toEqual([]);
      });

      it('returns notes with tasks.available false when UpstreamErrorResponse', async () => {
        const mockNotes = [
          createMockNote({ id: 'n1', title: 'Note 1' }),
        ];

        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue(mockNotes);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockRejectedValue(
          new UpstreamErrorResponse(500, { error: 'Internal server error' })
        );

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body.notes.total).toBe(1);
        expect(res.body.notes.recent).toHaveLength(1);
        expect(res.body.tasks.available).toBe(false);
        expect(res.body.tasks.total).toBe(0);
        expect(res.body.tasks.pending).toBe(0);
        expect(res.body.tasks.completed).toBe(0);
        expect(res.body.tasks.recent).toEqual([]);
      });

      it('handles generic errors from Task API gracefully', async () => {
        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue([]);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockRejectedValue(
          new Error('Network failure')
        );

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body.tasks.available).toBe(false);
        expect(res.body.tasks.total).toBe(0);
        expect(res.body.tasks.recent).toEqual([]);
      });
    });

    describe('Empty databases', () => {
      it('returns zero counts and empty arrays when no data', async () => {
        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue([]);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue([]);

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
          notes: {
            total: 0,
            recent: [],
          },
          tasks: {
            total: 0,
            pending: 0,
            completed: 0,
            recent: [],
            available: true,
          },
        });
      });
    });

    describe('More than 5 items (verify limit)', () => {
      it('limits notes to 5 most recent', async () => {
        const mockNotes = Array.from({ length: 8 }, (_, i) =>
          createMockNote({
            id: `n${i + 1}`,
            title: `Note ${i + 1}`,
            createdAt: `2024-01-${String(8 - i).padStart(2, '0')} 12:00:00`,
          })
        );

        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue(mockNotes);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue([]);

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body.notes.total).toBe(8);
        expect(res.body.notes.recent).toHaveLength(5);
        // Since getAllNotes already returns ordered by createdAt desc,
        // the first 5 should be the most recent
        expect(res.body.notes.recent[0].id).toBe('n1');
        expect(res.body.notes.recent[4].id).toBe('n5');
      });

      it('limits tasks to 5 most recent', async () => {
        const mockTasks = Array.from({ length: 7 }, (_, i) =>
          createMockTask({
            id: `t${i + 1}`,
            title: `Task ${i + 1}`,
            status: i % 2 === 0 ? 'pending' : 'completed',
            createdAt: `2024-01-${String(7 - i).padStart(2, '0')} 12:00:00`,
          })
        );

        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue([]);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue(mockTasks);

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body.tasks.total).toBe(7);
        expect(res.body.tasks.recent).toHaveLength(5);
        // Tasks should be sorted by createdAt desc, so the most recent 5
        expect(res.body.tasks.recent[0].id).toBe('t1');
        expect(res.body.tasks.recent[4].id).toBe('t5');
      });

      it('still counts all items for total even when limiting recent', async () => {
        const mockNotes = Array.from({ length: 10 }, (_, i) =>
          createMockNote({
            id: `n${i + 1}`,
            title: `Note ${i + 1}`,
            createdAt: `2024-01-${String(10 - i).padStart(2, '0')} 12:00:00`,
          })
        );
        const mockTasks = Array.from({ length: 12 }, (_, i) =>
          createMockTask({
            id: `t${i + 1}`,
            title: `Task ${i + 1}`,
            status: 'pending',
            createdAt: `2024-01-${String(12 - i).padStart(2, '0')} 12:00:00`,
          })
        );

        vi.spyOn(notesDb, 'getAllNotes').mockReturnValue(mockNotes);
        (mockClient.getTasks as ReturnType<typeof vi.fn>).mockResolvedValue(mockTasks);

        const res = await request(app).get('/api/dashboard');

        expect(res.status).toBe(200);
        expect(res.body.notes.total).toBe(10);
        expect(res.body.notes.recent).toHaveLength(5);
        expect(res.body.tasks.total).toBe(12);
        expect(res.body.tasks.pending).toBe(12);
        expect(res.body.tasks.completed).toBe(0);
        expect(res.body.tasks.recent).toHaveLength(5);
      });
    });
  });
});
