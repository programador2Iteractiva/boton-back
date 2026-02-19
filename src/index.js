const logger = require('./logger/logger');
const config = require('./config/env');
const runMigrations = require('./db/migrations');

let wsServerRef;
let httpServerRef;
let isShuttingDown = false;

async function bootstrap() {
  // 1. Primero la base de datos
  runMigrations();
  logger.info('Base de datos lista');

  // 2. AHORA cargamos el resto de la app
  const createSocketServer = require('./websocket/server');
  const createHttpServer = require('./http/server');
  
  wsServerRef = createSocketServer();
  httpServerRef = createHttpServer({ socketServer: wsServerRef });
  
  const port = config.httpPort || 8000;
  httpServerRef.listen(port, () => {
    logger.info(`Servidor corriendo en puerto ${port}`);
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
    if (httpServerRef) {
      await httpServerRef.shutdown();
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