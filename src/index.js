const logger = require('./logger/logger');
const config = require('./config/env');
const runMigrations = require('./db/migrations');

let wsServerRef;
let apiServerRef;
let frontendServerRef;
let isShuttingDown = false;

async function bootstrap() {
  // 1. Primero la base de datos
  runMigrations();
  logger.info('Base de datos lista');

  // 2. Crear servidor WebSocket
  const createSocketServer = require('./websocket/server');
  wsServerRef = createSocketServer();

  // 3. Crear servidor API y Frontend
  const createHttpServers = require('./http/server');
  const { apiServer, frontendServer } = createHttpServers({ socketServer: wsServerRef });
  
  // 4. Iniciar servidor API
  apiServerRef = apiServer.listen(config.apiPort, () => {
    logger.info({ port: config.apiPort }, 'Servidor API corriendo');
  });

  // 5. Iniciar servidor Frontend
  frontendServerRef = frontendServer.listen(config.frontendPort, () => {
    logger.info({ port: config.frontendPort }, 'Servidor Frontend corriendo');
  });
}

async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.warn({ signal }, 'Iniciando cierre ordenado');

  try {
    if (wsServerRef) {
      await wsServerRef.shutdown();
    }
    if (apiServerRef) {
      await new Promise((resolve) => apiServerRef.close(resolve));
    }
    if (frontendServerRef) {
      await new Promise((resolve) => frontendServerRef.close(resolve));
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
  logger.fatal({ error: error.toString(), stack: error.stack }, 'No se pudo iniciar la aplicación');
  process.exit(1);
});