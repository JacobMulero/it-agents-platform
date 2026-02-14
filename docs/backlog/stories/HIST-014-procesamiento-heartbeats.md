# HIST-014: Cloud: procesamiento de heartbeats

> **Estado**: Pendiente de sprint planning
> **Fase**: 2 - Cloud API
> **Depende de**: [HIST-013](./HIST-013-procesamiento-registro-agents.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** cloud **quiero** procesar heartbeats de los agents **para** mantener su estado actualizado y detectar agents que dejan de responder

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-013 existira el procesador de registro de agents con agents creados en BD con estado `pending`. Tras HIST-011 existira el esquema de BD con la tabla `agents` que incluye `status`, `last_heartbeat_at`. El cloud necesita un listener en el topic `agent-heartbeat` que procese heartbeats y un job periodico que detecte agents con TTL expirado.

### Objetivo
Implementar dos componentes:
1. **Heartbeat processor**: Listener en el topic `agent-heartbeat` que recibe heartbeats, actualiza `last_heartbeat_at` y `status` del agent en BD, y almacena metricas basicas del heartbeat.
2. **TTL checker job**: Job periodico (cada 30 segundos) que detecta agents cuyo `last_heartbeat_at` ha superado el TTL (60 segundos) y los marca como `offline`. Emite eventos de cambio de estado para futuras notificaciones en tiempo real.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo de heartbeat:**
```
Agent (cada 30s)
      |
  Envia mensaje a topic "agent-heartbeat":
  {
    agent_id: "uuid",
    timestamp: "2026-02-14T12:00:00Z",
    metrics: {
      cpu_percent: 45.2,
      memory_used_mb: 2048,
      memory_total_mb: 8192,
      uptime_seconds: 86400
    }
  }
      |
      v
Cloud - Heartbeat Processor
      |
  1. Recibe mensaje del topic
      |
  2. Valida agent_id:
     - Existe en BD? -> Si no, log warning + dead-letter
     - Esta en estado 'maintenance'? -> Si, ignora (no cambiar estado)
      |
  3. Valida timestamp:
     - Es futuro (> NOW() + 5s)? -> Log warning "clock skew", usar NOW()
     - Es muy antiguo (> 5 min)? -> Log warning "stale heartbeat", procesar igualmente
      |
  4. Actualiza agent en BD:
     - SET last_heartbeat_at = GREATEST(timestamp, last_heartbeat_at)
     - SET status = 'online' (si no estaba en 'maintenance')
     - SET updated_at = NOW()
      |
  5. Almacena metricas basicas (upsert en campo JSONB o tabla separada)
      |
  6. Si estado cambio (ej: offline -> online):
     - Emite evento 'agent_status_changed' (para futura notificacion WebSocket)
     - Log: "Agent {id} transitioned from {old} to online"
      |
  7. Complete (ack) el mensaje de Service Bus
```

**Flujo del TTL checker:**
```
TTL Checker Job (cada 30s via setInterval)
      |
  1. Query BD:
     SELECT id, tenant_id, status, last_heartbeat_at
     FROM agents
     WHERE status IN ('online', 'busy')
       AND last_heartbeat_at < NOW() - INTERVAL '60 seconds'
      |
  2. Para cada agent encontrado:
     - UPDATE agents SET status = 'offline', updated_at = NOW()
       WHERE id = X AND status IN ('online', 'busy')
       -- Optimistic locking: solo actualiza si no cambio entre SELECT y UPDATE
      |
  3. Emite evento 'agent_status_changed' para cada transicion
      |
  4. Log: "Marked {count} agents as offline"
```

**Thundering herd mitigation:**
```
Tras outage de Service Bus (ej: 5 min):
  - 100 agents reconectan a la vez
  - 100 heartbeats llegan en < 1 segundo
  - Sin mitigacion: 100 UPDATEs concurrentes a BD

Mitigacion:
  - Batch processing: acumular heartbeats durante 1s, luego UPDATE en batch
  - O usar upsert con ON CONFLICT para reducir locks
  - El TTL checker ya protege: si tarda 1-2s en procesar, no pasa nada
    (el TTL es 60s, suficiente margen)
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
+-- services/
|   +-- heartbeat/
|   |   +-- index.ts                      # Re-exporta
|   |   +-- heartbeat-processor.ts        # Listener del topic de heartbeats
|   |   +-- ttl-checker.ts               # Job periodico que marca offline
|   |   +-- heartbeat-validator.ts       # Validaciones de timestamp, agent_id
+-- repositories/
|   +-- agent-repository.ts              # (ya existe de HIST-013, se extiende)
+-- events/
|   +-- event-emitter.ts                 # EventEmitter para cambios de estado
|   +-- event-types.ts                   # Tipos de eventos internos
+-- __tests__/
    +-- services/
    |   +-- heartbeat/
    |       +-- heartbeat-processor.test.ts
    |       +-- ttl-checker.test.ts
    |       +-- heartbeat-validator.test.ts
    +-- events/
        +-- event-emitter.test.ts
```

</details>

---

## Fuera de Alcance

- Notificacion al dashboard via WebSocket de cambios de estado (HIST-029)
- Metricas detalladas de monitoring (HIST-024) - aqui solo se almacenan las metricas basicas del heartbeat
- Dashboard que muestra estados (HIST-028)
- Reconexion del agent (HIST-009) - es responsabilidad del agent
- Alertas por agent offline (HIST-025)

---

## Acceptance Criteria

- [ ] Cloud recibe heartbeats del topic `agent-heartbeat` de Service Bus
- [ ] Actualiza `last_heartbeat_at` del agent en BD con el timestamp del heartbeat
- [ ] Transiciona agent a estado `online` al recibir heartbeat (excepto si esta en `maintenance`)
- [ ] Almacena metricas basicas del heartbeat (CPU, memoria, uptime)
- [ ] Job periodico (cada 30s) detecta agents con `last_heartbeat_at > 60s` y los marca `offline`
- [ ] Emite evento `agent_status_changed` cuando un agent cambia de estado
- [ ] Heartbeat de agent no registrado -> log warning, no crash, mensaje a dead-letter
- [ ] Heartbeat con timestamp en el futuro (clock skew > 5s) -> log warning, usa `NOW()` como timestamp
- [ ] Rafaga de heartbeats tras reconexion masiva no tumba la BD (batch o upsert)
- [ ] Agent en estado `maintenance` no cambia de estado por heartbeat

---

## Notas Tecnicas

- **TTL job periodicidad**: `setInterval(checkTTL, 30_000)`. No usar cron - es demasiado infrecuente para deteccion de offline. 30 segundos da una deteccion de offline de 60-90 segundos en el peor caso (heartbeat interval 30s + TTL 60s + check interval 30s).
- **Thundering herd tras outage**: Cuando Azure Service Bus se recupera de un outage, todos los agents reconectan y envian heartbeats simultaneamente. Mitigaciones:
  1. **Batch upsert**: Acumular heartbeats en memoria durante 1 segundo, luego ejecutar un batch UPDATE/INSERT con `unnest()` o CTE.
  2. **Upsert individual con ON CONFLICT**: `INSERT INTO ... ON CONFLICT (id) DO UPDATE SET last_heartbeat_at = GREATEST(excluded.last_heartbeat_at, agents.last_heartbeat_at)`. Menos eficiente que batch pero mas simple.
  3. **Connection pool sizing**: Asegurar que el pool de pg tiene suficientes conexiones para rafagas (monitorizar `pool.waitingCount`).
  Decision: empezar con upsert individual (opcion 2) y migrar a batch si se detectan problemas de rendimiento.
- **GREATEST para timestamp**: Usar `GREATEST(new_timestamp, last_heartbeat_at)` en el UPDATE para evitar que un heartbeat antiguo (retrasado por Service Bus) sobreescriba uno mas reciente.
- **Event emitter**: Usar un EventEmitter interno de Node.js para desacoplar la deteccion de cambio de estado de la notificacion. En el futuro (HIST-029), el listener WebSocket se suscribira a estos eventos.
- **Clock skew**: Agents con reloj desincronizado pueden enviar timestamps en el futuro. Tolerancia de 5 segundos. Si el timestamp es > NOW() + 5s, loguear warning y usar NOW() del servidor. No rechazar el heartbeat.
- **Agent no registrado**: Si llega un heartbeat con `agent_id` que no existe en BD, es probable un error o un agent que fue eliminado. Loguear warning y enviar a dead-letter (no reintentar, no crashear).
- **Optimistic locking en TTL checker**: El UPDATE del TTL checker incluye `WHERE status IN ('online', 'busy')` para evitar marcar offline un agent que acaba de recibir un heartbeat entre el SELECT y el UPDATE.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/services/heartbeat/heartbeat-processor.ts` [POR CREAR] | CREAR | Listener del topic de heartbeats |
| `packages/cloud-api/src/services/heartbeat/ttl-checker.ts` [POR CREAR] | CREAR | Job periodico que marca agents offline |
| `packages/cloud-api/src/services/heartbeat/heartbeat-validator.ts` [POR CREAR] | CREAR | Validaciones de timestamp y agent_id |
| `packages/cloud-api/src/services/heartbeat/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/events/event-emitter.ts` [POR CREAR] | CREAR | EventEmitter tipado para eventos internos |
| `packages/cloud-api/src/events/event-types.ts` [POR CREAR] | CREAR | Tipos de eventos: agent_status_changed, etc. |
| `packages/cloud-api/src/repositories/agent-repository.ts` [MODIFICAR] | MODIFICAR | Anadir metodos: updateHeartbeat, findExpiredAgents, markOffline |
| `packages/cloud-api/src/__tests__/services/heartbeat/heartbeat-processor.test.ts` [POR CREAR] | CREAR | Tests del procesador de heartbeats |
| `packages/cloud-api/src/__tests__/services/heartbeat/ttl-checker.test.ts` [POR CREAR] | CREAR | Tests del job TTL checker |
| `packages/cloud-api/src/__tests__/services/heartbeat/heartbeat-validator.test.ts` [POR CREAR] | CREAR | Tests de validaciones |
| `packages/cloud-api/src/__tests__/events/event-emitter.test.ts` [POR CREAR] | CREAR | Tests del event emitter tipado |

</details>

---

## Tareas

### Tarea 1: Implementar heartbeat processor y validator

**Bloqueada por**: ninguna (HIST-013 debe estar completada)

#### Branch Strategy
```
feature/HIST-014-heartbeats                     <- branch de la HU
 └── feature/HIST-014-T1-processor              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `heartbeat-validator.ts` con validaciones puras de timestamp (clock skew) y agent_id (existencia). Implementar `heartbeat-processor.ts` que escucha el topic `agent-heartbeat`, valida el mensaje, actualiza `last_heartbeat_at` y `status` en BD usando upsert con `GREATEST`, almacena metricas basicas, y emite evento si el estado cambio. Crear el modulo `events/` con EventEmitter tipado para desacoplar eventos internos.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `heartbeat-validator.test.ts` - timestamp en el futuro (+10s) -> retorna `{ valid: true, adjustedTimestamp: NOW(), warning: "CLOCK_SKEW" }` |
| RED 2 | Escribir test: `heartbeat-validator.test.ts` - timestamp normal -> retorna `{ valid: true, adjustedTimestamp: original }` |
| RED 3 | Escribir test: `heartbeat-processor.test.ts` - heartbeat de agent registrado con status 'offline' -> actualiza a 'online', emite evento `agent_status_changed` con `{ from: 'offline', to: 'online' }` |
| RED 4 | Escribir test: `heartbeat-processor.test.ts` - heartbeat de agent en status 'maintenance' -> actualiza `last_heartbeat_at` pero NO cambia status, NO emite evento |
| RED 5 | Escribir test: `heartbeat-processor.test.ts` - heartbeat de agent_id que no existe en BD -> log warning, mensaje a dead-letter, no crash |
| RED 6 | Escribir test: `event-emitter.test.ts` - emitir evento tipado `agent_status_changed` -> listener recibe payload correcto |
| GREEN | Implementar validator, processor y event emitter |
| REFACTOR | Verificar que processor no hace ack si UPDATE falla (Service Bus reintentara), separar logica de negocio de infra |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del processor, validator y event emitter pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar heartbeat via Azure Portal al topic -> verificar que agent pasa a `online` en BD
- Enviar heartbeat con timestamp futuro -> verificar warning en logs y `last_heartbeat_at = NOW()`
- Enviar heartbeat con agent_id inexistente -> verificar warning en logs, mensaje en dead-letter

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-014-T1-processor` desde `feature/HIST-014-heartbeats`
2. **Usar skill `/brainstorming`** -> explorar EventEmitter tipado, upsert pattern, clock skew handling
3. **Entrar en plan mode** -> disenar interfaces del processor y event system
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-014-heartbeats`

---

### Tarea 2: Implementar TTL checker job periodico

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-014-heartbeats                       <- branch de la HU
 └── feature/HIST-014-T2-ttl-checker              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `ttl-checker.ts` con un job que ejecuta cada 30 segundos, consulta agents con `last_heartbeat_at` expirado (> 60 segundos), los marca como `offline` usando optimistic locking (`WHERE status IN ('online', 'busy')`), y emite eventos `agent_status_changed` para cada transicion. Incluir graceful shutdown (clearInterval al cerrar).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ttl-checker.test.ts` - agent con `last_heartbeat_at` hace 90 segundos y status 'online' -> se marca como 'offline' |
| RED 2 | Escribir test: `ttl-checker.test.ts` - agent con `last_heartbeat_at` hace 30 segundos y status 'online' -> NO se marca offline (dentro de TTL) |
| RED 3 | Escribir test: `ttl-checker.test.ts` - agent con status 'maintenance' y TTL expirado -> NO se marca offline (maintenance es manual) |
| RED 4 | Escribir test: `ttl-checker.test.ts` - agent con status 'pending' y sin heartbeat -> NO se marca offline (nunca estuvo online) |
| RED 5 | Escribir test: `ttl-checker.test.ts` - 3 agents con TTL expirado -> emite 3 eventos `agent_status_changed`, log "Marked 3 agents as offline" |
| RED 6 | Escribir test: `ttl-checker.test.ts` - `stop()` detiene el interval y no ejecuta mas checks |
| GREEN | Implementar TTL checker con setInterval y query optimista |
| REFACTOR | Hacer configurable el TTL (default 60s) y el check interval (default 30s), extraer a config |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del TTL checker pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear agent en BD con `last_heartbeat_at = NOW() - 120 seconds` -> en 30s el TTL checker lo marca offline
- Crear agent en `maintenance` con TTL expirado -> no se marca offline
- Arrancar y detener el cloud-api -> verificar que el interval se limpia correctamente (no memory leak)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-014-T2-ttl-checker` desde `feature/HIST-014-heartbeats`
2. **Usar skill `/brainstorming`** -> explorar interval vs setTimeout recursivo, optimistic locking, graceful shutdown
3. **Entrar en plan mode** -> disenar query del TTL checker, manejo de concurrencia
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-014-heartbeats`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
