# HIST-020: Sistema de tareas programadas (cron) en el agent

> **Estado**: Pendiente de sprint planning
> **Fase**: 3 - Ejecucion de comandos y tareas
> **Depende de**: [HIST-017](./HIST-017-ejecucion-comandos-agent.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** agent **quiero** ejecutar tareas programadas localmente **para** realizar monitorizacion y mantenimiento automatico

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-017 el agent puede recibir y ejecutar comandos remotos via Service Bus con timeout, sanitizacion y captura de output. Falta un scheduler local que permita ejecutar tareas de forma periodica o programada sin depender de instrucciones del cloud en tiempo real.

### Objetivo
Sistema de scheduling local en el package `agent` que permita:
- Soportar tres tipos de schedule: `at` (one-time), `every` (intervalo), `cron` (expresion cron)
- Mantener copia local del schedule para resiliencia offline
- Ejecutar tareas usando el mismo `CommandExecutor` de HIST-017
- Reportar resultados al cloud tras cada ejecucion
- Soportar timeout y retry policy por tarea
- Sincronizar schedule local con el cloud al reconectar
- Pausar/reanudar tareas

### Integracion con OpenCode

El agent se ejecuta como un proceso que usa **OpenCode** como runtime. OpenCode soporta:
- **SDK TypeScript** (`@opencode-ai/sdk`) para interaccion programatica
- **MCP servers** para integraciones externas
- **Server mode** (`opencode serve`) para API REST headless

**Decision tecnica**: OpenCode **no tiene scheduler nativo**. Se usara **`node-cron`** (libreria npm) para cron expressions y timers nativos de Node.js (`setTimeout`, `setInterval`) para schedules `at` y `every`. Razon: `node-cron` es una libreria madura, ligera (sin dependencias externas) y ampliamente usada. No se usa el cron del sistema operativo porque:
1. Requeriria permisos especiales para modificar crontab
2. No permite gestion programatica desde TypeScript
3. No es portable entre Linux/Windows/macOS
4. No permite pausar/reanudar tareas sin editar crontab

La ejecucion de los comandos de las tareas se delega al `CommandExecutor` de HIST-017 (que ya usa OpenCode SDK internamente). El scheduler solo orquesta CUANDO ejecutar; HOW ejecutar lo hace el executor.

**Alternativa evaluada y descartada**: Usar `opencode run` para cada tarea programada como subprocess. Descartada porque crear un nuevo proceso OpenCode por tarea tiene overhead significativo y no permite compartir la sesion/contexto.

**Investigacion necesaria antes de implementar**:
- Revisar si OpenCode mantiene la sesion viva entre ejecuciones (importante para `every` con intervalos cortos)
- Verificar comportamiento de `session.shell()` cuando se invocan muchos comandos secuencialmente
- Evaluar si `node-cron` soporta timezone awareness (necesario para schedules `at` y `cron` en zonas horarias distintas a UTC)

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent arranca
      |
  Cargar schedule local (fichero JSON persistido)
      |
  Para cada tarea activa:
    |
    Tipo 'cron':  -> Registrar en node-cron
    Tipo 'every': -> Registrar setInterval
    Tipo 'at':    -> Registrar setTimeout (si aun no paso)
      |
  Esperar trigger...
      |
  Tarea se dispara
      |
  Verificar si ya hay ejecucion en curso de la misma tarea
      |           |
  En curso       Libre
      |           |
  Skip +         Ejecutar via CommandExecutor (HIST-017)
  log warning    con timeout de la tarea
      |                 |
                  ┌──────────────────┐
                  |                  |
               Exito              Fallo
                  |                  |
               Reportar           Retry policy?
               al cloud              |          |
                  |                  Si         No
                  |                   |          |
                  |              Programar      Reportar
                  |              retry con      failure
                  |              backoff        al cloud
                  |                   |
                  └───────────────────┘
                         |
                  Actualizar ejecucion local:
                  last_run, last_status, next_run, run_count

---

Reconexion al cloud:
      |
  Enviar schedule local al cloud
      |
  Cloud responde con schedule autoritativo
      |
  Merge: cloud tiene prioridad
  (resolver conflictos: cloud wins)
      |
  Actualizar schedule local
      |
  Re-registrar tareas modificadas
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   ├── scheduler/
│   │   ├── index.ts                     # Re-exporta
│   │   ├── task-scheduler.ts            # Orquestador principal
│   │   ├── schedule-parser.ts           # Parser de los 3 tipos de schedule
│   │   ├── task-store.ts                # Persistencia local del schedule
│   │   ├── task-runner.ts               # Ejecucion de tarea individual
│   │   ├── retry-policy.ts             # Logica de retry con backoff
│   │   └── schedule-sync.ts            # Sincronizacion con cloud
│   └── index.ts
└── __tests__/
    └── services/
        └── scheduler/
            ├── task-scheduler.test.ts
            ├── schedule-parser.test.ts
            ├── task-store.test.ts
            ├── task-runner.test.ts
            ├── retry-policy.test.ts
            └── schedule-sync.test.ts
```

</details>

---

## Fuera de Alcance

- API CRUD de tareas programadas en el cloud (HIST-021)
- Pagina de gestion de tareas en el dashboard (HIST-033)
- Sistema de aprobacion antes de ejecucion de tarea (Fase 6)
- Ejecucion concurrente de la misma tarea (solo una instancia a la vez)
- Dependencias entre tareas (DAG)
- Timezone distinta por tarea (todas en UTC para MVP)
- Tareas que ejecutan scripts multi-linea (delegar en un fichero .sh)

---

## Acceptance Criteria

- [ ] Soporte para schedule tipo `at`: fecha/hora ISO 8601 para ejecucion unica. Si la fecha ya paso, se ignora la tarea al cargar
- [ ] Soporte para schedule tipo `every`: intervalo en formato humano (ej: `5 minutes`, `1 hour`, `30 seconds`). Minimo intervalo: 10 segundos
- [ ] Soporte para schedule tipo `cron`: expresion cron de 5 campos (minuto, hora, dia_mes, mes, dia_semana). Validacion estricta de la expresion
- [ ] Copia local del schedule persistida en fichero JSON en directorio configurable (`AGENT_DATA_DIR`)
- [ ] Al arrancar, el agent carga el schedule local y registra las tareas activas
- [ ] Ejecucion con timeout configurable por tarea (usa CommandExecutor de HIST-017)
- [ ] Retry policy por tarea: max_retries (default 3), backoff_base_seconds (default 60), backoff_cap_seconds (default 3600)
- [ ] No solapamiento: si una tarea se dispara mientras la ejecucion anterior de la misma tarea esta en curso, se omite con log warning
- [ ] Reporte de resultado al cloud via Service Bus tras cada ejecucion: task_id, status, exit_code, output (truncado), duration_ms, run_count
- [ ] Sincronizacion con cloud al reconectar: agent envia schedule local, cloud responde con version autoritativa, agent actualiza local (cloud wins en conflictos)
- [ ] Pausar/reanudar tareas: una tarea pausada no se ejecuta pero permanece en el schedule
- [ ] Registro local de ejecuciones: last_run_at, last_status, next_run_at, total_runs, consecutive_failures
- [ ] Tests unitarios y de integracion pasan

---

## Notas Tecnicas

- **node-cron**: Usar `node-cron` v3+ para expresiones cron. Validar cron expressions con `cron.validate()` antes de registrar
- **Persistencia local**: Fichero `tasks.json` en `AGENT_DATA_DIR` (default `~/.it-agent/data/`). Formato:
  ```json
  {
    "version": 1,
    "synced_at": "2026-02-14T10:00:00Z",
    "tasks": [
      {
        "id": "uuid",
        "name": "Check disk space",
        "command": "df -h",
        "schedule": { "type": "every", "value": "5 minutes" },
        "timeout_seconds": 60,
        "retry_policy": { "max_retries": 3, "backoff_base": 60, "backoff_cap": 3600 },
        "enabled": true,
        "last_run_at": null,
        "last_status": null,
        "next_run_at": "2026-02-14T10:05:00Z",
        "total_runs": 0,
        "consecutive_failures": 0
      }
    ]
  }
  ```
- **Retry backoff**: `delay = min(backoff_base * 2^attempt, backoff_cap)`. Jitter aleatorio de +/- 10% para evitar thundering herd entre multiples tareas
- **Sincronizacion**: El protocolo de sync es:
  1. Agent envia: `{ local_tasks: [...], synced_at: timestamp }`
  2. Cloud responde: `{ authoritative_tasks: [...], synced_at: now }`
  3. Agent reemplaza schedule local con el del cloud, preservando last_run_at y next_run_at locales
- Riesgo: drift de reloj del sistema puede causar que tareas `at` se ejecuten en momento incorrecto. Mitigar con NTP check al arrancar y warning en log si drift > 5s
- Riesgo: muchas tareas con intervalo corto pueden saturar el agent. Limitar a max 50 tareas activas por agent (configurable)
- **Graceful shutdown**: Al recibir SIGTERM, el scheduler espera a que la tarea en ejecucion termine (max 30s) antes de parar

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/scheduler/task-scheduler.ts` [POR CREAR] | CREAR | Orquestador principal del scheduler |
| `packages/agent/src/services/scheduler/schedule-parser.ts` [POR CREAR] | CREAR | Parser para at/every/cron |
| `packages/agent/src/services/scheduler/task-store.ts` [POR CREAR] | CREAR | Persistencia local en JSON |
| `packages/agent/src/services/scheduler/task-runner.ts` [POR CREAR] | CREAR | Ejecucion de tarea individual con retry |
| `packages/agent/src/services/scheduler/retry-policy.ts` [POR CREAR] | CREAR | Logica de retry con exponential backoff |
| `packages/agent/src/services/scheduler/schedule-sync.ts` [POR CREAR] | CREAR | Sincronizacion con cloud |
| `packages/agent/src/services/scheduler/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/scheduler/task-scheduler.test.ts` [POR CREAR] | CREAR | Tests del scheduler |
| `packages/agent/src/__tests__/services/scheduler/schedule-parser.test.ts` [POR CREAR] | CREAR | Tests del parser |
| `packages/agent/src/__tests__/services/scheduler/task-store.test.ts` [POR CREAR] | CREAR | Tests del store |
| `packages/agent/src/__tests__/services/scheduler/task-runner.test.ts` [POR CREAR] | CREAR | Tests del runner |
| `packages/agent/src/__tests__/services/scheduler/retry-policy.test.ts` [POR CREAR] | CREAR | Tests de retry |
| `packages/agent/src/__tests__/services/scheduler/schedule-sync.test.ts` [POR CREAR] | CREAR | Tests de sincronizacion |
| `packages/agent/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencia node-cron |
| `packages/shared/src/types/task.ts` [POR CREAR] | CREAR | Tipos compartidos: ScheduledTask, TaskSchedule, TaskResult |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de task |

</details>

---

## Tareas

### Tarea 1: Implementar parser de schedules y persistencia local

**Bloqueada por**: ninguna (HIST-017 debe estar completada)

#### Branch Strategy
```
feature/HIST-020-tareas-cron                       <- branch de la HU
 └── feature/HIST-020-T1-parser-store              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar dos modulos:
1. `ScheduleParser`: parsea y valida los tres tipos de schedule (`at`, `every`, `cron`). Para `cron` usa `node-cron`. Para `every` parsea formatos como `5 minutes`, `1 hour`. Para `at` valida ISO 8601.
2. `TaskStore`: persistencia del schedule en fichero JSON local. Carga al arrancar, guarda al modificar. Atomicidad con write-rename pattern.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'cron', value: '0 2 * * 0' }` -> debe retornar schedule valido |
| RED 2 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'cron', value: 'invalid' }` -> debe lanzar error de validacion |
| RED 3 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'every', value: '5 minutes' }` -> debe retornar intervalo de 300000ms |
| RED 4 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'every', value: '1 second' }` -> debe rechazar (minimo 10 seconds) |
| RED 5 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'at', value: '2026-03-01T10:00:00Z' }` -> debe retornar Date valida |
| RED 6 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'at', value: 'not-a-date' }` -> debe lanzar error |
| RED 7 | Escribir test: `task-store.test.ts` - guardar schedule y cargarlo -> debe persistir y recuperar correctamente |
| RED 8 | Escribir test: `task-store.test.ts` - cargar desde fichero inexistente -> debe retornar schedule vacio |
| GREEN | Implementar ScheduleParser y TaskStore |
| REFACTOR | Extraer constantes, verificar atomicidad de escritura |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del parser y store pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Guardar schedule en store -> verificar que fichero JSON existe con datos correctos
- Reiniciar agent -> verificar que schedule se carga del fichero

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-020-T1-parser-store` desde `feature/HIST-020-tareas-cron`
2. **Usar skill `/brainstorming`** -> explorar formatos de schedule, patron de persistencia
3. **Entrar en plan mode** -> disenar API del parser, estructura del store
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-020-tareas-cron`

