import { validateConfig } from './config.js';
import { initializeDatabase } from './database.js';

// Validate configuration and get settings
const config = validateConfig();

// Set DATABASE_PATH in process.env for the database module
process.env.DATABASE_PATH = config.databasePath;

// Initialize the database (creates tables if they don't exist)
initializeDatabase();

// Dynamic import of app after database is ready
const { default: app } = await import('./app.js');

// Start the server
app.listen(config.apiPort, () => {
  console.log(`Custom API server running on port ${config.apiPort}`);
});
