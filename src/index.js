const createSocketServer = require('./websocket/server');
const logger = require('./logger/logger');
const runMigrations = require('./db/migrations');

let serverRef;
let isShuttingDown = false;

async function bootstrap() {
  runMigrations();
  serverRef = createSocketServer();
}

async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.warn({ signal }, 'Iniciando cierre ordenado');

  try {
    if (serverRef) {
      await serverRef.shutdown();
    }
  } catch (error) {
    logger.error({ error }, 'Error durante el cierre ordenado');
  } finally {
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (error) => {
  logger.fatal({ error }, 'Excepción no capturada');
  shutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
  logger.fatal({ reason }, 'Promise rechazada no manejada');
  shutdown('unhandledRejection');
});

bootstrap().catch((error) => {
  logger.fatal({ error }, 'No se pudo iniciar la aplicación');
  process.exit(1);
});