import { Router, Request, Response } from 'express';
import { TaskApiClient, UpstreamUnavailableError, UpstreamErrorResponse } from '../task-api-client.js';
import { getAllNotes, Note } from '../notes-database.js';

/**
 * Task shape returned from the Task API.
 */
interface Task {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  createdAt?: string;
  created_at?: string;
  completedAt?: string | null;
  completed_at?: string | null;
}

/**
 * Dashboard response shape combining notes and tasks data.
 */
export interface DashboardResponse {
  notes: {
    total: number;
    recent: Note[];
  };
  tasks: {
    total: number;
    pending: number;
    completed: number;
    recent: Task[];
    available: boolean;
  };
}

/**
 * Creates the Dashboard router.
 * Mounts at /api/dashboard and provides:
 *   GET / — aggregated dashboard data from notes DB and Task API
 *
 * Fetches notes (synchronous, from DB) and tasks (async, from Task API)
 * in parallel. If the Task API is unavailable, the notes portion is still
 * returned with tasks.available set to false (graceful degradation).
 */
export function createDashboardRouter(client: TaskApiClient): Router {
  const router = Router();

  /**
   * GET /api/dashboard
   * Returns combined response with notes and tasks summary data.
   * Always returns 200 — never fails the entire request due to Task API issues.
   */
  router.get('/', async (_req: Request, res: Response) => {
    // Fetch notes and tasks in parallel
    const [notesResult, tasksResult] = await Promise.allSettled([
      Promise.resolve(getAllNotes()),
      client.getTasks() as Promise<Task[]>,
    ]);

    // Notes are always available (synchronous DB call wrapped in Promise.resolve)
    const notes: Note[] = notesResult.status === 'fulfilled' ? notesResult.value : [];

    // Build notes portion: total count and top 5 most recent
    // Notes from getAllNotes() are already ordered by createdAt desc
    const notesResponse = {
      total: notes.length,
      recent: notes.slice(0, 5),
    };

    // Build tasks portion with graceful degradation
    let tasksResponse: DashboardResponse['tasks'];

    if (tasksResult.status === 'fulfilled') {
      const tasks = tasksResult.value as Task[];

      // Sort tasks by createdAt descending to get most recent
      const sorted = [...tasks].sort((a, b) => {
        const dateA = a.createdAt || a.created_at || '';
        const dateB = b.createdAt || b.created_at || '';
        return dateB.localeCompare(dateA);
      });

      tasksResponse = {
        total: tasks.length,
        pending: tasks.filter((t) => t.status === 'pending').length,
        completed: tasks.filter((t) => t.status === 'completed').length,
        recent: sorted.slice(0, 5),
        available: true,
      };
    } else {
      // Task API failed — graceful degradation
      const error = tasksResult.reason;
      if (
        error instanceof UpstreamUnavailableError ||
        error instanceof UpstreamErrorResponse
      ) {
        console.log(`[Dashboard] Task API unavailable: ${error.message}`);
      } else {
        console.log(
          `[Dashboard] Task API error: ${error instanceof Error ? error.message : 'unknown'}`
        );
      }

      tasksResponse = {
        total: 0,
        pending: 0,
        completed: 0,
        recent: [],
        available: false,
      };
    }

    const response: DashboardResponse = {
      notes: notesResponse,
      tasks: tasksResponse,
    };

    res.status(200).json(response);
  });

  return router;
}
