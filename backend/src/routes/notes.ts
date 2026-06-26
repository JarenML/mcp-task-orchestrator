import { Router, Request, Response, NextFunction } from 'express';
import {
  createNote,
  getAllNotes,
  getNoteById,
  updateNote,
  deleteNote,
} from '../notes-database.js';
import {
  CreateNoteInputSchema,
  UpdateNoteInputSchema,
} from '../validation/schemas.js';

/**
 * Creates the Notes CRUD router.
 * Mounts at /api/notes and provides:
 *   POST   /        — create a new note
 *   GET    /        — list all notes (ordered by createdAt desc)
 *   GET    /:id     — get a single note by ID
 *   PATCH  /:id     — update provided fields of a note
 *   DELETE /:id     — delete a note
 */
export function createNotesRouter(): Router {
  const router = Router();

  /**
   * POST /api/notes
   * Validates input with Zod, creates a note, returns 201.
   */
  router.post('/', (req: Request, res: Response, next: NextFunction) => {
    const result = CreateNoteInputSchema.safeParse(req.body);
    if (!result.success) {
      return next(result.error);
    }

    const note = createNote(result.data);
    res.status(201).json(note);
  });

  /**
   * GET /api/notes
   * Returns all notes ordered by createdAt descending.
   */
  router.get('/', (_req: Request, res: Response) => {
    const notes = getAllNotes();
    res.json(notes);
  });

  /**
   * GET /api/notes/:id
   * Returns a single note or 404 if not found.
   */
  router.get('/:id', (req: Request, res: Response) => {
    const note = getNoteById(req.params.id);
    if (!note) {
      res.status(404).json({
        error: 'Note not found',
        details: `No note found with id: ${req.params.id}`,
      });
      return;
    }
    res.json(note);
  });

  /**
   * PATCH /api/notes/:id
   * Validates input, updates provided fields, returns updated note or 404.
   */
  router.patch('/:id', (req: Request, res: Response, next: NextFunction) => {
    const result = UpdateNoteInputSchema.safeParse(req.body);
    if (!result.success) {
      return next(result.error);
    }

    const updated = updateNote(req.params.id, result.data);
    if (!updated) {
      res.status(404).json({
        error: 'Note not found',
        details: `No note found with id: ${req.params.id}`,
      });
      return;
    }
    res.json(updated);
  });

  /**
   * DELETE /api/notes/:id
   * Deletes a note, returns 204 on success or 404 if not found.
   */
  router.delete('/:id', (req: Request, res: Response) => {
    const deleted = deleteNote(req.params.id);
    if (!deleted) {
      res.status(404).json({
        error: 'Note not found',
        details: `No note found with id: ${req.params.id}`,
      });
      return;
    }
    res.status(204).send();
  });

  return router;
}
