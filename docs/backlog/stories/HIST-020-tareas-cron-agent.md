# HIST-020: Sistema de tareas programadas (prompts IA) en el agent (v2 - IA-first rewrite)

> **Estado**: Pendiente de sprint planning
> **Fase**: 3 - Ejecucion de comandos y tareas
> **Depende de**: [HIST-017](./HIST-017-ejecucion-comandos-agent.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** agent **quiero** ejecutar tareas programadas que contienen prompts de IA **para** realizar monitorizacion y mantenimiento automatico mediante analisis inteligente

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-017 el agent puede recibir y ejecutar comandos remotos via Service Bus con timeout, sanitizacion y captura de output. Falta un scheduler local que permita ejecutar tareas de forma periodica o programada sin depender de instrucciones del cloud en tiempo real.

### Cambio de Paradigma: IA-first

Las tareas programadas **no contienen comandos shell** sino **prompts de IA**. El agente OpenCode interpreta el prompt, decide que herramientas usar (shell, file read, etc.), ejecuta la logica necesaria y devuelve un resultado estructurado. Esto permite:

- Tareas adaptativas: el prompt describe la INTENCION, no los comandos exactos
- Resultados enriquecidos: la IA analiza, diagnostica y recomienda
- Seguridad por modo: el modo de la tarea limita que herramientas puede usar la IA
- Portabilidad: el mismo prompt funciona en Linux, Windows y macOS sin cambios

**Ejemplo de tarea programada:**
```json
{
  "id": "uuid",
  "name": "Verificar espacio disco",
  "prompt": "Verifica el espacio en disco de todas las particiones. Si alguna supera el 85% de uso, identifica los archivos o directorios mas grandes que podrian limpiarse. Reporta en JSON.",
  "prompt_version": 1,
  "schedule": { "type": "every", "value": "5 minutes" },
  "timeout_seconds": 60,
  "mode": "analysis",
  "model": "fast",
  "retry_policy": { "max_retries": 3, "backoff_base": 60, "backoff_cap": 3600 },
  "enabled": true
}
```

### Modos de Ejecucion

Cada tarea tiene un `mode` que restringe las capacidades de la IA durante la ejecucion:

| Modo | Descripcion | Herramientas permitidas | Ejemplo |
|------|-------------|------------------------|---------|
| `analysis` | La IA analiza y reporta (solo lectura) | read, shell (solo comandos de lectura), grep, glob | Verificar espacio disco, revisar logs, auditar configuraciones |
| `action` | La IA puede tomar acciones (lectura + escritura controlada) | read, write, edit, shell (con restricciones) | Rotar logs, actualizar configuraciones, crear backups |
| `maintenance` | La IA realiza mantenimiento con aprobacion humana para acciones destructivas | Todas, pero acciones destructivas requieren human-in-the-loop | Limpiar temp files, reiniciar servicios, liberar espacio |

El `mode` se traduce en restricciones que se inyectan como contexto del prompt al enviar a OpenCode. El modo `maintenance` marca acciones destructivas como pendientes de aprobacion antes de ejecutarlas.

### Preferencia de Modelo

Cada tarea especifica un `model` que indica que modelo de IA usar:

| Modelo | Uso | Coste | Ejemplo |
|--------|-----|-------|---------|
| `fast` | Tareas rutinarias, checks rapidos | Bajo | Verificar disco, ping de servicios |
| `standard` | Tareas de complejidad media | Medio | Analisis de logs, auditoria de configuracion |
| `deep` | Analisis complejos que requieren razonamiento profundo | Alto | Diagnostico de incidencias, analisis de seguridad |

### Objetivo
Sistema de scheduling local en el package `agent` que permita:
- Soportar tres tipos de schedule: `at` (one-time), `every` (intervalo), `cron` (expresion cron)
- Mantener copia local del schedule para resiliencia offline
- Ejecutar tareas enviando el **prompt** al `CommandExecutor`/OpenCode
- Capturar resultados como **respuestas estructuradas de IA**: hallazgos, acciones, recomendaciones
- Soportar timeout y retry policy por tarea
- Sincronizar schedule local con el cloud al reconectar (incluyendo prompts, modos y modelos)
- Pausar/reanudar tareas
- Soporte de versionado de prompts: el tenant actualiza el prompt en el cloud y el agent recoge la nueva version en la siguiente sincronizacion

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

La ejecucion de los prompts se delega al `CommandExecutor` de HIST-017 (que ya usa OpenCode SDK internamente). El scheduler solo orquesta CUANDO ejecutar; el executor envia el prompt a OpenCode con el modo y modelo apropiados.

**Alternativa evaluada y descartada**: Usar `opencode run` para cada tarea programada como subprocess. Descartada porque crear un nuevo proceso OpenCode por tarea tiene overhead significativo y no permite compartir la sesion/contexto.

**Investigacion necesaria antes de implementar**:
- Revisar si OpenCode mantiene la sesion viva entre ejecuciones (importante para `every` con intervalos cortos)
- Verificar como OpenCode gestiona restricciones de herramientas por sesion (necesario para implementar modos)
- Evaluar como pasar la preferencia de modelo a OpenCode SDK
- Verificar si `node-cron` soporta timezone awareness (necesario para schedules `at` y `cron` en zonas horarias distintas a UTC)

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
  Skip +         Construir contexto de ejecucion:
  log warning      - Prompt de la tarea
      |            - Restricciones segun mode (analysis/action/maintenance)
      |            - Preferencia de modelo (fast/standard/deep)
      |                 |
      |            Enviar prompt a CommandExecutor/OpenCode
      |                 |
      |           ┌──────────────────┐
      |           |                  |
      |        Exito              Fallo
      |           |                  |
      |        Parsear respuesta  Retry policy?
      |        estructurada de IA     |          |
      |           |                  Si         No
      |        Reportar al cloud:    |          |
      |        - findings         Programar    Reportar
      |        - actions_taken    retry con    failure
      |        - recommendations  backoff      al cloud
      |        - mode usado          |
      |        - model usado         |
      |           |                  |
      |           └──────────────────┘
      |                  |
      |           Actualizar ejecucion local:
      |           last_run, last_status, next_run, run_count
      |
      └──────────────────┘

---

Reconexion al cloud:
      |
  Enviar schedule local al cloud
      |
  Cloud responde con schedule autoritativo
  (incluye prompts actualizados, modos, modelos, prompt_version)
      |
  Merge: cloud tiene prioridad
  (resolver conflictos: cloud wins)
      |
  Detectar cambios de prompt_version:
  log info "Tarea X: prompt actualizado v1 -> v2"
      |
  Actualizar schedule local
      |
  Re-registrar tareas modificadas
```

**Estructura de respuesta IA (resultado de ejecucion):**
```json
{
  "task_id": "uuid",
  "status": "success",
  "mode": "analysis",
  "model": "fast",
  "prompt_version": 1,
  "duration_ms": 1250,
  "run_count": 42,
  "result": {
    "summary": "Todas las particiones tienen uso inferior al 85%",
    "findings": [
      { "item": "/dev/sda1", "detail": "Uso 62% (30GB libres)" },
      { "item": "/dev/sdb1", "detail": "Uso 45% (120GB libres)" }
    ],
    "actions_taken": [],
    "recommendations": [
      "Considerar limpiar /var/log/old/ (2.3GB) en proxima ventana de mantenimiento"
    ],
    "raw_output_truncated": "..."
  }
}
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
│   │   ├── task-runner.ts               # Ejecucion de tarea individual (envia prompt)
│   │   ├── prompt-context-builder.ts    # Construye contexto: prompt + restricciones modo + modelo
│   │   ├── result-parser.ts             # Parsea respuesta IA a formato estructurado
│   │   ├── retry-policy.ts             # Logica de retry con backoff
│   │   └── schedule-sync.ts            # Sincronizacion con cloud (prompts, modos, modelos, versiones)
│   └── index.ts
└── __tests__/
    └── services/
        └── scheduler/
            ├── task-scheduler.test.ts
            ├── schedule-parser.test.ts
            ├── task-store.test.ts
            ├── task-runner.test.ts
            ├── prompt-context-builder.test.ts
            ├── result-parser.test.ts
            ├── retry-policy.test.ts
            └── schedule-sync.test.ts
```

</details>

---

## Fuera de Alcance

- API CRUD de tareas programadas en el cloud (HIST-021)
- Pagina de gestion de tareas en el dashboard (HIST-033)
- Sistema de aprobacion antes de ejecucion de tarea (Fase 6) -- excepto el marcado de acciones destructivas en modo `maintenance`
- Ejecucion concurrente de la misma tarea (solo una instancia a la vez)
- Dependencias entre tareas (DAG)
- Timezone distinta por tarea (todas en UTC para MVP)
- Editor de prompts con preview (dashboard, Fase futura)
- Marketplace de prompts predefinidos (Fase futura)
- Analisis de coste por modelo/tarea (Fase futura)

---

## Acceptance Criteria

- [ ] Soporte para schedule tipo `at`: fecha/hora ISO 8601 para ejecucion unica. Si la fecha ya paso, se ignora la tarea al cargar
- [ ] Soporte para schedule tipo `every`: intervalo en formato humano (ej: `5 minutes`, `1 hour`, `30 seconds`). Minimo intervalo: 10 segundos
- [ ] Soporte para schedule tipo `cron`: expresion cron de 5 campos (minuto, hora, dia_mes, mes, dia_semana). Validacion estricta de la expresion
- [ ] Las tareas contienen un campo `prompt` (string) en lugar de `command`. El prompt describe la intencion en lenguaje natural
- [ ] Las tareas contienen un campo `mode` (`analysis` | `action` | `maintenance`) que restringe las herramientas disponibles para la IA
- [ ] Las tareas contienen un campo `model` (`fast` | `standard` | `deep`) que indica la preferencia de modelo IA
- [ ] Las tareas contienen un campo `prompt_version` (number) para control de versiones del prompt
- [ ] Copia local del schedule persistida en fichero JSON en directorio configurable (`AGENT_DATA_DIR`)
- [ ] Al arrancar, el agent carga el schedule local y registra las tareas activas
- [ ] Ejecucion con timeout configurable por tarea: el prompt se envia a CommandExecutor/OpenCode con las restricciones del modo
- [ ] Retry policy por tarea: max_retries (default 3), backoff_base_seconds (default 60), backoff_cap_seconds (default 3600)
- [ ] No solapamiento: si una tarea se dispara mientras la ejecucion anterior de la misma tarea esta en curso, se omite con log warning
- [ ] Resultado estructurado: la respuesta de la IA se parsea a formato con `summary`, `findings`, `actions_taken`, `recommendations`
- [ ] Reporte de resultado al cloud via Service Bus tras cada ejecucion: task_id, status, mode, model, prompt_version, result (estructurado), duration_ms, run_count
- [ ] Sincronizacion con cloud al reconectar: agent envia schedule local, cloud responde con version autoritativa (incluyendo prompts, modos, modelos y prompt_version actualizados), agent actualiza local (cloud wins en conflictos)
- [ ] Versionado de prompts: al sincronizar, si `prompt_version` del cloud es mayor que la local, se actualiza el prompt y se registra en log el cambio de version
- [ ] Pausar/reanudar tareas: una tarea pausada no se ejecuta pero permanece en el schedule
- [ ] Registro local de ejecuciones: last_run_at, last_status, next_run_at, total_runs, consecutive_failures
- [ ] Tests unitarios y de integracion pasan

---

## Notas Tecnicas

- **node-cron**: Usar `node-cron` v3+ para expresiones cron. Validar cron expressions con `cron.validate()` antes de registrar
- **Persistencia local**: Fichero `tasks.json` en `AGENT_DATA_DIR` (default `~/.it-agent/data/`). Formato:
  ```json
  {
    "version": 2,
    "synced_at": "2026-02-14T10:00:00Z",
    "tasks": [
      {
        "id": "uuid",
        "name": "Verificar espacio disco",
        "prompt": "Verifica el espacio en disco de todas las particiones. Si alguna supera el 85% de uso, identifica los archivos o directorios mas grandes que podrian limpiarse. Reporta en JSON.",
        "prompt_version": 1,
        "schedule": { "type": "every", "value": "5 minutes" },
        "timeout_seconds": 60,
        "mode": "analysis",
        "model": "fast",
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
- **Construccion del contexto del prompt**: El `PromptContextBuilder` construye el prompt final que se envia a OpenCode combinando:
  1. El prompt de la tarea (intencion del usuario)
  2. Restricciones del modo (ej: "Solo puedes usar herramientas de lectura. No ejecutes comandos que modifiquen el sistema.")
  3. Formato de respuesta esperado (JSON estructurado con summary, findings, actions_taken, recommendations)
  4. Preferencia de modelo
- **Restricciones por modo**:
  - `analysis`: "RESTRICCION: Solo lectura. No modifiques archivos, no ejecutes comandos que alteren el estado del sistema. Usa solo comandos informativos (ls, cat, df, free, ps, etc.)"
  - `action`: "RESTRICCION: Puedes leer y escribir archivos. Puedes ejecutar comandos que modifiquen el sistema, pero evita acciones destructivas (rm -rf, format, drop, etc.)"
  - `maintenance`: "Puedes realizar acciones de mantenimiento. Para acciones destructivas (eliminar archivos, reiniciar servicios, detener procesos), marca la accion como PENDIENTE_APROBACION en tu respuesta en lugar de ejecutarla directamente."
- **Parseo de resultados**: `ResultParser` intenta parsear la respuesta de OpenCode como JSON estructurado. Si la respuesta no es JSON valido, extrae el texto plano y lo pone en `summary` con `findings`, `actions_taken` y `recommendations` vacios
- **Retry backoff**: `delay = min(backoff_base * 2^attempt, backoff_cap)`. Jitter aleatorio de +/- 10% para evitar thundering herd entre multiples tareas
- **Sincronizacion**: El protocolo de sync es:
  1. Agent envia: `{ local_tasks: [...], synced_at: timestamp }`
  2. Cloud responde: `{ authoritative_tasks: [...], synced_at: now }`
  3. Agent reemplaza schedule local con el del cloud, preservando last_run_at, next_run_at y estadisticas locales
  4. Agent detecta cambios en `prompt_version` y registra en log: `"Tarea [name]: prompt actualizado v[old] -> v[new]"`
- **Versionado de prompts**: El campo `prompt_version` es un entero incremental gestionado por el cloud. El agent nunca modifica este campo; solo lo lee y lo compara durante la sincronizacion. Cuando el tenant edita un prompt en el dashboard (HIST-033), el cloud incrementa `prompt_version` y el agent lo recoge en la siguiente sync
- Riesgo: drift de reloj del sistema puede causar que tareas `at` se ejecuten en momento incorrecto. Mitigar con NTP check al arrancar y warning en log si drift > 5s
- Riesgo: muchas tareas con intervalo corto pueden saturar el agent. Limitar a max 50 tareas activas por agent (configurable)
- Riesgo: prompts mal escritos pueden causar respuestas no parseables. Mitigar con `ResultParser` robusto que siempre devuelve una estructura valida (peor caso: raw output en summary)
- Riesgo: modelo `deep` en tareas frecuentes puede ser muy costoso. El cloud debe validar combinaciones model/schedule al crear la tarea (fuera de alcance de esta HU)
- **Graceful shutdown**: Al recibir SIGTERM, el scheduler espera a que la tarea en ejecucion termine (max 30s) antes de parar

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/scheduler/task-scheduler.ts` [POR CREAR] | CREAR | Orquestador principal del scheduler |
| `packages/agent/src/services/scheduler/schedule-parser.ts` [POR CREAR] | CREAR | Parser para at/every/cron |
| `packages/agent/src/services/scheduler/task-store.ts` [POR CREAR] | CREAR | Persistencia local en JSON |
| `packages/agent/src/services/scheduler/task-runner.ts` [POR CREAR] | CREAR | Ejecucion de tarea: envia prompt a OpenCode |
| `packages/agent/src/services/scheduler/prompt-context-builder.ts` [POR CREAR] | CREAR | Construye contexto: prompt + restricciones modo + modelo |
| `packages/agent/src/services/scheduler/result-parser.ts` [POR CREAR] | CREAR | Parsea respuesta IA a formato estructurado |
| `packages/agent/src/services/scheduler/retry-policy.ts` [POR CREAR] | CREAR | Logica de retry con exponential backoff |
| `packages/agent/src/services/scheduler/schedule-sync.ts` [POR CREAR] | CREAR | Sincronizacion con cloud (prompts, modos, modelos, versiones) |
| `packages/agent/src/services/scheduler/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/scheduler/task-scheduler.test.ts` [POR CREAR] | CREAR | Tests del scheduler |
| `packages/agent/src/__tests__/services/scheduler/schedule-parser.test.ts` [POR CREAR] | CREAR | Tests del parser |
| `packages/agent/src/__tests__/services/scheduler/task-store.test.ts` [POR CREAR] | CREAR | Tests del store |
| `packages/agent/src/__tests__/services/scheduler/task-runner.test.ts` [POR CREAR] | CREAR | Tests del runner |
| `packages/agent/src/__tests__/services/scheduler/prompt-context-builder.test.ts` [POR CREAR] | CREAR | Tests del context builder |
| `packages/agent/src/__tests__/services/scheduler/result-parser.test.ts` [POR CREAR] | CREAR | Tests del result parser |
| `packages/agent/src/__tests__/services/scheduler/retry-policy.test.ts` [POR CREAR] | CREAR | Tests de retry |
| `packages/agent/src/__tests__/services/scheduler/schedule-sync.test.ts` [POR CREAR] | CREAR | Tests de sincronizacion |
| `packages/agent/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencia node-cron |
| `packages/shared/src/types/task.ts` [POR CREAR] | CREAR | Tipos compartidos: ScheduledTask, TaskSchedule, TaskMode, TaskModel, TaskResult |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de task |

</details>

---

## Tareas

### Tarea 1: Implementar parser de schedules, persistencia local y tipos compartidos

**Bloqueada por**: ninguna (HIST-017 debe estar completada)

#### Branch Strategy
```
feature/HIST-020-tareas-cron                       <- branch de la HU
 └── feature/HIST-020-T1-parser-store              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar tres modulos:
1. **Tipos compartidos** en `packages/shared`: `ScheduledTask` (con `prompt`, `mode`, `model`, `prompt_version`), `TaskSchedule`, `TaskMode`, `TaskModel`, `TaskResult` (con `summary`, `findings`, `actions_taken`, `recommendations`).
2. **`ScheduleParser`**: parsea y valida los tres tipos de schedule (`at`, `every`, `cron`). Para `cron` usa `node-cron`. Para `every` parsea formatos como `5 minutes`, `1 hour`. Para `at` valida ISO 8601.
3. **`TaskStore`**: persistencia del schedule en fichero JSON local (version 2, con campos de prompt/mode/model). Carga al arrancar, guarda al modificar. Atomicidad con write-rename pattern.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'cron', value: '0 2 * * 0' }` -> debe retornar schedule valido |
| RED 2 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'cron', value: 'invalid' }` -> debe lanzar error de validacion |
| RED 3 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'every', value: '5 minutes' }` -> debe retornar intervalo de 300000ms |
| RED 4 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'every', value: '1 second' }` -> debe rechazar (minimo 10 seconds) |
| RED 5 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'at', value: '2026-03-01T10:00:00Z' }` -> debe retornar Date valida |
| RED 6 | Escribir test: `schedule-parser.test.ts` - parsear `{ type: 'at', value: 'not-a-date' }` -> debe lanzar error |
| RED 7 | Escribir test: `task-store.test.ts` - guardar schedule con tarea que tiene prompt, mode y model -> debe persistir y recuperar correctamente |
| RED 8 | Escribir test: `task-store.test.ts` - cargar desde fichero inexistente -> debe retornar schedule vacio con version 2 |
| RED 9 | Escribir test: `task-store.test.ts` - guardar tarea con prompt_version y cargar -> prompt_version se preserva |
| GREEN | Implementar tipos compartidos, ScheduleParser y TaskStore |
| REFACTOR | Extraer constantes, verificar atomicidad de escritura |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del parser y store pasan
- `pnpm --filter @it-agents/shared test` -> tipos compilan correctamente
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Guardar schedule en store -> verificar que fichero JSON existe con campos prompt, mode, model, prompt_version
- Reiniciar agent -> verificar que schedule se carga del fichero con todos los campos IA

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-020-T1-parser-store` desde `feature/HIST-020-tareas-cron`
2. **Usar skill `/brainstorming`** -> explorar formatos de schedule, patron de persistencia, tipos para modos y modelos
3. **Entrar en plan mode** -> disenar API del parser, estructura del store, tipos compartidos
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-020-tareas-cron`

---

### Tarea 2: Implementar prompt context builder, result parser y task runner con retry

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-020-tareas-cron                       <- branch de la HU
 └── feature/HIST-020-T2-runner-prompt             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar cuatro modulos:
1. **`PromptContextBuilder`**: construye el prompt final que se envia a OpenCode. Combina el prompt de la tarea con las restricciones del modo (`analysis`, `action`, `maintenance`) y el formato de respuesta estructurado esperado. Inyecta la preferencia de modelo.
2. **`ResultParser`**: parsea la respuesta de OpenCode a formato estructurado (`summary`, `findings`, `actions_taken`, `recommendations`). Fallback robusto: si la respuesta no es JSON, extrae el texto en `summary`.
3. **`TaskRunner`**: ejecuta una tarea individual. Usa `PromptContextBuilder` para construir el contexto, envia al `CommandExecutor` de HIST-017, usa `ResultParser` para estructurar el resultado, reporta al cloud.
4. **`RetryPolicy`**: logica de retry con exponential backoff y jitter. Programa reintentos usando setTimeout.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `prompt-context-builder.test.ts` - construir contexto para modo `analysis` -> debe incluir restricciones de solo lectura en el prompt |
| RED 2 | Escribir test: `prompt-context-builder.test.ts` - construir contexto para modo `action` -> debe incluir restricciones de escritura controlada |
| RED 3 | Escribir test: `prompt-context-builder.test.ts` - construir contexto para modo `maintenance` -> debe incluir instruccion de PENDIENTE_APROBACION para acciones destructivas |
| RED 4 | Escribir test: `prompt-context-builder.test.ts` - construir contexto con modelo `fast` -> debe incluir preferencia de modelo |
| RED 5 | Escribir test: `result-parser.test.ts` - parsear respuesta JSON valida con findings -> debe retornar estructura completa |
| RED 6 | Escribir test: `result-parser.test.ts` - parsear respuesta texto plano (no JSON) -> debe retornar texto en summary con arrays vacios |
| RED 7 | Escribir test: `result-parser.test.ts` - parsear respuesta JSON con campos faltantes -> debe completar con defaults |
| RED 8 | Escribir test: `task-runner.test.ts` - ejecutar tarea analysis que tiene exito -> debe reportar resultado estructurado al cloud con mode, model y prompt_version |
| RED 9 | Escribir test: `task-runner.test.ts` - ejecutar tarea que falla -> debe aplicar retry policy si max_retries > 0 |
| RED 10 | Escribir test: `task-runner.test.ts` - tarea en ejecucion + nuevo trigger -> debe omitir segunda ejecucion con log warning |
| RED 11 | Escribir test: `retry-policy.test.ts` - calcular delay para attempt 0, 1, 2, 3 con base=60 -> debe ser 60, 120, 240, 480 (con jitter) |
| RED 12 | Escribir test: `retry-policy.test.ts` - calcular delay con attempt alto -> debe respetar cap (3600) |
| RED 13 | Escribir test: `task-runner.test.ts` - tarea falla y max_retries exhaustos -> debe reportar failure final al cloud |
| GREEN | Implementar PromptContextBuilder, ResultParser, TaskRunner y RetryPolicy |
| REFACTOR | Verificar que no hay memory leaks en timers de retry, cleanup al parar |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del runner, context builder, result parser y retry pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear tarea analysis que falla -> verificar reintentos con backoff creciente en logs
- Crear tarea analysis con intervalo `every 10 seconds` -> verificar que los resultados incluyen findings, recommendations
- Crear tarea maintenance -> verificar que acciones destructivas aparecen como PENDIENTE_APROBACION en el resultado

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-020-T2-runner-prompt` desde `feature/HIST-020-tareas-cron`
2. **Usar skill `/brainstorming`** -> explorar construccion de contexto por modo, parseo robusto de respuestas IA, patrones de retry
3. **Entrar en plan mode** -> disenar interfaz del context builder, formato de resultado estructurado, integracion con CommandExecutor
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-020-tareas-cron`

---

### Tarea 3: Implementar scheduler principal y sincronizacion con cloud (con versionado de prompts)

**Bloqueada por**: Tarea 1, Tarea 2

#### Branch Strategy
```
feature/HIST-020-tareas-cron                       <- branch de la HU
 └── feature/HIST-020-T3-scheduler-sync            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar:
1. **`TaskScheduler`**: orquestador principal. Al arrancar, carga schedule del store y registra tareas en node-cron/timers. Gestiona ciclo de vida: start, stop, pause, resume. Graceful shutdown.
2. **`ScheduleSync`**: sincronizacion con cloud al reconectar. Envia schedule local, recibe autoritativo (con prompts, modos, modelos y prompt_version), hace merge (cloud wins), detecta cambios de prompt_version y los registra en log, actualiza store y re-registra tareas.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `task-scheduler.test.ts` - start con 2 tareas cron -> debe registrar ambas y dispararlas al llegar el momento |
| RED 2 | Escribir test: `task-scheduler.test.ts` - stop -> debe cancelar todos los cron jobs y timers limpiamente |
| RED 3 | Escribir test: `task-scheduler.test.ts` - pausar tarea -> tarea no se ejecuta al dispararse |
| RED 4 | Escribir test: `task-scheduler.test.ts` - reanudar tarea pausada -> tarea vuelve a ejecutarse |
| RED 5 | Escribir test: `schedule-sync.test.ts` - sync con cloud que tiene 1 tarea nueva (con prompt, mode, model) -> schedule local debe incluir la nueva tarea |
| RED 6 | Escribir test: `schedule-sync.test.ts` - sync con cloud que elimino 1 tarea -> schedule local debe eliminarla |
| RED 7 | Escribir test: `schedule-sync.test.ts` - sync con cloud que modifico schedule de 1 tarea -> schedule local debe actualizarse, preservando last_run_at |
| RED 8 | Escribir test: `schedule-sync.test.ts` - sync con cloud que actualizo prompt_version de una tarea (v1 -> v2) -> prompt local se actualiza, log registra cambio de version |
| RED 9 | Escribir test: `schedule-sync.test.ts` - sync con cloud que cambio mode de una tarea (analysis -> action) -> mode local se actualiza |
| RED 10 | Escribir test: `schedule-sync.test.ts` - sync con cloud que cambio model de una tarea (fast -> deep) -> model local se actualiza |
| GREEN | Implementar TaskScheduler y ScheduleSync |
| REFACTOR | Verificar graceful shutdown, cleanup de timers, no memory leaks |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del scheduler y sync pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar agent con schedule local -> tareas con prompts se ejecutan en los momentos correctos
- Desconectar agent, modificar prompt en cloud (incrementar prompt_version), reconectar -> schedule local se actualiza con nuevo prompt y log muestra cambio de version
- Desconectar agent, cambiar mode o model en cloud, reconectar -> tarea usa nuevo modo/modelo
- SIGTERM -> agent espera tarea en ejecucion y para limpiamente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-020-T3-scheduler-sync` desde `feature/HIST-020-tareas-cron`
2. **Investigar documentacion OpenCode SDK** -> verificar comportamiento de sesiones de larga duracion y como pasar preferencias de modelo
3. **Usar skill `/brainstorming`** -> explorar patron de scheduler, sincronizacion bidireccional con versionado de prompts
4. **Entrar en plan mode** -> disenar protocolo de sync con campos IA, graceful shutdown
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
| Antes de Tarea 2 | Investigar OpenCode SDK docs | Verificar restricciones de herramientas por sesion y preferencia de modelo |
| Antes de Tarea 3 | Investigar OpenCode SDK docs | Verificar sesiones de larga duracion |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
