# Backend WebSocket ultra simple

Backend Node.js para circuito cerrado, optimizado para baja latencia.

## Incluye

- WebSocket con `ws` (sin `socket.io`)
- API HTTP con `express`
- Hosting de frontend estático desde `dist/`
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
    repositories/
      participants.repository.js
  http/
    server.js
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

Copia el archivo de configuración:

```bash
cp .env.example .env
```

## Configuración de puertos

Por defecto:
- WebSocket: puerto `1337`
- API HTTP: puerto `443`
- Frontend HTTP: puerto `8080`

Puedes cambiar los puertos en el archivo `.env`:

```dotenv
PORT=1337
FRONTEND_PORT=8080
API_PORT=443
DB_PATH=./data/app.db
HEARTBEAT_TIMEOUT_MS=30000
FRONTEND_DIST_PATH=./dist
```

- `PORT` = puerto WebSocket
- `FRONTEND_PORT` = puerto para servir frontend estático
- `API_PORT` = puerto para API y uploads
- `FRONTEND_DIST_PATH` = ruta del build compilado del frontend

### Si encuentras error "EADDRINUSE" (puerto ocupado)

**Opción 1:** Cambiar puerto en `.env`

```dotenv
API_PORT=8443
```

**Opción 2:** Liberar el puerto ocupado (Windows)

```powershell
.\scripts\kill-port.ps1 443
```

## Rutas HTTP principales

**Servidor Frontend (puerto 8080 por defecto):**
- `GET /` → interfaz de usuario (SPA fallback a `index.html`)
- `GET /assets/*` → recursos estáticos de frontend

**Servidor API (puerto 443 por defecto):**
- `GET /api/health` → estado del backend
- `POST /api/registro` → registro de participante con foto
- `GET /uploads/<archivo>` → imágenes subidas públicamente

## Ejecutar

```bash
npm run dev
```

o producción:

```bash
npm start
```

## Frontend

Coloca tu build compilado en la carpeta `dist/` (debe contener `dist/index.html`). El backend lo sirve automáticamente en la raíz HTTP.

## Enfoque de latencia

- No hay persistencia de eventos en base de datos
- `heartbeat` solo actualiza memoria del socket
- `identify` solo actualiza memoria del socket
- `stop` se reenvía al frontend inmediatamente

## Base de datos

- SQLite se inicializa al arrancar para uso futuro
- No se guardan eventos de socket
- Sí se guardan registros de participantes en tabla `participants`

## Endpoint de registro

- `POST /api/registro`
- Content-Type: `multipart/form-data`
- Campos:
  - `foto` (archivo)
  - `termsAccepted` / `acceptedTerms` / `aceptoTerminos` / `terms`
  - `userData` (JSON string) o campos directos del formulario

Al recibir el registro:

1. Guarda la imagen en carpeta pública `uploads`
2. Guarda datos del participante en SQLite
3. Notifica por socket a `pantalla` y `admin` con evento `update_player_info`

La foto queda pública en:

- `http://localhost:<HTTP_PORT>/uploads/<filename>`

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
