const db = require('./connection');
const logger = require('../logger/logger');

function runMigrations() {
  // Ensure meta table exists
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT NOT NULL
    );
  `);

  // Create participants table if not exists (include `lane` column)
  db.exec(`
    CREATE TABLE IF NOT EXISTS participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      player INTEGER,
      lane TEXT,
      terms_accepted INTEGER NOT NULL,
      photo_filename TEXT,
      photo_url TEXT,
      user_data_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_participants_created_at
      ON participants (created_at);
  `);

  // If the table existed before without the `lane` column, add it.
  try {
    const info = db.prepare("PRAGMA table_info(participants);").all();
    const haslane = info.some((col) => col.name === 'lane');
    if (!haslane) {
      db.exec('ALTER TABLE participants ADD COLUMN lane TEXT;');
      logger.info('Columna `lane` añadida a participants');
    }
  } catch (err) {
    // If PRAGMA or ALTER fails, log but continue
    logger.warn({ err }, 'No se pudo verificar/añadir la columna `lane` de participants');
  }

  logger.info('Migraciones SQLite aplicadas');
}

module.exports = runMigrations;
