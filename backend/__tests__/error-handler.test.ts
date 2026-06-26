import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { ZodError, ZodIssue, ZodIssueCode } from 'zod';
import { errorHandler } from '../src/middleware/error-handler.js';

/**
 * Creates a minimal Express app with:
 * - JSON body parser
 * - A test route that triggers the given error
 * - The error handler middleware at the end
 */
function createTestApp(triggerError?: (req: express.Request, res: express.Response, next: express.NextFunction) => void) {
  const app = express();
  app.use(express.json());

  if (triggerError) {
    app.post('/test', triggerError);
    app.get('/test', triggerError);
  }

  // Route that accepts a JSON body (for malformed JSON tests)
  app.post('/json', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use(errorHandler);
  return app;
}

describe('errorHandler middleware', () => {
  describe('Malformed JSON handling', () => {
    it('should return 400 with "Malformed JSON" for invalid JSON body', async () => {
      const app = createTestApp();

      const response = await request(app)
        .post('/json')
        .set('Content-Type', 'application/json')
        .send('{ invalid json }');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Malformed JSON');
      expect(typeof response.body.details).toBe('string');
      expect(response.body.details.length).toBeGreaterThan(0);
    });

    it('should return 400 with "Malformed JSON" for truncated JSON', async () => {
      const app = createTestApp();

      const response = await request(app)
        .post('/json')
        .set('Content-Type', 'application/json')
        .send('{"title": "test"');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Malformed JSON');
      expect(typeof response.body.details).toBe('string');
    });
  });

  describe('Zod validation error handling', () => {
    it('should return 400 with "Validation failed" and field-level details', async () => {
      const zodIssues: ZodIssue[] = [
        {
          code: ZodIssueCode.too_small,
          minimum: 1,
          type: 'string',
          inclusive: true,
          exact: false,
          message: 'Title is required',
          path: ['title'],
        },
      ];
      const zodError = new ZodError(zodIssues);

      const app = createTestApp((_req, _res, next) => {
        next(zodError);
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation failed');
      expect(response.body.details).toEqual([
        { field: 'title', message: 'Title is required' },
      ]);
    });

    it('should handle multiple field errors', async () => {
      const zodIssues: ZodIssue[] = [
        {
          code: ZodIssueCode.too_small,
          minimum: 1,
          type: 'string',
          inclusive: true,
          exact: false,
          message: 'Title is required',
          path: ['title'],
        },
        {
          code: ZodIssueCode.invalid_type,
          expected: 'array',
          received: 'string',
          message: 'Expected array, received string',
          path: ['tags'],
        },
      ];
      const zodError = new ZodError(zodIssues);

      const app = createTestApp((_req, _res, next) => {
        next(zodError);
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation failed');
      expect(response.body.details).toHaveLength(2);
      expect(response.body.details[0]).toEqual({ field: 'title', message: 'Title is required' });
      expect(response.body.details[1]).toEqual({ field: 'tags', message: 'Expected array, received string' });
    });

    it('should handle nested path fields', async () => {
      const zodIssues: ZodIssue[] = [
        {
          code: ZodIssueCode.invalid_type,
          expected: 'string',
          received: 'number',
          message: 'Expected string',
          path: ['address', 'street'],
        },
      ];
      const zodError = new ZodError(zodIssues);

      const app = createTestApp((_req, _res, next) => {
        next(zodError);
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(400);
      expect(response.body.details).toEqual([
        { field: 'address.street', message: 'Expected string' },
      ]);
    });
  });

  describe('Generic error handling', () => {
    it('should return 500 with "Internal server error" for unknown errors', async () => {
      const app = createTestApp((_req, _res, next) => {
        next(new Error('Something went wrong'));
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Internal server error');
      expect(typeof response.body.details).toBe('string');
    });

    it('should not expose error details in production', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const app = createTestApp((_req, _res, next) => {
        next(new Error('Secret database password exposed'));
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Internal server error');
      expect(response.body.details).toBe('An unexpected error occurred');
      expect(response.body.details).not.toContain('Secret');

      process.env.NODE_ENV = originalEnv;
    });

    it('should expose error message in non-production', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      const app = createTestApp((_req, _res, next) => {
        next(new Error('Detailed error info'));
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(500);
      expect(response.body.details).toBe('Detailed error info');

      process.env.NODE_ENV = originalEnv;
    });

    it('should handle non-Error objects thrown', async () => {
      const app = createTestApp((_req, _res, next) => {
        next('string error');
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Internal server error');
      expect(response.body.details).toBe('An unexpected error occurred');
    });
  });

  describe('Response format', () => {
    it('should always return { error, details } structure', async () => {
      const app = createTestApp((_req, _res, next) => {
        next(new Error('test'));
      });

      const response = await request(app).get('/test');

      expect(response.body).toHaveProperty('error');
      expect(response.body).toHaveProperty('details');
      expect(Object.keys(response.body)).toHaveLength(2);
    });
  });
});
