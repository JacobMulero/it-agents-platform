# HIST-009: Reconexion del agent tras desconexion

> **Estado**: Pendiente de sprint planning
> **Fase**: 1 - Agent Core
> **Depende de**: [HIST-008](./HIST-008-heartbeat-agent.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** agent **quiero** reconectarme automaticamente cuando pierdo conexion **para** retomar operaciones sin intervencion manual

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-008 el agent tiene heartbeat y conexion a Service Bus (HIST-005) con backoff basico. HIST-009 implementa el flujo completo de reconexion: no solo reconectar TCP/Service Bus, sino tambien re-autenticarse, enviar status report, solicitar comandos pendientes y reanudar tareas.

### Objetivo
Flujo de reconexion robusto que:
1. Detecta desconexion (Service Bus disconnect event)
2. Pausa heartbeat y tareas cron
3. Reconecta con exponential backoff + jitter
4. Re-autentica con api_key
5. Envia full status report
6. Solicita comandos pendientes de la cola
7. Reanuda heartbeat y tareas cron

### Integracion con OpenCode

OpenCode no gestiona la reconexion del agent. El flujo se implementa completamente en TypeScript nativo. OpenCode seguira funcionando normalmente cuando el agent se reconecte - no necesita reiniciarse.

**Decision tecnica**: La reconexion se implementa como un `ReconnectionService` que coordina los demas servicios (heartbeat, service bus, etc.). Patron: State Machine con estados `connected`, `disconnected`, `reconnecting`.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Service Bus emite 'disconnect'
      |
  Agent transiciona a estado 'disconnected'
      |
  Pausa heartbeat (HIST-008 pause())
  Pausa tareas cron (futuro)
      |
  Inicia reconexion con backoff + jitter:
  1s + rand(0-5s)
  2s + rand(0-5s)
  4s + rand(0-5s)
  ...
  cap: 60s + rand(0-5s)
      |
  ┌─────────────────┐     ┌──────────────────┐
  │ Conexion exitosa │     │ Conexion fallida  │
  │                  │     │ -> siguiente      │
  │                  │     │    backoff level   │
  └────────┬────────┘     └──────────────────┘
           |
  Re-autenticacion con api_key + fingerprint
      |
  Envio de full status report:
    {agent_id, status, version, config_hash, metricas_actuales}
      |
  Solicitar comandos pendientes de la cola
      |
  Reanudar heartbeat (resume())
  Reanudar tareas cron (futuro)
      |
  Agent transiciona a estado 'connected'
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   ├── reconnection/
│   │   ├── index.ts                     # Re-exporta
│   │   ├── reconnection-service.ts      # Orquesta reconexion
│   │   ├── connection-state-machine.ts  # Estados: connected/disconnected/reconnecting
│   │   └── status-reporter.ts           # Construye full status report
│   └── ...
└── __tests__/
    └── services/
        └── reconnection/
            ├── reconnection-service.test.ts
            ├── connection-state-machine.test.ts
            └── status-reporter.test.ts
```

</details>

---

## Fuera de Alcance

- Reconexion de WebSocket en el dashboard (HIST-029)
- Cloud replay de comandos no-acknowledged (HIST-018 lado cloud)
- Reanudacion de tareas cron (se integrara cuando existan en HIST-020)
- Thundering herd mitigation en el cloud (eso es del lado cloud)
- Deteccion de particion de red (split brain) - se acepta falso offline temporal

---

## Acceptance Criteria

- [ ] Agent detecta desconexion via evento de Service Bus y transiciona a estado `disconnected`
- [ ] Reconexion con exponential backoff + jitter aleatorio: 1s, 2s, 4s, 8s, 16s, 32s, cap 60s + random(0-5s)
- [ ] Jitter es aleatorio para evitar thundering herd cuando muchos agents reconectan simultaneamente
- [ ] Al reconectar: re-autenticacion con api_key + fingerprint
- [ ] Al reconectar: envio de full status report (estado, version, metricas actuales)
- [ ] Al reconectar: solicitar comandos pendientes de la cola del agent
- [ ] Al reconectar: reanudar heartbeat (HeartbeatService.resume())
- [ ] State machine con 3 estados: `connected`, `disconnected`, `reconnecting`
- [ ] Emite eventos de cambio de estado para que otros servicios reaccionen
- [ ] Logs de cada intento de reconexion con nivel de backoff y resultado

---

## Notas Tecnicas

- Jitter formula: `delay = min(cap, base * 2^attempt) + random(0, jitterMax)` donde cap=60s, base=1s, jitterMax=5s
- El jitter es critico: sin el, 1000 agents reconectando simultaneamente tras un outage saturan Service Bus
- Status report tipo: `{ agent_id, status: 'reconnected', version, config_hash, metrics: {...}, pending_tasks: number }`
- La state machine debe ser observable (emitir eventos) para que heartbeat y futuros servicios reaccionen
- Considerar usar EventEmitter de Node.js para comunicacion entre servicios
- La solicitud de comandos pendientes se hace via un mensaje especial al cloud: `{ type: 'request_pending_commands', agent_id }`
- Edge cases: reconexion durante una desconexion regional; thundering herd con 1000+ agents

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/reconnection/reconnection-service.ts` [POR CREAR] | CREAR | Orquesta el flujo completo |
| `packages/agent/src/services/reconnection/connection-state-machine.ts` [POR CREAR] | CREAR | State machine con eventos |
| `packages/agent/src/services/reconnection/status-reporter.ts` [POR CREAR] | CREAR | Construye el status report |
| `packages/agent/src/services/reconnection/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/reconnection/*.test.ts` [POR CREAR] | CREAR | Tests |

</details>

---

## Tareas

### Tarea 1: Implementar state machine de conexion con eventos

**Bloqueada por**: ninguna (HIST-008 debe estar completada)

#### Branch Strategy
```
feature/HIST-009-reconnection                      <- branch de la HU
 └── feature/HIST-009-T1-state-machine             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `connection-state-machine.ts` con 3 estados (`connected`, `disconnected`, `reconnecting`) y transiciones validas. Emite eventos via EventEmitter para que otros servicios (heartbeat, etc.) reaccionen a cambios de estado.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `connection-state-machine.test.ts` - estado inicial es `disconnected` (agent arranca sin conexion) |
| RED 2 | Escribir test: transicion `disconnected -> reconnecting -> connected` emite eventos correctos |
| RED 3 | Escribir test: transicion invalida `connected -> connected` lanza error |
| RED 4 | Escribir test: suscribirse a evento `stateChanged` recibe estado anterior y nuevo |
| GREEN | Implementar state machine con EventEmitter |
| REFACTOR | Verificar que todas las transiciones invalidas lanzan error |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "state-machine"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Verificar en logs que las transiciones de estado se logean correctamente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-009-T1-state-machine` desde `feature/HIST-009-reconnection`
2. **Usar skill `/brainstorming`** -> explorar patron de state machine, eventos
3. **Entrar en plan mode** -> disenar API de la state machine
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-009-reconnection`

---

### Tarea 2: Implementar servicio de reconexion con backoff + jitter

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-009-reconnection                         <- branch de la HU
 └── feature/HIST-009-T2-reconnection-service         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `reconnection-service.ts` que orquesta: detecta desconexion, pausa heartbeat, reconecta con backoff+jitter, re-autentica, envia status report, solicita comandos pendientes, reanuda heartbeat. Crear `status-reporter.ts` para construir el payload del status report.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `reconnection-service.test.ts` - al detectar desconexion, llama `heartbeat.pause()` y transiciona state machine a `disconnected` |
| RED 2 | Escribir test: backoff con fake timers -> delays son 1s, 2s, 4s, 8s... cap 60s, cada uno con jitter (0-5s) |
| RED 3 | Escribir test: reconexion exitosa -> llama re-auth, envia status report, solicita pending commands, resume heartbeat |
| RED 4 | Escribir test: `status-reporter.test.ts` - genera payload con agent_id, version, metricas actuales |
| GREEN | Implementar reconnection service y status reporter |
| REFACTOR | Verificar integracion con heartbeat service mock, limpiar |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "reconnection"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Desconectar red mientras agent corre -> logs de backoff visible, reconexion exitosa al restaurar

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-009-T2-reconnection-service` desde `feature/HIST-009-reconnection`
2. **Usar skill `/brainstorming`** -> explorar coordinacion entre servicios
3. **Entrar en plan mode** -> disenar orchestracion de reconexion
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-009-reconnection`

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
