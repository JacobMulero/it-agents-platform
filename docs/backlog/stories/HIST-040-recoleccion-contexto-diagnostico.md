# HIST-040: Recoleccion de contexto para diagnostico

> **Estado**: Pendiente de sprint planning
> **Fase**: 7 - Diagnostico IA
> **Depende de**: [HIST-017](./HIST-017-ejecucion-comandos-agent.md), [HIST-023](./HIST-023-recoleccion-metricas-agent.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** cloud **quiero** recolectar contexto diagnostico de un agent bajo demanda **para** enviarlo al modelo de IA con informacion actualizada y completa

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield - monorepo pnpm. Tras HIST-017 el agent puede recibir y ejecutar comandos via Service Bus, y tras HIST-023 el agent recolecta metricas del sistema periodicamente. Sin embargo, para un diagnostico se necesita un snapshot enriquecido y puntual que incluya metricas recientes (ultimos 30 min), estado de servicios, procesos top, estado de disco y conexiones de red. El cloud debe poder solicitar este snapshot al agent bajo demanda y recibir la respuesta.

### Objetivo
Implementar la comunicacion bidireccional cloud-agent para diagnostico:
1. Cloud envia solicitud de contexto diagnostico al agent via Service Bus
2. Agent recolecta un snapshot completo del sistema
3. Agent responde con el snapshot via Service Bus
4. Cloud recibe el snapshot con timeout de 30s y manejo de datos parciales

El flujo debe funcionar como un request-response sobre Service Bus (correlation ID para emparejar solicitud con respuesta).

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Cloud recibe solicitud de diagnostico
      |
  1. Cloud genera correlation_id unico
      |
  2. Cloud envia DiagnosticContextRequest
     al agent via Service Bus:
     {
       agent_id, correlation_id,
       requested_data: [metrics, services,
                        processes, disk, network]
     }
      |
  3. Cloud suscribe respuesta con
     filtro correlation_id, timeout 30s
      |
                    ─────── Service Bus ───────
      |
  4. Agent recibe request
      |
  5. Agent ejecuta collectors en paralelo:
     ┌──────────────────────────────────┐
     │ - Metricas ultimos 30 min       │
     │   (del buffer local HIST-023)    │
     │ - Estado de servicios           │
     │ - Top 20 procesos (CPU+memory)  │
     │ - Estado disco (mount points)   │
     │ - Conexiones red activas        │
     └──────────┬───────────────────────┘
                |
  6. Agent agrega resultados
     (incluye datos parciales si
      algun collector falla)
      |
  7. Agent envia DiagnosticContextResponse
     via Service Bus con correlation_id
      |
                    ─────── Service Bus ───────
      |
  8. Cloud recibe respuesta
      |
  [Timeout 30s alcanzado?]
     |          |
    SI         NO
     |          |
  Retornar   [Datos completos?]
  error:      |         |
  agent      SI       NO (parciales)
  timeout     |         |
           Retornar   Retornar con flag
           snapshot   partial: true
           completo
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── services/
│   └── diagnostics/
│       ├── context-collector.ts          # Solicita y recibe contexto del agent
│       └── ...
└── __tests__/
    └── services/
        └── diagnostics/
            └── context-collector.test.ts

packages/agent/src/
├── services/
│   └── diagnostics/
│       ├── index.ts                      # Re-exporta
│       ├── snapshot-collector.ts          # Recolecta snapshot del sistema
│       ├── diagnostic-handler.ts         # Maneja requests de diagnostico
│       └── collectors/
│           ├── metrics-collector.ts      # Lee metricas recientes del buffer
│           ├── services-collector.ts     # Estado de servicios del sistema
│           ├── processes-collector.ts    # Top procesos por CPU/memoria
│           ├── disk-collector.ts         # Estado de discos y mount points
│           └── network-collector.ts      # Conexiones de red activas
└── __tests__/
    └── services/
        └── diagnostics/
            ├── snapshot-collector.test.ts
            ├── diagnostic-handler.test.ts
            └── collectors/
                ├── services-collector.test.ts
                ├── processes-collector.test.ts
                ├── disk-collector.test.ts
                └── network-collector.test.ts
```

</details>

---

## Fuera de Alcance

- Integracion con Azure OpenAI (HIST-039)
- UI de diagnostico en el dashboard (HIST-041)
- Historial de diagnosticos (HIST-042)
- Recoleccion de logs del agent (fase futura)
- Recoleccion de custom metrics o scripts definidos por el usuario
- Compresion de datos en transit (Service Bus ya maneja esto)
- Cache de snapshots en el agent (cada request genera un snapshot fresco)

---

## Acceptance Criteria

- [ ] Cloud envia `DiagnosticContextRequest` al agent via Service Bus con `correlation_id` y lista de datos solicitados
- [ ] Agent recibe la solicitud y recolecta datos en paralelo: metricas ultimos 30 min, servicios, top 20 procesos, disco, red
- [ ] Agent responde con `DiagnosticContextResponse` via Service Bus con el mismo `correlation_id`
- [ ] Cloud recibe y correlaciona la respuesta usando `correlation_id`
- [ ] Timeout de 30s: si el agent no responde, cloud retorna `{ status: 'timeout', agent_id }` sin bloquear
- [ ] Si el agent esta offline: cloud detecta estado `offline` del agent ANTES de enviar request y retorna error inmediato
- [ ] Si un collector falla en el agent: el snapshot se retorna con datos parciales y flag `partial: true` indicando que collectors fallaron
- [ ] Metricas del buffer local del agent (HIST-023) incluidas en el snapshot sin re-recolectar
- [ ] Tipos exportados desde `@it-agents/shared`: `DiagnosticContextRequest`, `DiagnosticContextResponse`, `SystemSnapshot`
- [ ] Logs estructurados en ambos lados: cloud (solicitud enviada, respuesta recibida/timeout) y agent (request recibido, collectors ejecutados, respuesta enviada)

---

## Notas Tecnicas

- **Request-Response sobre Service Bus**: Azure Service Bus soporta el patron request-reply con `ReplyTo` y `CorrelationId` en las propiedades del mensaje. El cloud envia el request con `ReplyTo` apuntando a una queue temporal o subscription filtrada, y el agent responde a esa destinacion con el mismo `CorrelationId`.
- **Collectors en paralelo**: Usar `Promise.allSettled()` en el agent para ejecutar todos los collectors en paralelo. Si alguno falla, el snapshot se retorna con los datos disponibles y un array `failed_collectors` indicando cuales fallaron y por que.
- **Metricas del buffer local**: HIST-023 implementa un buffer local de metricas. El `metrics-collector.ts` lee las ultimas metricas del buffer (30 min) en vez de re-recolectar, lo cual es mas rapido y consistente.
- **Procesos top**: Usar `os` module y/o comandos del sistema (`ps aux --sort=-pcpu,-pmem | head -20` en Linux, `Get-Process | Sort-Object CPU -Descending | Select -First 20` en Windows). Abstraccion cross-platform.
- **Servicios del sistema**: Detectar init system (systemd, upstart, launchd, Windows Services) y listar servicios con estado. En MVP, soportar al menos systemd (Linux) y Windows Services.
- **Tamano del snapshot**: Estimar ~50-100KB por snapshot. Service Bus soporta mensajes de hasta 256KB (Standard) o 100MB (Premium). No deberia ser problema.
- **Agent offline pre-check**: Antes de enviar la solicitud, el cloud consulta el estado del agent en BD. Si esta `offline`, retorna error inmediato sin enviar mensaje a Service Bus (evita mensajes huerfanos en la cola).

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/services/diagnostics/context-collector.ts` [POR CREAR] | CREAR | Solicita contexto al agent via Service Bus, espera respuesta con timeout |
| `packages/cloud-api/src/__tests__/services/diagnostics/context-collector.test.ts` [POR CREAR] | CREAR | Tests del context collector |
| `packages/agent/src/services/diagnostics/diagnostic-handler.ts` [POR CREAR] | CREAR | Maneja requests de diagnostico, orquesta collectors |
| `packages/agent/src/services/diagnostics/snapshot-collector.ts` [POR CREAR] | CREAR | Agrega resultados de collectors en un snapshot |
| `packages/agent/src/services/diagnostics/collectors/metrics-collector.ts` [POR CREAR] | CREAR | Lee metricas recientes del buffer local |
| `packages/agent/src/services/diagnostics/collectors/services-collector.ts` [POR CREAR] | CREAR | Estado de servicios del sistema (systemd/Windows Services) |
| `packages/agent/src/services/diagnostics/collectors/processes-collector.ts` [POR CREAR] | CREAR | Top 20 procesos por CPU y memoria |
| `packages/agent/src/services/diagnostics/collectors/disk-collector.ts` [POR CREAR] | CREAR | Estado de discos y mount points |
| `packages/agent/src/services/diagnostics/collectors/network-collector.ts` [POR CREAR] | CREAR | Conexiones de red activas |
| `packages/agent/src/services/diagnostics/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/diagnostics/diagnostic-handler.test.ts` [POR CREAR] | CREAR | Tests del handler de diagnostico |
| `packages/agent/src/__tests__/services/diagnostics/snapshot-collector.test.ts` [POR CREAR] | CREAR | Tests del snapshot collector |
| `packages/agent/src/__tests__/services/diagnostics/collectors/services-collector.test.ts` [POR CREAR] | CREAR | Tests del collector de servicios |
| `packages/agent/src/__tests__/services/diagnostics/collectors/processes-collector.test.ts` [POR CREAR] | CREAR | Tests del collector de procesos |
| `packages/agent/src/__tests__/services/diagnostics/collectors/disk-collector.test.ts` [POR CREAR] | CREAR | Tests del collector de disco |
| `packages/agent/src/__tests__/services/diagnostics/collectors/network-collector.test.ts` [POR CREAR] | CREAR | Tests del collector de red |
| `packages/shared/src/types/diagnostics.ts` | MODIFICAR | Anadir tipos DiagnosticContextRequest, DiagnosticContextResponse, SystemSnapshot |

</details>

---

## Tareas

### Tarea 1: Implementar collectors de diagnostico en el agent

**Bloqueada por**: ninguna (HIST-017 y HIST-023 deben estar completadas)

#### Branch Strategy
```
feature/HIST-040-diagnostic-context                 <- branch de la HU
 └── feature/HIST-040-T1-collectors                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear los collectors individuales en `packages/agent/src/services/diagnostics/collectors/`: `services-collector.ts` (estado de servicios systemd/Windows), `processes-collector.ts` (top 20 procesos por CPU y memoria), `disk-collector.ts` (estado de discos y mount points), `network-collector.ts` (conexiones de red activas). El `metrics-collector.ts` lee del buffer local de HIST-023. Cada collector debe ser independiente, retornar datos tipados y manejar errores sin afectar a los demas.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `services-collector.test.ts` - `collectServices()` en Linux -> retorna array de `{ name, status, pid }` mockeando output de `systemctl list-units` |
| RED 2 | Escribir test: `processes-collector.test.ts` - `collectTopProcesses(20)` -> retorna array de 20 procesos con `{ pid, name, cpu, memory }` ordenados por CPU |
| RED 3 | Escribir test: `disk-collector.test.ts` - `collectDiskState()` -> retorna array de mount points con `{ path, total, used, free, percent }` |
| RED 4 | Escribir test: `network-collector.test.ts` - `collectNetworkConnections()` -> retorna array de conexiones con `{ protocol, local_address, remote_address, state }` |
| RED 5 | Escribir test: cualquier collector falla -> lanza error especifico `CollectorError` con nombre del collector |
| GREEN | Implementar cada collector con abstracciones cross-platform |
| REFACTOR | Extraer interfaz comun `Collector<T>`, mejorar parsing de output de comandos |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "collector"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar cada collector en la maquina local -> datos reales del sistema
- Ejecutar en Linux y Windows (si disponible) -> ambos retornan datos

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-040-T1-collectors` desde `feature/HIST-040-diagnostic-context`
2. **Usar skill `/brainstorming`** -> explorar comandos del sistema por OS, formatos de output, abstracciones cross-platform
3. **Entrar en plan mode** -> disenar interfaz comun de collectors, comandos por OS
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-040-diagnostic-context`

---

### Tarea 2: Implementar snapshot collector y diagnostic handler en el agent

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-040-diagnostic-context                      <- branch de la HU
 └── feature/HIST-040-T2-snapshot-handler                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `snapshot-collector.ts` que orquesta la ejecucion de todos los collectors en paralelo con `Promise.allSettled()` y agrega los resultados en un `SystemSnapshot`. Crear `diagnostic-handler.ts` que escucha mensajes de tipo `DiagnosticContextRequest` en Service Bus, invoca al snapshot collector y responde con `DiagnosticContextResponse` usando el mismo `correlation_id`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `snapshot-collector.test.ts` - `collectSnapshot()` con todos los collectors mock exitosos -> retorna `SystemSnapshot` completo con `partial: false` |
| RED 2 | Escribir test: `collectSnapshot()` con un collector que falla -> retorna snapshot con datos parciales, `partial: true` y `failed_collectors: ['services']` |
| RED 3 | Escribir test: `collectSnapshot()` con todos los collectors que fallan -> retorna snapshot vacio con `partial: true` y todos los collectors en `failed_collectors` |
| RED 4 | Escribir test: `diagnostic-handler.test.ts` - recibe `DiagnosticContextRequest` via mock Service Bus -> responde con `DiagnosticContextResponse` con mismo `correlation_id` |
| RED 5 | Escribir test: handler recibe request con `correlation_id` invalido (vacio) -> loguea warning, no responde |
| GREEN | Implementar snapshot-collector.ts y diagnostic-handler.ts |
| REFACTOR | Verificar que Promise.allSettled no pierde errores, mejorar tipado del snapshot |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "snapshot\|diagnostic-handler"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar DiagnosticContextRequest via Service Bus al agent -> recibir respuesta
- Desactivar un collector manualmente -> snapshot parcial recibido

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-040-T2-snapshot-handler` desde `feature/HIST-040-diagnostic-context`
2. **Usar skill `/brainstorming`** -> explorar patron request-reply en Service Bus, manejo de parciales
3. **Entrar en plan mode** -> disenar orquestacion de collectors, formato de respuesta
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-040-diagnostic-context`

---

### Tarea 3: Implementar context collector en el cloud

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-040-diagnostic-context                      <- branch de la HU
 └── feature/HIST-040-T3-cloud-collector                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `context-collector.ts` en el cloud-api que solicita un snapshot diagnostico al agent. El flujo: 1) verificar que el agent esta online, 2) enviar `DiagnosticContextRequest` con `correlation_id` unico via Service Bus, 3) esperar respuesta con timeout de 30s usando una subscription filtrada por `correlation_id`, 4) retornar el `SystemSnapshot` recibido o error de timeout/offline. Ademas, complementar el snapshot con metricas historicas de la BD (ultimos 30 min) que el cloud ya tiene almacenadas (HIST-024).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `context-collector.test.ts` - `collectContext(agentId)` con agent online -> envia request via Service Bus mock con correlation_id, recibe response mock -> retorna SystemSnapshot |
| RED 2 | Escribir test: `collectContext(agentId)` con agent offline en BD -> retorna error inmediato sin enviar a Service Bus |
| RED 3 | Escribir test: `collectContext(agentId)` con agent online pero timeout 30s -> retorna `{ status: 'timeout', agent_id }` |
| RED 4 | Escribir test: `collectContext(agentId)` recibe snapshot parcial (partial: true) -> retorna snapshot con warning en metadata |
| RED 5 | Escribir test: `collectContext(agentId)` complementa snapshot con metricas historicas de BD -> snapshot enriquecido con `historical_metrics` |
| GREEN | Implementar context-collector.ts con Service Bus request-reply pattern |
| REFACTOR | Extraer timeout a constante configurable, mejorar cleanup de listeners temporales |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "context-collector"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Con agent real online: solicitar contexto -> recibir snapshot completo
- Con agent offline: solicitar contexto -> error inmediato
- Con agent que tarda >30s: solicitar contexto -> timeout

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-040-T3-cloud-collector` desde `feature/HIST-040-diagnostic-context`
2. **Usar skill `/brainstorming`** -> explorar patron request-reply en Service Bus, timeout handling
3. **Entrar en plan mode** -> disenar API del context collector, integracion con metricas BD
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-040-diagnostic-context`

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
