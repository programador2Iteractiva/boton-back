# Backend WebSocket ultra simple

Backend Node.js para circuito cerrado, optimizado para baja latencia.

## Incluye

- WebSocket con `ws` (sin `socket.io`)
- Flujo de eventos en un solo archivo (`src/websocket/server.js`)
- Heartbeat para limpiar sockets inactivos
- Métrica de clientes activos para frontend
- Base SQLite inicializada para futuras funcionalidades

## Estructura mínima

```text
src/
  config/
    env.js
  db/
    connection.js
    migrations.js
  logger/
    logger.js
  websocket/
    server.js
    socket.handlers.js
  index.js
```

## Instalación

```bash
npm install
```

## Ejecutar

```bash
npm run dev
```

o producción:

```bash
npm start
```

## Enfoque de latencia

- No hay persistencia de eventos en base de datos
- `heartbeat` solo actualiza memoria del socket
- `identify` solo actualiza memoria del socket
- `stop` se reenvía al frontend inmediatamente

## Base de datos

- SQLite se inicializa al arrancar para uso futuro
- Actualmente **no** se guardan eventos de socket

## Protocolo de mensajes

### 1) Identificación de cliente

```json
{ "type": "identify", "clientType": "frontend", "name": "Pantalla 1" }
```

`clientType`: cualquier texto (`frontend`, `device`, `arduino1`, etc.)

### 2) Evento stop

```json
{ "type": "stop", "player": "A" }
```

### 3) Heartbeat

```json
{ "type": "heartbeat" }
```

### 4) Pedir clientes activos

```json
{ "type": "get_active_clients" }
```

Respuesta:

```json
{
  "type": "active_clients",
  "data": { "total": 3, "frontend": 1, "device": 1, "unknown": 1 },
  "timestamp": 1739800000000
}
```

Además, el servidor envía `active_clients` automáticamente cuando se conecta, identifica o desconecta un cliente.

## Agregar eventos nuevos (rápido)

Edita `src/websocket/socket.handlers.js` y agrega un handler nuevo:

```js
nuevo_evento: (data, ws, ctx) => {
  // lógica
}
```

## Notas

- Mantengo tu archivo original `run_server_basic.js` como referencia.
- El entrypoint nuevo es `src/index.js`.
