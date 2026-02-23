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

  // Create participants table if not exists (include `lane` column and versus_id)
  db.exec(`
    CREATE TABLE IF NOT EXISTS participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      player INTEGER,
      lane TEXT,
      versus_id INTEGER,
      terms_accepted INTEGER NOT NULL,
      photo_filename TEXT,
      photo_url TEXT,
      user_data_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_participants_created_at
      ON participants (created_at);
  `);

  // Ensure `lane` and `versus_id` columns exist (for older DBs).
  // If an older column `line` exists, copy its values to `lane`.
  try {
    const info = db.prepare("PRAGMA table_info(participants);").all();
    const hasLine = info.some((col) => col.name === 'line');
    const hasLane = info.some((col) => col.name === 'lane');
    if (!hasLane) {
      db.exec('ALTER TABLE participants ADD COLUMN lane TEXT;');
      logger.info('Columna `lane` añadida a participants');
    }

    if (hasLine && !hasLane) {
      try {
        db.exec('UPDATE participants SET lane = line WHERE lane IS NULL AND line IS NOT NULL;');
        logger.info('Datos copiados de `line` a `lane`');
      } catch (copyErr) {
        logger.warn({ copyErr }, 'No se pudo copiar datos de `line` a `lane`');
      }
    }

    const hasVersus = info.some((col) => col.name === 'versus_id');
    if (!hasVersus) {
      db.exec('ALTER TABLE participants ADD COLUMN versus_id INTEGER;');
      logger.info('Columna `versus_id` añadida a participants');
    }
  } catch (err) {
    logger.warn({ err }, 'No se pudo verificar/añadir columnas en participants');
  }

  // Create versus table to group matches (use `lane` column)
  db.exec(`
    CREATE TABLE IF NOT EXISTS versus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lane TEXT,
      state TEXT NOT NULL DEFAULT 'waiting',
      player1_id INTEGER,
      player2_id INTEGER,
      winner_lane TEXT,
      left_finish_time TEXT,
      right_finish_time TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_versus_lane ON versus(lane);
  `);

  // Add new columns to existing versus table if they don't exist
  try {
    const versusInfo = db.prepare("PRAGMA table_info(versus);").all();
    const hasWinnerLane = versusInfo.some((col) => col.name === 'winner_lane');
    const hasLeftFinish = versusInfo.some((col) => col.name === 'left_finish_time');
    const hasRightFinish = versusInfo.some((col) => col.name === 'right_finish_time');

    if (!hasWinnerLane) {
      db.exec('ALTER TABLE versus ADD COLUMN winner_lane TEXT;');
      logger.info('Columna `winner_lane` añadida a versus');
    }
    if (!hasLeftFinish) {
      db.exec('ALTER TABLE versus ADD COLUMN left_finish_time TEXT;');
      logger.info('Columna `left_finish_time` añadida a versus');
    }
    if (!hasRightFinish) {
      db.exec('ALTER TABLE versus ADD COLUMN right_finish_time TEXT;');
      logger.info('Columna `right_finish_time` añadida a versus');
    }
  } catch (err) {
    logger.warn({ err }, 'No se pudo verificar/añadir columnas en versus');
  }

  logger.info('Migraciones SQLite aplicadas');
}

module.exports = runMigrations;
