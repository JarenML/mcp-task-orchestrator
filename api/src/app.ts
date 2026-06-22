import express, { Request, Response, NextFunction } from 'express';
import { getDatabase } from './database.js';
import tasksRouter from './routes/tasks.js';
import { setupSwagger } from './swagger.js';

const app = express();

// Request logging middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  const { method, url } = req;

  res.on('finish', () => {
    const duration = Date.now() - start;
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${method} ${url} → ${res.statusCode} (${duration}ms)`);
  });

  next();
});

// Mount Swagger UI at /docs
setupSwagger(app);

// Parse JSON request bodies
app.use(express.json());

// Handle malformed JSON parse errors (Requirement 8.9)
app.use((err: SyntaxError & { status?: number; body?: string }, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    res.status(400).json({
      error: 'Malformed JSON',
      details: err.message,
    });
    return;
  }
  next(err);
});

// Mount task routes at root level (POST /tasks, GET /tasks, PATCH /tasks/:id)
app.use('/tasks', tasksRouter);

/**
 * GET /health
 * Returns service status and database connectivity.
 * Requirement 8.10
 */
app.get('/health', (_req: Request, res: Response) => {
  let databaseStatus: 'connected' | 'disconnected' = 'disconnected';

  try {
    const db = getDatabase();
    // Run a simple query to verify connectivity
    db.prepare('SELECT 1').get();
    databaseStatus = 'connected';
  } catch {
    databaseStatus = 'disconnected';
  }

  const status = databaseStatus === 'connected' ? 'ok' : 'error';

  res.json({
    status,
    database: databaseStatus,
    timestamp: new Date().toISOString(),
  });
});

export default app;
