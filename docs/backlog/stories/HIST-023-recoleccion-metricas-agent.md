# HIST-023: Agent: recoleccion de metricas del sistema via prompts IA (v2 - IA-first rewrite)

> **Estado**: Pendiente de sprint planning
> **Fase**: 4 - Monitoreo y metricas
> **Depende de**: [HIST-009](./HIST-009-reconexion-agent.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** agent **quiero** recolectar metricas del sistema periodicamente usando un enfoque hibrido (modulo `os` + prompts IA via OpenCode) **para** enviarlas al cloud y permitir monitorizacion adaptativa desde el dashboard

---

## Descripcion Tecnica

### Contexto Actual
Tras las fases anteriores el agent tiene conexion a Service Bus (HIST-005), heartbeat (HIST-008), reconexion robusta (HIST-009) y ejecucion de comandos (HIST-017). Ahora necesita recolectar metricas del sistema operativo de forma periodica, almacenarlas localmente cuando no hay conexion, y enviarlas en batch al cloud.

### Objetivo
Sistema de collectors hibridos en el package `agent` que:
1. Recolecta **metricas basicas** (CPU, memoria) directamente con el modulo `os` de Node.js (eficiente, sin coste LLM)
2. Recolecta **metricas complejas** (disco, servicios, red, procesos) via **prompts IA a OpenCode**, que se adapta automaticamente al SO y puede interpretar resultados inteligentemente
3. Soporta **custom collectors basados en prompts**: el tenant escribe un prompt en lenguaje natural (ej: "Verifica el estado del cluster Kubernetes y reporta pods en estado CrashLoopBackOff") en lugar de un script
4. Envia metricas en batch al cloud via Service Bus al intervalo configurado
5. Almacena metricas localmente cuando no hay conexion (buffer con limite configurable)
6. Permite habilitar/deshabilitar collectors individuales via configuracion
7. Optimiza costes agrupando multiples metricas complejas en un unico prompt

### Paradigma Hibrido: `os` module + Prompts IA

El agent usa un **enfoque hibrido** que combina eficiencia con adaptabilidad:

**Nivel 1 - Metricas basicas (Node.js nativo, sin LLM):**
- CPU: `os.cpus()` con calculo delta entre lecturas para usage %
- Memoria: `os.totalmem()`, `os.freemem()` para RAM
- Uptime: `os.uptime()`
- Load average: `os.loadavg()`

Razon: no tiene sentido invocar un LLM para leer `os.cpus()`. Es datos numericos directos.

**Nivel 2 - Metricas complejas (prompts IA via OpenCode):**
- Disco: analisis de puntos de montaje, espacio, inodos, errores I/O
- Servicios: estado de servicios del SO, deteccion de caidos
- Red: conexiones anomalas, puertos en uso, errores de interfaz
- Procesos: top consumidores, procesos zombie, procesos con alta memoria

Razon: el LLM adapta automaticamente los comandos al SO (Linux/macOS/Windows), interpreta resultados y detecta anomalias que un parser rigido no captaria.

**Nivel 3 - Custom collectors (prompts IA exclusivamente):**
- El tenant define un **prompt en lenguaje natural** en lugar de un script
- Ejemplo: "Verifica el estado del cluster Kubernetes y reporta pods en estado CrashLoopBackOff"
- Ejemplo: "Analiza los logs de nginx de las ultimas 2 horas y reporta codigos 5xx por endpoint"
- OpenCode ejecuta el prompt, decide que comandos correr, e interpreta los resultados

Razon: elimina la necesidad de que el tenant escriba scripts bash/PowerShell multiplataforma. Solo describe QUE quiere saber.

### Prompts Estructurados para OpenCode

Los collectors de nivel 2 envian prompts con instrucciones de formato JSON. Ejemplo para disco:

```
Analiza el estado actual de los discos en este servidor.
Para cada punto de montaje reporta: path, total, usado, libre, porcentaje, y anomalias
(inodos bajos, errores I/O, filesystem de solo lectura).
Devuelve UNICAMENTE un JSON valido con este formato exacto, sin texto adicional:
{
  "disks": [
    {
      "path": "/",
      "total_bytes": 107374182400,
      "used_bytes": 53687091200,
      "free_bytes": 53687091200,
      "percent": 50.0,
      "anomalies": ["inode usage above 90%"]
    }
  ]
}
```

Ejemplo de prompt batch (optimizacion de costes):

```
Recopila las siguientes metricas del sistema en una sola respuesta.
Devuelve UNICAMENTE un JSON valido con este formato exacto, sin texto adicional:
{
  "disk": {
    "disks": [{ "path": "/", "total_bytes": 0, "used_bytes": 0, "free_bytes": 0, "percent": 0, "anomalies": [] }]
  },
  "services": {
    "services": [{ "name": "nginx", "status": "running", "pid": 1234, "anomalies": [] }]
  },
  "network": {
    "connections_total": 0,
    "connections_established": 0,
    "interfaces": [{ "name": "eth0", "bytes_in": 0, "bytes_out": 0, "errors_in": 0, "errors_out": 0 }],
    "anomalies": []
  }
}
```

### Optimizacion de Costes

- **Batching de prompts**: un unico prompt puede solicitar disco + servicios + red, reduciendo llamadas al LLM
- **Seleccion de modelo**: metricas rutinarias usan un modelo rapido y economico (ej: Claude Haiku / equivalente barato). Metricas de diagnostico o custom collectors complejos pueden usar un modelo mas capaz
- **Frecuencia adaptativa**: metricas basicas (nivel 1) cada 30s sin coste LLM; metricas complejas (nivel 2) cada 60-120s con prompt batch; custom collectors al intervalo configurado por el tenant
- **Cache de prompts**: si las metricas no cambian significativamente entre lecturas, se puede omitir la siguiente llamada al LLM (delta threshold)

### Seguridad: OpenCode en Modo Read-Only

Para la recoleccion de metricas, OpenCode se configura con herramientas restringidas a **operaciones de solo lectura**:
- Comandos bash permitidos: `df`, `free`, `top`, `ps`, `systemctl status`, `cat /proc/*`, `ip`, `netstat`, `kubectl get`, etc.
- Prohibidos: `rm`, `kill`, `systemctl stop/start/restart`, `apt`, `yum`, escritura a ficheros
- Configuracion via allowlist de tools/commands en el OpenCode config del agent

### Integracion con OpenCode

El agent se ejecuta como un proceso que usa **OpenCode** como runtime. OpenCode soporta:
- **SDK TypeScript** (`@opencode-ai/sdk`) para interaccion programatica
- **Server mode** (`opencode serve`) para API REST headless
- **`opencode run "prompt"`** para ejecucion non-interactive de prompts

**Decision tecnica - Resumen:**

| Componente | Usa OpenCode? | Metodo | Razon |
|------------|---------------|--------|-------|
| CPU, memoria, uptime, load avg | No | `os` module Node.js | Datos numericos directos, sin necesidad de LLM |
| Disco, red, procesos, servicios | Si | Prompt estructurado via SDK | Adapta comandos al SO, interpreta resultados, detecta anomalias |
| Custom collectors (prompts tenant) | Si | Prompt del tenant via SDK | El tenant escribe QUE quiere saber, no HOW |
| Batch de metricas complejas | Si | Prompt batch unico via SDK | Reduce llamadas y coste de tokens |

**Investigacion necesaria antes de implementar:**
- Verificar latencia media de `opencode run` con prompts de metricas (~100 tokens de prompt)
- Determinar si el SDK soporta seleccion de modelo por llamada (para usar modelo barato en metricas rutinarias)
- Evaluar formato de respuesta JSON: robustez del parsing cuando el LLM anade texto extra fuera del JSON
- Revisar configuracion de tools/allowlist en OpenCode para modo read-only

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent arranca
      |
  Lee config: collectors habilitados, intervalos, buffer_max_hours, model_config
      |
  MetricsCollectorService inicializa collectors habilitados
      |
  ┌──────────────────────────────────────────────────┐
  │ Nivel 1 - Collectors nativos (sin LLM):         │
  │   Timer cada 30s                                 │
  │     -> CpuCollector.collect()   [os.cpus()]      │
  │     -> MemoryCollector.collect() [os.totalmem()]  │
  │                                                   │
  │ Nivel 2 - Collectors IA (prompt batch):          │
  │   Timer cada 60-120s                              │
  │     -> Construir prompt batch con metricas        │
  │        complejas habilitadas                      │
  │     -> Enviar a OpenCode SDK                      │
  │     -> Parsear respuesta JSON                     │
  │     -> Distribuir resultados a:                   │
  │        DiskCollector, NetworkCollector,            │
  │        ProcessCollector, ServiceCollector          │
  │                                                   │
  │ Nivel 3 - Custom collectors (prompts tenant):    │
  │   Timer al intervalo configurado por tenant       │
  │     -> Enviar prompt del tenant a OpenCode        │
  │     -> Parsear respuesta JSON                     │
  │     -> CustomCollector almacena resultado          │
  │                                                   │
  │ Todos los niveles:                                │
  │   Resultado -> MetricsBatch                       │
  │         |                                         │
  │   [Conexion activa?]                              │
  │     |           |                                 │
  │    Si          No                                 │
  │     |           |                                 │
  │   Enviar via   Guardar en buffer                  │
  │   Service Bus  local (SQLite/file)                │
  │                 |                                 │
  │           [Buffer lleno?]                         │
  │             |        |                            │
  │            Si       No                            │
  │             |        |                            │
  │         Descartar   OK                            │
  │         oldest +                                  │
  │         log WARN                                  │
  └──────────────────────────────────────────────────┘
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
│   │   ├── prompt-builder.ts              # Construye prompts estructurados para OpenCode
│   │   ├── response-parser.ts             # Parsea y valida respuestas JSON del LLM
│   │   ├── collectors/
│   │   │   ├── base-collector.ts           # Interfaz/abstract base
│   │   │   ├── cpu-collector.ts            # CPU (nivel 1 - os module)
│   │   │   ├── memory-collector.ts         # RAM, swap (nivel 1 - os module)
│   │   │   ├── ai-batch-collector.ts       # Collector IA batch (nivel 2 - prompt batch)
│   │   │   ├── custom-prompt-collector.ts  # Prompts del tenant (nivel 3)
│   │   │   └── index.ts                    # Registry de collectors
│   │   └── types.ts                        # Tipos locales (MetricSample, etc.)
│   └── ...
└── __tests__/
    └── services/
        └── metrics/
            ├── metrics-collector-service.test.ts
            ├── metrics-buffer.test.ts
            ├── prompt-builder.test.ts
            ├── response-parser.test.ts
            └── collectors/
                ├── cpu-collector.test.ts
                ├── memory-collector.test.ts
                ├── ai-batch-collector.test.ts
                └── custom-prompt-collector.test.ts
```

</details>

---

## Fuera de Alcance

- Almacenamiento de metricas en el cloud (HIST-024)
- Alertas sobre metricas (HIST-025)
- Visualizacion de metricas en dashboard (HIST-030)
- Warm/cold storage y agregacion (Fase Futura)
- Interpretacion avanzada de metricas por IA / diagnostico autonomo (HIST-039+)
- Custom collectors via plugin system (Fase Futura)
- Metricas del propio proceso del agent (memory/CPU del agent)
- Compresion de metricas en transit (Service Bus ya maneja esto)
- Fine-tuning de modelos para metricas especificas (Fase Futura)

---

## Acceptance Criteria

- [ ] Collectors de nivel 1 implementados: CPU (usage %, load average 1/5/15, per-core) y memoria (used/free/cached, swap) usando modulo `os` de Node.js sin invocacion de LLM
- [ ] Collectors de nivel 2 implementados via prompt IA batch a OpenCode: disco (usage por mount point, inodes, anomalias I/O), red (conexiones, bytes in/out, errores, anomalias), procesos (top por CPU/memory, zombies), servicios (estado de servicios configurados)
- [ ] Prompts de nivel 2 solicitan respuesta en formato JSON estructurado con schema definido
- [ ] Respuestas JSON del LLM se parsean con validacion robusta (tolerancia a texto extra, markdown fences, etc.)
- [ ] Metricas complejas de nivel 2 se agrupan en un unico prompt batch para reducir llamadas al LLM
- [ ] Custom collectors (nivel 3): el tenant configura un prompt en lenguaje natural + formato de respuesta esperado. OpenCode ejecuta el prompt y devuelve JSON
- [ ] Seleccion de modelo configurable: metricas rutinarias usan modelo rapido/barato; custom collectors pueden usar modelo mas capaz
- [ ] OpenCode se configura con tools restringidos a operaciones read-only durante recoleccion de metricas
- [ ] Cada collector implementa interfaz `IMetricCollector` con metodo `collect(): Promise<MetricSample[]>`
- [ ] Intervalos configurables (default: nivel 1 cada 30s, nivel 2 batch cada 120s, custom segun tenant)
- [ ] Metricas se envian en batch via Service Bus al intervalo de envio configurado
- [ ] Buffer local almacena metricas cuando no hay conexion (max configurable, default 1 hora y 50MB)
- [ ] Al reconectar (evento `stateChanged` de ReconnectionService), flush del buffer en orden cronologico
- [ ] Collectors habilitables/deshabilitables via configuracion sin reiniciar el agent
- [ ] Tipos de metricas definidos en `@it-agents/shared` (MetricSample, MetricType, MetricsBatch)
- [ ] Logs de cada ciclo de recoleccion con nivel DEBUG y de errores con nivel ERROR
- [ ] Graceful shutdown: cancela timers, espera prompts en curso, y flush del buffer antes de cerrar

---

## Notas Tecnicas

- **Parseo robusto de JSON del LLM**: los LLMs a veces devuelven JSON envuelto en markdown fences (` ```json ... ``` `), con texto introductorio, o con trailing commas. El `ResponseParser` debe manejar todos estos casos: extraer JSON con regex, intentar `JSON.parse`, y si falla, reintentar con limpieza de trailing commas y comentarios.
- **Timeout de prompts IA**: los prompts de nivel 2 y 3 deben tener timeout (default 30s para batch, 60s para custom). Si el LLM no responde a tiempo, logear ERROR y devolver metricas parciales (las de nivel 1 ya recolectadas).
- **Buffer local**: usar fichero JSON rotativo o SQLite ligero. JSON es mas simple pero fragil ante crashes. SQLite es mas robusto pero anade dependencia. Decision a tomar en brainstorming.
- **El buffer debe tener un tamano maximo en MB** (no solo en tiempo) para evitar llenar el disco. Default: 50MB o 1 hora, lo que se alcance primero.
- **Modelo por defecto para metricas**: configurar en el agent config un `metrics_model` (ej: `haiku`, `gpt-4o-mini`) para metricas rutinarias y un `custom_model` para custom collectors. Si OpenCode SDK no soporta seleccion de modelo por llamada, investigar alternativas (configuracion dinamica, multiples instancias).
- **Cache de respuestas**: para metricas de disco que cambian poco (ej: espacio), si la respuesta del LLM es identica a la anterior, no reenviar al cloud. Comparar hash del JSON de respuesta.
- **Formato de custom collectors en configuracion del agent**:
  ```json
  {
    "custom_collectors": [
      {
        "name": "kubernetes_health",
        "prompt": "Verifica el estado del cluster Kubernetes. Reporta pods en estado CrashLoopBackOff, pods pending, y nodos NotReady.",
        "response_schema": {
          "crashloop_pods": [{ "name": "string", "namespace": "string", "restarts": "number" }],
          "pending_pods": [{ "name": "string", "namespace": "string" }],
          "not_ready_nodes": [{ "name": "string" }]
        },
        "interval_seconds": 300,
        "timeout_seconds": 60,
        "model": "default",
        "enabled": true
      }
    ]
  }
  ```
- **Read-only enforcement**: el prompt debe incluir instruccion explicita "Solo ejecuta comandos de lectura. No modifiques nada en el sistema." Ademas, configurar OpenCode con allowlist de tools si es posible.
- **El batch de envio al cloud** agrupa metricas de todos los niveles y collectors y envia un unico mensaje a Service Bus para reducir volumen de mensajes.
- **Riesgo: coste de tokens**: monitorizar tokens consumidos por ciclo de metricas. Si un prompt batch consume >500 tokens de respuesta, evaluar si conviene splitear. Logear token usage para cada prompt de metricas.
- **Riesgo: latencia del LLM**: si OpenCode tarda >5s en responder, las metricas de nivel 2 llegaran con retraso. Mitigar desacoplando: nivel 1 se envia independientemente de nivel 2.
- **Riesgo: respuestas inconsistentes del LLM**: el LLM puede devolver formatos ligeramente distintos entre ejecuciones. Validar con JSON Schema antes de aceptar la metrica.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/metrics/metrics-collector-service.ts` [POR CREAR] | CREAR | Orquesta collectors de los 3 niveles, batch y envio |
| `packages/agent/src/services/metrics/metrics-buffer.ts` [POR CREAR] | CREAR | Buffer local para metricas offline |
| `packages/agent/src/services/metrics/prompt-builder.ts` [POR CREAR] | CREAR | Construye prompts estructurados para OpenCode (batch y custom) |
| `packages/agent/src/services/metrics/response-parser.ts` [POR CREAR] | CREAR | Parsea y valida respuestas JSON del LLM con tolerancia a errores |
| `packages/agent/src/services/metrics/collectors/base-collector.ts` [POR CREAR] | CREAR | Interfaz IMetricCollector y clase base abstracta |
| `packages/agent/src/services/metrics/collectors/cpu-collector.ts` [POR CREAR] | CREAR | Collector de CPU (nivel 1 - os module) |
| `packages/agent/src/services/metrics/collectors/memory-collector.ts` [POR CREAR] | CREAR | Collector de memoria (nivel 1 - os module) |
| `packages/agent/src/services/metrics/collectors/ai-batch-collector.ts` [POR CREAR] | CREAR | Collector IA batch para disco/red/procesos/servicios (nivel 2) |
| `packages/agent/src/services/metrics/collectors/custom-prompt-collector.ts` [POR CREAR] | CREAR | Collector de prompts del tenant (nivel 3) |
| `packages/agent/src/services/metrics/collectors/index.ts` [POR CREAR] | CREAR | Registry de collectors |
| `packages/agent/src/services/metrics/types.ts` [POR CREAR] | CREAR | Tipos locales del modulo |
| `packages/agent/src/services/metrics/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/shared/src/types/metrics.ts` [POR CREAR] | CREAR | MetricSample, MetricType, MetricsBatch, CustomCollectorConfig |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de metricas |
| `packages/agent/src/__tests__/services/metrics/metrics-collector-service.test.ts` [POR CREAR] | CREAR | Tests del servicio orquestador |
| `packages/agent/src/__tests__/services/metrics/metrics-buffer.test.ts` [POR CREAR] | CREAR | Tests del buffer local |
| `packages/agent/src/__tests__/services/metrics/prompt-builder.test.ts` [POR CREAR] | CREAR | Tests del constructor de prompts |
| `packages/agent/src/__tests__/services/metrics/response-parser.test.ts` [POR CREAR] | CREAR | Tests del parser de respuestas LLM |
| `packages/agent/src/__tests__/services/metrics/collectors/cpu-collector.test.ts` [POR CREAR] | CREAR | Tests CPU collector (nivel 1) |
| `packages/agent/src/__tests__/services/metrics/collectors/memory-collector.test.ts` [POR CREAR] | CREAR | Tests memory collector (nivel 1) |
| `packages/agent/src/__tests__/services/metrics/collectors/ai-batch-collector.test.ts` [POR CREAR] | CREAR | Tests AI batch collector (nivel 2) |
| `packages/agent/src/__tests__/services/metrics/collectors/custom-prompt-collector.test.ts` [POR CREAR] | CREAR | Tests custom prompt collector (nivel 3) |

</details>

---

## Tareas

### Tarea 1: Definir tipos de metricas en shared, interfaz base de collectors, y utilidades de prompt/response

**Bloqueada por**: ninguna (HIST-009 debe estar completada)

#### Branch Strategy
```
feature/HIST-023-metricas-agent               <- branch de la HU
 └── feature/HIST-023-T1-tipos-base           <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Definir en `@it-agents/shared` los tipos `MetricSample`, `MetricType`, `MetricsBatch`, `CollectorConfig` y `CustomCollectorConfig`. Crear en el package `agent` la interfaz `IMetricCollector` con metodo `collect()` y la clase abstracta `BaseCollector` que implementa logica comun (timestamp, agent_id, error handling). Crear el registry de collectors. Implementar `PromptBuilder` (genera prompts estructurados para OpenCode con instrucciones de formato JSON) y `ResponseParser` (parsea JSON de respuestas del LLM con tolerancia a markdown fences, texto extra y trailing commas).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `base-collector.test.ts` - un TestCollector que extiende BaseCollector, llamar `collect()` -> debe devolver array de MetricSample con timestamp y agent_id |
| RED 2 | Escribir test: `base-collector.test.ts` - collector que lanza error en `collectImpl()` -> `collect()` no crashea, devuelve array vacio y logea error |
| RED 3 | Escribir test: `collectors/index.test.ts` - registrar 3 collectors, deshabilitar uno -> `getEnabled()` devuelve solo 2 |
| RED 4 | Escribir test: `prompt-builder.test.ts` - `buildDiskPrompt()` -> devuelve string con instrucciones de formato JSON y campos requeridos (path, total_bytes, etc.) |
| RED 5 | Escribir test: `prompt-builder.test.ts` - `buildBatchPrompt(['disk', 'services', 'network'])` -> devuelve prompt unico que solicita las 3 categorias en un solo JSON |
| RED 6 | Escribir test: `prompt-builder.test.ts` - `buildCustomPrompt(config)` -> envuelve el prompt del tenant con instrucciones de formato JSON y restriccion read-only |
| RED 7 | Escribir test: `response-parser.test.ts` - parsear JSON valido directo -> retorna objeto parseado |
| RED 8 | Escribir test: `response-parser.test.ts` - parsear JSON envuelto en ` ```json ... ``` ` -> extrae y retorna objeto |
| RED 9 | Escribir test: `response-parser.test.ts` - parsear respuesta con texto introductorio + JSON -> extrae solo el JSON |
| RED 10 | Escribir test: `response-parser.test.ts` - parsear JSON invalido -> lanza error descriptivo con el input original |
| RED 11 | Escribir test: `response-parser.test.ts` - validar respuesta contra JSON Schema -> rechaza si faltan campos requeridos |
| GREEN | Implementar tipos en shared, BaseCollector, IMetricCollector, CollectorRegistry, PromptBuilder, ResponseParser |
| REFACTOR | Verificar que los tipos de shared son correctos y extensibles, eliminar duplicaciones |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "base-collector\|prompt-builder\|response-parser"` -> pasan
- `pnpm --filter @it-agents/shared typecheck` -> sin errores
- `pnpm typecheck` -> sin errores globales

#### Tests Manuales
- Verificar que `MetricSample` incluye todos los campos necesarios: name, value, unit, timestamp, agent_id, tenant_id, tags, source (native|ai|custom)
- Verificar que `PromptBuilder` genera prompts legibles y con instrucciones claras de formato
- Verificar que `ResponseParser` maneja los edge cases comunes de respuestas de LLMs

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T1-tipos-base` desde `feature/HIST-023-metricas-agent`
2. **Investigar OpenCode SDK docs** -> verificar como enviar prompts programaticamente, seleccion de modelo, configuracion de tools permitidos
3. **Usar skill `/brainstorming`** -> explorar estructura de tipos de metricas, interfaz de collectors, patrones de parseo de JSON de LLMs
4. **Entrar en plan mode** -> disenar API de MetricSample, BaseCollector, PromptBuilder y ResponseParser
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

---

### Tarea 2: Implementar collectors de nivel 1 (CPU y memoria con os module)

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-023-metricas-agent                    <- branch de la HU
 └── feature/HIST-023-T2-cpu-memory                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `CpuCollector` y `MemoryCollector` usando exclusivamente el modulo `os` de Node.js (nivel 1, sin invocacion de LLM). CPU: usage %, load average (1/5/15 min), per-core utilization via `os.cpus()` con calculo delta entre lecturas. Memoria: used/free via `os.totalmem()`/`os.freemem()`. Swap: lectura de `/proc/meminfo` en Linux (via `fs.readFile`) o `sysctl` en macOS. Estos collectors son los mas eficientes y no tienen coste de tokens.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `cpu-collector.test.ts` - `collect()` devuelve MetricSample con name `cpu.usage_percent`, value entre 0 y 100, y source `native` |
| RED 2 | Escribir test: `cpu-collector.test.ts` - `collect()` incluye `cpu.load_avg_1m`, `cpu.load_avg_5m`, `cpu.load_avg_15m` |
| RED 3 | Escribir test: `cpu-collector.test.ts` - dos llamadas consecutivas a `collect()` -> usage % refleja delta entre lecturas (no valor absoluto) |
| RED 4 | Escribir test: `memory-collector.test.ts` - `collect()` devuelve `memory.used_bytes`, `memory.free_bytes`, `memory.total_bytes` con source `native` |
| RED 5 | Escribir test: `memory-collector.test.ts` - `collect()` incluye `memory.usage_percent` calculado correctamente |
| GREEN | Implementar CpuCollector y MemoryCollector con modulo `os` |
| REFACTOR | Extraer utilidad de calculo de delta de CPU compartida, verificar precision de metricas |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "cpu-collector"` -> pasan
- `pnpm --filter @it-agents/agent test -- --grep "memory-collector"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar collector en la maquina local -> comparar valores con `top`/`htop`/Activity Monitor
- Verificar que NO se invoca OpenCode ni ningun LLM durante la recoleccion

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T2-cpu-memory` desde `feature/HIST-023-metricas-agent`
2. **Usar skill `/brainstorming`** -> explorar APIs de Node.js `os` module, formulas de calculo de CPU delta
3. **Entrar en plan mode** -> disenar calculo de delta CPU, formato de MetricSample para nivel 1
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

---

### Tarea 3: Implementar AI batch collector (nivel 2 - disco, red, procesos, servicios via prompts IA)

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-023-metricas-agent                         <- branch de la HU
 └── feature/HIST-023-T3-ai-batch-collector              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `AiBatchCollector` que usa OpenCode SDK para enviar un prompt batch estructurado y parsear la respuesta JSON. Un unico prompt solicita metricas de disco, red, procesos y servicios. El collector usa `PromptBuilder.buildBatchPrompt()` para generar el prompt y `ResponseParser` para validar la respuesta. Configurable: que subcategorias incluir en el batch, modelo a usar, timeout. Manejo de respuestas parciales (si el LLM solo devuelve disco pero no red, aceptar lo que hay).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ai-batch-collector.test.ts` - mock de OpenCode SDK que devuelve JSON valido con disco y servicios -> `collect()` devuelve MetricSamples con source `ai` para cada subcategoria |
| RED 2 | Escribir test: `ai-batch-collector.test.ts` - OpenCode responde con JSON envuelto en markdown fences -> ResponseParser extrae correctamente |
| RED 3 | Escribir test: `ai-batch-collector.test.ts` - OpenCode responde con JSON parcial (solo disco, falta red) -> `collect()` devuelve metricas de disco y logea WARN para red |
| RED 4 | Escribir test: `ai-batch-collector.test.ts` - OpenCode timeout (>30s) -> `collect()` devuelve array vacio y logea ERROR |
| RED 5 | Escribir test: `ai-batch-collector.test.ts` - OpenCode devuelve JSON invalido -> `collect()` devuelve array vacio y logea ERROR con el raw response |
| RED 6 | Escribir test: `ai-batch-collector.test.ts` - verificar que el prompt incluye instruccion read-only ("Solo ejecuta comandos de lectura") |
| RED 7 | Escribir test: `ai-batch-collector.test.ts` - configurar solo `['disk', 'services']` -> prompt batch NO incluye red ni procesos |
| GREEN | Implementar AiBatchCollector con integracion a OpenCode SDK (mockeado en tests) |
| REFACTOR | Optimizar prompt para minimo de tokens, verificar robustez del parsing |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "ai-batch-collector"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar ai-batch-collector con OpenCode corriendo localmente -> verificar que devuelve metricas reales del sistema
- Verificar en logs que se usa el modelo configurado (ej: haiku)
- Ejecutar en Linux y macOS -> verificar que OpenCode adapta los comandos al SO

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T3-ai-batch-collector` desde `feature/HIST-023-metricas-agent`
2. **Investigar OpenCode SDK** -> verificar API de envio de prompts, seleccion de modelo, timeout, configuracion de tools
3. **Usar skill `/brainstorming`** -> explorar estructura del prompt batch, manejo de respuestas parciales, robustez del parseo
4. **Entrar en plan mode** -> disenar integracion con SDK, estrategia de fallback
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

---

### Tarea 4: Implementar custom prompt collector (nivel 3), buffer local, y optimizacion de costes

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-023-metricas-agent                       <- branch de la HU
 └── feature/HIST-023-T4-custom-buffer                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar dos componentes:
1. `CustomPromptCollector`: ejecuta prompts en lenguaje natural definidos por el tenant. Usa `PromptBuilder.buildCustomPrompt()` para envolver el prompt del tenant con instrucciones de formato JSON y restriccion read-only. Parsea la respuesta con `ResponseParser`. Soporta `response_schema` opcional para validacion. Timeout configurable por collector.
2. `MetricsBuffer`: almacena metricas localmente cuando no hay conexion, con limite de tiempo (default 1h) y tamano (default 50MB). Al reconectar, flush del buffer en orden cronologico. Manejar disco lleno (log WARN, descartar metricas mas antiguas).

Incluir logica de optimizacion de costes: cache de respuestas hash-based para evitar reenviar metricas identicas, y logging de token usage estimado.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `custom-prompt-collector.test.ts` - configurar prompt "Lista servicios Docker activos" + mock de OpenCode que devuelve JSON -> `collect()` parsea correctamente y devuelve MetricSamples con source `custom` |
| RED 2 | Escribir test: `custom-prompt-collector.test.ts` - prompt del tenant que falla (OpenCode error) -> `collect()` devuelve array vacio y logea ERROR |
| RED 3 | Escribir test: `custom-prompt-collector.test.ts` - prompt con `response_schema` + respuesta que no cumple schema -> `collect()` devuelve array vacio y logea WARN con detalles de validacion |
| RED 4 | Escribir test: `custom-prompt-collector.test.ts` - prompt que tarda > timeout configurado -> kill y devolver array vacio |
| RED 5 | Escribir test: `custom-prompt-collector.test.ts` - verificar que el prompt enviado a OpenCode incluye "Solo ejecuta comandos de lectura" y el prompt original del tenant |
| RED 6 | Escribir test: `metrics-buffer.test.ts` - agregar 10 muestras, `flush()` las devuelve en orden cronologico y limpia buffer |
| RED 7 | Escribir test: `metrics-buffer.test.ts` - buffer lleno (max size) -> descarta muestras mas antiguas y logea WARN |
| RED 8 | Escribir test: `metrics-buffer.test.ts` - buffer con muestras > max_hours -> descarta expiradas en el siguiente flush |
| RED 9 | Escribir test: `metrics-buffer.test.ts` - escritura falla (disco lleno simulado) -> logea ERROR, no crashea |
| GREEN | Implementar CustomPromptCollector y MetricsBuffer |
| REFACTOR | Verificar que el buffer es persistente (sobrevive restart del agent), optimizar I/O, implementar hash cache |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "custom-prompt-collector\|metrics-buffer"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Configurar custom collector con prompt de Kubernetes -> verificar que OpenCode ejecuta kubectl y devuelve metricas
- Configurar custom collector con prompt de logs de nginx -> verificar parseo correcto
- Desconectar red -> verificar que metricas se acumulan en buffer local
- Reconectar -> verificar que buffer se flushea

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T4-custom-buffer` desde `feature/HIST-023-metricas-agent`
2. **Usar skill `/brainstorming`** -> explorar formato de custom prompts, estrategia de buffer (JSON vs SQLite), hash caching
3. **Entrar en plan mode** -> disenar API del buffer, limites, persistencia, formato de config de custom collectors
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-023-metricas-agent`

---

### Tarea 5: Implementar MetricsCollectorService (orquestador de los 3 niveles)

**Bloqueada por**: Tarea 2, Tarea 3, Tarea 4

#### Branch Strategy
```
feature/HIST-023-metricas-agent                           <- branch de la HU
 └── feature/HIST-023-T5-orchestrator                     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `MetricsCollectorService` que orquesta todo: inicializa collectors de los 3 niveles segun config, ejecuta nivel 1 al intervalo rapido (30s), nivel 2 al intervalo batch (120s), nivel 3 segun config del tenant. Agrupa metricas en batch para envio via Service Bus (usando sender de HIST-005). Redirige a buffer cuando desconectado. Escucha evento `stateChanged` de ReconnectionService para flush. Soporta habilitar/deshabilitar collectors en runtime sin restart. Desacopla nivel 1 de nivel 2: si el LLM esta lento, las metricas basicas se envian a tiempo.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `metrics-collector-service.test.ts` - inicializar con config que habilita CPU (nivel 1) y disco batch (nivel 2) -> ambos collectors se registran |
| RED 2 | Escribir test: con fake timers, avanzar 30s -> CPU collector ejecuta; avanzar 120s -> AI batch collector ejecuta |
| RED 3 | Escribir test: nivel 1 y nivel 2 ejecutan independientemente -> si AI batch tarda 10s, las metricas de CPU se envian sin esperar |
| RED 4 | Escribir test: conexion activa -> metricas enviadas via sender mock, no se guardan en buffer |
| RED 5 | Escribir test: conexion perdida -> metricas se guardan en buffer mock |
| RED 6 | Escribir test: evento `stateChanged` a `connected` -> se llama `buffer.flush()` y se envian metricas buffereadas |
| RED 7 | Escribir test: llamar `shutdown()` -> cancela todos los timers, espera prompts IA en curso (max 10s), flush buffer |
| RED 8 | Escribir test: deshabilitar collector en runtime -> deja de ejecutar en siguiente ciclo |
| RED 9 | Escribir test: custom collectors configurados -> se registran con su propio intervalo y modelo |
| GREEN | Implementar MetricsCollectorService |
| REFACTOR | Verificar que no hay memory leaks en timers, limpiar dependencias, verificar desacoplamiento nivel 1/2 |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "metrics-collector-service"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar agent completo -> verificar en logs que nivel 1 ejecuta cada 30s y nivel 2 cada 120s
- Verificar que metricas de CPU llegan al cloud aunque el prompt batch de nivel 2 este en curso
- Desconectar red -> metricas aparecen en buffer local
- Reconectar -> metricas buffereadas se envian y log confirma flush
- Configurar custom collector -> verificar que ejecuta al intervalo correcto

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-023-T5-orchestrator` desde `feature/HIST-023-metricas-agent`
2. **Usar skill `/brainstorming`** -> explorar patron de orquestacion multi-nivel, desacoplamiento, integracion con ReconnectionService
3. **Entrar en plan mode** -> disenar ciclo de vida del servicio, timers independientes por nivel, integracion con Service Bus sender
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
| Antes de Tarea 1 y 3 | Investigar OpenCode SDK docs | Verificar API de prompts, seleccion de modelo, tools config |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
