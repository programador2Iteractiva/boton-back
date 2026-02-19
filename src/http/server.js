const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const logger = require('../logger/logger');
const config = require('../config/env');
const { createParticipant } = require('../db/repositories/participants.repository');

function toBoolean(value) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value !== 'string') {
    return false;
  }

  return ['true', '1', 'yes', 'si', 'sí', 'on'].includes(value.toLowerCase());
}

function createHttpServer({ socketServer }) {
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

  // CORS middleware first (applies to all routes)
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

  app.get('/', (_req, res) => {
    res.status(200).send('Backend corriendo');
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
      const photoUrl = `http://localhost:${config.httpPort}/uploads/${filename}`;

      const player = Number.parseInt(userData.player ?? req.body.player, 10);
      const name = userData.name || userData.nombre || req.body.name || req.body.nombre || null;
      const lane = userData.lane ?? req.body.lane ?? null;

      const id = createParticipant({
        name,
        player: Number.isFinite(player) ? player : null,
        lane,
        termsAccepted,
        photoFilename: filename,
        photoUrl,
        userData
      });

      if (typeof req.wsContext?.broadcastToMonitors === 'function') {
        req.wsContext.broadcastToMonitors(
          {
            type: 'update_player_info',
            player: Number.isFinite(player) ? player : null,
            name,
            photoUrl
          },
          ['pantalla', 'admin']
        );
      }

      logger.info(
        { participantId: id, name, player, termsAccepted, filename, photoUrl, lane},
        'Registro guardado y notificado a monitores'
      );

      res.status(200).json({
        success: true,
        id,
        photoUrl
      });
    } catch (error) {
      logger.error({ error }, 'Error en /api/registro');
      res.status(500).json({ success: false, error: 'Error procesando registro' });
    }
  });

  const server = app.listen.bind(app);

  return {
    listen: (port) => {
      const httpServer = server(port, () => {
        logger.info({ port }, 'Servidor HTTP corriendo');
      });

      app.locals.httpServer = httpServer;

      return httpServer;
    },
    app,
    shutdown: () =>
      new Promise((resolve) => {
        if (!app.locals.httpServer) {
          resolve();
          return;
        }

        app.locals.httpServer.close(() => {
          logger.info('Servidor HTTP cerrado');
          resolve();
        });
      })
  };
}

module.exports = createHttpServer;
