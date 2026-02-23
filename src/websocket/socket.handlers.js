module.exports = {
  identify: (data, ws, ctx) => {
    // Es vital que desde tus dispositivos mandes "clientType": "arduino1", etc.
    ws.clientType = data.clientType || 'unknown';
    ws.clientName = data.name;
    ws.connectionStatus = 'activo'; // Arranca como activo por defecto

    // Asignar línea a los Arduinos
    if (ws.clientType === 'arduino1') {
      ws.lane = 'LEFT';
      ctx.logger.info({ socketId: ws.socketId, clientType: ws.clientType, lane: 'LEFT' }, 'Arduino ligado a línea LEFT');
    } else if (ws.clientType === 'arduino2') {
      ws.lane = 'RIGHT';
      ctx.logger.info({ socketId: ws.socketId, clientType: ws.clientType, lane: 'RIGHT' }, 'Arduino ligado a línea RIGHT');
    }

    ctx.logger.info(
      { socketId: ws.socketId, clientType: ws.clientType, name: ws.clientName, lane: ws.lane }, 
      'Cliente identificado exitosamente'
    );
    
    // Avisamos al frontend que alguien nuevo entró
    ctx.broadcastMetrics("admin");
  },

  heartbeat: (data, ws, ctx) => {
    ws.lastPing = Date.now();

    // 🌟 MAGIA: Si el dispositivo estaba "ausente" y volvió a mandar latidos, 
    // lo resucitamos y le avisamos a la pantalla.
    if (ws.connectionStatus === 'ausente') {
      ws.connectionStatus = 'activo';
      ctx.logger.info({ type: ws.clientType }, 'El dispositivo recuperó la conexión (Activo)');
      ctx.broadcastMetrics();
    }
  },

  get_active_clients: (data, ws, ctx) => {
    ws.send(JSON.stringify({ 
      type: 'active_clients', 
      data: ctx.getMetrics(), 
      timestamp: Date.now() 
    }));
  },

  stop: (data, ws, ctx) => {
    const { getActiveVersusForLane, recordFinishTime, getVersusById, getParticipantById } = require('../db/repositories/participants.repository');

    // Validar que el Arduino tenga una línea asignada
    const lane = data.lane || ws.lane;
    if (!lane) {
      ctx.logger.warn({ socketId: ws.socketId, clientType: ws.clientType }, 'Arduino envió stop sin línea asignada');
      ws.send(JSON.stringify({ type: 'error', message: 'Debe especificar una línea (LEFT/RIGHT)' }));
      return;
    }

    const laneUpper = typeof lane === 'string' ? lane.toUpperCase() : null;
    if (!['LEFT', 'RIGHT'].includes(laneUpper)) {
      ctx.logger.warn({ lane }, 'Línea inválida recibida en stop');
      ws.send(JSON.stringify({ type: 'error', message: 'Línea debe ser LEFT o RIGHT' }));
      return;
    }

    // Buscar versus activo para esta línea
    const versus = getActiveVersusForLane(laneUpper);
    if (!versus) {
      ctx.logger.warn({ lane: laneUpper }, 'No hay versus activo para esta línea');
      ws.send(JSON.stringify({ type: 'error', message: 'No hay carrera activa en esta línea' }));
      return;
    }

    const finishTime = new Date().toISOString();
    const result = recordFinishTime(versus.id, laneUpper, finishTime);

    ctx.logger.info({
      versusId: versus.id,
      lane: laneUpper,
      finishTime,
      bothFinished: result.bothFinished
    }, 'Línea terminó carrera');

    // Obtener información de los participantes
    const p1 = versus.player1_id ? getParticipantById(versus.player1_id) : null;
    const p2 = versus.player2_id ? getParticipantById(versus.player2_id) : null;

    if (!result.bothFinished) {
      // Primera línea en terminar
      const payload = {
        type: 'lane_finished',
        versusId: versus.id,
        lane: laneUpper,
        finishTime,
        isWinner: false,
        waitingFor: laneUpper === 'LEFT' ? 'RIGHT' : 'LEFT',
        players: [
          p1 ? { id: p1.id, player: p1.player, name: p1.name, photoUrl: p1.photo_url || p1.photoUrl } : null,
          p2 ? { id: p2.id, player: p2.player, name: p2.name, photoUrl: p2.photo_url || p2.photoUrl } : null,
        ].filter(Boolean),
        timestamp: Date.now(),
      };

      // Notificar a pantalla, admin y ambas tablets
      ctx.broadcastToMonitors(payload, ['pantalla', 'admin', 'tablet1', 'tablet2']);
    } else {
      // Ambas líneas terminaron - anunciar ganador
      const refreshed = getVersusById(versus.id);
      const winnerLane = refreshed.winner_lane;

      const payload = {
        type: 'race_finished',
        versusId: versus.id,
        winnerLane,
        leftFinishTime: refreshed.left_finish_time,
        rightFinishTime: refreshed.right_finish_time,
        players: [
          p1 ? { id: p1.id, player: p1.player, name: p1.name, photoUrl: p1.photo_url || p1.photoUrl, lane: p1.lane } : null,
          p2 ? { id: p2.id, player: p2.player, name: p2.name, photoUrl: p2.photo_url || p2.photoUrl, lane: p2.lane } : null,
        ].filter(Boolean),
        timestamp: Date.now(),
      };

      ctx.logger.info({
        versusId: versus.id,
        winnerLane,
        leftTime: refreshed.left_finish_time,
        rightTime: refreshed.right_finish_time
      }, '¡Carrera finalizada! Ganador determinado');

      // Notificar a pantalla, admin y ambas tablets
      ctx.broadcastToMonitors(payload, ['pantalla', 'admin', 'tablet1', 'tablet2', 'arduino1', 'arduino2']);
    }
  }
};