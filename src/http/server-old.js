const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const logger = require('../logger/logger');
const config = require('../config/env');
const {
  createParticipant,
  getParticipantById,
  createVersus,
  getOpenVersusForLaneAndPlayer,
  assignParticipantToVersusAndAttach,
  getVersusById,
} = require('../db/repositories/participants.repository');

function toBoolean(value) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value !== 'string') {
    return false;
  }

  return ['true', '1', 'yes', 'si', 'sí', 'on'].includes(value.toLowerCase());
}

/**
 * Crea servidor de API con rutas /api/* y /uploads/
 */
function createApiServer({ socketServer }) {
  const app = express();
  const uploadsDir = path.resolve(process.cwd(), 'uploads');

  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const extension = path.extname(file.originalname || '').toLowerCase() || '.jpg';
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`);
    }
  });

  const upload = multer({ storage });

  // CORS middleware
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  app.options('*', (_req, res) => {
    res.sendStatus(200);
  });

  // Body parsers
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Static file serving for uploads
  app.use('/uploads', express.static(uploadsDir, {
    maxAge: '1d',
    etag: false
  }));

  app.use((req, _res, next) => {
    req.wsContext = {
      broadcastToMonitors: socketServer?.broadcastToMonitors
    };
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ success: true, message: 'Backend corriendo' });
  });

  app.post('/api/registro', upload.single('foto'), (req, res) => {
    try {
      const rawUserData = req.body.userData;
      const userData = rawUserData ? JSON.parse(rawUserData) : { ...req.body };

      const termsAccepted =
        toBoolean(req.body.termsAccepted) ||
        toBoolean(req.body.acceptedTerms) ||
        toBoolean(req.body.aceptoTerminos) ||
        toBoolean(req.body.terms);

      if (!termsAccepted) {
        res.status(400).json({ success: false, error: 'Debe aceptar términos y condiciones' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ success: false, error: 'Debe enviar la foto del participante en el campo "foto"' });
        return;
      }

      const filename = req.file.filename;
      const photoUrl = `http://localhost:${config.apiPort}/uploads/${filename}`;

      const player = Number.parseInt(userData.player ?? req.body.player, 10);
      const name = userData.name || userData.nombre || req.body.name || req.body.nombre || null;
      const lane = userData.lane ?? userData.line ?? req.body.lane ?? req.body.line ?? null;

      const id = createParticipant({
        name,
        player: Number.isFinite(player) ? player : null,
        lane,
        termsAccepted,
        photoFilename: filename,
        photoUrl,
        userData,
      });

      logger.info({ participantId: id, lane, player }, 'Nuevo participante creado en DB');

      if (typeof req.wsContext?.broadcastToMonitors === 'function') {
        // Notificación básica de info
        req.wsContext.broadcastToMonitors(
          {
            type: 'update_player_info',
            player: Number.isFinite(player) ? player : null,
            name,
            photoUrl,
          },
          ['pantalla', 'admin']
        );

        const numericPlayer = Number.isFinite(player) ? player : null;
        
        // LÓGICA DE VERSUS CON LOGS
        if (lane && (numericPlayer === 1 || numericPlayer === 2)) {
          logger.info({ lane, player: numericPlayer }, 'Iniciando búsqueda de emparejamiento (Versus)');

          // 1) Intentar encontrar un versus abierto en el mismo lane con el slot vacío
          let vs = getOpenVersusForLaneAndPlayer(lane, numericPlayer);

          // 1b) Si no se encontró, intentar en el carril complementario (LEFT <-> RIGHT)
          let complementaryLane = lane;
          if (typeof lane === 'string') {
            const up = lane.toUpperCase();
            if (up === 'LEFT') complementaryLane = 'RIGHT';
            else if (up === 'RIGHT') complementaryLane = 'LEFT';
          }

          if (!vs && complementaryLane && complementaryLane !== lane) {
            vs = getOpenVersusForLaneAndPlayer(complementaryLane, numericPlayer);
            if (vs) {
              logger.info({ versusId: vs.id, lane: complementaryLane }, 'Encontrado versus abierto en carril complementario');
            }
          }

          // 2) Si aún no hay vs con el slot vacío, crear uno nuevo en el lane del participante
          if (!vs) {
            const newVsId = createVersus(lane);
            vs = getVersusById(newVsId);
            logger.info({ versusId: vs.id, lane }, 'No se encontró versus abierto. Se creó uno nuevo.');
          } else {
            logger.info({ versusId: vs.id, lane: vs.lane || lane }, 'Se encontró un versus abierto compatible.');
          }

          // 3) Asignar participante
          assignParticipantToVersusAndAttach(vs.id, id, numericPlayer);
          logger.debug({ versusId: vs.id, participantId: id, player: numericPlayer }, 'Participante asignado al slot del Versus');

          // 4) Re-obtener para verificar estado
          const refreshed = getVersusById(vs.id);
          const devicesFor = (p) => (p === 1 ? ['arduino1', 'tablet1'] : p === 2 ? ['arduino2', 'tablet2'] : []);

          if (!(refreshed.player1_id && refreshed.player2_id)) {
            // Caso: Esperando oponente
            logger.info({ versusId: refreshed.id, lane }, 'Versus incompleto: esperando al oponente');
            
            req.wsContext.broadcastToMonitors(
              {
                type: 'waiting_for_opponent',
                player: numericPlayer,
                lane,
                participantId: id,
                versusId: vs.id,
                name,
                photoUrl,
                timestamp: Date.now(),
              },
              [...devicesFor(numericPlayer), 'pantalla', 'admin']
            );
          } else {
            // Caso: Ambos listos
            logger.info(
              { versusId: refreshed.id, p1: refreshed.player1_id, p2: refreshed.player2_id }, 
              '¡Versus completo! Iniciando cuenta regresiva'
            );

            const p1 = getParticipantById(refreshed.player1_id);
            const p2 = getParticipantById(refreshed.player2_id);

            // Defensive checks: ensure players numbers differ and lanes are complementary
            const playersDiffer = p1.player !== p2.player;
            const lanesDiffer = (typeof p1.lane === 'string' && typeof p2.lane === 'string') ? p1.lane.toUpperCase() !== p2.lane.toUpperCase() : true;

            if (!p1 || !p2) {
              logger.warn({ versusId: refreshed.id }, 'Versus marcado listo pero faltan datos de participantes');
            } else if (!playersDiffer) {
              logger.warn({ versusId: refreshed.id, p1: p1.player, p2: p2.player }, 'Versus tiene ambos participantes con mismo número de player; no se inicia');
            } else if (!lanesDiffer) {
              logger.warn({ versusId: refreshed.id, lane1: p1.lane, lane2: p2.lane }, 'Versus tiene participantes en el mismo lane; no se inicia');
            } else {
              const payload = {
                type: 'start_countdown',
                lane,
                versusId: refreshed.id,
                players: [
                  { id: p1.id, player: p1.player, name: p1.name, photoUrl: p1.photo_url || p1.photoUrl },
                  { id: p2.id, player: p2.player, name: p2.name, photoUrl: p2.photo_url || p2.photoUrl },
                ],
                countdownSeconds: config.countdownSeconds || 3,
                timestamp: Date.now(),
              };

              // Ensure both tablets always receive the start_countdown
              const targetSet = new Set(['pantalla', 'admin']);
              // Always include both tablets explicitly
              targetSet.add('tablet1');
              targetSet.add('tablet2');

              // Also include arduinos and any other device slots for completeness
              devicesFor(1).forEach((d) => targetSet.add(d));
              devicesFor(2).forEach((d) => targetSet.add(d));

              const targetDevices = Array.from(targetSet);

              logger.debug({ targetDevices, versusId: refreshed.id }, 'Broadcasting start_countdown to devices');

              req.wsContext.broadcastToMonitors(payload, targetDevices);
            }
          }
        } else {
          logger.warn({ lane, player: numericPlayer }, 'Registro exitoso pero no cumple requisitos para entrar en Versus');
        }
      }

      res.status(200).json({ success: true, id, photoUrl });
    } catch (error) {
      logger.error({ error: error.message, stack: error.stack }, 'Error crítico en /api/registro');
      res.status(500).json({ success: false, error: 'Error procesando registro' });
    }
  });

  return app;
}

