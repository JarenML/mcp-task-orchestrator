import { Router, Request, Response } from 'express';
import { Orchestrator } from '../orchestrator/index.js';

export interface ChatDependencies {
  orchestrator: Orchestrator;
}

/**
 * Chat routes — delegates to the Orchestrator for LLM + tool execution.
 * The orchestrator is just one component used by this route, not the backbone.
 */
export function createChatRouter(deps: ChatDependencies): Router {
  const router = Router();

  /**
   * POST /chat
   * Accepts { message: string, sessionId?: string }
   * Responds with an SSE stream of token/done/error events.
   */
  router.post('/chat', async (req: Request, res: Response) => {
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
      const result = await deps.orchestrator.chatStream(message, sessionId, (token: string) => {
        // Stream each token as an SSE event in real-time
        const lines = token.split('\n');
        const sseData = lines.map(line => `data: ${line}`).join('\n');
        res.write(`event: token\n${sseData}\n\n`);
      });

      // Send done event with sessionId
      res.write(`event: done\ndata: ${JSON.stringify({ sessionId: result.sessionId })}\n\n`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'An unexpected error occurred';
      res.write(`event: error\ndata: ${JSON.stringify({ error: errorMessage })}\n\n`);
    } finally {
      res.end();
    }
  });

  return router;
}
