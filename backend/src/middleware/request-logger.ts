import { Request, Response, NextFunction } from 'express';

/**
 * Request logging middleware.
 * Logs each request with: ISO timestamp, HTTP method, path, status code, and duration in ms.
 *
 * Example output: 2024-01-15T10:30:00.000Z GET /api/notes 200 15ms
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    const timestamp = new Date().toISOString();
    console.log(`${timestamp} ${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
  });

  next();
}