/**
 * Crea servidor de frontend que sirve dist con fallback SPA
 */
function createFrontendServer() {
  const app = express();
  const frontendDistDir = config.frontendDistPath;
  const frontendIndexPath = path.join(frontendDistDir, 'index.html');
  const hasFrontendBuild = fs.existsSync(frontendIndexPath);

  // CORS para frontend
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  if (hasFrontendBuild) {
    app.use(express.static(frontendDistDir, {
      index: false,
      maxAge: '1h',
      etag: false,
    }));

    // SPA fallback
    app.get('*', (req, res) => {
      res.sendFile(frontendIndexPath);
    });

    logger.info({ path: frontendDistDir }, 'Frontend build encontrado');
  } else {
    logger.warn({ path: frontendDistDir }, 'No se encontró build de frontend en dist/');
    app.get('/', (_req, res) => {
      res.status(404).send('Frontend no disponible. Coloca tu build en dist/');
    });
  }

  return app;
}

/**
 * Factory que retorna ambos servidores
 */
module.exports = function createHttpServers({ socketServer }) {
  const apiServer = createApiServer({ socketServer });
  const frontendServer = createFrontendServer();

  return {
    apiServer,
    frontendServer
  };
};

      if (typeof req.wsContext?.broadcastToMonitors === 'function') {
        // Notificación básica de info
        req.wsContext.broadcastToMonitors(
          {
            type: 'update_player_info',
            player: Number.isFinite(player) ? player : null,
            name,
            photoUrl,
          },
          ['pantalla', 'admin']
        );

        const numericPlayer = Number.isFinite(player) ? player : null;
        
        // LÓGICA DE VERSUS CON LOGS
        if (lane && (numericPlayer === 1 || numericPlayer === 2)) {
          logger.info({ lane, player: numericPlayer }, 'Iniciando búsqueda de emparejamiento (Versus)');

          // 1) Intentar encontrar un versus abierto en el mismo lane con el slot vacío
          let vs = getOpenVersusForLaneAndPlayer(lane, numericPlayer);

          // 1b) Si no se encontró, intentar en el carril complementario (LEFT <-> RIGHT)
          let complementaryLane = lane;
          if (typeof lane === 'string') {
            const up = lane.toUpperCase();
            if (up === 'LEFT') complementaryLane = 'RIGHT';
            else if (up === 'RIGHT') complementaryLane = 'LEFT';
          }

          if (!vs && complementaryLane && complementaryLane !== lane) {
            vs = getOpenVersusForLaneAndPlayer(complementaryLane, numericPlayer);
            if (vs) {
              logger.info({ versusId: vs.id, lane: complementaryLane }, 'Encontrado versus abierto en carril complementario');
            }
          }

          // 2) Si aún no hay vs con el slot vacío, crear uno nuevo en el lane del participante
          if (!vs) {
            const newVsId = createVersus(lane);
            vs = getVersusById(newVsId);
            logger.info({ versusId: vs.id, lane }, 'No se encontró versus abierto. Se creó uno nuevo.');
          } else {
            logger.info({ versusId: vs.id, lane: vs.lane || lane }, 'Se encontró un versus abierto compatible.');
          }

          // 3) Asignar participante
          assignParticipantToVersusAndAttach(vs.id, id, numericPlayer);
          logger.debug({ versusId: vs.id, participantId: id, player: numericPlayer }, 'Participante asignado al slot del Versus');

          // 4) Re-obtener para verificar estado
          const refreshed = getVersusById(vs.id);
          const devicesFor = (p) => (p === 1 ? ['arduino1', 'tablet1'] : p === 2 ? ['arduino2', 'tablet2'] : []);

          if (!(refreshed.player1_id && refreshed.player2_id)) {
            // Caso: Esperando oponente
            logger.info({ versusId: refreshed.id, lane }, 'Versus incompleto: esperando al oponente');
            
            req.wsContext.broadcastToMonitors(
              {
                type: 'waiting_for_opponent',
                player: numericPlayer,
                lane,
                participantId: id,
                versusId: vs.id,
                name,
                photoUrl,
                timestamp: Date.now(),
              },
              [...devicesFor(numericPlayer), 'pantalla', 'admin']
            );
          } else {
            // Caso: Ambos listos
            logger.info(
              { versusId: refreshed.id, p1: refreshed.player1_id, p2: refreshed.player2_id }, 
              '¡Versus completo! Iniciando cuenta regresiva'
            );

            const p1 = getParticipantById(refreshed.player1_id);
            const p2 = getParticipantById(refreshed.player2_id);

            // Defensive checks: ensure players numbers differ and lanes are complementary
            const playersDiffer = p1.player !== p2.player;
            const lanesDiffer = (typeof p1.lane === 'string' && typeof p2.lane === 'string') ? p1.lane.toUpperCase() !== p2.lane.toUpperCase() : true;

            if (!p1 || !p2) {
              logger.warn({ versusId: refreshed.id }, 'Versus marcado listo pero faltan datos de participantes');
            } else if (!playersDiffer) {
              logger.warn({ versusId: refreshed.id, p1: p1.player, p2: p2.player }, 'Versus tiene ambos participantes con mismo número de player; no se inicia');
            } else if (!lanesDiffer) {
              logger.warn({ versusId: refreshed.id, lane1: p1.lane, lane2: p2.lane }, 'Versus tiene participantes en el mismo lane; no se inicia');
            } else {
              const payload = {
                type: 'start_countdown',
                lane,
                versusId: refreshed.id,
                players: [
                  { id: p1.id, player: p1.player, name: p1.name, photoUrl: p1.photo_url || p1.photoUrl },
                  { id: p2.id, player: p2.player, name: p2.name, photoUrl: p2.photo_url || p2.photoUrl },
                ],
                countdownSeconds: config.countdownSeconds || 3,
                timestamp: Date.now(),
              };

              // Ensure both tablets always receive the start_countdown
              const targetSet = new Set(['pantalla', 'admin']);
              // Always include both tablets explicitly
              targetSet.add('tablet1');
              targetSet.add('tablet2');

              // Also include arduinos and any other device slots for completeness
              devicesFor(1).forEach((d) => targetSet.add(d));
              devicesFor(2).forEach((d) => targetSet.add(d));

              const targetDevices = Array.from(targetSet);

              logger.debug({ targetDevices, versusId: refreshed.id }, 'Broadcasting start_countdown to devices');

              req.wsContext.broadcastToMonitors(payload, targetDevices);
            }
          }
        } else {
          logger.warn({ lane, player: numericPlayer }, 'Registro exitoso pero no cumple requisitos para entrar en Versus');
        }
      }

      res.status(200).json({ success: true, id, photoUrl });
    } catch (error) {
      logger.error({ error: error.message, stack: error.stack }, 'Error crítico en /api/registro');
      res.status(500).json({ success: false, error: 'Error procesando registro' });
    }
  });

  if (hasFrontendBuild) {
    app.use(express.static(frontendDistDir, {
      index: false,
      maxAge: '1h',
      etag: false,
    }));

    // SPA fallback
    app.get('*', (req, res) => {
      res.sendFile(frontendIndexPath);
    });

    logger.info({ path: frontendDistDir }, 'Frontend build encontrado');
  } else {
    logger.warn({ path: frontendDistDir }, 'No se encontró build de frontend en dist/');
    app.get('/', (_req, res) => {
      res.status(404).send('Frontend no disponible. Coloca tu build en dist/');
    });
  }

  return app;
}
