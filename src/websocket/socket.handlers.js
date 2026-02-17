module.exports = {
  identify: (data, ws, ctx) => {
    // Es vital que desde tus dispositivos mandes "clientType": "arduino1", etc.
    ws.clientType = data.clientType || 'unknown';
    ws.clientName = data.name;
    ws.connectionStatus = 'activo'; // Arranca como activo por defecto

    ctx.logger.info(
      { socketId: ws.socketId, clientType: ws.clientType, name: ws.clientName }, 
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
    ctx.broadcastToMonitors({ 
      type: 'stop_timer', 
      player: data.player, 
      timestamp: Date.now() 
    },"pantalla");
  }
};