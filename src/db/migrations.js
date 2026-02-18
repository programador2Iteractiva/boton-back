const db = require('./connection');
const logger = require('../logger/logger');

function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      player INTEGER,
      terms_accepted INTEGER NOT NULL,
      photo_filename TEXT,
      photo_url TEXT,
      user_data_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_participants_created_at
      ON participants (created_at);
  `);

  logger.info('Migraciones SQLite aplicadas');
}

module.exports = runMigrations;
