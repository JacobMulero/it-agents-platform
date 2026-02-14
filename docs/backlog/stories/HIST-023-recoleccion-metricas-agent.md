# HIST-023: Agent: recoleccion de metricas del sistema

> **Estado**: Pendiente de sprint planning
> **Fase**: 4 - Monitoreo y metricas
> **Depende de**: [HIST-009](./HIST-009-reconexion-agent.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** agent **quiero** recolectar metricas del sistema periodicamente **para** enviarlas al cloud y permitir monitorizacion desde el dashboard

---

## Descripcion Tecnica

### Contexto Actual
Tras las fases anteriores el agent tiene conexion a Service Bus (HIST-005), heartbeat (HIST-008), reconexion robusta (HIST-009) y ejecucion de comandos (HIST-017). Ahora necesita recolectar metricas del sistema operativo de forma periodica, almacenarlas localmente cuando no hay conexion, y enviarlas en batch al cloud.

### Objetivo
Sistema de collectors modulares en el package `agent` que:
1. Recolecta metricas de CPU, memoria, disco, red, procesos y servicios
2. Soporta custom collectors via scripts configurables
3. Envia metricas en batch al cloud via Service Bus al intervalo configurado
4. Almacena metricas localmente cuando no hay conexion (buffer con limite configurable)
5. Permite habilitar/deshabilitar collectors individuales via configuracion

### Integracion con OpenCode

OpenCode **no tiene collectors de metricas nativos**. Los collectors se implementan en **TypeScript nativo** usando:
- `os` module de Node.js para CPU, memoria y uptime
- `child_process` (execSync/exec) para datos no disponibles via `os`: disco (`df`/`wmic`), red (`ip`/`netstat`), procesos (`ps`/`tasklist`), servicios (`systemctl`/`sc`)
- `fs` para leer `/proc/stat`, `/proc/meminfo`, `/proc/diskstats` en Linux (alternativa mas eficiente que spawn)

**Decision tecnica**: Los collectors son modulos TypeScript puros que corren dentro del proceso del agent, NO se ejecutan via `opencode run`. Razon: `opencode run` esta disenado para ejecutar prompts del LLM, no para tareas repetitivas de baja latencia como recoleccion de metricas cada 30 segundos. Invocar el LLM para leer CPU seria un desperdicio de tokens y anade latencia innecesaria.

Sin embargo, los **custom collectors** (scripts definidos por el usuario) SI podrian ejecutarse via `session.shell()` de OpenCode o directamente via `child_process.exec()`. Decision: usar `child_process.exec()` directamente para evitar dependencia innecesaria de OpenCode para scripts simples. Si en el futuro se quiere que el LLM interprete resultados de custom collectors, se podra integrar via MCP server.

**Resumen de decisiones OpenCode:**
| Componente | Usa OpenCode? | Razon |
|------------|---------------|-------|
| Collectors estandar (CPU, mem, etc.) | No | `os` module y `/proc` son mas eficientes |
| Custom collectors (scripts) | No | `child_process.exec()` directo, sin overhead LLM |
| Interpretacion de metricas (futuro) | Posible | Diagnostico IA en HIST-039+ |

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent arranca
      |
  Lee config: collectors habilitados, intervalos, buffer_max_hours
      |
  MetricsCollectorService inicializa collectors habilitados
      |
  ┌─────────────────────────────────────┐
  │ Loop por cada collector habilitado: │
  │                                     │
  │   Timer al intervalo configurado    │
  │         |                           │
  │   Collector.collect()               │
  │         |                           │
  │   Resultado -> MetricsBatch         │
  │         |                           │
  │   [Conexion activa?]                │
  │     |           |                   │
  │    Si          No                   │
  │     |           |                   │
  │   Enviar via   Guardar en buffer   │
  │   Service Bus  local (SQLite/file) │
  │                 |                   │
  │           [Buffer lleno?]           │
  │             |        |              │
  │            Si       No              │
  │             |        |              │
  │         Descartar   OK              │
  │         oldest +                    │
  │         log WARN                    │
  └─────────────────────────────────────┘
      |
  Al reconectar (evento de ReconnectionService):
      |
  Flush buffer local en orden cronologico
      |
  Limpiar buffer tras ACK del cloud
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   ├── metrics/
│   │   ├── index.ts                        # Re-exporta
│   │   ├── metrics-collector-service.ts    # Orquesta collectors y envio
│   │   ├── metrics-buffer.ts              # Buffer local para offline
│   │   ├── collectors/
│   │   │   ├── base-collector.ts           # Interfaz/abstract base
│   │   │   ├── cpu-collector.ts            # CPU usage, load avg
│   │   │   ├── memory-collector.ts         # RAM, swap
│   │   │   ├── disk-collector.ts           # Espacio, I/O, inodes
│   │   │   ├── network-collector.ts        # Bandwidth, connections
│   │   │   ├── process-collector.ts        # Top procesos
│   │   │   ├── service-collector.ts        # Estado de servicios
│   │   │   ├── custom-collector.ts         # Scripts configurables
│   │   │   └── index.ts                    # Registry de collectors
│   │   └── types.ts                        # Tipos locales (MetricSample, etc.)
│   └── ...
└── __tests__/
    └── services/
        └── metrics/
            ├── metrics-collector-service.test.ts
            ├── metrics-buffer.test.ts
            └── collectors/
                ├── cpu-collector.test.ts
                ├── memory-collector.test.ts
                ├── disk-collector.test.ts
                ├── network-collector.test.ts
                ├── process-collector.test.ts
                ├── service-collector.test.ts
                └── custom-collector.test.ts
```

</details>

---

## Fuera de Alcance

- Almacenamiento de metricas en el cloud (HIST-024)
- Alertas sobre metricas (HIST-025)
- Visualizacion de metricas en dashboard (HIST-030)
- Warm/cold storage y agregacion (Fase Futura)
- Interpretacion de metricas por IA (HIST-039+)
- Custom collectors via plugin system (Fase Futura)
- Metricas del propio proceso del agent (memory/CPU del agent)
- Compresion de metricas en transit (Service Bus ya maneja esto)

---

## Acceptance Criteria

- [ ] Collectors implementados para: CPU (usage %, load average, per-core), memoria (used/free/cached, swap), disco (usage por mount point, I/O rates, inode usage), red (bandwidth in/out, connection count, errors), procesos (top por CPU/memory, count), servicios (running/stopped de servicios configurados)
- [ ] Cada collector implementa interfaz `IMetricCollector` con metodo `collect(): Promise<MetricSample[]>`
- [ ] Collectors ejecutan al intervalo configurado (default: CPU 30s, memoria 30s, disco 60s, red 30s, procesos 60s, servicios 30s)
- [ ] Metricas se envian en batch via Service Bus al intervalo de envio configurado
- [ ] Buffer local almacena metricas cuando no hay conexion (max configurable, default 1 hora)
- [ ] Al reconectar (evento `stateChanged` de ReconnectionService), flush del buffer en orden cronologico
- [ ] Collectors habilitables/deshabilitables via configuracion sin reiniciar el agent
- [ ] Custom collectors: ejecutan scripts externos configurados que devuelven JSON, con timeout de ejecucion
- [ ] Tipos de metricas definidos en `@it-agents/shared` (MetricSample, MetricType, MetricsBatch)
- [ ] Logs de cada ciclo de recoleccion con nivel DEBUG y de errores con nivel ERROR
- [ ] Graceful shutdown: cancela timers y flush del buffer antes de cerrar

---

## Notas Tecnicas

- Collectors multiplataforma: Linux usa `/proc/*` para eficiencia, Windows usa `wmic`/PowerShell, macOS usa `sysctl`/`vm_stat`. Abstraer la diferencia de plataforma dentro de cada collector.
- Buffer local: usar fichero JSON rotativo o SQLite ligero. JSON es mas simple pero fragil ante crashes. SQLite es mas robusto pero anade dependencia. Decision a tomar en brainstorming.
- El buffer debe tener un tamano maximo en MB (no solo en tiempo) para evitar llenar el disco. Default: 50MB o 1 hora, lo que se alcance primero.
- Para disco: detectar mount points dinamicamente (`os.cpus()` no da disco; usar `df -h` en Linux/macOS, `wmic logicaldisk` en Windows).
- Para servicios: el listado de servicios a monitorizar viene de la configuracion del agent (no se monitorizan todos).
- Custom collectors: el script debe devolver JSON con formato `{ "metrics": [{ "name": "custom.xxx", "value": 123, "unit": "count" }] }`. Timeout de 10s por defecto.
- El batch de envio agrupa metricas de todos los collectors y envia un unico mensaje a Service Bus para reducir volumen de mensajes.
- Riesgo: `child_process.exec()` para comandos del SO puede ser lento en sistemas cargados. Mitigar con timeout y fallback a datos parciales.
- Riesgo: en Windows, `wmic` esta deprecated a favor de PowerShell CIM cmdlets. Considerar ambos.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/metrics/metrics-collector-service.ts` [POR CREAR] | CREAR | Orquesta collectors, batch y envio |
| `packages/agent/src/services/metrics/metrics-buffer.ts` [POR CREAR] | CREAR | Buffer local para metricas offline |
| `packages/agent/src/services/metrics/collectors/base-collector.ts` [POR CREAR] | CREAR | Interfaz IMetricCollector y clase base |
| `packages/agent/src/services/metrics/collectors/cpu-collector.ts` [POR CREAR] | CREAR | Collector de CPU |
| `packages/agent/src/services/metrics/collectors/memory-collector.ts` [POR CREAR] | CREAR | Collector de memoria |
| `packages/agent/src/services/metrics/collectors/disk-collector.ts` [POR CREAR] | CREAR | Collector de disco |
| `packages/agent/src/services/metrics/collectors/network-collector.ts` [POR CREAR] | CREAR | Collector de red |
| `packages/agent/src/services/metrics/collectors/process-collector.ts` [POR CREAR] | CREAR | Collector de procesos |
| `packages/agent/src/services/metrics/collectors/service-collector.ts` [POR CREAR] | CREAR | Collector de servicios |
| `packages/agent/src/services/metrics/collectors/custom-collector.ts` [POR CREAR] | CREAR | Collector de scripts custom |
| `packages/agent/src/services/metrics/collectors/index.ts` [POR CREAR] | CREAR | Registry de collectors |
| `packages/agent/src/services/metrics/types.ts` [POR CREAR] | CREAR | Tipos locales del modulo |
| `packages/agent/src/services/metrics/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/shared/src/types/metrics.ts` [POR CREAR] | CREAR | MetricSample, MetricType, MetricsBatch |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de metricas |
| `packages/agent/src/__tests__/services/metrics/metrics-collector-service.test.ts` [POR CREAR] | CREAR | Tests del servicio orquestador |
| `packages/agent/src/__tests__/services/metrics/metrics-buffer.test.ts` [POR CREAR] | CREAR | Tests del buffer local |
| `packages/agent/src/__tests__/services/metrics/collectors/cpu-collector.test.ts` [POR CREAR] | CREAR | Tests CPU collector |
| `packages/agent/src/__tests__/services/metrics/collectors/memory-collector.test.ts` [POR CREAR] | CREAR | Tests memory collector |
| `packages/agent/src/__tests__/services/metrics/collectors/disk-collector.test.ts` [POR CREAR] | CREAR | Tests disk collector |
| `packages/agent/src/__tests__/services/metrics/collectors/network-collector.test.ts` [POR CREAR] | CREAR | Tests network collector |
| `packages/agent/src/__tests__/services/metrics/collectors/process-collector.test.ts` [POR CREAR] | CREAR | Tests process collector |
| `packages/agent/src/__tests__/services/metrics/collectors/service-collector.test.ts` [POR CREAR] | CREAR | Tests service collector |
| `packages/agent/src/__tests__/services/metrics/collectors/custom-collector.test.ts` [POR CREAR] | CREAR | Tests custom collector |

</details>

---

## Tareas

### Tarea 1: Definir tipos de metricas en shared e implementar interfaz base de collectors

**Bloqueada por**: ninguna (HIST-009 debe estar completada)

#### Branch Strategy
```
feature/HIST-023-metricas-agent               <- branch de la HU
 └── feature/HIST-023-T1-tipos-base           <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Definir en `@it-agents/shared` los tipos `MetricSample`, `MetricType`, `MetricsBatch` y `CollectorConfig`. Crear en el package `agent` la interfaz `IMetricCollector` con metodo `collect()` y la clase abstracta `BaseCollector` que implementa logica comun (timestamp, agent_id, error handling). Crear el registry de collectors que permite registrar/deshabilitar collectors por nombre.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `base-collector.test.ts` - un TestCollector que extiende BaseCollector, llamar `collect()` -> debe devolver array de MetricSample con timestamp y agent_id |
| RED 2 | Escribir test: `base-collector.test.ts` - collector que lanza error en `collectImpl()` -> `collect()` no crashea, devuelve array vacio y logea error |
| RED 3 | Escribir test: `collectors/index.test.ts` - registrar 3 collectors, deshabilitar uno -> `getEnabled()` devuelve solo 2 |
| GREEN | Implementar tipos en shared, BaseCollector, IMetricCollector, CollectorRegistry |
| REFACTOR | Verificar que los tipos de shared son correctos y extensibles, eliminar duplicaciones |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "base-collector"` -> pasan
- `pnpm --filter @it-agents/shared typecheck` -> sin errores
- `pnpm typecheck` -> sin errores globales

#### Tests Manuales
- Verificar que `MetricSample` incluye todos los campos necesarios: name, value, unit, timestamp, agent_id, tenant_id, tags

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T1-tipos-base` desde `feature/HIST-023-metricas-agent`
2. **Usar skill `/brainstorming`** -> explorar estructura de tipos de metricas, interfaz de collectors, patron registry
3. **Entrar en plan mode** -> disenar API de MetricSample y BaseCollector
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

---

### Tarea 2: Implementar collectors de CPU y memoria

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-023-metricas-agent                    <- branch de la HU
 └── feature/HIST-023-T2-cpu-memory                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `CpuCollector` y `MemoryCollector`. CPU: usage %, load average (1/5/15 min), per-core utilization via `os.cpus()` con calculo delta entre lecturas. Memoria: used/free/cached via `os.totalmem()`/`os.freemem()` y lectura de `/proc/meminfo` en Linux para cached/buffers, swap via `child_process`. Ambos deben funcionar en Linux, macOS y Windows.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `cpu-collector.test.ts` - `collect()` devuelve MetricSample con name `cpu.usage_percent`, value entre 0 y 100 |
| RED 2 | Escribir test: `cpu-collector.test.ts` - `collect()` incluye `cpu.load_avg_1m`, `cpu.load_avg_5m`, `cpu.load_avg_15m` |
| RED 3 | Escribir test: `memory-collector.test.ts` - `collect()` devuelve `memory.used_bytes`, `memory.free_bytes`, `memory.total_bytes` |
| RED 4 | Escribir test: `memory-collector.test.ts` - `collect()` incluye `memory.swap_used_bytes` y `memory.swap_total_bytes` |
| GREEN | Implementar CpuCollector y MemoryCollector con abstraccion de plataforma |
| REFACTOR | Extraer utilidad de deteccion de plataforma compartida, verificar precision de metricas |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "cpu-collector"` -> pasan
- `pnpm --filter @it-agents/agent test -- --grep "memory-collector"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar collector en la maquina local -> comparar valores con `top`/`htop`/Task Manager
- Verificar que en Linux lee de `/proc` y en macOS usa `vm_stat`

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T2-cpu-memory` desde `feature/HIST-023-metricas-agent`
2. **Usar skill `/brainstorming`** -> explorar APIs de Node.js para CPU/memoria, diferencias por plataforma
3. **Entrar en plan mode** -> disenar abstraccion de plataforma, formulas de calculo
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

---

### Tarea 3: Implementar collectors de disco, red, procesos y servicios

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-023-metricas-agent                         <- branch de la HU
 └── feature/HIST-023-T3-disk-net-proc-svc              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar 4 collectors restantes. Disco: usage por mount point (`df`), I/O rates (`/proc/diskstats` en Linux), inode usage. Red: bandwidth in/out por interfaz, connection count, errores. Procesos: top N por CPU/memory, total count. Servicios: estado de servicios configurados (`systemctl is-active` en Linux, `sc query` en Windows). Todos con manejo de mount points que desaparecen y servicios renombrados.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `disk-collector.test.ts` - `collect()` devuelve `disk.usage_percent` y `disk.available_bytes` por mount point |
| RED 2 | Escribir test: `disk-collector.test.ts` - mount point desaparece entre lecturas -> no crashea, logea WARN, omite el mount |
| RED 3 | Escribir test: `network-collector.test.ts` - `collect()` devuelve `network.bytes_in`, `network.bytes_out`, `network.connections` |
| RED 4 | Escribir test: `process-collector.test.ts` - `collect()` devuelve top 10 procesos por CPU con name, pid, cpu_percent, memory_bytes |
| RED 5 | Escribir test: `service-collector.test.ts` - servicios configurados `["nginx", "postgresql"]` -> devuelve `service.status` con valor `running` o `stopped` |
| RED 6 | Escribir test: `service-collector.test.ts` - servicio inexistente -> devuelve `service.status = unknown`, no crashea |
| GREEN | Implementar los 4 collectors con abstraccion de plataforma |
| REFACTOR | Extraer utilidades de parsing de comandos del SO, reducir duplicacion |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "disk-collector\|network-collector\|process-collector\|service-collector"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar disk collector -> comparar con `df -h`
- Ejecutar network collector -> comparar con `ifconfig`/`ip addr`
- Desmontar un mount point y verificar que el collector no crashea

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T3-disk-net-proc-svc` desde `feature/HIST-023-metricas-agent`
2. **Usar skill `/brainstorming`** -> explorar comandos del SO por plataforma, parsing de output
3. **Entrar en plan mode** -> disenar abstraccion multiplataforma, manejo de errores
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

---

### Tarea 4: Implementar custom collector y buffer local

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-023-metricas-agent                       <- branch de la HU
 └── feature/HIST-023-T4-custom-buffer                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `CustomCollector` que ejecuta scripts externos configurados por el usuario y parsea su output JSON. Implementar `MetricsBuffer` que almacena metricas localmente cuando no hay conexion, con limite de tiempo (default 1h) y tamano (default 50MB). Al reconectar, flush del buffer en orden cronologico. Manejar disco lleno (log WARN, descartar metricas mas antiguas).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `custom-collector.test.ts` - script que devuelve `{"metrics":[{"name":"custom.test","value":42,"unit":"count"}]}` -> `collect()` parsea correctamente |
| RED 2 | Escribir test: `custom-collector.test.ts` - script que falla (exit code != 0) -> `collect()` devuelve array vacio y logea ERROR |
| RED 3 | Escribir test: `custom-collector.test.ts` - script que tarda > timeout (default 10s) -> kill y devolver array vacio |
| RED 4 | Escribir test: `metrics-buffer.test.ts` - agregar 10 muestras, `flush()` las devuelve en orden cronologico y limpia buffer |
| RED 5 | Escribir test: `metrics-buffer.test.ts` - buffer lleno (max size) -> descarta muestras mas antiguas y logea WARN |
| RED 6 | Escribir test: `metrics-buffer.test.ts` - buffer con muestras > max_hours -> descarta expiradas en el siguiente flush |
| RED 7 | Escribir test: `metrics-buffer.test.ts` - escritura falla (disco lleno simulado) -> logea ERROR, no crashea |
| GREEN | Implementar CustomCollector y MetricsBuffer |
| REFACTOR | Verificar que el buffer es persistente (sobrevive restart del agent), optimizar I/O |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "custom-collector\|metrics-buffer"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear script que devuelve metricas custom -> verificar que aparecen en el batch
- Desconectar red -> verificar que metricas se acumulan en buffer local
- Reconectar -> verificar que buffer se flushea

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T4-custom-buffer` desde `feature/HIST-023-metricas-agent`
2. **Usar skill `/brainstorming`** -> explorar formato de script custom, estrategia de buffer (JSON vs SQLite)
3. **Entrar en plan mode** -> disenar API del buffer, limites, persistencia
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

---

### Tarea 5: Implementar MetricsCollectorService (orquestador)

**Bloqueada por**: Tarea 2, Tarea 3, Tarea 4

#### Branch Strategy
```
feature/HIST-023-metricas-agent                           <- branch de la HU
 └── feature/HIST-023-T5-orchestrator                     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `MetricsCollectorService` que orquesta todo: inicializa collectors habilitados segun config, ejecuta cada collector a su intervalo, agrupa metricas en batch, envia via Service Bus (usando sender de HIST-005), redirige a buffer cuando desconectado, escucha evento `stateChanged` de ReconnectionService para flush. Soporta habilitar/deshabilitar collectors en runtime sin restart.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `metrics-collector-service.test.ts` - inicializar con config que habilita CPU y memoria -> ambos collectors ejecutan al arrancar |
| RED 2 | Escribir test: con fake timers, avanzar 30s -> CPU collector ejecuta, avanzar 60s -> disco collector ejecuta |
| RED 3 | Escribir test: conexion activa -> metricas enviadas via sender mock, no se guardan en buffer |
| RED 4 | Escribir test: conexion perdida -> metricas se guardan en buffer mock |
| RED 5 | Escribir test: evento `stateChanged` a `connected` -> se llama `buffer.flush()` y se envian metricas buffereadas |
| RED 6 | Escribir test: llamar `shutdown()` -> cancela todos los timers, flush buffer |
| RED 7 | Escribir test: deshabilitar collector en runtime -> deja de ejecutar en siguiente ciclo |
| GREEN | Implementar MetricsCollectorService |
| REFACTOR | Verificar que no hay memory leaks en timers, limpiar dependencias |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "metrics-collector-service"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar agent completo -> verificar en logs que collectors ejecutan al intervalo correcto
- Desconectar red -> metricas aparecen en buffer local
- Reconectar -> metricas buffereadas se envian y log confirma flush

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T5-orchestrator` desde `feature/HIST-023-metricas-agent`
2. **Usar skill `/brainstorming`** -> explorar patron de orquestacion, integracion con ReconnectionService
3. **Entrar en plan mode** -> disenar ciclo de vida del servicio, integracion con Service Bus sender
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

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
