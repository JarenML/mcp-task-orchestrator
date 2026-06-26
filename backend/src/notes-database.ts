import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

/**
 * Represents a note as returned to callers.
 */
export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Input for creating a new note.
 */
export interface CreateNoteInput {
  title: string;
  content: string;
  tags?: string[];
}

/**
 * Input for updating an existing note. All fields optional.
 */
export interface UpdateNoteInput {
  title?: string;
  content?: string;
  tags?: string[];
}

/**
 * Raw row shape as stored in SQLite.
 */
interface NoteRow {
  id: string;
  title: string;
  content: string;
  tags: string;
  created_at: string;
  updated_at: string;
}

let db: Database.Database | null = null;

/**
 * Converts a raw database row into a Note with parsed tags and camelCase fields.
 */
function rowToNote(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags: JSON.parse(row.tags) as string[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Initializes the notes SQLite database.
 * Creates the database file and schema if they don't exist.
 * Enables WAL journal mode for concurrent read performance.
 */
export function initializeNotesDatabase(dbPath: string): Database.Database {
  // Close any existing connection before re-initializing
  if (db) {
    db.close();
    db = null;
  }

  // Ensure the directory for the database file exists
  const dbDir = path.dirname(path.resolve(dbPath));
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  db = new Database(dbPath);

  // Enable WAL mode for better concurrent read performance
  db.pragma('journal_mode = WAL');

  // Create the notes table
  db.exec(`
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL CHECK(length(title) >= 1 AND length(title) <= 200),
      content TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Create index for efficient ordering by creation date
  db.exec(`CREATE INDEX IF NOT EXISTS idx_notes_created_at ON notes(created_at DESC);`);

  return db;
}

/**
 * Returns the initialized notes database instance.
 * Throws if the database has not been initialized yet.
 */
export function getNotesDatabase(): Database.Database {
  if (!db) {
    throw new Error('Notes database not initialized. Call initializeNotesDatabase() first.');
  }
  return db;
}

/**
 * Closes the notes database connection.
 * Safe to call multiple times.
 */
export function closeNotesDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}

/**
 * Creates a new note in the database.
 * Generates a UUID v4 for the ID and serializes tags as JSON.
 */
export function createNote(input: CreateNoteInput): Note {
  const database = getNotesDatabase();
  const id = crypto.randomUUID();
  const tags = JSON.stringify(input.tags ?? []);
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const stmt = database.prepare(`
    INSERT INTO notes (id, title, content, tags, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  stmt.run(id, input.title, input.content, tags, now, now);

  return {
    id,
    title: input.title,
    content: input.content,
    tags: input.tags ?? [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Returns all notes ordered by created_at DESC.
 */
export function getAllNotes(): Note[] {
  const database = getNotesDatabase();
  const stmt = database.prepare('SELECT * FROM notes ORDER BY created_at DESC');
  const rows = stmt.all() as NoteRow[];
  return rows.map(rowToNote);
}

/**
 * Returns a note by ID, or null if not found.
 */
export function getNoteById(id: string): Note | null {
  const database = getNotesDatabase();
  const stmt = database.prepare('SELECT * FROM notes WHERE id = ?');
  const row = stmt.get(id) as NoteRow | undefined;
  return row ? rowToNote(row) : null;
}

/**
 * Updates a note with the provided fields. Only updates fields that are present in the input.
 * Always updates the updated_at timestamp.
 * Returns the updated note, or null if the note was not found.
 */
export function updateNote(id: string, input: UpdateNoteInput): Note | null {
  const database = getNotesDatabase();

  // Check if note exists
  const existing = getNoteById(id);
  if (!existing) {
    return null;
  }

  const setClauses: string[] = [];
  const params: unknown[] = [];

  if (input.title !== undefined) {
    setClauses.push('title = ?');
    params.push(input.title);
  }

  if (input.content !== undefined) {
    setClauses.push('content = ?');
    params.push(input.content);
  }

  if (input.tags !== undefined) {
    setClauses.push('tags = ?');
    params.push(JSON.stringify(input.tags));
  }

  // Always update updated_at
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  setClauses.push('updated_at = ?');
  params.push(now);

  params.push(id);

  const sql = `UPDATE notes SET ${setClauses.join(', ')} WHERE id = ?`;
  database.prepare(sql).run(...params);

  return getNoteById(id);
}

/**
 * Deletes a note by ID.
 * Returns true if a row was deleted, false if the note was not found.
 */
export function deleteNote(id: string): boolean {
  const database = getNotesDatabase();
  const stmt = database.prepare('DELETE FROM notes WHERE id = ?');
  const result = stmt.run(id);
  return result.changes > 0;
}
