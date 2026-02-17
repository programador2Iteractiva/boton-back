const db = require('./connection');
const logger = require('../logger/logger');

function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT NOT NULL
    );
  `);

  logger.info('Migraciones SQLite aplicadas');
}

module.exports = runMigrations;