---

### Tarea 2: Implementar task runner con retry policy

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-020-tareas-cron                       <- branch de la HU
 └── feature/HIST-020-T2-runner-retry              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar:
1. `TaskRunner`: ejecuta una tarea individual usando el `CommandExecutor` de HIST-017. Gestiona el ciclo de ejecucion, captura resultado, reporta al cloud.
2. `RetryPolicy`: logica de retry con exponential backoff y jitter. Programa reintentos usando setTimeout.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `task-runner.test.ts` - ejecutar tarea que tiene exito -> debe reportar resultado al cloud con status 'success' y actualizar last_run_at |
| RED 2 | Escribir test: `task-runner.test.ts` - ejecutar tarea que falla -> debe aplicar retry policy si max_retries > 0 |
| RED 3 | Escribir test: `task-runner.test.ts` - tarea en ejecucion + nuevo trigger -> debe omitir segunda ejecucion con log warning |
| RED 4 | Escribir test: `retry-policy.test.ts` - calcular delay para attempt 0, 1, 2, 3 con base=60 -> debe ser 60, 120, 240, 480 (con jitter) |
| RED 5 | Escribir test: `retry-policy.test.ts` - calcular delay con attempt alto -> debe respetar cap (3600) |
| RED 6 | Escribir test: `task-runner.test.ts` - tarea falla y max_retries exhaustos -> debe reportar failure final al cloud |
| GREEN | Implementar TaskRunner y RetryPolicy |
| REFACTOR | Verificar que no hay memory leaks en timers de retry, cleanup al parar |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del runner y retry pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear tarea que falla -> verificar reintentos con backoff creciente en logs
- Crear tarea con intervalo `every 10 seconds` -> verificar ejecuciones periodicas

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-020-T2-runner-retry` desde `feature/HIST-020-tareas-cron`
2. **Usar skill `/brainstorming`** -> explorar patron de runner, retry con jitter
3. **Entrar en plan mode** -> disenar interfaz del runner, integracion con CommandExecutor
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-020-tareas-cron`

