const { randomUUID } = require("crypto");
const WebSocket = require("ws");
const config = require("../config/env");
const logger = require("../logger/logger");
const handlers = require("./socket.handlers");

module.exports = function createSocketServer() {
  const wss = new WebSocket.Server({ port: config.wsPort });

  // --- HELPERS ---
  const getMetrics = () => {
    // 1. La lista estricta de dispositivos que nos importan
    const expectedDevices = [
      "arduino1",
      "arduino2",
      "tablet1",
      "tablet2",
      "pantalla",
    ];

    // 2. Por defecto, asumimos que todos están muertos/desconectados 🔴
    const status = expectedDevices.reduce((acc, dev) => {
      acc[dev] = "desconectado";
      return acc;
    }, {});

    // 3. Revisamos la lista de conectados reales y actualizamos su estado (🟢 o 🟡)
    wss.clients.forEach((c) => {
      if (
        c.readyState === WebSocket.OPEN &&
        expectedDevices.includes(c.clientType)
      ) {
        // Si está en nuestra lista VIP, le asignamos su estado real
        status[c.clientType] = c.connectionStatus || "activo";
      }
    });

    return status;
  };

  const broadcastToMonitors = (data, devices) => {
    const payload = JSON.stringify(data);
    const targetDevices = Array.isArray(devices) ? devices : [devices];

    wss.clients.forEach((c) => {
      if (
        c.readyState === WebSocket.OPEN &&
        targetDevices.includes(c.clientType)
      ) {
        c.send(payload);
      }
    });
  };

  const broadcastMetrics = () =>
    broadcastToMonitors(
      {
        type: "active_clients",
        data: getMetrics(),
        timestamp: Date.now(),
      },
      "admin",
    );

  const context = { getMetrics, broadcastToMonitors, broadcastMetrics, logger };

  // --- LÓGICA DE CONEXIÓN ---
  wss.on("connection", (ws, req) => {
    Object.assign(ws, {
      socketId: randomUUID(),
      clientType: "unknown",
      lastPing: Date.now(),
      connectionStatus: "activo", // <-- NUEVO: Estado inicial
    });

    logger.info(
      { socketId: ws.socketId, ip: req.socket?.remoteAddress },
      "Nueva conexión WS",
    );
    broadcastMetrics();

    ws.on("message", (msg) => {
      try {
        const data = JSON.parse(msg.toString("utf-8"));

        if (handlers[data.type]) {
          handlers[data.type](data, ws, context);
        } else {
          logger.warn({ type: data.type }, "Evento no reconocido");
        }
      } catch (error) {
        logger.error({ socketId: ws.socketId, error }, "JSON invalido");
        ws.send(
          JSON.stringify({ type: "error", message: "Formato JSON inválido" }),
        );
      }
    });

    ws.on("close", (code, reason) => {
      logger.info(
        { socketId: ws.socketId, code, reason: reason.toString() },
        "Cliente desconectado",
      );
      broadcastMetrics();
    });

    ws.on("error", (err) =>
      logger.error({ socketId: ws.socketId, err }, "Error en socket"),
    );
  });

const interval = setInterval(
    () => {
      const now = Date.now();

      wss.clients.forEach((c) => {
        if (c.readyState !== WebSocket.OPEN) return;

        // 🛡️ ¡NUEVO!: ESCUDO DE INMUNIDAD
        // Si el cliente es 'admin' o 'pantalla', saltamos las reglas de strikes
        if (["admin", "pantalla"].includes(c.clientType)) {
          return; 
        }

        const tiempoSinRespuesta = now - c.lastPing;

        // Evaluamos si pasó el tiempo límite (config.heartbeatTimeoutMs)
        if (tiempoSinRespuesta > config.heartbeatTimeoutMs) {
          // ¡EL VERDUGO VUELVE!: Si pasó el DOBLE del tiempo límite, está muerto físicamente
          if (tiempoSinRespuesta > config.heartbeatTimeoutMs * 2) {
            logger.warn(
              { socketId: c.socketId, type: c.clientType },
              "Dispositivo muerto físicamente. Eliminando fantasma 👻",
            );
            c.terminate(); // Esto disparará el evento ws.on("close") inmediatamente
            return; // Saltamos a la siguiente iteración
          }

          // Si solo pasó un timeout, es el Strike 1: lo marcamos ausente
          if (c.connectionStatus !== "ausente") {
            c.connectionStatus = "ausente";
          }
        } else {
          // Si el tiempo está dentro del límite, está perfectamente bien
          if (c.connectionStatus !== "activo") {
            c.connectionStatus = "activo";
          }
        }
      });

      // Emitimos el estado de la pista
      broadcastMetrics();
    },
    500, // Ejecución cada medio segundo
  );

  logger.info({ port: config.port }, "Servidor WebSocket corriendo");

  return {
    wss,
    broadcastToMonitors,
    shutdown: () =>
      new Promise((resolve) => {
        clearInterval(interval);
        wss.clients.forEach((c) => c.close(1001, "Server shutting down"));
        wss.close(() => {
          logger.info("Servidor WebSocket cerrado");
          resolve();
        });
      }),
  };
};
