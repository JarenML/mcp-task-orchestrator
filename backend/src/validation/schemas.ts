import { z } from 'zod';

/**
 * Shared title validation: 1-200 characters, rejects whitespace-only strings.
 */
const titleSchema = z
  .string()
  .min(1, 'Title is required')
  .max(200, 'Title must be at most 200 characters')
  .refine((val) => val.trim().length > 0, {
    message: 'Title must not be whitespace-only',
  });

/**
 * Schema for creating a new note.
 * - title: required, 1-200 chars, no whitespace-only
 * - content: required string
 * - tags: optional array of strings (defaults handled at DB layer)
 */
export const CreateNoteInputSchema = z.object({
  title: titleSchema,
  content: z.string(),
  tags: z.array(z.string()).optional(),
});

/**
 * Schema for updating an existing note.
 * All fields are optional — only provided fields are updated.
 * - title: same rules as creation when provided
 * - content: string
 * - tags: array of strings
 */
export const UpdateNoteInputSchema = z.object({
  title: titleSchema.optional(),
  content: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

/**
 * Schema for creating a new task (proxied to Task API).
 * - title: required, 1-200 chars, no whitespace-only
 * - description: optional string
 */
export const CreateTaskInputSchema = z.object({
  title: titleSchema,
  description: z.string().optional(),
});

/**
 * Schema for updating a task (proxied to Task API).
 * Only allows setting status to 'completed'.
 */
export const UpdateTaskInputSchema = z.object({
  status: z.literal('completed'),
});

// Inferred types for use in route handlers
export type CreateNoteInput = z.infer<typeof CreateNoteInputSchema>;
export type UpdateNoteInput = z.infer<typeof UpdateNoteInputSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskInputSchema>;
export type UpdateTaskInput = z.infer<typeof UpdateTaskInputSchema>;
