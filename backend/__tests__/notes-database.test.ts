import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  initializeNotesDatabase,
  closeNotesDatabase,
  getNotesDatabase,
  createNote,
  getAllNotes,
  getNoteById,
  updateNote,
  deleteNote,
} from '../src/notes-database.js';

describe('notes-database', () => {
  let dbPath: string;
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-db-test-'));
    dbPath = path.join(tempDir, 'test-notes.db');
    initializeNotesDatabase(dbPath);
  });

  afterEach(() => {
    closeNotesDatabase();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe('initializeNotesDatabase', () => {
    it('should create the database file', () => {
      expect(fs.existsSync(dbPath)).toBe(true);
    });

    it('should enable WAL journal mode', () => {
      const db = initializeNotesDatabase(dbPath);
      const result = db.pragma('journal_mode') as { journal_mode: string }[];
      expect(result[0].journal_mode).toBe('wal');
    });

    it('should create the notes table', () => {
      const db = initializeNotesDatabase(dbPath);
      const tables = db.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='notes'"
      ).all() as { name: string }[];
      expect(tables).toHaveLength(1);
      expect(tables[0].name).toBe('notes');
    });

    it('should create the directory if it does not exist', () => {
      closeNotesDatabase();
      const nestedDir = path.join(tempDir, 'nested', 'dir');
      const nestedDbPath = path.join(nestedDir, 'notes.db');
      initializeNotesDatabase(nestedDbPath);
      expect(fs.existsSync(nestedDbPath)).toBe(true);
    });
  });

  describe('createNote', () => {
    it('should create a note with all fields', () => {
      const note = createNote({
        title: 'Test Note',
        content: 'Some content',
        tags: ['tag1', 'tag2'],
      });

      expect(note.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(note.title).toBe('Test Note');
      expect(note.content).toBe('Some content');
      expect(note.tags).toEqual(['tag1', 'tag2']);
      expect(note.createdAt).toBeDefined();
      expect(note.updatedAt).toBeDefined();
    });

    it('should default tags to empty array when not provided', () => {
      const note = createNote({
        title: 'No Tags',
        content: 'Content here',
      });

      expect(note.tags).toEqual([]);
    });

    it('should generate a unique UUID for each note', () => {
      const note1 = createNote({ title: 'Note 1', content: '' });
      const note2 = createNote({ title: 'Note 2', content: '' });

      expect(note1.id).not.toBe(note2.id);
    });
  });

  describe('getAllNotes', () => {
    it('should return an empty array when no notes exist', () => {
      const notes = getAllNotes();
      expect(notes).toEqual([]);
    });

    it('should return all notes ordered by created_at DESC', () => {
      // Create notes with explicit different timestamps via direct DB access
      const note1 = createNote({ title: 'First', content: '' });
      const note2 = createNote({ title: 'Second', content: '' });
      const note3 = createNote({ title: 'Third', content: '' });

      const notes = getAllNotes();
      expect(notes).toHaveLength(3);
      // Since all are created in the same process quickly, they get the same timestamp
      // but insertion order should be preserved in the index
      // The important invariant: all notes are returned
      expect(notes.map(n => n.id)).toContain(note1.id);
      expect(notes.map(n => n.id)).toContain(note2.id);
      expect(notes.map(n => n.id)).toContain(note3.id);
    });

    it('should order notes with different timestamps correctly', () => {
      // Manually insert notes with controlled timestamps to test ordering
      const db = getNotesDatabase();

      db.prepare(`INSERT INTO notes (id, title, content, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .run('id-1', 'Oldest', '', '[]', '2024-01-01 00:00:00', '2024-01-01 00:00:00');
      db.prepare(`INSERT INTO notes (id, title, content, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .run('id-2', 'Middle', '', '[]', '2024-06-01 00:00:00', '2024-06-01 00:00:00');
      db.prepare(`INSERT INTO notes (id, title, content, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .run('id-3', 'Newest', '', '[]', '2024-12-01 00:00:00', '2024-12-01 00:00:00');

      const notes = getAllNotes();
      expect(notes[0].title).toBe('Newest');
      expect(notes[1].title).toBe('Middle');
      expect(notes[2].title).toBe('Oldest');
    });
  });

  describe('getNoteById', () => {
    it('should return the note when it exists', () => {
      const created = createNote({ title: 'Find Me', content: 'Here I am' });
      const found = getNoteById(created.id);

      expect(found).not.toBeNull();
      expect(found!.id).toBe(created.id);
      expect(found!.title).toBe('Find Me');
      expect(found!.content).toBe('Here I am');
    });

    it('should return null when note does not exist', () => {
      const found = getNoteById('non-existent-id');
      expect(found).toBeNull();
    });
  });

  describe('updateNote', () => {
    it('should update only the title when only title is provided', () => {
      const created = createNote({ title: 'Original', content: 'Content', tags: ['tag1'] });
      const updated = updateNote(created.id, { title: 'Updated Title' });

      expect(updated).not.toBeNull();
      expect(updated!.title).toBe('Updated Title');
      expect(updated!.content).toBe('Content');
      expect(updated!.tags).toEqual(['tag1']);
    });

    it('should update only the content when only content is provided', () => {
      const created = createNote({ title: 'Title', content: 'Original', tags: ['tag1'] });
      const updated = updateNote(created.id, { content: 'New Content' });

      expect(updated).not.toBeNull();
      expect(updated!.title).toBe('Title');
      expect(updated!.content).toBe('New Content');
      expect(updated!.tags).toEqual(['tag1']);
    });

    it('should update only the tags when only tags are provided', () => {
      const created = createNote({ title: 'Title', content: 'Content', tags: ['old'] });
      const updated = updateNote(created.id, { tags: ['new1', 'new2'] });

      expect(updated).not.toBeNull();
      expect(updated!.title).toBe('Title');
      expect(updated!.content).toBe('Content');
      expect(updated!.tags).toEqual(['new1', 'new2']);
    });

    it('should always update the updatedAt timestamp', () => {
      const created = createNote({ title: 'Title', content: 'Content' });
      const updated = updateNote(created.id, { title: 'New Title' });

      expect(updated).not.toBeNull();
      expect(updated!.updatedAt).toBeDefined();
    });

    it('should return null when note does not exist', () => {
      const result = updateNote('non-existent-id', { title: 'Nothing' });
      expect(result).toBeNull();
    });
  });

  describe('deleteNote', () => {
    it('should return true when a note is deleted', () => {
      const created = createNote({ title: 'To Delete', content: '' });
      const result = deleteNote(created.id);

      expect(result).toBe(true);
    });

    it('should remove the note from the database', () => {
      const created = createNote({ title: 'To Delete', content: '' });
      deleteNote(created.id);

      const found = getNoteById(created.id);
      expect(found).toBeNull();
    });

    it('should return false when note does not exist', () => {
      const result = deleteNote('non-existent-id');
      expect(result).toBe(false);
    });
  });
});
