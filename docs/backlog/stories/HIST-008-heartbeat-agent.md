# HIST-008: Heartbeat del agent

> **Estado**: Pendiente de sprint planning
> **Fase**: 1 - Agent Core
> **Depende de**: [HIST-007](./HIST-007-registro-agent-cloud.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** agent **quiero** enviar heartbeats periodicos al cloud **para** que el cloud sepa que estoy activo

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-007 el agent puede registrarse y tiene credenciales. Necesita un mecanismo para enviar senales de vida periodicas al cloud con metricas basicas del sistema.

### Objetivo
Servicio de heartbeat que:
- Envia heartbeats cada 30 segundos via Service Bus
- Incluye metricas basicas: CPU, memoria, uptime
- Se inicia tras registro/autenticacion exitosa
- Se pausa durante desconexiones y se reanuda al reconectar

### Integracion con OpenCode

OpenCode no tiene un mecanismo nativo de tareas periodicas en background. El heartbeat se implementa como un `setInterval` de Node.js dentro del proceso del agent. OpenCode corre como un proceso junto al servicio de heartbeat, no lo controla directamente.

**Decision tecnica**: El heartbeat es un servicio TypeScript nativo usando `setInterval` / `setTimeout`. No se usa cron del sistema porque debe ser gestionable programaticamente (pause/resume).

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent registrado/autenticado
      |
  Inicia HeartbeatService
      |
  ┌─────────────────────────────┐
  │ Cada 30s:                   │
  │   1. Recolecta metricas     │
  │      (CPU, mem, uptime)     │
  │   2. Construye payload:     │
  │      {agent_id, timestamp,  │
  │       metrics}              │
  │   3. Envia via Service Bus  │
  │      al topic heartbeat     │
  │   4. Log nivel DEBUG        │
  └──────────┬──────────────────┘
             |
  Si desconexion -> pause()
  Si reconexion -> resume()
  Si shutdown -> stop()
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   ├── heartbeat/
│   │   ├── index.ts                  # Re-exporta
│   │   ├── heartbeat-service.ts      # Timer + envio
│   │   └── system-metrics.ts         # Recoleccion CPU/mem/uptime
│   └── ...
└── __tests__/
    └── services/
        └── heartbeat/
            ├── heartbeat-service.test.ts
            └── system-metrics.test.ts
```

</details>

---

## Fuera de Alcance

- Procesamiento de heartbeats en el cloud (HIST-014)
- Transicion de estado a offline en el cloud (HIST-014)
- Reconexion del agent (HIST-009)
- Metricas avanzadas (disco, red, procesos) - eso es HIST-023
- Configuracion dinamica del intervalo de heartbeat desde el cloud

---

## Acceptance Criteria

- [ ] Agent envia heartbeat cada 30 segundos via Service Bus al topic de heartbeat
- [ ] Heartbeat incluye: agent_id, timestamp (ISO 8601), metricas basicas (cpu_percent, memory_used_percent, uptime_seconds)
- [ ] Heartbeat usa el tipo `HeartbeatPayload` de `@it-agents/shared`
- [ ] HeartbeatService expone metodos: `start()`, `stop()`, `pause()`, `resume()`
- [ ] `start()` solo funciona si el agent tiene credenciales (agent_id)
- [ ] `pause()` detiene el timer sin destruir el servicio (para desconexiones)
- [ ] `stop()` detiene el timer definitivamente (para shutdown)
- [ ] Metricas de CPU son el promedio desde el ultimo heartbeat (no instantaneo)
- [ ] Si el envio falla (Service Bus no disponible), logea warning y reintenta en el siguiente ciclo

---

## Notas Tecnicas

- CPU usage: usar `os.cpus()` y calcular porcentaje entre dos muestreos (delta)
- Memory: `os.totalmem()` y `os.freemem()` para calcular porcentaje usado
- Uptime: `os.uptime()` en segundos
- El intervalo de 30s es configurable via config inicial del cloud (recibida en registro)
- No usar `setInterval` directamente: crear un timer abstraccion que permita pause/resume
- Precision del timer: Node.js timers no son exactos, aceptar +-100ms de drift
- En el cloud, el TTL es 60s (2x heartbeat). FleetDM recomienda 60s extra de buffer para evitar flapping

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/heartbeat/heartbeat-service.ts` [POR CREAR] | CREAR | Timer + envio de heartbeats |
| `packages/agent/src/services/heartbeat/system-metrics.ts` [POR CREAR] | CREAR | Recoleccion de metricas basicas |
| `packages/agent/src/services/heartbeat/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/heartbeat/heartbeat-service.test.ts` [POR CREAR] | CREAR | Tests del servicio |
| `packages/agent/src/__tests__/services/heartbeat/system-metrics.test.ts` [POR CREAR] | CREAR | Tests de metricas |

</details>

---

## Tareas

### Tarea 1: Implementar recoleccion de metricas basicas del sistema

**Bloqueada por**: ninguna (HIST-007 debe estar completada)

#### Branch Strategy
```
feature/HIST-008-heartbeat                    <- branch de la HU
 └── feature/HIST-008-T1-system-metrics       <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `system-metrics.ts` que recolecta CPU usage (porcentaje), memory usage (porcentaje) y uptime (segundos). CPU debe calcularse como delta entre dos muestreos (no instantaneo).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `system-metrics.test.ts` - `getSystemMetrics()` -> devuelve objeto con `cpuPercent` (number 0-100), `memoryUsedPercent` (number 0-100), `uptimeSeconds` (number > 0) |
| RED 2 | Escribir test: `cpuPercent` esta entre 0 y 100 (no NaN, no negativo) |
| RED 3 | Escribir test: `getCpuDelta()` entre dos muestreos -> devuelve porcentaje coherente |
| GREEN | Implementar metricas con os module |
| REFACTOR | Extraer constantes, verificar edge cases en diferentes OS |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "system-metrics"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar recoleccion en maquina local -> valores coherentes con `top` / Activity Monitor

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-008-T1-system-metrics` desde `feature/HIST-008-heartbeat`
2. **Usar skill `/brainstorming`** -> explorar como calcular CPU delta correctamente
3. **Entrar en plan mode** -> disenar API de metricas
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-008-heartbeat`

---

### Tarea 2: Implementar servicio de heartbeat con timer

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-008-heartbeat                       <- branch de la HU
 └── feature/HIST-008-T2-heartbeat-service       <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `heartbeat-service.ts` con timer que envia HeartbeatPayload cada N segundos via Service Bus. Expone start/stop/pause/resume. Usa system-metrics para recolectar datos y el sender de HIST-005 para enviar.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `heartbeat-service.test.ts` - `start()` con fake timers -> verifica que se llama al sender mock despues de 30s con HeartbeatPayload correcto |
| RED 2 | Escribir test: `pause()` -> no se envian mas heartbeats; `resume()` -> se reanudan |
| RED 3 | Escribir test: `stop()` -> timer se limpia, no mas envios |
| RED 4 | Escribir test: sender mock lanza error -> servicio logea warning y continua (no crashea) |
| GREEN | Implementar heartbeat service |
| REFACTOR | Verificar que no hay memory leaks en el timer, limpiar intervalo en stop |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "heartbeat-service"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar agent y monitorear logs -> heartbeats enviados cada 30s
- Desconectar red -> no errores fatales, heartbeats pausados

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-008-T2-heartbeat-service` desde `feature/HIST-008-heartbeat`
2. **Usar skill `/brainstorming`** -> explorar patron de timer con pause/resume
3. **Entrar en plan mode** -> disenar HeartbeatService API
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-008-heartbeat`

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
