# HIST-029: Conexion WebSocket para updates en tiempo real

> **Estado**: Pendiente de sprint planning
> **Fase**: 5 - Dashboard MVP
> **Depende de**: [HIST-012](./HIST-012-api-rest-autenticacion.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** dashboard **quiero** recibir actualizaciones en tiempo real **para** ver cambios de estado sin refrescar la pagina

---

## Descripcion Tecnica

### Contexto Actual
La API REST (HIST-012) permite consultar datos bajo demanda. El cloud emite eventos internos cuando cambia el estado de un agent, se recibe una alerta, se completa un comando o se solicita una aprobacion. Pero estos eventos no llegan al dashboard hasta que el usuario refresca la pagina o navega. Se necesita un canal de comunicacion en tiempo real entre el cloud y el dashboard.

### Objetivo
Implementar tanto en el lado del cloud (endpoint WebSocket) como en el dashboard (cliente WebSocket) la conexion en tiempo real. El endpoint WebSocket del cloud requiere autenticacion con el mismo token JWT de Azure Entra ID. El dashboard se suscribe a eventos al conectar y actualiza el estado de la UI reactivamente. Se implementa fallback a HTTP polling si WebSocket no esta disponible y reconexion automatica con backoff exponencial.

### Eventos soportados

| Evento | Payload | Uso en Dashboard |
|--------|---------|-----------------|
| `agent_status_changed` | `{ agentId, oldStatus, newStatus, timestamp }` | Actualizar badge de estado en lista y detalle |
| `new_alert` | `{ alertId, agentId, rule, severity, message, timestamp }` | Notificacion + actualizar contadores |
| `approval_requested` | `{ requestId, agentId, action, riskLevel, timeout, timestamp }` | Notificacion + badge en navegacion |
| `command_completed` | `{ commandId, agentId, status, exitCode, duration, timestamp }` | Actualizar estado del comando en detalle/historial |

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Dashboard carga
      |
  Obtener token JWT via MSAL
      |
  Conectar WebSocket: wss://api.example.com/ws?token=<jwt>
      |
  +-------------+      +----------------------------+
  | Conectado   |      | Fallo de conexion          |
  |             |      |   -> Fallback a polling     |
  | Escuchar    |      |   GET /events?since=<ts>    |
  | eventos     |      |   cada 10s                  |
  +------+------+      +----------------------------+
         |
  Evento recibido (JSON)
         |
  Dispatcher: segun event.type
         |
  +------+--------+---------+----------+
  | status_changed | new_alert | approval | command |
  |                |           |          |         |
  | Actualizar    | Mostrar   | Badge +  | Actualizar
  | estado agent  | toast     | notif.   | resultado
  | en UI store   |           |          |          |
  +---------------+-----------+----------+----------+

  Si WebSocket se desconecta:
      |
  Reconexion con backoff: 1s, 2s, 4s, 8s, 16s, 32s, max 60s
  + jitter aleatorio (0-1s)
      |
  Al reconectar: solicitar eventos perdidos desde ultimo timestamp
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── websocket/
│   ├── ws-server.ts                    # Setup WebSocket server (ws library)
│   ├── ws-auth.ts                      # Middleware de autenticacion JWT para WS
│   ├── ws-handler.ts                   # Dispatcher de eventos a clientes conectados
│   └── ws-types.ts                     # Tipos de eventos WS
└── __tests__/
    └── websocket/
        ├── ws-auth.test.ts
        └── ws-handler.test.ts

packages/dashboard/src/
├── realtime/
│   ├── ws-client.ts                    # Cliente WebSocket con reconexion
│   ├── ws-context.tsx                  # React context para acceso global
│   ├── useRealtimeEvent.ts            # Hook para suscribirse a eventos especificos
│   └── polling-fallback.ts            # Fallback a HTTP polling
├── hooks/
│   └── useRealtimeConnection.ts       # Hook de estado de conexion (connected/reconnecting/polling)
└── __tests__/
    └── realtime/
        ├── ws-client.test.ts
        └── useRealtimeEvent.test.ts

packages/shared/src/
└── types/
    └── ws-events.ts                    # Tipos compartidos de eventos WS
```

</details>

---

## Fuera de Alcance

- Implementacion de la emision de eventos desde los procesadores del cloud (los procesadores de HIST-014, HIST-018, HIST-025 emiten eventos internos; aqui solo se conecta el WebSocket server a esos eventos)
- Notificaciones push (browser notifications API)
- Persistencia de eventos para replay completo
- WebSocket multi-room / channels por tenant (se filtra server-side por tenant del token)
- Rate limiting de eventos por cliente

---

## Acceptance Criteria

- [ ] Cloud expone endpoint WebSocket en `/ws` autenticado con JWT (token como query param o primer mensaje)
- [ ] Solo usuarios autenticados con token JWT valido pueden establecer conexion WebSocket
- [ ] Token expirado durante la conexion cierra el WebSocket con codigo 4401 y mensaje descriptivo
- [ ] Dashboard se conecta automaticamente al WebSocket al cargar la app
- [ ] Dashboard recibe eventos `agent_status_changed`, `new_alert`, `approval_requested`, `command_completed`
- [ ] Los eventos solo contienen datos del tenant del usuario autenticado (filtrado server-side)
- [ ] Si WebSocket no disponible o falla la conexion: fallback automatico a polling cada 10 segundos
- [ ] Reconexion automatica con backoff exponencial (1s, 2s, 4s, ..., max 60s) + jitter
- [ ] Al reconectar, se solicitan eventos perdidos desde el ultimo timestamp recibido
- [ ] Indicador visual de estado de conexion en el dashboard (conectado/reconectando/polling)
- [ ] Ping/pong keepalive cada 30 segundos para evitar timeout de proxies/nginx (60s default)
- [ ] Hook `useRealtimeEvent(eventType, callback)` disponible para que cualquier componente se suscriba a eventos

---

## Notas de Interface Design

### Jerarquia de Informacion

| Nivel | Elemento | Descripcion |
|-------|----------|-------------|
| Primario | Eventos criticos (alertas, aprobaciones) | Deben captar atencion inmediata del operador |
| Secundario | Cambios de estado de agents | Actualizaciones importantes pero no urgentes |
| Terciario | Indicador de conexion, comandos completados | Informacion de contexto y confirmaciones |

### Estados de UI

| Estado | Comportamiento |
|--------|---------------|
| **Vacio** | Sin eventos aun: no se muestra nada especial, la conexion esta activa en background |
| **Cargando** | Conexion WebSocket en progreso: indicador sutil en la barra de estado (dot pulsante amarillo) |
| **Error** | Conexion perdida: dot rojo + tooltip "Conexion perdida. Reconectando..." en header. Si fallback a polling: dot naranja + "Modo polling activo" |
| **Saturado** | Muchos eventos simultaneos: agrupar toasts (max 3 visibles), cola FIFO para los demas. Batch updates al store para evitar re-renders excesivos |

### Componentes Clave

| Componente | Responsabilidad |
|------------|----------------|
| `WebSocketContext` | React context que expone estado de conexion y metodo `subscribe(eventType, callback)` |
| `ConnectionIndicator` | Dot de color en el header: verde (WS activo), amarillo (reconectando), naranja (polling), rojo (desconectado) |
| `useRealtimeEvent` | Hook que suscribe un componente a un tipo de evento especifico, con auto-cleanup al desmontar |

### Interacciones

| Interaccion | Comportamiento |
|-------------|---------------|
| Evento `agent_status_changed` recibido | Badge de estado del agent se actualiza in-place sin refetch completo |
| Evento `new_alert` recibido | Toast notification + incrementar contador de alertas en sidebar |
| Evento `approval_requested` recibido | Toast notification + badge numerico en item "Aprobaciones" del sidebar |
| Evento `command_completed` recibido | Si el usuario esta viendo el detalle de ese agent, actualizar resultado inline |
| Conexion perdida | Dot cambia a rojo, aparece tooltip. Reconexion automatica en background |
| Reconexion exitosa | Dot vuelve a verde, toast "Conexion restaurada". Re-sync de eventos perdidos |

---

## Notas Tecnicas

- **Library WebSocket server**: Usar `ws` (library nativa de Node.js WebSocket) en cloud-api. Socket.IO es una opcion pero anade overhead innecesario para este caso
- **Autenticacion WS**: Validar token JWT en el handshake (`upgrade` request). No aceptar conexiones sin token valido. Token como query param `?token=<jwt>` (alternativa: primer mensaje post-conexion con token)
- **Sticky sessions**: Si cloud-api escala a multiples instancias, WebSocket requiere sticky sessions (basadas en cookie o IP). Documentar para infra. Alternativa: usar Redis pub/sub para broadcast entre instancias (Fase Futura)
- **Nginx timeout**: Nginx cierra conexiones WebSocket idle a los 60s por defecto. El keepalive ping/pong cada 30s evita esto. Config nginx: `proxy_read_timeout 3600s;`
- **Batching de updates**: Si llegan muchos eventos rapido (ej: 50 agents cambian de estado), agrupar los updates al store de React con un debounce de 100ms para evitar cascada de re-renders
- **Tipos compartidos**: Definir tipos de eventos WS en `@it-agents/shared` para que cloud-api y dashboard usen los mismos tipos
- **Graceful shutdown**: Al cerrar el servidor, enviar mensaje de cierre a todos los clientes WS conectados
- **Testing**: Mock de WebSocket con `vitest` usando `MockWebSocket` o `ws` mock. Para integration tests, levantar WS server real en puerto aleatorio

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/shared/src/types/ws-events.ts` [POR CREAR] | CREAR | Tipos compartidos de eventos WS |
| `packages/cloud-api/src/websocket/ws-server.ts` [POR CREAR] | CREAR | Setup y arranque del WS server |
| `packages/cloud-api/src/websocket/ws-auth.ts` [POR CREAR] | CREAR | Validacion JWT en handshake WS |
| `packages/cloud-api/src/websocket/ws-handler.ts` [POR CREAR] | CREAR | Dispatcher: recibe evento interno, envia a clientes filtrados por tenant |
| `packages/cloud-api/src/websocket/ws-types.ts` [POR CREAR] | CREAR | Tipos internos del WS server |
| `packages/cloud-api/src/__tests__/websocket/ws-auth.test.ts` [POR CREAR] | CREAR | Tests de autenticacion WS |
| `packages/cloud-api/src/__tests__/websocket/ws-handler.test.ts` [POR CREAR] | CREAR | Tests del handler/dispatcher |
| `packages/dashboard/src/realtime/ws-client.ts` [POR CREAR] | CREAR | Cliente WS con reconexion y backoff |
| `packages/dashboard/src/realtime/ws-context.tsx` [POR CREAR] | CREAR | React context para WS |
| `packages/dashboard/src/realtime/useRealtimeEvent.ts` [POR CREAR] | CREAR | Hook de suscripcion a eventos |
| `packages/dashboard/src/realtime/polling-fallback.ts` [POR CREAR] | CREAR | Fallback a HTTP polling |
| `packages/dashboard/src/hooks/useRealtimeConnection.ts` [POR CREAR] | CREAR | Hook estado de conexion |
| `packages/dashboard/__tests__/realtime/ws-client.test.ts` [POR CREAR] | CREAR | Tests del cliente WS |
| `packages/dashboard/__tests__/realtime/useRealtimeEvent.test.ts` [POR CREAR] | CREAR | Tests del hook |
| `packages/dashboard/src/main.tsx` | MODIFICAR | Envolver App con WebSocketContext |
| `packages/cloud-api/src/index.ts` | MODIFICAR | Inicializar WS server junto con HTTP server |
| `packages/shared/src/index.ts` | MODIFICAR | Re-exportar tipos de WS events |

</details>

---

## Tareas

### Tarea 1: Tipos compartidos de eventos WS y servidor WebSocket en cloud-api

**Bloqueada por**: ninguna (HIST-012 debe estar completada)

#### Branch Strategy
```
feature/HIST-029-websocket                      <- branch de la HU
 └── feature/HIST-029-T1-ws-server             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Definir los tipos de eventos WebSocket en `@it-agents/shared`. Crear el servidor WebSocket en cloud-api usando la library `ws`, integrado con el HTTP server existente (upgrade path). Implementar autenticacion JWT en el handshake: validar token, extraer tenant_id. Implementar handler que mantiene un mapa de conexiones por tenant y despacha eventos a los clientes correspondientes. Implementar ping/pong keepalive cada 30s.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ws-auth.test.ts` - conexion con token JWT valido -> aceptada, tenant_id extraido |
| RED 2 | Escribir test: `ws-auth.test.ts` - conexion sin token -> rechazada con 401 |
| RED 3 | Escribir test: `ws-auth.test.ts` - conexion con token expirado -> rechazada con 4401 |
| RED 4 | Escribir test: `ws-handler.test.ts` - emit evento interno -> solo clientes del tenant correcto reciben el mensaje |
| RED 5 | Escribir test: `ws-handler.test.ts` - cliente de tenant A no recibe eventos de tenant B |
| RED 6 | Escribir test: `ws-handler.test.ts` - desconexion limpia de cliente -> eliminado del mapa de conexiones |
| GREEN | Implementar ws-server, ws-auth, ws-handler con library `ws` |
| REFACTOR | Extraer constantes (ping interval, close codes), verificar graceful shutdown |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "websocket"` -> pasan
- `pnpm typecheck` -> sin errores en todo el monorepo

#### Tests Manuales
- Conectar con wscat: `wscat -c "ws://localhost:3000/ws?token=<jwt>"` -> conexion exitosa
- Conectar sin token -> rechazo inmediato
- Enviar evento interno via helper -> cliente recibe JSON del evento

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-029-T1-ws-server` desde `feature/HIST-029-websocket`
2. **Usar skill `/brainstorming`** -> explorar opciones de WebSocket server (ws vs socket.io), autenticacion
3. **Entrar en plan mode** -> disenar arquitectura del WS server y tenant filtering
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-029-websocket`

---

### Tarea 2: Cliente WebSocket en dashboard con reconexion y fallback a polling

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-029-websocket                          <- branch de la HU
 └── feature/HIST-029-T2-ws-client                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear el cliente WebSocket en el dashboard que conecta al endpoint del cloud, maneja reconexion con backoff exponencial + jitter, y hace fallback a HTTP polling si WebSocket no esta disponible. Crear `WebSocketContext` que wrappea la app y expone el estado de conexion. Crear hook `useRealtimeEvent(eventType, callback)` para que los componentes se suscriban a tipos de evento especificos. Crear `ConnectionIndicator` visual.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ws-client.test.ts` - conecta al URL correcto con token como query param |
| RED 2 | Escribir test: `ws-client.test.ts` - al desconectarse, reintenta con backoff (1s, 2s, 4s...) |
| RED 3 | Escribir test: `ws-client.test.ts` - tras max reintentos fallidos, activa polling fallback |
| RED 4 | Escribir test: `ws-client.test.ts` - recibe mensaje JSON y emite evento tipado |
| RED 5 | Escribir test: `useRealtimeEvent.test.ts` - suscribe a evento y recibe callback cuando llega |
| RED 6 | Escribir test: `useRealtimeEvent.test.ts` - cleanup al desmontar componente |
| GREEN | Implementar ws-client, ws-context, useRealtimeEvent, polling-fallback, ConnectionIndicator |
| REFACTOR | Optimizar batching de eventos, verificar memory leaks en suscripciones |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "ws-client|useRealtimeEvent"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Dashboard conecta al WS y muestra dot verde en header
- Parar WS server -> dot cambia a rojo, reconexion automatica
- Reiniciar WS server -> dot vuelve a verde
- Bloquear WS en network -> cambia a polling (dot naranja)
- Evento de cambio de estado de agent -> badge se actualiza en la lista sin refrescar

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-029-T2-ws-client` desde `feature/HIST-029-websocket`
2. **Leer `.interface-design/system.md`** antes de implementar ConnectionIndicator
3. **Usar skill `/brainstorming`** -> explorar patrones de reconexion, batching, React context para WS
4. **Entrar en plan mode** -> disenar API del ws-client y hooks
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar ConnectionIndicator
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-029-websocket`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Antes de implementar UI | Leer `.interface-design/system.md` | Seguir la direccion de diseno establecida |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Al terminar componente visual | `/interface-design:critique` | Evaluar calidad visual del componente |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
