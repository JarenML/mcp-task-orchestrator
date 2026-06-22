import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';

let db: Database.Database | null = null;

/**
 * Initializes the SQLite database connection and creates the schema if it doesn't exist.
 * Reads DATABASE_PATH from environment variables.
 * Creates the directory for the database file if needed.
 */
export function initializeDatabase(): Database.Database {
  const dbPath = process.env.DATABASE_PATH;

  if (!dbPath) {
    throw new Error('DATABASE_PATH environment variable is not defined');
  }

  // Ensure the directory for the database file exists
  const dbDir = path.dirname(path.resolve(dbPath));
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  db = new Database(dbPath);

  // Enable WAL mode for better concurrent read performance
  db.pragma('journal_mode = WAL');

  // Create the tasks table
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL CHECK(length(title) >= 1 AND length(title) <= 255),
      description TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'completed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );
  `);

  // Create indexes for efficient querying
  db.exec(`CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at DESC);`);

  return db;
}

/**
 * Returns the initialized database instance.
 * Throws if the database has not been initialized yet.
 */
export function getDatabase(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized. Call initializeDatabase() first.');
  }
  return db;
}
