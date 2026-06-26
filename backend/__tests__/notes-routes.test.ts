import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createNotesRouter } from '../src/routes/notes.js';
import {
  initializeNotesDatabase,
  closeNotesDatabase,
} from '../src/notes-database.js';
import { errorHandler } from '../src/middleware/error-handler.js';

/**
 * Creates a minimal Express app with the notes router and error handler
 * for integration testing.
 */
function createTestApp(): express.Application {
  const app = express();
  app.use(express.json());
  app.use('/api/notes', createNotesRouter());
  app.use(errorHandler);
  return app;
}

describe('Notes Routes - Integration Tests', () => {
  let app: express.Application;

  beforeEach(() => {
    // Use in-memory SQLite database for tests
    initializeNotesDatabase(':memory:');
    app = createTestApp();
  });

  afterEach(() => {
    closeNotesDatabase();
  });

  describe('POST /api/notes', () => {
    it('creates a note and returns 201 with the created note', async () => {
      const input = { title: 'Test Note', content: 'Some content', tags: ['tag1', 'tag2'] };

      const res = await request(app).post('/api/notes').send(input);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        title: 'Test Note',
        content: 'Some content',
        tags: ['tag1', 'tag2'],
      });
      expect(res.body.id).toBeDefined();
      expect(res.body.createdAt).toBeDefined();
      expect(res.body.updatedAt).toBeDefined();
    });

    it('creates a note with empty tags when tags not provided', async () => {
      const input = { title: 'No Tags', content: 'Content here' };

      const res = await request(app).post('/api/notes').send(input);

      expect(res.status).toBe(201);
      expect(res.body.tags).toEqual([]);
    });

    it('returns 400 for empty title', async () => {
      const input = { title: '', content: 'Content' };

      const res = await request(app).post('/api/notes').send(input);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('returns 400 for whitespace-only title', async () => {
      const input = { title: '   ', content: 'Content' };

      const res = await request(app).post('/api/notes').send(input);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('returns 400 for title exceeding 200 characters', async () => {
      const input = { title: 'a'.repeat(201), content: 'Content' };

      const res = await request(app).post('/api/notes').send(input);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('returns 400 for missing content field', async () => {
      const input = { title: 'Valid Title' };

      const res = await request(app).post('/api/notes').send(input);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });
  });

  describe('GET /api/notes', () => {
    it('returns empty array when no notes exist', async () => {
      const res = await request(app).get('/api/notes');

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it('returns all notes ordered by createdAt descending', async () => {
      await request(app).post('/api/notes').send({ title: 'First', content: 'A' });
      await request(app).post('/api/notes').send({ title: 'Second', content: 'B' });
      await request(app).post('/api/notes').send({ title: 'Third', content: 'C' });

      const res = await request(app).get('/api/notes');

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(3);
      // Verify ordering: each note's createdAt should be >= the next one's
      for (let i = 0; i < res.body.length - 1; i++) {
        expect(res.body[i].createdAt >= res.body[i + 1].createdAt).toBe(true);
      }
    });
  });

  describe('GET /api/notes/:id', () => {
    it('returns a note by ID', async () => {
      const createRes = await request(app)
        .post('/api/notes')
        .send({ title: 'Find Me', content: 'Here I am' });

      const res = await request(app).get(`/api/notes/${createRes.body.id}`);

      expect(res.status).toBe(200);
      expect(res.body.title).toBe('Find Me');
      expect(res.body.content).toBe('Here I am');
    });

    it('returns 404 for non-existent ID', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const res = await request(app).get(`/api/notes/${fakeId}`);

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: 'Note not found',
        details: `No note found with id: ${fakeId}`,
      });
    });
  });

  describe('PATCH /api/notes/:id', () => {
    it('updates title and returns the updated note', async () => {
      const createRes = await request(app)
        .post('/api/notes')
        .send({ title: 'Original', content: 'Content', tags: ['old'] });

      const res = await request(app)
        .patch(`/api/notes/${createRes.body.id}`)
        .send({ title: 'Updated Title' });

      expect(res.status).toBe(200);
      expect(res.body.title).toBe('Updated Title');
      expect(res.body.content).toBe('Content');
      expect(res.body.tags).toEqual(['old']);
    });

    it('updates content and tags without changing title', async () => {
      const createRes = await request(app)
        .post('/api/notes')
        .send({ title: 'Keep Title', content: 'Old content', tags: ['a'] });

      const res = await request(app)
        .patch(`/api/notes/${createRes.body.id}`)
        .send({ content: 'New content', tags: ['b', 'c'] });

      expect(res.status).toBe(200);
      expect(res.body.title).toBe('Keep Title');
      expect(res.body.content).toBe('New content');
      expect(res.body.tags).toEqual(['b', 'c']);
    });

    it('returns 404 for non-existent ID', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const res = await request(app)
        .patch(`/api/notes/${fakeId}`)
        .send({ title: 'Nope' });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: 'Note not found',
        details: `No note found with id: ${fakeId}`,
      });
    });

    it('returns 400 for invalid title (whitespace-only)', async () => {
      const createRes = await request(app)
        .post('/api/notes')
        .send({ title: 'Valid', content: 'Content' });

      const res = await request(app)
        .patch(`/api/notes/${createRes.body.id}`)
        .send({ title: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });

    it('returns 400 for title exceeding 200 characters', async () => {
      const createRes = await request(app)
        .post('/api/notes')
        .send({ title: 'Valid', content: 'Content' });

      const res = await request(app)
        .patch(`/api/notes/${createRes.body.id}`)
        .send({ title: 'x'.repeat(201) });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    });
  });

  describe('DELETE /api/notes/:id', () => {
    it('deletes a note and returns 204', async () => {
      const createRes = await request(app)
        .post('/api/notes')
        .send({ title: 'To Delete', content: 'Goodbye' });

      const res = await request(app).delete(`/api/notes/${createRes.body.id}`);

      expect(res.status).toBe(204);
      expect(res.body).toEqual({});
    });

    it('returns 404 for non-existent ID', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const res = await request(app).delete(`/api/notes/${fakeId}`);

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: 'Note not found',
        details: `No note found with id: ${fakeId}`,
      });
    });

    it('confirms note is gone after deletion', async () => {
      const createRes = await request(app)
        .post('/api/notes')
        .send({ title: 'Delete Me', content: 'Poof' });

      await request(app).delete(`/api/notes/${createRes.body.id}`);

      const getRes = await request(app).get(`/api/notes/${createRes.body.id}`);
      expect(getRes.status).toBe(404);
    });
  });
});
