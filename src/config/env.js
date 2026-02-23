const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

function parseNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const config = {
  wsPort: parseNumber(process.env.PORT, 1337),
  frontendPort: parseNumber(process.env.FRONTEND_PORT, 8080),
  apiPort: parseNumber(process.env.API_PORT, 443),
  logLevel: process.env.LOG_LEVEL || 'info',
  dbPath: path.resolve(process.cwd(), process.env.DB_PATH || './data/app.db'),
  heartbeatTimeoutMs: parseNumber(process.env.HEARTBEAT_TIMEOUT_MS, 7500),
  frontendDistPath: path.resolve(process.cwd(), process.env.FRONTEND_DIST_PATH || './dist')
};

module.exports = config;
