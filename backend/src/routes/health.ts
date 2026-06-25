import { Router, Request, Response } from 'express';
import { McpClient } from '../orchestrator/index.js';

export interface HealthDependencies {
  mcpClient: McpClient;
  startedAt: Date;
}

/**
 * Health & status routes for the backend service.
 * Provides observability into the service state independent of the orchestrator.
 */
export function createHealthRouter(deps: HealthDependencies): Router {
  const router = Router();

  /**
   * GET /health
   * Quick liveness check. Returns 200 if the process is running.
   */
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * GET /status
   * Detailed readiness check. Reports uptime and dependency states.
   */
  router.get('/status', (_req: Request, res: Response) => {
    const uptimeMs = Date.now() - deps.startedAt.getTime();

    res.json({
      service: 'backend',
      version: '1.0.0',
      uptime: formatUptime(uptimeMs),
      uptimeMs,
      dependencies: {
        mcp: {
          connected: deps.mcpClient.isConnected(),
          url: undefined, // Don't leak internal URLs
        },
      },
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}

function formatUptime(ms: number): string {
  const seconds = Math.floor(ms / 1000) % 60;
  const minutes = Math.floor(ms / 60_000) % 60;
  const hours = Math.floor(ms / 3_600_000);
  return `${hours}h ${minutes}m ${seconds}s`;
}