---

### Tarea 3: Implementar scheduler principal y sincronizacion con cloud

**Bloqueada por**: Tarea 1, Tarea 2

#### Branch Strategy
```
feature/HIST-020-tareas-cron                       <- branch de la HU
 └── feature/HIST-020-T3-scheduler-sync            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar:
1. `TaskScheduler`: orquestador principal. Al arrancar, carga schedule del store y registra tareas en node-cron/timers. Gestiona ciclo de vida: start, stop, pause, resume. Graceful shutdown.
2. `ScheduleSync`: sincronizacion con cloud al reconectar. Envia schedule local, recibe autoritativo, hace merge (cloud wins), actualiza store y re-registra tareas.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `task-scheduler.test.ts` - start con 2 tareas cron -> debe registrar ambas y dispararlas al llegar el momento |
| RED 2 | Escribir test: `task-scheduler.test.ts` - stop -> debe cancelar todos los cron jobs y timers limpiamente |
| RED 3 | Escribir test: `task-scheduler.test.ts` - pausar tarea -> tarea no se ejecuta al dispararse |
| RED 4 | Escribir test: `task-scheduler.test.ts` - reanudar tarea pausada -> tarea vuelve a ejecutarse |
| RED 5 | Escribir test: `schedule-sync.test.ts` - sync con cloud que tiene 1 tarea nueva -> schedule local debe incluir la nueva tarea |
| RED 6 | Escribir test: `schedule-sync.test.ts` - sync con cloud que elimino 1 tarea -> schedule local debe eliminarla |
| RED 7 | Escribir test: `schedule-sync.test.ts` - sync con cloud que modifico schedule de 1 tarea -> schedule local debe actualizarse, preservando last_run_at |
| GREEN | Implementar TaskScheduler y ScheduleSync |
| REFACTOR | Verificar graceful shutdown, cleanup de timers, no memory leaks |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del scheduler y sync pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar agent con schedule local -> tareas se ejecutan en los momentos correctos
- Desconectar agent, modificar schedule en cloud, reconectar -> schedule local se actualiza
- SIGTERM -> agent espera tarea en ejecucion y para limpiamente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-020-T3-scheduler-sync` desde `feature/HIST-020-tareas-cron`
2. **Investigar documentacion OpenCode SDK** -> verificar comportamiento de sesiones de larga duracion
3. **Usar skill `/brainstorming`** -> explorar patron de scheduler, sincronizacion bidireccional
4. **Entrar en plan mode** -> disenar protocolo de sync, graceful shutdown
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-020-tareas-cron`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de Tarea 3 | Investigar OpenCode SDK docs | Verificar sesiones de larga duracion |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
