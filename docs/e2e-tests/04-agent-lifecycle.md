# Plan de Pruebas E2E — Ciclo de Vida del Agente

**Documento:** `04-agent-lifecycle.md`
**Version:** 1.0.0
**Fecha:** 2026-02-19
**Cobertura:** Heartbeat, transiciones de estado, paginacion de agentes, notificaciones WebSocket, reconexion

---

## Tabla de Contenidos

1. [Alcance y Objetivos](#1-alcance-y-objetivos)
2. [Arquitectura bajo prueba](#2-arquitectura-bajo-prueba)
3. [Requisitos del Entorno](#3-requisitos-del-entorno)
4. [Datos de Prueba Globales](#4-datos-de-prueba-globales)
5. [Casos de Prueba](#5-casos-de-prueba)
   - [TC-LIFE-001 — Primer heartbeat: pending → online](#tc-life-001)
   - [TC-LIFE-002 — Heartbeat continuo mantiene estado online](#tc-life-002)
   - [TC-LIFE-003 — Expiracion TTL: online → offline](#tc-life-003)
   - [TC-LIFE-004 — Recuperacion tras offline: offline → online](#tc-life-004)
   - [TC-LIFE-005 — Heartbeat con timestamp futuro (clock skew)](#tc-life-005)
   - [TC-LIFE-006 — Heartbeat con timestamp obsoleto (stale)](#tc-life-006)
   - [TC-LIFE-007 — Rechazo: agent_id inexistente](#tc-life-007)
   - [TC-LIFE-008 — Rechazo: tenant_id invalido](#tc-life-008)
   - [TC-LIFE-009 — Metricas fuera de rango](#tc-life-009)
   - [TC-LIFE-010 — Estado maintenance ignora heartbeat](#tc-life-010)
   - [TC-LIFE-011 — Transicion online → busy durante ejecucion de comando](#tc-life-011)
   - [TC-LIFE-012 — Transicion any → error por fallo critico](#tc-life-012)
   - [TC-LIFE-013 — TTL checker: busy → offline por expiracion](#tc-life-013)
   - [TC-LIFE-014 — TTL checker: solo agentes expirados se marcan offline](#tc-life-014)
   - [TC-LIFE-015 — WebSocket: notificacion agent_status_changed en pending → online](#tc-life-015)
   - [TC-LIFE-016 — WebSocket: notificacion agent_status_changed en online → offline](#tc-life-016)
   - [TC-LIFE-017 — WebSocket: sin evento si el estado no cambia](#tc-life-017)
   - [TC-LIFE-018 — GET /agents: listado paginado por defecto](#tc-life-018)
   - [TC-LIFE-019 — GET /agents: paginacion con page y pageSize explicitos](#tc-life-019)
   - [TC-LIFE-020 — GET /agents: pageSize maximo limitado a 100](#tc-life-020)
   - [TC-LIFE-021 — GET /agents: pagina fuera de rango retorna lista vacia](#tc-life-021)
   - [TC-LIFE-022 — GET /agents/:id: detalle completo del agente](#tc-life-022)
   - [TC-LIFE-023 — GET /agents/:id: 404 para agente inexistente](#tc-life-023)
   - [TC-LIFE-024 — GET /agents: aislamiento multi-tenant (RLS)](#tc-life-024)
   - [TC-LIFE-025 — Heartbeats concurrentes de multiples agentes](#tc-life-025)
   - [TC-LIFE-026 — Reconexion Service Bus: exponential backoff](#tc-life-026)
   - [TC-LIFE-027 — Reconexion Service Bus: agotamiento de reintentos](#tc-life-027)
   - [TC-LIFE-028 — Maquina de estados: transicion invalida rechazada](#tc-life-028)
   - [TC-LIFE-029 — Reconexion exitosa reanuda heartbeat y solicita comandos pendientes](#tc-life-029)
   - [TC-LIFE-030 — Eliminacion de agente online: heartbeat posterior rechazado](#tc-life-030)
   - [TC-LIFE-031 — Version del agente reportada en heartbeat](#tc-life-031)
6. [Matriz de Cobertura](#6-matriz-de-cobertura)
7. [Dependencias y Riesgos](#7-dependencias-y-riesgos)

---

## 1. Alcance y Objetivos

Este plan cubre las pruebas de extremo a extremo del ciclo de vida de los agentes en la plataforma IT Agents. Los objetivos son:

- Verificar que el flujo completo de heartbeat (agent → Service Bus → heartbeat-processor → DB) funciona correctamente.
- Confirmar todas las transiciones validas del enum `agent_status`.
- Validar que el `ttl-checker` marca agentes como `offline` exactamente cuando se supera el TTL de 90 segundos.
- Comprobar que los endpoints REST `GET /agents` y `GET /agents/:id` devuelven datos correctos con paginacion y aislamiento por tenant.
- Verificar que los eventos `agent_status_changed` se emiten via `appEvents` (y desde ahi a WebSocket en el dashboard) unicamente en cambios reales de estado.
- Validar el comportamiento de reconexion del agente: exponential backoff, reanudacion de heartbeat y solicitud de comandos pendientes tras reconexion exitosa.

**Fuera de alcance:**

- Pruebas de la UI del dashboard (cubiertas en `05-dashboard.md`).
- Pruebas de autenticacion y gestion de API keys (cubiertas en `02-auth.md`).
- Pruebas de ejecucion de comandos y prompts OpenCode (cubiertas en `06-commands.md`).

---

## 2. Arquitectura bajo prueba

```
[Agent process]
      |
      | Service Bus message (topic: agent-heartbeat)
      v
[heartbeat-listener.ts]  (cloud-api)
      |
      v
[heartbeat-processor.ts]
      |-- validateTimestamp() via heartbeat-validator.ts
      |-- updateHeartbeat()  via agent-repository.ts (con RLS tenant context)
      |-- appEvents.emit('agent_status_changed') si status cambia
      v
[PostgreSQL: agents table]
      ^
      |
[ttl-checker.ts]  (cron periodico)
      |-- SELECT agents WHERE status IN ('online','busy') AND last_heartbeat_at < NOW() - 90s
      |-- UPDATE agents SET status = 'offline'
      |-- appEvents.emit('agent_status_changed', { from: 'online'|'busy', to: 'offline' })

[appEvents (TypedEventEmitter)]
      |-- subscriptores WebSocket push al dashboard
      v
[Dashboard WebSocket client]  agent_status_changed event

[REST API]
  GET /agents           -> lista paginada (scope: tenant via RLS)
  GET /agents/:id       -> detalle del agente
```

**Archivos clave:**

| Archivo | Paquete | Rol |
|---|---|---|
| `src/services/heartbeat/heartbeat-processor.ts` | cloud-api | Procesa mensaje Service Bus, actualiza DB, emite evento |
| `src/services/heartbeat/heartbeat-validator.ts` | cloud-api | Valida timestamp con tolerancia de clock skew (5s) y stale (5min) |
| `src/services/heartbeat/ttl-checker.ts` | cloud-api | Cron que expira agentes sin heartbeat en 90s |
| `src/events/event-emitter.ts` | cloud-api | TypedEventEmitter con eventos `agent_status_changed` y `command_completed` |
| `src/routes/agents.ts` | cloud-api | Router REST para listado y detalle de agentes |
| `src/services/heartbeat/heartbeat-service.ts` | agent | Envia heartbeat cada 30s al Service Bus |
| `src/services/reconnection/reconnection-service.ts` | agent | Gestiona reconexion con exponential backoff |
| `src/services/reconnection/connection-state-machine.ts` | agent | FSM: disconnected ↔ reconnecting ↔ connected |

---

## 3. Requisitos del Entorno

| Componente | Requisito |
|---|---|
| Base de datos | PostgreSQL con schema aplicado (migraciones ejecutadas), RLS habilitada |
| Service Bus | Azure Service Bus o emulador local con topic `agent-heartbeat` y subscription `heartbeat-processor` |
| cloud-api | Proceso corriendo en modo test o instancia dedicada de pruebas |
| Agent | Proceso configurado con `AGENT_HEARTBEAT_INTERVAL_MS=30000` |
| WebSocket | Cliente de prueba conectado al endpoint WS del dashboard (o mock de `appEvents`) |
| Variables de entorno | `DATABASE_URL`, `SERVICE_BUS_CONNECTION_STRING`, `TENANT_ID`, `AGENT_API_KEY` |

**TTL checker configuration en pruebas:**

```
TTL_SECONDS=90
TTL_CHECK_INTERVAL_MS=5000
```

---

## 4. Datos de Prueba Globales

### Tenants

```
TENANT_A_ID = "aaaaaaaa-0000-0000-0000-000000000001"
TENANT_A_NAME = "Acme IT"

TENANT_B_ID = "bbbbbbbb-0000-0000-0000-000000000002"
TENANT_B_NAME = "Globex IT"
```

### Agentes base

```
AGENT_ALPHA = {
  id: "agent-aaaa-0000-0000-000000000001",
  tenant_id: TENANT_A_ID,
  name: "alpha-server",
  status: "pending"          // estado inicial por defecto en registro
}

AGENT_BETA = {
  id: "agent-bbbb-0000-0000-000000000002",
  tenant_id: TENANT_A_ID,
  name: "beta-server",
  status: "pending"
}

AGENT_GAMMA = {
  id: "agent-cccc-0000-0000-000000000003",
  tenant_id: TENANT_B_ID,
  name: "gamma-server",
  status: "pending"
}
```

### Payload de heartbeat valido (referencia)

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "<ISO 8601 current time>",
  "metrics": {
    "cpu_percent": 45.2,
    "memory_used_mb": 6144,
    "memory_total_mb": 16384,
    "uptime_seconds": 864000
  }
}
```

### Constantes del sistema

```
HEARTBEAT_INTERVAL_S = 30
TTL_SECONDS = 90
CLOCK_SKEW_TOLERANCE_MS = 5000      (5 segundos)
STALE_THRESHOLD_MS = 300000         (5 minutos)
RECONNECT_BASE_DELAY_MS = 1000
RECONNECT_CAP_DELAY_MS = 60000
```

---

## 5. Casos de Prueba

---

### TC-LIFE-001

### TC-LIFE-001: Primer heartbeat — transicion pending → online

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'pending'` y `last_heartbeat_at = NULL`.
- La tabla `agents` tiene RLS configurada para TENANT_A_ID.
- El heartbeat-processor esta disponible y conectado a la DB.

**Datos de prueba:**

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": {
    "cpu_percent": 45.2,
    "memory_used_mb": 6144,
    "memory_total_mb": 16384,
    "uptime_seconds": 864000
  }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA en DB con `status = 'pending'`, `last_heartbeat_at = NULL`.
2. Publicar el payload anterior al topic `agent-heartbeat` del Service Bus (o llamar directamente a `processHeartbeat(payload, deps)`).
3. Esperar procesamiento del mensaje (max 2s).
4. Consultar DB: `SELECT status, last_heartbeat_at FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`.
5. Verificar que `appEvents` emitio el evento `agent_status_changed`.

**Resultado esperado:**

- `result.success === true`
- `result.statusChanged === true`
- DB: `status = 'online'`
- DB: `last_heartbeat_at` es NOT NULL y aproximadamente igual al timestamp del heartbeat
- `appEvents` emitio exactamente 1 evento `agent_status_changed` con:
  ```json
  {
    "agent_id": "agent-aaaa-0000-0000-000000000001",
    "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
    "from": "pending",
    "to": "online",
    "timestamp": "<ISO 8601>"
  }
  ```
- WebSocket: el dashboard recibe el evento `agent_status_changed` con `from: "pending"`, `to: "online"`.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-002

### TC-LIFE-002: Heartbeat continuo — estado online se mantiene sin emitir evento

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'online'` (post TC-LIFE-001 o seeded directamente).
- `last_heartbeat_at` tiene un valor previo valido.

**Datos de prueba:**

Heartbeat 1 (T=0):
```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": { "cpu_percent": 30.0, "memory_used_mb": 4096, "memory_total_mb": 16384, "uptime_seconds": 3600 }
}
```

Heartbeat 2 (T=30s):
```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:30.000Z",
  "metrics": { "cpu_percent": 32.1, "memory_used_mb": 4200, "memory_total_mb": 16384, "uptime_seconds": 3630 }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'online'`.
2. Registrar el listener de `appEvents` para capturar eventos `agent_status_changed`.
3. Enviar Heartbeat 1 via `processHeartbeat()`. Guardar `last_heartbeat_at` resultante como `T1`.
4. Esperar 50ms (para que el timestamp de DB difiera).
5. Enviar Heartbeat 2 via `processHeartbeat()`. Guardar `last_heartbeat_at` resultante como `T2`.
6. Consultar DB: `SELECT status, last_heartbeat_at FROM agents WHERE id = '...'`.

**Resultado esperado:**

- Ambas llamadas retornan `{ success: true, statusChanged: false }`.
- DB: `status = 'online'` (sin cambio).
- `T2 >= T1`: `last_heartbeat_at` se actualiza en cada heartbeat.
- `appEvents` NO emite ningun evento `agent_status_changed` (el estado no cambio).
- WebSocket: ningun evento enviado al dashboard.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-003

### TC-LIFE-003: Expiracion TTL — transicion online → offline

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'online'`.
- `ttl-checker` configurado con `ttlSeconds = 90`.
- Listener de `appEvents` activo.

**Datos de prueba:**

```sql
-- Forzar heartbeat antiguo (2 minutos atras, > 90s de TTL)
UPDATE agents
SET last_heartbeat_at = NOW() - INTERVAL '2 minutes'
WHERE id = 'agent-aaaa-0000-0000-000000000001';
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'online'`.
2. Ejecutar la query SQL para establecer `last_heartbeat_at = NOW() - 2 minutes`.
3. Llamar a `checkExpiredAgents({ pool, logger, ttlSeconds: 90, checkIntervalMs: 0 })`.
4. Guardar el valor de retorno como `expiredCount`.
5. Consultar DB: `SELECT status FROM agents WHERE id = '...'`.
6. Verificar el evento emitido por `appEvents`.

**Resultado esperado:**

- `expiredCount >= 1`.
- DB: `status = 'offline'`.
- DB: `updated_at` fue actualizado a aproximadamente NOW().
- `appEvents` emitio exactamente 1 evento `agent_status_changed`:
  ```json
  {
    "agent_id": "agent-aaaa-0000-0000-000000000001",
    "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
    "from": "online",
    "to": "offline",
    "timestamp": "<ISO 8601>"
  }
  ```
- WebSocket: el dashboard recibe el evento con `from: "online"`, `to: "offline"`.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-004

### TC-LIFE-004: Recuperacion tras offline — transicion offline → online

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'offline'`.
- Listener de `appEvents` activo.

**Datos de prueba:**

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:05:00.000Z",
  "metrics": {
    "cpu_percent": 15.0,
    "memory_used_mb": 2048,
    "memory_total_mb": 16384,
    "uptime_seconds": 100
  }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'offline'`.
2. Enviar el heartbeat anterior via `processHeartbeat()`.
3. Consultar DB: `SELECT status, last_heartbeat_at FROM agents WHERE id = '...'`.
4. Verificar el evento de `appEvents`.

**Resultado esperado:**

- `result.success === true`.
- `result.statusChanged === true`.
- DB: `status = 'online'`.
- DB: `last_heartbeat_at` actualizado a `2026-02-19T10:05:00.000Z` (o equivalente server-time).
- `appEvents` emitio 1 evento `agent_status_changed`:
  ```json
  {
    "from": "offline",
    "to": "online"
  }
  ```
- WebSocket: dashboard recibe `agent_status_changed` con `from: "offline"`, `to: "online"`.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-005

### TC-LIFE-005: Heartbeat con timestamp futuro — clock skew detectado, heartbeat aceptado

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'pending'`.
- `CLOCK_SKEW_TOLERANCE_MS = 5000` (5 segundos).

**Datos de prueba:**

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "<NOW + 10 seconds>",
  "metrics": {
    "cpu_percent": 50.0,
    "memory_used_mb": 8192,
    "memory_total_mb": 16384,
    "uptime_seconds": 500
  }
}
```

Donde `<NOW + 10 seconds>` es `new Date(Date.now() + 10_000).toISOString()`.

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'pending'`.
2. Capturar `serverTime = new Date()` justo antes del procesamiento.
3. Llamar a `processHeartbeat()` con el payload con timestamp futuro (+10s).
4. Consultar DB: `SELECT status, last_heartbeat_at FROM agents WHERE id = '...'`.
5. Verificar que `last_heartbeat_at <= serverTime + 1s` (el timestamp ajustado usa server time).

**Resultado esperado:**

- `result.success === true` (clock skew no rechaza el heartbeat).
- DB: `status = 'online'` (transicion normal).
- DB: `last_heartbeat_at` es aproximadamente `serverTime` (NO el timestamp futuro del agente; el validator ajusta al server time cuando `diff > CLOCK_SKEW_TOLERANCE_MS`).
- Logger registra un warning `'Clock skew detected, using server time'`.
- `appEvents` emitio `agent_status_changed` con `from: "pending"`, `to: "online"`.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-006

### TC-LIFE-006: Heartbeat con timestamp obsoleto — stale heartbeat aceptado con warning

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'pending'`.
- `STALE_THRESHOLD_MS = 300000` (5 minutos).

**Datos de prueba:**

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "<NOW - 10 minutes>",
  "metrics": {
    "cpu_percent": 20.0,
    "memory_used_mb": 3000,
    "memory_total_mb": 16384,
    "uptime_seconds": 72000
  }
}
```

Donde `<NOW - 10 minutes>` es `new Date(Date.now() - 600_000).toISOString()`.

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'pending'`.
2. Llamar a `processHeartbeat()` con el payload con timestamp de hace 10 minutos.
3. Consultar DB: `SELECT status, last_heartbeat_at FROM agents WHERE id = '...'`.

**Resultado esperado:**

- `result.success === true` (stale no rechaza el heartbeat; se registra warning pero se procesa).
- DB: `status = 'online'`.
- DB: `last_heartbeat_at` contiene el timestamp original del agente (no ajustado, porque `warning === 'STALE_HEARTBEAT'` usa `adjustedTimestamp = timestamp`).
- Logger registra un warning `'Stale heartbeat received'`.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-007

### TC-LIFE-007: Rechazo de heartbeat — agent_id no registrado

**Prioridad:** P0

**Precondiciones:**
- No existe ningun agente con ID `00000000-0000-0000-0000-ffffffffffff` en DB.

**Datos de prueba:**

```json
{
  "agent_id": "00000000-0000-0000-0000-ffffffffffff",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": {
    "cpu_percent": 50.0,
    "memory_used_mb": 4096,
    "memory_total_mb": 16384,
    "uptime_seconds": 100
  }
}
```

**Pasos:**

1. Verificar que no existe el agente: `SELECT COUNT(*) FROM agents WHERE id = '00000000-0000-0000-0000-ffffffffffff'` debe devolver 0.
2. Llamar a `processHeartbeat()` con el payload anterior.
3. Verificar el resultado.

**Resultado esperado:**

- `result.success === false`.
- `result.reason === 'AGENT_NOT_FOUND'`.
- DB: ningun registro modificado.
- `appEvents` NO emite ningun evento.
- Logger registra warning `'Heartbeat from unregistered agent'`.

**Cleanup:** Ninguno necesario (no se creo ningun registro).

---

### TC-LIFE-008

### TC-LIFE-008: Rechazo de heartbeat — tenant_id invalido (aislamiento RLS)

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe en DB con `tenant_id = TENANT_A_ID`.
- TENANT_B_ID existe en la tabla `tenants`.

**Datos de prueba:**

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "bbbbbbbb-0000-0000-0000-000000000002",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": {
    "cpu_percent": 50.0,
    "memory_used_mb": 4096,
    "memory_total_mb": 16384,
    "uptime_seconds": 100
  }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con `tenant_id = TENANT_A_ID`.
2. Llamar a `processHeartbeat()` con `tenant_id = TENANT_B_ID` (tenant incorrecto).
3. Verificar resultado.
4. Consultar DB: `SELECT status FROM agents WHERE id = 'agent-aaaa-...'` con contexto de TENANT_A_ID.

**Resultado esperado:**

- `result.success === false`.
- `result.reason === 'AGENT_NOT_FOUND'` (RLS oculta el agente al contexto de TENANT_B).
- DB: status del agente no cambia (permanece `pending`).
- `appEvents` NO emite ningun evento.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-009

### TC-LIFE-009: Heartbeat con metricas fuera de rango — comportamiento de validacion

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'pending'`.

**Datos de prueba:**

Payload con `cpu_percent` fuera del rango [0, 100]:
```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": {
    "cpu_percent": 150.0,
    "memory_used_mb": -1024,
    "memory_total_mb": 0,
    "uptime_seconds": -100
  }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'pending'`.
2. Intentar enviar el payload con metricas invalidas via Service Bus o llamando directamente al listener.
3. Verificar si el mensaje es rechazado por el schema de validacion del listener (`heartbeat-listener.ts`) antes de llegar al processor.
4. Consultar DB: `SELECT status FROM agents WHERE id = '...'`.

**Resultado esperado:**

- Si la validacion de schema esta activa en `heartbeat-listener.ts`: el mensaje es descartado sin actualizar la DB; `status` permanece `pending`.
- Si no hay validacion de rango en el listener: el processor puede actualizar `last_heartbeat_at` con los valores invalidos (documentar el comportamiento observado como defecto si corresponde).
- En ambos casos: ningun evento `agent_status_changed` con valores de metricas invalidos deberia llegar al dashboard.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-010

### TC-LIFE-010: Estado maintenance — heartbeat no cambia el estado

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'maintenance'` (establecido por admin).
- Listener de `appEvents` activo.

**Datos de prueba:**

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": {
    "cpu_percent": 10.0,
    "memory_used_mb": 1024,
    "memory_total_mb": 16384,
    "uptime_seconds": 7200
  }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'maintenance'`.
2. Enviar heartbeat via `processHeartbeat()`.
3. Consultar DB: `SELECT status FROM agents WHERE id = '...'`.
4. Verificar `appEvents`.

**Resultado esperado:**

- `result.success === true`.
- `result.statusChanged === false` (el agente en maintenance no cambia a online por heartbeat).
- DB: `status = 'maintenance'` (sin cambio).
- DB: `last_heartbeat_at` puede actualizarse (para saber que el agente sigue activo), pero el status no cambia.
- `appEvents` NO emite ningun evento `agent_status_changed`.
- WebSocket: ningun evento enviado al dashboard.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-011

### TC-LIFE-011: Transicion online → busy durante ejecucion de comando

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'online'`.
- Existe un mecanismo para cambiar el status a `busy` (endpoint de comando o update directo).
- Listener de `appEvents` activo.

**Datos de prueba:**

```sql
-- Simular inicio de ejecucion de comando que pone al agente en busy
UPDATE agents SET status = 'busy', updated_at = NOW()
WHERE id = 'agent-aaaa-0000-0000-000000000001';
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'online'`.
2. Ejecutar UPDATE para cambiar `status = 'busy'` (simulando inicio de comando).
3. Enviar un heartbeat normal del agente.
4. Consultar DB: `SELECT status FROM agents WHERE id = '...'`.
5. Esperar fin del comando (simulado): `UPDATE agents SET status = 'online' ...`
6. Verificar transicion de vuelta a `online`.

**Resultado esperado:**

- Durante ejecucion: DB muestra `status = 'busy'`.
- El heartbeat enviado mientras `status = 'busy'` NO debe cambiar el status (agente ocupado sigue `busy`).
- Al finalizar el comando: DB muestra `status = 'online'`.
- `appEvents` emite `agent_status_changed` en cada transicion real (`online → busy` y `busy → online`).
- WebSocket: dashboard recibe ambos eventos.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-012

### TC-LIFE-012: Transicion any → error por fallo critico

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'online'`.
- Existe un mecanismo para transicionar a `error` (p.ej., endpoint de reporte de error o update directo).

**Datos de prueba:**

```sql
-- Simular fallo critico que lleva al agente a error
UPDATE agents SET status = 'error', updated_at = NOW()
WHERE id = 'agent-aaaa-0000-0000-000000000001';
```

Probar desde multiples estados iniciales: `online`, `offline`, `busy`, `pending`.

**Pasos:**

1. Insertar AGENT_ALPHA con cada uno de los estados iniciales.
2. Ejecutar la transicion a `error`.
3. Consultar DB: `SELECT status FROM agents WHERE id = '...'`.
4. Intentar enviar un heartbeat desde un agente en estado `error`.

**Resultado esperado:**

- DB: `status = 'error'` para todos los estados de origen.
- `appEvents` emite `agent_status_changed` con `to: "error"` en cada caso.
- WebSocket: dashboard recibe la notificacion de fallo.
- Heartbeat enviado en estado `error`: debe seguir siendo procesado (el agente en error puede intentar recuperarse via heartbeat si el `updateHeartbeat` permite esa transicion).

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-013

### TC-LIFE-013: TTL checker — estado busy → offline por expiracion

**Prioridad:** P1

**Precondiciones:**
- AGENT_BETA existe en DB con `status = 'busy'` (ejecutando un comando largo).
- `ttl-checker` configurado con `ttlSeconds = 90`.
- El query del TTL checker cubre `status IN ('online', 'busy')`.

**Datos de prueba:**

```sql
-- Agente en busy con heartbeat hace 3 minutos
UPDATE agents
SET last_heartbeat_at = NOW() - INTERVAL '3 minutes', status = 'busy'
WHERE id = 'agent-bbbb-0000-0000-000000000002';
```

**Pasos:**

1. Insertar AGENT_BETA con `status = 'busy'` y `last_heartbeat_at = NOW() - 3 minutes`.
2. Llamar a `checkExpiredAgents({ pool, logger, ttlSeconds: 90, checkIntervalMs: 0 })`.
3. Guardar resultado de retorno como `expiredCount`.
4. Consultar DB: `SELECT status FROM agents WHERE id = 'agent-bbbb-...'`.
5. Verificar evento de `appEvents`.

**Resultado esperado:**

- `expiredCount >= 1`.
- DB: `status = 'offline'` (el agente en busy tambien expira por TTL).
- `appEvents` emitio evento `agent_status_changed` con `from: "busy"`, `to: "offline"`.
- WebSocket: dashboard recibe la notificacion.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-bbbb-0000-0000-000000000002'`

---

### TC-LIFE-014

### TC-LIFE-014: TTL checker — selectividad, solo agentes expirados se marcan offline

**Prioridad:** P0

**Precondiciones:**
- Tres agentes en DB: `recent` (heartbeat reciente), `medium` (heartbeat 30s atras), `stale` (heartbeat 2min atras).
- Todos con `status = 'online'` y pertenecientes a TENANT_A_ID.
- `ttlSeconds = 90`.

**Datos de prueba:**

```
recent_agent:  last_heartbeat_at = NOW()
medium_agent:  last_heartbeat_at = NOW() - 30 seconds
stale_agent:   last_heartbeat_at = NOW() - 2 minutes  (> 90s)
```

**Pasos:**

1. Insertar los tres agentes con `status = 'online'`.
2. Actualizar `last_heartbeat_at` segun los valores de prueba.
3. Llamar a `checkExpiredAgents({ pool, logger, ttlSeconds: 90, checkIntervalMs: 0 })`.
4. Guardar `expiredCount`.
5. Consultar DB: `SELECT id, status FROM agents WHERE tenant_id = TENANT_A_ID`.

**Resultado esperado:**

- `expiredCount === 1` (solo `stale_agent`).
- `recent_agent.status === 'online'` (sin cambio).
- `medium_agent.status === 'online'` (sin cambio; 30s < 90s TTL).
- `stale_agent.status === 'offline'` (expirado; 120s > 90s TTL).
- `appEvents` emitio exactamente 1 evento `agent_status_changed` para `stale_agent`.
- WebSocket: exactamente 1 notificacion enviada al dashboard.

**Cleanup:**
- `DELETE FROM agents WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND name IN ('recent', 'medium', 'stale')`

---

### TC-LIFE-015

### TC-LIFE-015: WebSocket — notificacion agent_status_changed en primera conexion

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'pending'`.
- Cliente WebSocket de prueba conectado al dashboard y suscrito a eventos del tenant TENANT_A_ID.
- El servidor WebSocket esta suscrito a `appEvents.on('agent_status_changed', ...)`.

**Datos de prueba:**

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": {
    "cpu_percent": 25.0,
    "memory_used_mb": 2048,
    "memory_total_mb": 16384,
    "uptime_seconds": 300
  }
}
```

**Pasos:**

1. Conectar cliente WebSocket al dashboard con autenticacion de TENANT_A_ID.
2. Configurar listener: `ws.on('message', ...)` para capturar eventos.
3. Insertar AGENT_ALPHA con `status = 'pending'`.
4. Enviar el heartbeat via `processHeartbeat()`.
5. Esperar hasta 2s para recibir el evento WebSocket.

**Resultado esperado:**

- El cliente WebSocket recibe exactamente 1 mensaje con tipo `agent_status_changed`.
- Contenido del mensaje WebSocket:
  ```json
  {
    "type": "agent_status_changed",
    "payload": {
      "agent_id": "agent-aaaa-0000-0000-000000000001",
      "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
      "from": "pending",
      "to": "online",
      "timestamp": "<ISO 8601>"
    }
  }
  ```
- El mensaje llega en menos de 500ms desde el procesamiento del heartbeat.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`
- Cerrar conexion WebSocket.

---

### TC-LIFE-016

### TC-LIFE-016: WebSocket — notificacion agent_status_changed en expiracion TTL

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe con `status = 'online'` y `last_heartbeat_at = NOW() - 2 minutes`.
- Cliente WebSocket de prueba conectado para TENANT_A_ID.

**Datos de prueba:**

```sql
UPDATE agents
SET last_heartbeat_at = NOW() - INTERVAL '2 minutes', status = 'online'
WHERE id = 'agent-aaaa-0000-0000-000000000001';
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'online'` y heartbeat antiguo.
2. Conectar cliente WebSocket.
3. Llamar a `checkExpiredAgents({ pool, logger, ttlSeconds: 90, checkIntervalMs: 0 })`.
4. Esperar hasta 2s para recibir el evento WebSocket.

**Resultado esperado:**

- Cliente WebSocket recibe 1 mensaje `agent_status_changed`:
  ```json
  {
    "type": "agent_status_changed",
    "payload": {
      "agent_id": "agent-aaaa-0000-0000-000000000001",
      "from": "online",
      "to": "offline"
    }
  }
  ```
- El mensaje llega en menos de 500ms desde la llamada a `checkExpiredAgents`.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`
- Cerrar conexion WebSocket.

---

### TC-LIFE-017

### TC-LIFE-017: WebSocket — sin evento cuando el estado no cambia

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA existe con `status = 'online'`.
- Cliente WebSocket conectado para TENANT_A_ID.

**Datos de prueba:**

```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": {
    "cpu_percent": 55.0,
    "memory_used_mb": 7000,
    "memory_total_mb": 16384,
    "uptime_seconds": 9000
  }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'online'`.
2. Conectar cliente WebSocket con timeout de recepcion de 1s.
3. Enviar heartbeat via `processHeartbeat()`.
4. Esperar 1s verificando que NO llega ningun mensaje WebSocket.

**Resultado esperado:**

- `result.success === true`, `result.statusChanged === false`.
- El cliente WebSocket NO recibe ningun mensaje durante el periodo de observacion (1s).
- `appEvents` NO emite el evento `agent_status_changed`.

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`
- Cerrar conexion WebSocket.

---

### TC-LIFE-018

### TC-LIFE-018: GET /agents — listado paginado con valores por defecto

**Prioridad:** P0

**Precondiciones:**
- 25 agentes pertenecientes a TENANT_A_ID insertados en DB (nombres: `agent-01` a `agent-25`).
- API key valida para TENANT_A_ID configurada en headers.

**Datos de prueba:**

```bash
# Request HTTP
GET /agents HTTP/1.1
Host: localhost:3000
X-API-Key: test-api-key-tenant-a
```

**Pasos:**

1. Insertar 25 agentes para TENANT_A_ID.
2. Ejecutar:
   ```bash
   curl -X GET http://localhost:3000/agents \
     -H "X-API-Key: test-api-key-tenant-a"
   ```
3. Verificar respuesta.

**Resultado esperado:**

- HTTP 200 OK.
- `Content-Type: application/json`.
- `data` contiene exactamente 20 elementos (pageSize por defecto = 20).
- `meta.total === 25`.
- `meta.page === 1`.
- `meta.pageSize === 20`.
- Los agentes estan ordenados por `created_at DESC`.
- Todos los agentes pertenecen a TENANT_A_ID (aislamiento RLS).

**Cleanup:**
- `DELETE FROM agents WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`

---

### TC-LIFE-019

### TC-LIFE-019: GET /agents — paginacion explicita con page y pageSize

**Prioridad:** P0

**Precondiciones:**
- 25 agentes para TENANT_A_ID en DB.
- API key valida.

**Datos de prueba:**

```bash
GET /agents?page=2&pageSize=10 HTTP/1.1
X-API-Key: test-api-key-tenant-a
```

**Pasos:**

1. Insertar 25 agentes para TENANT_A_ID.
2. Ejecutar request con `page=2&pageSize=10`:
   ```bash
   curl -X GET "http://localhost:3000/agents?page=2&pageSize=10" \
     -H "X-API-Key: test-api-key-tenant-a"
   ```
3. Verificar respuesta.
4. Repetir con `page=3&pageSize=10` para obtener los ultimos 5 agentes.

**Resultado esperado (page=2, pageSize=10):**

- HTTP 200 OK.
- `data.length === 10`.
- `meta.total === 25`.
- `meta.page === 2`.
- `meta.pageSize === 10`.
- Los agentes de la pagina 2 son distintos de los de la pagina 1.

**Resultado esperado (page=3, pageSize=10):**

- `data.length === 5` (solo quedan 5 agentes en la ultima pagina).
- `meta.total === 25`.
- `meta.page === 3`.

**Cleanup:**
- `DELETE FROM agents WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`

---

### TC-LIFE-020

### TC-LIFE-020: GET /agents — pageSize maximo limitado a 100

**Prioridad:** P1

**Precondiciones:**
- Al menos 150 agentes para TENANT_A_ID en DB.
- API key valida.

**Datos de prueba:**

```bash
GET /agents?pageSize=200 HTTP/1.1
X-API-Key: test-api-key-tenant-a
```

**Pasos:**

1. Insertar 150 agentes para TENANT_A_ID.
2. Ejecutar request con `pageSize=200`:
   ```bash
   curl -X GET "http://localhost:3000/agents?pageSize=200" \
     -H "X-API-Key: test-api-key-tenant-a"
   ```
3. Verificar que el servidor aplica el cap de 100.

**Resultado esperado:**

- HTTP 200 OK.
- `data.length === 100` (cap aplicado; `Math.min(100, pageSize)`).
- `meta.pageSize === 100`.
- `meta.total === 150`.

**Cleanup:**
- `DELETE FROM agents WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`

---

### TC-LIFE-021

### TC-LIFE-021: GET /agents — pagina fuera de rango retorna lista vacia

**Prioridad:** P2

**Precondiciones:**
- 5 agentes para TENANT_A_ID en DB.
- API key valida.

**Datos de prueba:**

```bash
GET /agents?page=999&pageSize=20 HTTP/1.1
X-API-Key: test-api-key-tenant-a
```

**Pasos:**

1. Insertar 5 agentes para TENANT_A_ID.
2. Ejecutar request con `page=999`:
   ```bash
   curl -X GET "http://localhost:3000/agents?page=999&pageSize=20" \
     -H "X-API-Key: test-api-key-tenant-a"
   ```

**Resultado esperado:**

- HTTP 200 OK (no es un error, simplemente no hay datos en esa pagina).
- `data === []` o `data.length === 0`.
- `meta.total === 5` (el total real no cambia).
- `meta.page === 999`.

**Cleanup:**
- `DELETE FROM agents WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`

---

### TC-LIFE-022

### TC-LIFE-022: GET /agents/:id — detalle completo del agente

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'online'` y `last_heartbeat_at` poblado.
- API key valida para TENANT_A_ID.

**Datos de prueba:**

```bash
GET /agents/agent-aaaa-0000-0000-000000000001 HTTP/1.1
X-API-Key: test-api-key-tenant-a
```

Estado inicial del agente en DB:
```json
{
  "id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "name": "alpha-server",
  "status": "online",
  "last_heartbeat_at": "2026-02-19T10:00:00.000Z",
  "created_at": "2026-02-19T09:00:00.000Z",
  "updated_at": "2026-02-19T10:00:00.000Z"
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con los datos anteriores.
2. Ejecutar:
   ```bash
   curl -X GET http://localhost:3000/agents/agent-aaaa-0000-0000-000000000001 \
     -H "X-API-Key: test-api-key-tenant-a"
   ```
3. Verificar la respuesta completa.

**Resultado esperado:**

- HTTP 200 OK.
- `data.id === "agent-aaaa-0000-0000-000000000001"`.
- `data.tenant_id === "aaaaaaaa-0000-0000-0000-000000000001"`.
- `data.name === "alpha-server"`.
- `data.status === "online"`.
- `data.last_heartbeat_at === "2026-02-19T10:00:00.000Z"`.
- `data.created_at` y `data.updated_at` presentes y en formato ISO 8601.
- Todos los campos de la tabla `agents` estan incluidos en `data` (full details).

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

### TC-LIFE-023

### TC-LIFE-023: GET /agents/:id — 404 para agente inexistente

**Prioridad:** P0

**Precondiciones:**
- No existe ningun agente con ID `nonexistent-agent-id` en DB.
- API key valida para TENANT_A_ID.

**Datos de prueba:**

```bash
GET /agents/nonexistent-agent-id HTTP/1.1
X-API-Key: test-api-key-tenant-a
```

**Pasos:**

1. Verificar que el agente no existe en DB.
2. Ejecutar:
   ```bash
   curl -X GET http://localhost:3000/agents/nonexistent-agent-id \
     -H "X-API-Key: test-api-key-tenant-a"
   ```

**Resultado esperado:**

- HTTP 404 Not Found.
- `error.code === "NOT_FOUND"`.
- `error.message === "Agent not found"`.

**Cleanup:** Ninguno.

---

### TC-LIFE-024

### TC-LIFE-024: GET /agents — aislamiento multi-tenant via RLS

**Prioridad:** P0

**Precondiciones:**
- AGENT_ALPHA existe con `tenant_id = TENANT_A_ID`.
- AGENT_GAMMA existe con `tenant_id = TENANT_B_ID`.
- API keys validas para ambos tenants.

**Datos de prueba:**

Request para TENANT_A:
```bash
GET /agents HTTP/1.1
X-API-Key: test-api-key-tenant-a
```

Request para TENANT_B:
```bash
GET /agents HTTP/1.1
X-API-Key: test-api-key-tenant-b
```

**Pasos:**

1. Insertar AGENT_ALPHA para TENANT_A_ID y AGENT_GAMMA para TENANT_B_ID.
2. Ejecutar el request con API key de TENANT_A.
3. Verificar que solo aparece AGENT_ALPHA.
4. Ejecutar el request con API key de TENANT_B.
5. Verificar que solo aparece AGENT_GAMMA.

**Resultado esperado (request TENANT_A):**

- HTTP 200 OK.
- `data` contiene AGENT_ALPHA pero NO AGENT_GAMMA.
- `meta.total` refleja solo los agentes de TENANT_A.

**Resultado esperado (request TENANT_B):**

- HTTP 200 OK.
- `data` contiene AGENT_GAMMA pero NO AGENT_ALPHA.
- `meta.total` refleja solo los agentes de TENANT_B.

**Cleanup:**
- `DELETE FROM agents WHERE id IN ('agent-aaaa-...', 'agent-cccc-...')`

---

### TC-LIFE-025

### TC-LIFE-025: Heartbeats concurrentes de multiples agentes

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA y AGENT_BETA en DB, ambos con `status = 'pending'`, pertenecientes a TENANT_A_ID.
- heartbeat-processor disponible.

**Datos de prueba:**

Heartbeat de AGENT_ALPHA:
```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": { "cpu_percent": 20.0, "memory_used_mb": 2048, "memory_total_mb": 16384, "uptime_seconds": 100 }
}
```

Heartbeat de AGENT_BETA:
```json
{
  "agent_id": "agent-bbbb-0000-0000-000000000002",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": { "cpu_percent": 35.0, "memory_used_mb": 4096, "memory_total_mb": 16384, "uptime_seconds": 200 }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA y AGENT_BETA con `status = 'pending'`.
2. Ejecutar ambos heartbeats en paralelo usando `Promise.all`:
   ```typescript
   const [resultA, resultB] = await Promise.all([
     processHeartbeat(heartbeatAlpha, deps),
     processHeartbeat(heartbeatBeta, deps),
   ]);
   ```
3. Consultar DB: `SELECT id, status FROM agents WHERE tenant_id = TENANT_A_ID`.
4. Contar eventos emitidos por `appEvents`.

**Resultado esperado:**

- `resultA.success === true` y `resultA.statusChanged === true`.
- `resultB.success === true` y `resultB.statusChanged === true`.
- AGENT_ALPHA: `status = 'online'`.
- AGENT_BETA: `status = 'online'`.
- `appEvents` emitio exactamente 2 eventos `agent_status_changed` (uno por agente).
- No hay condiciones de carrera ni estados intermedios incorrectos.

**Cleanup:**
- `DELETE FROM agents WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`

---

### TC-LIFE-026

### TC-LIFE-026: Reconexion Service Bus — exponential backoff con jitter

**Prioridad:** P0

**Precondiciones:**
- Proceso agente corriendo con `ReconnectionService` configurado:
  - `baseDelayMs = 1000`
  - `capDelayMs = 60000`
  - `maxRetries = 5`
  - `jitterMaxMs = 500`
- Mock de la funcion `connect` que falla las primeras N veces.
- Mock de logger para capturar mensajes de intento.

**Datos de prueba:**

```typescript
const reconnectionConfig = {
  baseDelayMs: 1000,
  capDelayMs: 60000,
  maxRetries: 5,
  jitterMaxMs: 0,  // sin jitter para hacer los delays predecibles en test
};

// connect falla 2 veces, luego tiene exito
let attempts = 0;
const mockConnect = async () => {
  attempts++;
  if (attempts < 3) throw new Error('Connection refused');
};
```

**Pasos:**

1. Crear `ReconnectionService` con la config anterior.
2. Verificar estado inicial: `stateMachine.state === ConnectionState.Disconnected`.
3. Llamar a `handleDisconnect()` y capturar los tiempos de inicio de cada intento.
4. Esperar hasta que la reconexion tenga exito o falle.

**Resultado esperado:**

- Intento 1: delay aproximado = 1s (baseDelayMs * 2^0 = 1000ms).
- Intento 2: delay aproximado = 2s (baseDelayMs * 2^1 = 2000ms).
- Intento 3: exito (connect no lanza error).
- Estado final: `stateMachine.state === ConnectionState.Connected`.
- Total: 2 fallos + 1 exito = 3 llamadas a `connect`.
- Logger registra mensajes de intento con `{ attempt, maxRetries, delayMs }`.
- Tras reconexion exitosa: `heartbeat.resume()` llamado, `sendStatusReport()` llamado, `requestPendingCommands()` llamado.

**Cleanup:** Teardown del mock.

---

### TC-LIFE-027

### TC-LIFE-027: Reconexion Service Bus — agotamiento de reintentos

**Prioridad:** P0

**Precondiciones:**
- `ReconnectionService` con `maxRetries = 3` y `connect` que siempre falla.

**Datos de prueba:**

```typescript
const reconnectionConfig = {
  baseDelayMs: 100,    // reducido para acelerar el test
  capDelayMs: 1000,
  maxRetries: 3,
  jitterMaxMs: 0,
};

// connect siempre falla
const mockConnect = async () => {
  throw new Error('Service Bus unavailable');
};
```

**Pasos:**

1. Crear `ReconnectionService` con la config anterior.
2. Verificar estado inicial: `stateMachine.state === ConnectionState.Disconnected`.
3. Llamar a `handleDisconnect()` y esperar a que agote los reintentos.
4. Verificar el estado final.

**Resultado esperado:**

- `connect` fue llamado exactamente 3 veces (= `maxRetries`).
- Estado final: `stateMachine.state === ConnectionState.Disconnected` (vuelve a Disconnected tras agotar reintentos, segun implementacion de `reconnection-service.ts`).
- Logger registra `'All reconnection attempts failed'` con `{ maxRetries: 3 }`.
- `heartbeat.pause()` fue llamado al inicio (antes de los reintentos).
- `heartbeat.resume()` NO fue llamado (no hubo reconexion exitosa).
- `sendStatusReport()` NO fue llamado.

**Cleanup:** Teardown del mock.

---

### TC-LIFE-028

### TC-LIFE-028: Maquina de estados — transicion invalida es rechazada

**Prioridad:** P1

**Precondiciones:**
- `ConnectionStateMachine` recien instanciada.
- Estado inicial: `ConnectionState.Disconnected`.

**Datos de prueba:**

Transiciones invalidas a probar:

| Estado actual | Transicion intentada | Esperado |
|---|---|---|
| `Disconnected` | → `Connected` | Error: transicion invalida |
| `Connected` | → `Reconnecting` | Error: transicion invalida |
| `Reconnecting` | (ninguna invalida directa, pero) → mismo estado | Error: ya en ese estado |
| `Disconnected` | → `Disconnected` | Error: ya en ese estado |

**Pasos:**

1. Instanciar `ConnectionStateMachine`.
2. Verificar `state === ConnectionState.Disconnected`.
3. Intentar `machine.transition(ConnectionState.Connected)` — debe lanzar error.
4. Verificar que el estado sigue siendo `ConnectionState.Disconnected` (no cambio).
5. Aplicar transicion valida: `machine.transition(ConnectionState.Reconnecting)`.
6. Verificar `state === ConnectionState.Reconnecting`.
7. Intentar `machine.transition(ConnectionState.Reconnecting)` — debe lanzar error (`Already in state`).

**Resultado esperado:**

- Paso 3: lanza `Error` con mensaje `'Invalid transition: disconnected -> connected'`.
- Paso 4: `state === ConnectionState.Disconnected` (inmutable tras error).
- Paso 6: `state === ConnectionState.Reconnecting`.
- Paso 7: lanza `Error` con mensaje `'Already in state: reconnecting'`.
- El evento `stateChanged` NO se emite cuando la transicion falla.

**Cleanup:** Ninguno (no hay IO).

---

### TC-LIFE-029

### TC-LIFE-029: Reconexion exitosa — reanuda heartbeat y solicita comandos pendientes

**Prioridad:** P0

**Precondiciones:**
- Agente con Service Bus desconectado (simulado).
- Mocks configurados: `connect`, `heartbeat.pause`, `heartbeat.resume`, `sendStatusReport`, `requestPendingCommands`.
- `connect` falla 1 vez y luego tiene exito.

**Datos de prueba:**

```typescript
const mockHeartbeat = { pause: vi.fn(), resume: vi.fn() };
const mockSendStatusReport = vi.fn().mockResolvedValue(undefined);
const mockRequestPendingCommands = vi.fn().mockResolvedValue(undefined);

let connectAttempts = 0;
const mockConnect = vi.fn(async () => {
  connectAttempts++;
  if (connectAttempts === 1) throw new Error('First attempt fails');
  // Second attempt succeeds
});

const reconnectionConfig = {
  connect: mockConnect,
  heartbeat: mockHeartbeat,
  sendStatusReport: mockSendStatusReport,
  requestPendingCommands: mockRequestPendingCommands,
  logger: silentLogger,
  maxRetries: 3,
  baseDelayMs: 50,
  capDelayMs: 5000,
  jitterMaxMs: 0,
};
```

**Pasos:**

1. Crear `ReconnectionService` con la config anterior.
2. Llamar a `handleDisconnect()`.
3. Esperar a que la reconexion tenga exito (intento 2).
4. Verificar el orden y numero de llamadas a los mocks.

**Resultado esperado:**

- `mockHeartbeat.pause` llamado exactamente 1 vez al inicio.
- `mockConnect` llamado exactamente 2 veces (1 fallo + 1 exito).
- `stateMachine.state === ConnectionState.Connected` tras el exito.
- Orden de llamadas tras reconexion exitosa:
  1. `stateMachine.transition(Connected)`.
  2. `mockSendStatusReport()` llamado 1 vez.
  3. `mockRequestPendingCommands()` llamado 1 vez.
  4. `mockHeartbeat.resume()` llamado 1 vez.
- Logger registra `'Reconnected successfully'`.

**Cleanup:** `vi.restoreAllMocks()`.

---

### TC-LIFE-030

### TC-LIFE-030: Eliminacion de agente online — heartbeat posterior rechazado

**Prioridad:** P1

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'online'` y heartbeat activo.
- El agente esta enviando heartbeats periodicos cada 30s.
- Listener de `appEvents` activo.

**Datos de prueba:**

Heartbeat previo a eliminacion (agente esta online):
```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "metrics": {
    "cpu_percent": 25.0,
    "memory_used_mb": 4096,
    "memory_total_mb": 16384,
    "uptime_seconds": 7200
  }
}
```

Heartbeat posterior a eliminacion (agente intenta el siguiente heartbeat):
```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:30.000Z",
  "metrics": {
    "cpu_percent": 26.0,
    "memory_used_mb": 4100,
    "memory_total_mb": 16384,
    "uptime_seconds": 7230
  }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'online'` y `last_heartbeat_at = '2026-02-19T10:00:00.000Z'`.
2. Verificar que el agente esta online:
   ```sql
   SELECT status FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001';
   ```
3. Eliminar el agente de la DB (simulando accion de admin):
   ```sql
   DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001';
   ```
4. Verificar que el agente ya no existe:
   ```sql
   SELECT COUNT(*) FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001';
   ```
5. Enviar el heartbeat posterior a eliminacion via `processHeartbeat()`.
6. Verificar el resultado del heartbeat rechazado.
7. Verificar el comportamiento del agente al detectar el rechazo (si el agente tiene logica de re-registro o shutdown graceful).

**Resultado esperado:**

- Paso 2: `status = 'online'`.
- Paso 4: `COUNT = 0` (agente eliminado).
- Paso 5: `result.success === false`.
- Paso 5: `result.reason === 'AGENT_NOT_FOUND'` (el heartbeat-processor no encuentra el agente en DB).
- `appEvents` NO emite ningun evento `agent_status_changed` (el agente ya no existe en el sistema).
- Logger registra warning `'Heartbeat from unregistered agent'` con `agent_id: 'agent-aaaa-0000-0000-000000000001'`.
- El agente, al recibir el rechazo `AGENT_NOT_FOUND`, debe:
  - Detener el envio de heartbeats.
  - Intentar re-registro o iniciar shutdown graceful (segun implementacion del agente).
  - Logger del agente registra error `'Agent rejected by cloud, entering shutdown/re-registration'`.

**Cleanup:** Ninguno necesario (el agente fue eliminado en el paso 3).

---

### TC-LIFE-031

### TC-LIFE-031: Version del agente reportada en heartbeat y actualizada en DB

**Prioridad:** P2

**Precondiciones:**
- AGENT_ALPHA existe en DB con `status = 'pending'` y campo `version = NULL` o `version = '1.0.0'`.
- El heartbeat-processor soporta el campo opcional `version` en el payload del heartbeat.

**Datos de prueba:**

Heartbeat con version del agente:
```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "version": "2.0.0",
  "metrics": {
    "cpu_percent": 30.0,
    "memory_used_mb": 4096,
    "memory_total_mb": 16384,
    "uptime_seconds": 3600
  }
}
```

Heartbeat con version actualizada:
```json
{
  "agent_id": "agent-aaaa-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "timestamp": "2026-02-19T10:00:30.000Z",
  "version": "2.1.0",
  "metrics": {
    "cpu_percent": 31.0,
    "memory_used_mb": 4200,
    "memory_total_mb": 16384,
    "uptime_seconds": 3630
  }
}
```

**Pasos:**

1. Insertar AGENT_ALPHA con `status = 'pending'` y `version = NULL`.
2. Enviar el primer heartbeat con `version = '2.0.0'` via `processHeartbeat()`.
3. Consultar DB: `SELECT status, version FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`.
4. Verificar el detalle via API REST:
   ```bash
   curl -X GET http://localhost:3000/agents/agent-aaaa-0000-0000-000000000001 \
     -H "X-API-Key: test-api-key-tenant-a"
   ```
5. Enviar un segundo heartbeat con `version = '2.1.0'` via `processHeartbeat()`.
6. Consultar DB nuevamente: `SELECT version FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`.
7. Verificar que el detalle via API REST refleja la nueva version.

**Resultado esperado:**

- Paso 2: `result.success === true`.
- Paso 3: DB: `status = 'online'`, `version = '2.0.0'`.
- Paso 4: HTTP 200 con `data.version === "2.0.0"`.
- Paso 5: `result.success === true`.
- Paso 6: DB: `version = '2.1.0'` (la version se actualizo con el nuevo heartbeat).
- Paso 7: HTTP 200 con `data.version === "2.1.0"`.
- El campo `version` se actualiza en cada heartbeat, lo que permite detectar agentes con versiones obsoletas consultando:
  ```sql
  SELECT id, name, version FROM agents
  WHERE version < '2.0.0' AND tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  ```

**Cleanup:**
- `DELETE FROM agents WHERE id = 'agent-aaaa-0000-0000-000000000001'`

---

## 6. Matriz de Cobertura

| Area | Casos de Prueba | Prioridad minima |
|---|---|---|
| Primer heartbeat (pending → online) | TC-LIFE-001 | P0 |
| Heartbeat continuo (sin cambio de estado) | TC-LIFE-002 | P0 |
| Expiracion TTL (online → offline) | TC-LIFE-003, TC-LIFE-013, TC-LIFE-014 | P0 |
| Recuperacion (offline → online) | TC-LIFE-004 | P0 |
| Validacion de timestamp (clock skew, stale) | TC-LIFE-005, TC-LIFE-006 | P1 |
| Rechazo de heartbeats invalidos | TC-LIFE-007, TC-LIFE-008, TC-LIFE-009 | P0, P0, P1 |
| Estado maintenance inmune a heartbeat | TC-LIFE-010 | P1 |
| Transicion online → busy | TC-LIFE-011 | P1 |
| Transicion any → error | TC-LIFE-012 | P1 |
| Notificaciones WebSocket | TC-LIFE-015, TC-LIFE-016, TC-LIFE-017 | P0, P0, P1 |
| GET /agents (listado paginado) | TC-LIFE-018, TC-LIFE-019, TC-LIFE-020, TC-LIFE-021 | P0 |
| GET /agents/:id (detalle) | TC-LIFE-022, TC-LIFE-023 | P0 |
| Aislamiento multi-tenant (RLS) | TC-LIFE-024 | P0 |
| Heartbeats concurrentes | TC-LIFE-025 | P1 |
| Reconexion: exponential backoff | TC-LIFE-026 | P0 |
| Reconexion: agotamiento de reintentos | TC-LIFE-027 | P0 |
| ConnectionStateMachine: transiciones invalidas | TC-LIFE-028 | P1 |
| Reconexion exitosa: reanudacion completa | TC-LIFE-029 | P0 |
| Eliminacion de agente online (heartbeat rechazado) | TC-LIFE-030 | P1 |
| Version del agente reportada en heartbeat | TC-LIFE-031 | P2 |

**Resumen por prioridad:**

| Prioridad | Cantidad |
|---|---|
| P0 | 19 |
| P1 | 10 |
| P2 | 2 |
| **Total** | **31** |

---

## 7. Dependencias y Riesgos

### Dependencias externas

| Dependencia | Impacto si no disponible | Mitigacion |
|---|---|---|
| Azure Service Bus | Los casos TC-LIFE-001 a TC-LIFE-010 requieren mensajeria | Usar emulador local o llamar directamente a `processHeartbeat()` |
| PostgreSQL con RLS | Todos los casos de DB y multi-tenant | Usar instancia de test dedicada con migraciones aplicadas |
| WebSocket server | TC-LIFE-015 a TC-LIFE-017 | Mock de `appEvents` si el servidor WS no esta disponible |

### Riesgos identificados

| Riesgo | Probabilidad | Impacto | Mitigacion |
|---|---|---|---|
| Timing flaky en tests de TTL (dependencia en `NOW()`) | Media | Alto | Usar `fake timers` o manipular directamente `last_heartbeat_at` en DB |
| Condiciones de carrera en TC-LIFE-025 (heartbeats concurrentes) | Baja | Medio | Ejecutar multiples veces; usar transacciones en el processor |
| Jitter en reconexion hace impredecibles los delays en TC-LIFE-026 | Media | Bajo | Usar `jitterMaxMs = 0` en tests; probar jitter por separado con rangos |
| RLS no activa en entorno de test | Alta | Critico | Verificar que `SET app.tenant_id` se aplica en `withTenantContext`; incluir test de sanidad de RLS |
| Clock skew real entre CI y DB | Baja | Bajo | Usar tolerancia de ±1s en assertions de timestamps |
