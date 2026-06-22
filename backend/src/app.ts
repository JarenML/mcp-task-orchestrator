import express, { Request, Response } from 'express';
import { Orchestrator } from './orchestrator.js';

/**
 * Creates and configures the Express application with the SSE chat endpoint.
 * Requires an Orchestrator instance for handling chat logic.
 */
export function createApp(orchestrator: Orchestrator): express.Application {
  const app = express();

  // JSON body parsing
  app.use(express.json());

  // CORS headers for development (allow all origins)
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  // Handle CORS preflight
  app.options('*', (_req, res) => {
    res.sendStatus(204);
  });

  /**
   * POST /api/chat
   * Accepts { message: string, sessionId?: string }
   * Responds with an SSE stream of token/done/error events.
   */
  app.post('/api/chat', async (req: Request, res: Response) => {
    const { message, sessionId } = req.body;

    // Validate request body
    if (!message || typeof message !== 'string' || message.trim() === '') {
      res.status(400).json({ error: 'message must be a non-empty string' });
      return;
    }

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    try {
      const result = await orchestrator.chat(message, sessionId);

      // Send the response as a token event (single chunk for now since no LLM streaming)
      // SSE requires multi-line data to have each line prefixed with "data: "
      const lines = result.response.split('\n');
      const sseData = lines.map(line => `data: ${line}`).join('\n');
      res.write(`event: token\n${sseData}\n\n`);

      // Send done event with sessionId
      res.write(`event: done\ndata: ${JSON.stringify({ sessionId: result.sessionId })}\n\n`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'An unexpected error occurred';
      res.write(`event: error\ndata: ${JSON.stringify({ error: errorMessage })}\n\n`);
    } finally {
      res.end();
    }
  });

  return app;
}
