const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

function parseNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const config = {
  port: parseNumber(process.env.PORT, 3000),
  httpPort: parseNumber(process.env.HTTP_PORT, 8080),
  logLevel: process.env.LOG_LEVEL || 'info',
  dbPath: path.resolve(process.cwd(), process.env.DB_PATH || './data/app.db'),
  heartbeatTimeoutMs: parseNumber(process.env.HEARTBEAT_TIMEOUT_MS, 7500)
};

module.exports = config;
