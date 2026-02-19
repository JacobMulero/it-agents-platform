# Plan de Pruebas E2E - Modulo de Metricas (07)

**Historias:** HIST-023 (Agent: recoleccion de metricas), HIST-024 (Cloud: ingesta y almacenamiento)
**Fecha:** 2026-02-19
**Version:** 1.0

---

## Indice

1. [Contexto y Arquitectura](#contexto-y-arquitectura)
2. [Precondiciones Globales](#precondiciones-globales)
3. [Datos de Referencia](#datos-de-referencia)
4. [Nivel 1 - Metricas Nativas (CpuCollector / MemoryCollector)](#nivel-1---metricas-nativas)
5. [Nivel 2 - Metricas IA Batch (AiBatchCollector)](#nivel-2---metricas-ia-batch)
6. [Nivel 3 - Metricas Custom (CustomPromptCollector)](#nivel-3---metricas-custom)
7. [Buffer de Metricas Offline](#buffer-de-metricas-offline)
8. [Ingesta en Cloud (MetricsIngestionService)](#ingesta-en-cloud)
9. [Validacion de Batches (MetricsValidator)](#validacion-de-batches)
10. [API de Consulta de Metricas](#api-de-consulta-de-metricas)
11. [Tabla Particionada y Particiones Automaticas](#tabla-particionada-y-particiones-automaticas)
12. [Job de Retencion (MetricsRetentionJob)](#job-de-retencion)
13. [Aislamiento Cross-Tenant](#aislamiento-cross-tenant)
14. [Inmutabilidad (No UPDATE)](#inmutabilidad)
15. [Ingesta Concurrente y Grandes Batches](#ingesta-concurrente-y-grandes-batches)
16. [Matriz de Cobertura](#matriz-de-cobertura)

---

## Contexto y Arquitectura

El sistema de metricas opera en tres niveles:

```
Agent
  |-- Nivel 1: CpuCollector / MemoryCollector  [os module, source="native"]
  |-- Nivel 2: AiBatchCollector                [OpenCode session API, source="ai"]
  |-- Nivel 3: CustomPromptCollector           [tenant prompt via OpenCode, source="custom"]
        |
        v
    metrics-buffer.ts  (offline buffer, JSON file, max 1h / 50MB)
        |
        v
    Service Bus topic: agent-metrics
    { agent_id, tenant_id, collected_at, samples: MetricSample[] }
        |
        v
    Cloud: MetricsIngestionService
        |-- MetricsValidator  (tamano, timestamps, source, agent existente)
        |-- bulkInsertMetrics -> agent_metrics table (PARTITIONED BY RANGE collected_at)
        |
        v
    GET /agents/:id/metrics?from=&to=&type=&limit=&offset=
```

**Tabla agent_metrics:**
- Particionada semanalmente por `collected_at`
- RLS habilitado: `SET LOCAL rls.tenant_id = '<uuid>'`
- Solo INSERT/SELECT/DELETE permitidos (no UPDATE - inmutable)
- Indices: `(tenant_id, agent_id, collected_at DESC)` y `(tenant_id, metric_name, collected_at DESC)`
- Particiones auto-creadas de -4 semanas a +4 semanas

---

## Precondiciones Globales

- PostgreSQL corriendo con migracion `agent_metrics` aplicada (tabla particionada, RLS habilitada)
- Azure Service Bus configurado con topic `agent-metrics` y subscription activa
- Cloud-API corriendo y autenticada con conexion a PostgreSQL y Service Bus
- Agent corriendo con OpenCode en modo daemon (`opencode serve`)
- Al menos dos tenants distintos creados: `TENANT_A` y `TENANT_B`
- Un agent registrado por tenant: `AGENT_A` (pertenece a `TENANT_A`), `AGENT_B` (pertenece a `TENANT_B`)
- Variables de entorno correctas en ambos packages (`cloud-api`, `agent`)

---

## Datos de Referencia

### UUIDs fijos para tests

```
TENANT_A_ID = "aaaaaaaa-0000-0000-0000-000000000001"
TENANT_B_ID = "bbbbbbbb-0000-0000-0000-000000000002"
AGENT_A_ID  = "aaaaaaaa-1111-0000-0000-000000000001"
AGENT_B_ID  = "bbbbbbbb-2222-0000-0000-000000000002"
```

### MetricSample base (native)

```json
{
  "name": "cpu.usage_percent",
  "value": 42.5,
  "unit": "percent",
  "timestamp": "2026-02-19T10:00:00.000Z",
  "agent_id": "aaaaaaaa-1111-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "source": "native",
  "tags": {},
  "anomalies": []
}
```

### MetricsBatch base

```json
{
  "agent_id": "aaaaaaaa-1111-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "collected_at": "2026-02-19T10:00:00.000Z",
  "samples": [ /* array de MetricSample */ ]
}
```

### Metricas nativas validas

| metric_name | source | unit |
|---|---|---|
| `cpu.usage_percent` | native | percent |
| `cpu.load_avg_1m` | native | load |
| `cpu.load_avg_5m` | native | load |
| `cpu.load_avg_15m` | native | load |
| `memory.used_bytes` | native | bytes |
| `memory.free_bytes` | native | bytes |
| `memory.total_bytes` | native | bytes |
| `memory.usage_percent` | native | percent |

### Metricas AI validas (source="ai")

| metric_name | unit | tags |
|---|---|---|
| `disk.total_bytes` | bytes | `{ "path": "/" }` |
| `disk.used_bytes` | bytes | `{ "path": "/" }` |
| `disk.free_bytes` | bytes | `{ "path": "/" }` |
| `disk.usage_percent` | percent | `{ "path": "/" }` |
| `disk.anomalies` | count | `{ "path": "/" }` |
| `service.running` | bool | `{ "service": "nginx", "status": "running" }` |
| `network.bytes_in` | bytes | `{ "interface": "eth0" }` |
| `network.bytes_out` | bytes | `{ "interface": "eth0" }` |

---

## Nivel 1 - Metricas Nativas

### TC-MET-001: CpuCollector emite metricas con source "native"

**Prioridad:** P0
**Precondiciones:**
- Agent inicializado con `CpuCollector` habilitado
- Contexto `{ agentId: AGENT_A_ID, tenantId: TENANT_A_ID }`

**Datos de prueba:**
```typescript
const collector = new CpuCollector({ agentId: AGENT_A_ID, tenantId: TENANT_A_ID });
```

**Pasos:**
1. Llamar `collector.collect()` una primera vez (warm-up del snapshot inicial)
2. Esperar 100ms
3. Llamar `collector.collect()` una segunda vez y capturar el resultado

**Expected Result:**
- El array de resultado contiene exactamente 4 `MetricSample`
- Los nombres presentes son: `cpu.usage_percent`, `cpu.load_avg_1m`, `cpu.load_avg_5m`, `cpu.load_avg_15m`
- Todos los samples tienen `source: "native"`
- Todos tienen `agent_id: AGENT_A_ID` y `tenant_id: TENANT_A_ID`
- `cpu.usage_percent` tiene valor entre 0 y 100
- `cpu.load_avg_1m`, `5m`, `15m` tienen valores >= 0
- `unit` es `"percent"` para `cpu.usage_percent` y `"load"` para load averages
- Ninguna llamada a OpenCode o red externa es realizada

**Cleanup:** ninguno

---

### TC-MET-002: CpuCollector calcula usage_percent como delta entre lecturas (no valor absoluto)

**Prioridad:** P0
**Precondiciones:**
- `CpuCollector` inicializado con mock de `os.cpus()` que devuelve valores controlados

**Datos de prueba:**
```typescript
// Primera lectura
mockCpus_snapshot1 = [{ times: { user: 1000, nice: 0, sys: 200, idle: 8800, irq: 0 } }]
// Segunda lectura - 100ms despues, CPU ocupada
mockCpus_snapshot2 = [{ times: { user: 1100, nice: 0, sys: 250, idle: 8850, irq: 0 } }]
// delta total = 200, delta idle = 50 -> usage = (1 - 50/200) * 100 = 75%
```

**Pasos:**
1. Mockear `os.cpus()` con `snapshot1`
2. Llamar `collect()` (inicializa prevSnapshot)
3. Mockear `os.cpus()` con `snapshot2`
4. Llamar `collect()` y verificar `cpu.usage_percent`

**Expected Result:**
- `cpu.usage_percent` = 75 (calculo delta correcto)
- La primera llamada devuelve `cpu.usage_percent = 0` (sin snapshot previo)

**Cleanup:** restaurar mock de `os.cpus()`

---

### TC-MET-003: MemoryCollector emite metricas de RAM con source "native"

**Prioridad:** P0
**Precondiciones:**
- `MemoryCollector` inicializado con contexto `AGENT_A / TENANT_A`

**Datos de prueba:**
```typescript
const collector = new MemoryCollector({ agentId: AGENT_A_ID, tenantId: TENANT_A_ID });
```

**Pasos:**
1. Llamar `collector.collect()` y capturar resultado

**Expected Result:**
- Array contiene al menos 4 samples: `memory.used_bytes`, `memory.free_bytes`, `memory.total_bytes`, `memory.usage_percent`
- Todos tienen `source: "native"`
- `memory.total_bytes` > 0
- `memory.used_bytes` + `memory.free_bytes` <= `memory.total_bytes` (tolerancia de 5%)
- `memory.usage_percent` entre 0 y 100
- `unit` es `"bytes"` para byte metrics y `"percent"` para `usage_percent`
- Ningun LLM invocado

**Cleanup:** ninguno

---

### TC-MET-004: Colectores de nivel 1 no invocan OpenCode bajo ninguna circunstancia

**Prioridad:** P0
**Precondiciones:**
- Spy o interceptor sobre cualquier llamada HTTP externa o invocacion de OpenCode SDK

**Datos de prueba:**
- `CpuCollector` y `MemoryCollector` inicializados

**Pasos:**
1. Registrar spy en llamadas HTTP externas y en el cliente de OpenCode
2. Ejecutar `CpuCollector.collect()` 10 veces consecutivas
3. Ejecutar `MemoryCollector.collect()` 10 veces consecutivas
4. Verificar el spy

**Expected Result:**
- 0 llamadas HTTP externas realizadas
- 0 llamadas al cliente de OpenCode
- Todas las metricas se obtienen exclusivamente de `os.cpus()`, `os.totalmem()`, `os.freemem()`, `os.loadavg()`

**Cleanup:** restaurar spy

---

### TC-MET-005: Nivel 1 opera cuando OpenCode esta caido

**Prioridad:** P0
**Precondiciones:**
- OpenCode server apagado o inaccesible (simular con timeout de red)

**Datos de prueba:**
- `CpuCollector` y `MemoryCollector` inicializados normalmente

**Pasos:**
1. Apagar OpenCode server
2. Llamar `CpuCollector.collect()`
3. Llamar `MemoryCollector.collect()`

**Expected Result:**
- Ambos colectores devuelven arrays de MetricSample con exito
- No se lanza ningun error ni excepcion
- Las metricas tienen valores validos (obtenidos del os module)

**Cleanup:** reiniciar OpenCode server

---

## Nivel 2 - Metricas IA Batch

### TC-MET-010: AiBatchCollector envia prompt batch a OpenCode y parsea respuesta JSON

**Prioridad:** P0
**Precondiciones:**
- `AiBatchCollector` inicializado con mock de `IAiBatchCollectorClient`
- Categorias configuradas: `["disk", "services", "network"]`

**Datos de prueba:**
```typescript
const mockResponse = {
  output: JSON.stringify({
    disk: {
      disks: [
        { path: "/", total_bytes: 107374182400, used_bytes: 53687091200,
          free_bytes: 53687091200, percent_used: 50.0, anomalies: [] }
      ]
    },
    services: {
      services: [
        { name: "nginx", status: "running", pid: 1234, anomalies: [] }
      ]
    },
    network: {
      interfaces: [
        { name: "eth0", bytes_in: 1024000, bytes_out: 512000 }
      ]
    }
  })
};
```

**Pasos:**
1. Configurar mock del cliente OpenCode para devolver `mockResponse` al recibir cualquier prompt
2. Llamar `collector.collect()`
3. Capturar el array de MetricSample resultante

**Expected Result:**
- El prompt enviado a OpenCode contiene instruccion de read-only: `"Solo ejecuta comandos de lectura"`
- El resultado contiene samples para cada categoria:
  - `disk.total_bytes`, `disk.used_bytes`, `disk.free_bytes`, `disk.usage_percent` con `tags: { "path": "/" }`
  - `service.running` con `value: 1` (nginx running) y `tags: { "service": "nginx", "status": "running" }`
  - `network.bytes_in`, `network.bytes_out` con `tags: { "interface": "eth0" }`
- Todos los samples tienen `source: "ai"`
- Todos tienen `agent_id: AGENT_A_ID` y `tenant_id: TENANT_A_ID`
- `disk.usage_percent` = 50

**Cleanup:** ninguno

---

### TC-MET-011: AiBatchCollector extrae JSON de respuesta envuelta en markdown fences

**Prioridad:** P1
**Precondiciones:**
- `AiBatchCollector` configurado con mock del cliente OpenCode

**Datos de prueba:**
```typescript
// Respuesta del LLM con markdown fences (caso comun)
const rawLlmResponse = `
Aqui estan las metricas del sistema:

\`\`\`json
{
  "disk": {
    "disks": [
      { "path": "/", "total_bytes": 200000000000, "used_bytes": 80000000000,
        "free_bytes": 120000000000, "percent_used": 40.0, "anomalies": [] }
    ]
  },
  "services": { "services": [] },
  "network": { "interfaces": [] }
}
\`\`\`

Los discos estan en buen estado.
`;
```

**Pasos:**
1. Configurar mock para devolver `rawLlmResponse`
2. Llamar `collector.collect()`

**Expected Result:**
- `ResponseParser` extrae correctamente el JSON del interior de los fences
- Se devuelven samples de disco validos: `disk.total_bytes = 200000000000`, `disk.usage_percent = 40`
- No se lanza ningun error de parseo

**Cleanup:** ninguno

---

### TC-MET-012: AiBatchCollector maneja respuesta JSON parcial (categoria faltante)

**Prioridad:** P1
**Precondiciones:**
- `AiBatchCollector` configurado con categorias `["disk", "services", "network"]`

**Datos de prueba:**
```typescript
// OpenCode devuelve solo disco, omite services y network
const partialResponse = {
  output: JSON.stringify({
    disk: {
      disks: [{ path: "/", total_bytes: 100, used_bytes: 50, free_bytes: 50, percent_used: 50, anomalies: [] }]
    }
    // "services" y "network" ausentes del JSON
  })
};
```

**Pasos:**
1. Configurar mock para devolver `partialResponse`
2. Capturar logs de WARN emitidos
3. Llamar `collector.collect()`

**Expected Result:**
- `collect()` NO lanza excepcion
- Se devuelven samples validos de disco
- Log WARN emitido para las categorias faltantes: `"missing category in response: services"` y `"missing category in response: network"`
- El array devuelto no esta vacio (tiene los samples de disco)

**Cleanup:** ninguno

---

### TC-MET-013: AiBatchCollector respeta timeout de OpenCode

**Prioridad:** P0
**Precondiciones:**
- `AiBatchCollector` configurado con `timeout_ms: 500`

**Datos de prueba:**
```typescript
// Mock que tarda 2000ms en responder (simula LLM lento)
const slowClient = {
  session: {
    create: async () => ({ id: "sess-001" }),
    prompt: async () => {
      await new Promise(resolve => setTimeout(resolve, 2000));
      return { output: "{}" };
    }
  }
};
```

**Pasos:**
1. Inicializar `AiBatchCollector` con `slowClient` y `timeout_ms: 500`
2. Registrar tiempo de inicio
3. Llamar `collector.collect()`
4. Registrar tiempo de fin

**Expected Result:**
- `collect()` devuelve array vacio `[]`
- La llamada completa en menos de 600ms (no espera los 2000ms del LLM)
- Log ERROR emitido con mensaje de timeout: `"timeout after 500ms"`
- No se lanza excepcion

**Cleanup:** ninguno

---

### TC-MET-014: AiBatchCollector devuelve array vacio si OpenCode retorna JSON invalido

**Prioridad:** P1
**Precondiciones:**
- `AiBatchCollector` con mock del cliente OpenCode

**Datos de prueba:**
```typescript
const invalidResponses = [
  { output: "No puedo completar esta solicitud." },            // sin JSON
  { output: "{ disk: { disks: invalid } }" },                  // JSON malformado
  { output: "" },                                              // respuesta vacia
  { output: "null" },                                          // null
];
```

**Pasos:**
1. Para cada `invalidResponse`:
   a. Configurar mock para devolver esa respuesta
   b. Llamar `collector.collect()`
   c. Verificar resultado

**Expected Result (por cada caso):**
- `collect()` devuelve `[]` sin lanzar excepcion
- Log ERROR emitido con el raw response incluido para diagnose
- El sistema no crashea

**Cleanup:** ninguno

---

### TC-MET-015: AiBatchCollector incluye instruccion read-only en el prompt

**Prioridad:** P0
**Precondiciones:**
- `AiBatchCollector` con spy en `client.session.prompt`

**Datos de prueba:**
- Cualquier configuracion valida de categorias

**Pasos:**
1. Registrar spy en `client.session.prompt` para capturar el cuerpo del prompt
2. Llamar `collector.collect()`
3. Inspeccionar el prompt enviado

**Expected Result:**
- El texto del prompt contiene explicitamente: `"Solo ejecuta comandos de lectura"`
- El prompt NO contiene instrucciones de escritura, modificacion o borrado
- El prompt solicita respuesta en formato JSON estructurado con schema definido

**Cleanup:** ninguno

---

### TC-MET-016: AiBatchCollector con disk+services detecta anomalias en disco

**Prioridad:** P1
**Precondiciones:**
- `AiBatchCollector` con categorias `["disk"]`

**Datos de prueba:**
```typescript
const responseWithAnomalies = {
  output: JSON.stringify({
    disk: {
      disks: [
        {
          path: "/var",
          total_bytes: 50000000000,
          used_bytes: 48000000000,
          free_bytes: 2000000000,
          percent_used: 96.0,
          anomalies: ["disk usage above 95%", "inode usage above 90%"]
        }
      ]
    }
  })
};
```

**Pasos:**
1. Configurar mock con `responseWithAnomalies`
2. Llamar `collector.collect()`

**Expected Result:**
- Se emite sample `disk.anomalies` con `value: 2` (count de anomalias) y `tags: { "path": "/var" }`
- El campo `anomalies` del sample contiene `["disk usage above 95%", "inode usage above 90%"]`
- `disk.usage_percent` = 96 para `/var`
- Los otros samples de disco se generan normalmente

**Cleanup:** ninguno

---

## Nivel 3 - Metricas Custom

### TC-MET-020: CustomPromptCollector ejecuta prompt del tenant y devuelve MetricSample con source "custom"

**Prioridad:** P0
**Precondiciones:**
- `CustomPromptCollector` inicializado con config de tenant
- Mock del cliente OpenCode

**Datos de prueba:**
```typescript
const customConfig = {
  name: "kubernetes_health",
  prompt: "Verifica el estado del cluster Kubernetes. Reporta pods en CrashLoopBackOff.",
  response_schema: {
    crashloop_pods: [{ name: "string", namespace: "string", restarts: "number" }]
  },
  interval_seconds: 300,
  timeout_seconds: 60,
  model: "default",
  enabled: true
};

const mockResponse = {
  output: JSON.stringify({
    crashloop_pods: [
      { name: "payment-worker-7d9f", namespace: "production", restarts: 42 }
    ]
  })
};
```

**Pasos:**
1. Inicializar `CustomPromptCollector` con `customConfig`
2. Configurar mock para devolver `mockResponse`
3. Llamar `collector.collect()`

**Expected Result:**
- El resultado contiene 1 `MetricSample`
- `name: "custom.kubernetes_health"`
- `source: "custom"`
- `value: 1`
- `unit: "json"`
- `tags.raw` contiene un fragmento del JSON parseado (primeros 256 caracteres)
- `agent_id: AGENT_A_ID`, `tenant_id: TENANT_A_ID`
- El prompt enviado a OpenCode incluye el prompt original del tenant mas la instruccion read-only

**Cleanup:** ninguno

---

### TC-MET-021: CustomPromptCollector envuelve el prompt del tenant con instruccion read-only

**Prioridad:** P0
**Precondiciones:**
- `CustomPromptCollector` con spy en `client.session.prompt`

**Datos de prueba:**
```typescript
const tenantPrompt = "Analiza los logs de nginx de las ultimas 2 horas y reporta codigos 5xx por endpoint";
```

**Pasos:**
1. Crear `CustomPromptCollector` con el `tenantPrompt` arriba
2. Registrar spy en `client.session.prompt`
3. Llamar `collector.collect()`
4. Capturar el prompt real enviado a OpenCode

**Expected Result:**
- El prompt enviado contiene el texto original del tenant: `"Analiza los logs de nginx"`
- El prompt incluye explicitamente: `"Solo ejecuta comandos de lectura"`
- El prompt incluye instrucciones de formato JSON para la respuesta

**Cleanup:** ninguno

---

### TC-MET-022: CustomPromptCollector valida respuesta contra response_schema

**Prioridad:** P1
**Precondiciones:**
- `CustomPromptCollector` con `response_schema` definido

**Datos de prueba:**
```typescript
const schema = {
  pods: [{ name: "string", restarts: "number" }]
};

// Respuesta que no cumple el schema (campo "name" ausente)
const invalidResponse = {
  output: JSON.stringify({ pods: [{ restarts: 5 }] }) // falta "name"
};
```

**Pasos:**
1. Configurar `response_schema` y mock con `invalidResponse`
2. Registrar logs de WARN
3. Llamar `collector.collect()`

**Expected Result:**
- `collect()` devuelve `[]`
- Log WARN emitido con detalles de la violacion del schema
- No se lanza excepcion

**Cleanup:** ninguno

---

### TC-MET-023: CustomPromptCollector respeta timeout configurado por el tenant

**Prioridad:** P1
**Precondiciones:**
- `CustomPromptCollector` con `timeout_seconds: 1` (1 segundo)
- Mock del cliente que tarda 5 segundos en responder

**Datos de prueba:**
```typescript
const slowClient = {
  session: {
    create: async () => ({ id: "sess-cust-001" }),
    prompt: async () => {
      await new Promise(resolve => setTimeout(resolve, 5000));
      return { output: "{}" };
    }
  }
};
```

**Pasos:**
1. Inicializar `CustomPromptCollector` con `timeout_seconds: 1` y `slowClient`
2. Registrar tiempo de inicio
3. Llamar `collector.collect()`
4. Registrar tiempo de fin

**Expected Result:**
- `collect()` devuelve `[]`
- Tiempo total de ejecucion < 1200ms
- Log ERROR emitido con mensaje de timeout
- No se lanza excepcion

**Cleanup:** ninguno

---

### TC-MET-024: CustomPromptCollector sin response_schema acepta cualquier JSON valido

**Prioridad:** P2
**Precondiciones:**
- `CustomPromptCollector` configurado SIN `response_schema`

**Datos de prueba:**
```typescript
const arbitraryResponse = {
  output: JSON.stringify({
    anything: "goes here",
    nested: { value: 42, list: [1, 2, 3] }
  })
};
```

**Pasos:**
1. Inicializar `CustomPromptCollector` sin `response_schema`
2. Configurar mock con `arbitraryResponse`
3. Llamar `collector.collect()`

**Expected Result:**
- `collect()` devuelve 1 sample sin error
- `value: 1`, `unit: "json"`, `source: "custom"`
- `tags.raw` contiene los primeros 256 caracteres del JSON serializado

**Cleanup:** ninguno

---

## Buffer de Metricas Offline

### TC-MET-030: MetricsBuffer almacena y recupera muestras en orden cronologico

**Prioridad:** P0
**Precondiciones:**
- `MetricsBuffer` inicializado con directorio temporal y config `{ max_hours: 1, max_size_mb: 10 }`

**Datos de prueba:**
```typescript
const samples: MetricSample[] = [
  { name: "cpu.usage_percent", value: 50, unit: "percent",
    timestamp: "2026-02-19T10:00:00Z", agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID,
    source: "native" },
  { name: "cpu.usage_percent", value: 60, unit: "percent",
    timestamp: "2026-02-19T09:00:00Z", agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID,
    source: "native" },
  { name: "memory.usage_percent", value: 75, unit: "percent",
    timestamp: "2026-02-19T09:30:00Z", agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID,
    source: "native" }
];
```

**Pasos:**
1. Llamar `buffer.add(samples)`
2. Llamar `buffer.flush()`
3. Verificar el resultado

**Expected Result:**
- `flush()` devuelve los 3 samples
- El orden es cronologico ascendente: `09:00`, `09:30`, `10:00`
- Tras `flush()`, el buffer queda vacio (segunda llamada a `flush()` devuelve `[]`)

**Cleanup:** eliminar directorio temporal

---

### TC-MET-031: MetricsBuffer descarta muestras mas antiguas al superar max_size_mb

**Prioridad:** P1
**Precondiciones:**
- `MetricsBuffer` con `max_size_mb: 0.001` (1KB para forzar el limite)

**Datos de prueba:**
```typescript
// Generar 200 samples grandes para superar 1KB
const largeSamples = Array.from({ length: 200 }, (_, i) => ({
  name: "cpu.usage_percent",
  value: i,
  unit: "percent",
  timestamp: new Date(Date.now() - (200 - i) * 1000).toISOString(),
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  source: "native" as const
}));
```

**Pasos:**
1. Llamar `buffer.add(largeSamples)`
2. Registrar logs de WARN emitidos
3. Llamar `buffer.flush()` y contar muestras

**Expected Result:**
- Log WARN emitido conteniendo: `"size limit exceeded"` y el limite configurado (`"1MB"` o equivalente)
- `flush()` devuelve menos muestras que las 200 originales
- Las muestras DEVUELTAS son las mas recientes (las antiguas fueron descartadas primero)
- No se lanza excepcion

**Cleanup:** eliminar directorio temporal

---

### TC-MET-032: MetricsBuffer descarta muestras expiradas segun max_hours al hacer flush

**Prioridad:** P1
**Precondiciones:**
- `MetricsBuffer` con `max_hours: 1`

**Datos de prueba:**
```typescript
const now = new Date();
const recentSample = {
  name: "cpu.usage_percent", value: 40, unit: "percent",
  timestamp: new Date(now.getTime() - 30 * 60 * 1000).toISOString(), // hace 30 min
  agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, source: "native" as const
};
const expiredSample = {
  name: "cpu.usage_percent", value: 80, unit: "percent",
  timestamp: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(), // hace 2 horas
  agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, source: "native" as const
};
```

**Pasos:**
1. Llamar `buffer.add([recentSample, expiredSample])`
2. Llamar `buffer.flush()`

**Expected Result:**
- `flush()` devuelve exactamente 1 sample (solo el reciente)
- El sample expirado (hace 2 horas, fuera del rango de 1 hora) NO es devuelto
- No se lanza excepcion

**Cleanup:** eliminar directorio temporal

---

### TC-MET-033: MetricsBuffer persiste entre reinicios (sobrevive restart del proceso)

**Prioridad:** P0
**Precondiciones:**
- `MetricsBuffer` con directorio real en disco (no en memoria)

**Datos de prueba:**
```typescript
const persistentSample = {
  name: "cpu.usage_percent", value: 55, unit: "percent",
  timestamp: new Date().toISOString(),
  agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, source: "native" as const
};
```

**Pasos:**
1. Crear `buffer1 = new MetricsBuffer(config)` con directorio persistente
2. Llamar `buffer1.add([persistentSample])`
3. Crear `buffer2 = new MetricsBuffer(config)` apuntando al MISMO directorio (simula restart)
4. Llamar `buffer2.flush()`

**Expected Result:**
- `buffer2.flush()` devuelve el sample guardado por `buffer1`
- El archivo `metrics-buffer.json` persiste en disco entre instancias
- Los datos no se pierden al reiniciar el proceso

**Cleanup:** eliminar directorio del buffer

---

### TC-MET-034: MetricsBuffer no falla si el directorio no existe (lo crea)

**Prioridad:** P1
**Precondiciones:**
- Ruta de directorio inexistente

**Datos de prueba:**
```typescript
const nonExistentDir = "/tmp/metrics-test-" + Date.now() + "/subdir/nested";
```

**Pasos:**
1. Inicializar `MetricsBuffer` con `nonExistentDir`
2. Llamar `buffer.add([sampleValido])`
3. Llamar `buffer.flush()`

**Expected Result:**
- El directorio se crea automaticamente (incluidos subdirectorios)
- `add()` y `flush()` completan sin error
- `flush()` devuelve el sample guardado

**Cleanup:** eliminar directorio creado

---

## Ingesta en Cloud

### TC-MET-040: MetricsIngestionService almacena batch valido en PostgreSQL via bulk INSERT

**Prioridad:** P0
**Precondiciones:**
- `MetricsIngestionService` con `MetricsValidator` real y `MetricsRepository` conectado a BD de test
- Agent `AGENT_A_ID` existe en `TENANT_A`
- Tabla `agent_metrics` limpia

**Datos de prueba:**
```json
{
  "agent_id": "aaaaaaaa-1111-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "collected_at": "2026-02-19T10:00:00.000Z",
  "samples": [
    {
      "name": "cpu.usage_percent",
      "value": 42.5,
      "unit": "percent",
      "timestamp": "2026-02-19T10:00:00.000Z",
      "agent_id": "aaaaaaaa-1111-0000-0000-000000000001",
      "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
      "source": "native",
      "tags": {},
      "anomalies": []
    },
    {
      "name": "memory.usage_percent",
      "value": 68.2,
      "unit": "percent",
      "timestamp": "2026-02-19T10:00:00.000Z",
      "agent_id": "aaaaaaaa-1111-0000-0000-000000000001",
      "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
      "source": "native",
      "tags": {},
      "anomalies": []
    }
  ]
}
```

**Pasos:**
1. Llamar `service.ingest(batch)` con el payload anterior
2. Consultar directamente en PostgreSQL:
   ```sql
   SELECT * FROM agent_metrics
   WHERE agent_id = 'aaaaaaaa-1111-0000-0000-000000000001'
   AND collected_at = '2026-02-19T10:00:00.000Z';
   ```

**Expected Result:**
- 2 filas insertadas en `agent_metrics`
- Fila 1: `metric_name="cpu.usage_percent"`, `metric_value=42.5`, `source="native"`, `metric_unit="percent"`
- Fila 2: `metric_name="memory.usage_percent"`, `metric_value=68.2`, `source="native"`
- Ambas filas tienen `tenant_id=TENANT_A_ID` y `agent_id=AGENT_A_ID`
- `received_at` tiene valor (timestamp de recepcion en cloud, no del agent)
- `collected_at` coincide con el timestamp del agent

**Cleanup:** `DELETE FROM agent_metrics WHERE agent_id = 'aaaaaaaa-1111-0000-0000-000000000001'`

---

### TC-MET-041: Flujo E2E completo: Agent -> Service Bus -> Cloud -> PostgreSQL

**Prioridad:** P0
**Precondiciones:**
- Agent corriendo con `CpuCollector` y `MemoryCollector` habilitados
- Cloud-API corriendo y escuchando `agent-metrics` Service Bus topic
- PostgreSQL disponible

**Datos de prueba:**
- Configuracion real del agent con intervalo de envio corto (5 segundos para el test)

**Pasos:**
1. Iniciar el agent con configuracion de test (intervalo: 5s)
2. Esperar 10 segundos para que el agent complete al menos un ciclo de recoleccion y envio
3. Verificar en Service Bus que se recibio al menos un mensaje en el topic `agent-metrics`
4. Esperar confirmacion de procesamiento en cloud (log o polling)
5. Consultar PostgreSQL:
   ```sql
   SELECT metric_name, metric_value, source, collected_at
   FROM agent_metrics
   WHERE agent_id = 'aaaaaaaa-1111-0000-0000-000000000001'
   ORDER BY collected_at DESC
   LIMIT 20;
   ```

**Expected Result:**
- Al menos 4 filas en la BD (cpu.usage_percent, cpu.load_avg_1m/5m/15m)
- `source = "native"` para todas las metricas de nivel 1
- `collected_at` es reciente (< 15 segundos respecto al momento de verificacion)
- `received_at` >= `collected_at` (la cloud recibio despues de que el agent colecto)
- No hay filas con `metric_value = NaN` o `Infinity`

**Cleanup:** eliminar filas del agent de test de `agent_metrics`

---

### TC-MET-042: MetricsIngestionService aplica rate limit por agent_id en thundering herd

**Prioridad:** P1
**Precondiciones:**
- `MetricsIngestionService` configurado con `rateLimitPerAgent: 5, rateLimitWindowMs: 60000`
- Mock de `IMetricsRepository.bulkInsert` con spy para contar llamadas

**Datos de prueba:**
```typescript
// 10 batches del mismo agent en rapida sucesion
const batches = Array.from({ length: 10 }, (_, i) => ({
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: new Date().toISOString(),
  samples: [{ name: "cpu.usage_percent", value: i * 10, unit: "percent",
    timestamp: new Date().toISOString(), agent_id: AGENT_A_ID,
    tenant_id: TENANT_A_ID, source: "native" as const }]
}));
```

**Pasos:**
1. Enviar los 10 batches en rapida sucesion via `service.ingest(batch)`
2. Verificar el spy de `bulkInsert`
3. Verificar los logs de WARN emitidos

**Expected Result:**
- Solo 5 batches procesados (los primeros 5 en el window)
- `bulkInsert` llamado exactamente 5 veces
- Los 5 batches restantes generan log WARN: `"Rate limit exceeded for agent, dropping batch"`
- El servicio no crashea

**Cleanup:** ninguno

---

### TC-MET-043: MetricsIngestionService no crashea con batches invalidos continuos

**Prioridad:** P1
**Precondiciones:**
- `MetricsIngestionService` real con mock del repositorio

**Datos de prueba:**
```json
{
  "agent_id": "agente-inexistente",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "collected_at": "2026-02-19T10:00:00.000Z",
  "samples": [{ "name": "cpu.usage_percent", "value": 50, "unit": "percent",
    "timestamp": "2026-02-19T10:00:00.000Z", "agent_id": "agente-inexistente",
    "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001", "source": "native" }]
}
```

**Pasos:**
1. Enviar 100 batches invalidos consecutivamente via `service.ingest()`
2. Verificar que el servicio sigue funcionando
3. Enviar un batch valido
4. Verificar que el batch valido se procesa correctamente

**Expected Result:**
- Los 100 batches invalidos se rechazan con log ERROR
- El repositorio `bulkInsert` NO es llamado para los batches invalidos
- El servicio procesa correctamente el batch valido final
- No hay memory leaks ni crasheos

**Cleanup:** ninguno

---

## Validacion de Batches

### TC-MET-050: MetricsValidator rechaza batch con timestamp demasiado en el futuro

**Prioridad:** P0
**Precondiciones:**
- `MetricsValidator` con mock `agentExists` que devuelve `true`

**Datos de prueba:**
```typescript
// Timestamp 2 minutos en el futuro (supera tolerancia de 60s)
const futureTimestamp = new Date(Date.now() + 2 * 60 * 1000).toISOString();
const batch = {
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: new Date().toISOString(),
  samples: [{
    name: "cpu.usage_percent", value: 50, unit: "percent",
    timestamp: futureTimestamp,
    agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, source: "native" as const
  }]
};
```

**Pasos:**
1. Llamar `validateMetricsBatch(batch, deps)`

**Expected Result:**
- `result.valid = false`
- `result.reason` contiene `"too far in the future"` y el timestamp infractor
- La tolerancia de 60 segundos se respeta: timestamp a +55s pasa validacion

**Cleanup:** ninguno

---

### TC-MET-051: MetricsValidator rechaza batch que supera MAX_BATCH_SIZE (1000 samples)

**Prioridad:** P0
**Precondiciones:**
- `MetricsValidator` con mock `agentExists: true`

**Datos de prueba:**
```typescript
// 1001 samples (uno mas que el limite)
const oversizedBatch = {
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: new Date().toISOString(),
  samples: Array.from({ length: 1001 }, (_, i) => ({
    name: "cpu.usage_percent", value: i % 100, unit: "percent",
    timestamp: new Date().toISOString(),
    agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, source: "native" as const
  }))
};
```

**Pasos:**
1. Llamar `validateMetricsBatch(oversizedBatch, deps)`

**Expected Result:**
- `result.valid = false`
- `result.reason` contiene `"exceeds max 1000"`
- Un batch de exactamente 1000 samples pasa la validacion

**Cleanup:** ninguno

---

### TC-MET-052: MetricsValidator rechaza batch de agent_id inexistente en el tenant

**Prioridad:** P0
**Precondiciones:**
- `MetricsValidator` con mock `agentExists` que devuelve `false` para el agent dado

**Datos de prueba:**
```json
{
  "agent_id": "00000000-dead-beef-0000-000000000000",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "collected_at": "2026-02-19T10:00:00.000Z",
  "samples": [{
    "name": "cpu.usage_percent", "value": 50, "unit": "percent",
    "timestamp": "2026-02-19T10:00:00.000Z",
    "agent_id": "00000000-dead-beef-0000-000000000000",
    "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
    "source": "native"
  }]
}
```

**Pasos:**
1. Configurar mock `agentExists` para retornar `false` cuando `agentId = "00000000-dead-beef-0000-000000000000"`
2. Llamar `validateMetricsBatch(batch, deps)`

**Expected Result:**
- `result.valid = false`
- `result.reason` contiene el `agent_id` y la referencia al tenant
- Un agent valido del mismo tenant pasa la validacion

**Cleanup:** ninguno

---

### TC-MET-053: MetricsValidator rechaza batch vacio

**Prioridad:** P1
**Precondiciones:** ninguna especial

**Datos de prueba:**
```json
{
  "agent_id": "aaaaaaaa-1111-0000-0000-000000000001",
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "collected_at": "2026-02-19T10:00:00.000Z",
  "samples": []
}
```

**Pasos:**
1. Llamar `validateMetricsBatch(emptyBatch, deps)`

**Expected Result:**
- `result.valid = false`
- `result.reason` contiene `"Empty batch"` o `"no samples"`

**Cleanup:** ninguno

---

### TC-MET-054: MetricsValidator acepta batch con clock skew de hasta 60 segundos

**Prioridad:** P1
**Precondiciones:**
- `agentExists` mock devuelve `true`

**Datos de prueba:**
```typescript
// Timestamp exactamente a 59 segundos en el futuro (dentro del limite)
const borderlineTimestamp = new Date(Date.now() + 59 * 1000).toISOString();
```

**Pasos:**
1. Crear batch con `borderlineTimestamp`
2. Llamar `validateMetricsBatch(batch, deps, new Date())`

**Expected Result:**
- `result.valid = true`
- El batch pasa validacion con 59 segundos de skew
- Con 61 segundos de skew el batch falla

**Cleanup:** ninguno

---

### TC-MET-055: MetricsValidator rechaza batch con valores NaN, Infinity o -Infinity

**Prioridad:** P1
**Precondiciones:**
- `MetricsValidator` con mock `agentExists` que devuelve `true`

**Datos de prueba:**
```typescript
const nanBatch = {
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: new Date().toISOString(),
  samples: [{
    name: "cpu.usage_percent", value: NaN, unit: "percent",
    timestamp: new Date().toISOString(),
    agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, source: "native" as const
  }]
};

const infinityBatch = {
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: new Date().toISOString(),
  samples: [{
    name: "memory.usage_percent", value: Infinity, unit: "percent",
    timestamp: new Date().toISOString(),
    agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, source: "native" as const
  }]
};

const negInfinityBatch = {
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: new Date().toISOString(),
  samples: [{
    name: "cpu.load_avg_1m", value: -Infinity, unit: "load",
    timestamp: new Date().toISOString(),
    agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, source: "native" as const
  }]
};
```

**Pasos:**
1. Llamar `validateMetricsBatch(nanBatch, deps)` y capturar resultado.
2. Llamar `validateMetricsBatch(infinityBatch, deps)` y capturar resultado.
3. Llamar `validateMetricsBatch(negInfinityBatch, deps)` y capturar resultado.
4. Crear un batch con un mix de samples validos y un sample con NaN, verificar que el batch completo es rechazado.

**Expected Result:**
- Caso NaN: `result.valid = false`, `result.reason` contiene `"metric_value must be a finite number"` y referencia el sample con `name: "cpu.usage_percent"`.
- Caso Infinity: `result.valid = false`, `result.reason` contiene `"metric_value must be a finite number"`.
- Caso -Infinity: `result.valid = false`, `result.reason` contiene `"metric_value must be a finite number"`.
- Caso mix: el batch completo es rechazado aunque solo un sample sea invalido (fail-fast).
- Ningun sample con NaN/Infinity llega a la BD (el validador previene el INSERT).
- Un batch con `value: 0`, `value: -1` o `value: 99999.99` pasa la validacion (valores finitos validos).

**Cleanup:** ninguno

---

## API de Consulta de Metricas

### TC-MET-060: GET /agents/:id/metrics con rango temporal devuelve datos correctos

**Prioridad:** P0
**Precondiciones:**
- 10 filas en `agent_metrics` para `AGENT_A_ID / TENANT_A_ID` entre `2026-02-19T09:00:00Z` y `2026-02-19T11:00:00Z`
- API autenticada con token de `TENANT_A`

**Datos de prueba:**
```sql
INSERT INTO agent_metrics (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001',
   'cpu.usage_percent', 42.5, 'percent', 'native', '{}', '{}', '2026-02-19T10:00:00Z'),
  -- ... 9 filas mas con diferentes timestamps entre 09:00 y 11:00
```

**Pasos:**
1. Enviar request:
   ```
   GET /agents/aaaaaaaa-1111-0000-0000-000000000001/metrics
     ?from=2026-02-19T09:00:00Z
     &to=2026-02-19T11:00:00Z
   Authorization: Bearer <TENANT_A_TOKEN>
   ```
2. Inspeccionar respuesta

**Expected Result:**
- HTTP 200
- Body:
  ```json
  {
    "data": [ /* array de MetricQueryResult */ ],
    "meta": { "limit": 1000, "offset": 0, "count": 10 }
  }
  ```
- `data` contiene exactamente 10 elementos
- Todos los elementos tienen `tenant_id = TENANT_A_ID` y `agent_id = AGENT_A_ID`
- Cada elemento tiene campos: `id`, `metric_name`, `metric_value`, `metric_unit`, `source`, `tags`, `anomalies`, `collected_at`, `received_at`
- Los resultados estan ordenados por `collected_at ASC`

**Cleanup:** eliminar filas insertadas de test

---

### TC-MET-061: GET /agents/:id/metrics requiere parametro "from" obligatorio

**Prioridad:** P0
**Precondiciones:**
- API corriendo con autenticacion valida

**Datos de prueba:**
- Request sin parametro `from`

**Pasos:**
1. Enviar request:
   ```
   GET /agents/aaaaaaaa-1111-0000-0000-000000000001/metrics
   Authorization: Bearer <TENANT_A_TOKEN>
   ```

**Expected Result:**
- HTTP 400 Bad Request
- Body:
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "Query parameter \"from\" is required" } }
  ```

**Cleanup:** ninguno

---

### TC-MET-062: GET /agents/:id/metrics filtra por tipo de metrica (?type=)

**Prioridad:** P0
**Precondiciones:**
- `agent_metrics` contiene metricas de CPU y memoria para `AGENT_A_ID`

**Datos de prueba:**
```sql
-- Insertar mix de cpu y memory
INSERT INTO agent_metrics (..., metric_name, ...) VALUES
  (..., 'cpu.usage_percent', ...),
  (..., 'cpu.load_avg_1m', ...),
  (..., 'memory.usage_percent', ...),
  (..., 'memory.used_bytes', ...);
```

**Pasos:**
1. Enviar request:
   ```
   GET /agents/aaaaaaaa-1111-0000-0000-000000000001/metrics
     ?from=2026-02-19T00:00:00Z
     &type=cpu.usage_percent
   Authorization: Bearer <TENANT_A_TOKEN>
   ```

**Expected Result:**
- HTTP 200
- `data` contiene SOLO filas con `metric_name = "cpu.usage_percent"`
- Ningun elemento tiene `metric_name = "memory.usage_percent"` u otros

**Cleanup:** eliminar filas de test

---

### TC-MET-063: GET /agents/:id/metrics pagina correctamente con limit y offset

**Prioridad:** P1
**Precondiciones:**
- 50 filas en `agent_metrics` para `AGENT_A_ID`

**Datos de prueba:**
- 50 filas con timestamps distribuidos en el rango

**Pasos:**
1. Enviar request pagina 1:
   ```
   GET /agents/aaaaaaaa-1111-0000-0000-000000000001/metrics
     ?from=2026-02-19T00:00:00Z
     &limit=10&offset=0
   ```
2. Enviar request pagina 2:
   ```
   GET /agents/aaaaaaaa-1111-0000-0000-000000000001/metrics
     ?from=2026-02-19T00:00:00Z
     &limit=10&offset=10
   ```
3. Verificar que no hay solapamiento entre paginas

**Expected Result:**
- Pagina 1: `meta.count = 10`, `meta.offset = 0`, `meta.limit = 10`
- Pagina 2: `meta.count = 10`, `meta.offset = 10`
- Los 10 items de pagina 2 son distintos a los 10 de pagina 1
- Los timestamps de pagina 1 son todos anteriores a los de pagina 2 (orden ASC)

**Cleanup:** eliminar filas de test

---

### TC-MET-064: GET /agents/:id/metrics limita a MAX_LIMIT = 10000 aunque se pida mas

**Prioridad:** P1
**Precondiciones:**
- API corriendo

**Datos de prueba:**
- Request con `limit=999999`

**Pasos:**
1. Enviar request:
   ```
   GET /agents/aaaaaaaa-1111-0000-0000-000000000001/metrics
     ?from=2026-02-19T00:00:00Z
     &limit=999999
   ```

**Expected Result:**
- HTTP 200
- `meta.limit = 10000` (capeado al maximo, no el valor solicitado)
- La query a PostgreSQL usa `LIMIT 10000`

**Cleanup:** ninguno

---

### TC-MET-065: GET /agents/:id/metrics devuelve 404 si el agent no existe en el tenant

**Prioridad:** P0
**Precondiciones:**
- Agent `AGENT_B_ID` pertenece a `TENANT_B`, no a `TENANT_A`

**Datos de prueba:**
- Token de autenticacion de `TENANT_A`
- Agent ID de `TENANT_B`

**Pasos:**
1. Enviar request con token de `TENANT_A` pero agent de `TENANT_B`:
   ```
   GET /agents/bbbbbbbb-2222-0000-0000-000000000002/metrics
     ?from=2026-02-19T00:00:00Z
   Authorization: Bearer <TENANT_A_TOKEN>
   ```

**Expected Result:**
- HTTP 404 Not Found
- Body:
  ```json
  { "error": { "code": "NOT_FOUND", "message": "Agent not found" } }
  ```
- No se filtran ni exponen metricas de `TENANT_B`

**Cleanup:** ninguno

---

### TC-MET-066: GET /agents/:id/metrics valida formato ISO 8601 de "from" y "to"

**Prioridad:** P1
**Precondiciones:** API corriendo

**Datos de prueba:**
```
from=not-a-date        -> 400
from=2026-13-99        -> 400 (fecha invalida)
from=2026-02-19        -> 200 (fecha sin hora valida)
to=invalid             -> 400
to=2026-02-20          -> 200 (fecha sin hora valida)
```

**Pasos:**
1. Para cada valor invalido de `from` o `to` enviar el request correspondiente
2. Verificar el codigo HTTP y el mensaje de error

**Expected Result:**
- Valores invalidos: HTTP 400 con `"code": "VALIDATION_ERROR"` y mensaje descriptivo
- Valores validos: HTTP 200

**Cleanup:** ninguno

---

## Tabla Particionada y Particiones Automaticas

### TC-MET-070: INSERT en particion correcta segun collected_at

**Prioridad:** P0
**Precondiciones:**
- Tabla `agent_metrics` creada con particionado semanal
- Particion para la semana de `2026-02-16` existe

**Datos de prueba:**
```sql
-- Metrica de hace 10 dias (semana anterior)
INSERT INTO agent_metrics (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
VALUES (
  'aaaaaaaa-0000-0000-0000-000000000001',
  'aaaaaaaa-1111-0000-0000-000000000001',
  'cpu.usage_percent', 50.0, 'percent', 'native', '{}', '{}',
  '2026-02-09T10:00:00Z'  -- semana 2026-02-09
);
```

**Pasos:**
1. Ejecutar el INSERT
2. Verificar en que particion se almaceno:
   ```sql
   SELECT tableoid::regclass, * FROM agent_metrics
   WHERE collected_at = '2026-02-09T10:00:00Z';
   ```

**Expected Result:**
- El INSERT tiene exito
- La fila se almacena en la particion correspondiente a la semana de `2026-02-09`
- `tableoid::regclass` muestra el nombre de la particion correcta (ej: `agent_metrics_2026_w06`)
- `EXPLAIN` muestra partition pruning: solo se accede a la particion relevante en queries por rango

**Cleanup:** eliminar la fila insertada

---

### TC-MET-071: Job de retencion crea particiones futuras automaticamente

**Prioridad:** P0
**Precondiciones:**
- `MetricsRetentionJob` instanciado con mocks de `dropOldPartitions` y `createFuturePartitions`

**Datos de prueba:**
```typescript
let createdPartitions: string[] = [];
const deps = {
  dropOldPartitions: async () => [],
  createFuturePartitions: async () => {
    createdPartitions = [
      "agent_metrics_2026_w09",
      "agent_metrics_2026_w10",
      "agent_metrics_2026_w11",
      "agent_metrics_2026_w12"
    ];
    return createdPartitions;
  },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
};
```

**Pasos:**
1. Llamar `job.run()`
2. Verificar la lista de particiones creadas y el log

**Expected Result:**
- `createFuturePartitions` es llamado
- Log INFO emitido con `created: 4` y los nombres de las particiones
- El job completa sin error

**Cleanup:** ninguno

---

### TC-MET-072: RLS impide INSERT sin SET LOCAL rls.tenant_id

**Prioridad:** P0
**Precondiciones:**
- PostgreSQL con RLS habilitada en `agent_metrics` (FORCE ROW LEVEL SECURITY)
- Conexion directa a PostgreSQL como usuario de aplicacion (no superuser)

**Datos de prueba:**
```sql
-- Sin establecer rls.tenant_id
INSERT INTO agent_metrics (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001',
        'cpu.usage_percent', 50.0, 'percent', 'native', '{}', '{}', NOW());
```

**Pasos:**
1. Abrir conexion a PostgreSQL SIN ejecutar `SET LOCAL rls.tenant_id`
2. Intentar el INSERT anterior

**Expected Result:**
- El INSERT falla con error de RLS: `"new row violates row-level security policy"`
- No se inserta ninguna fila

**Cleanup:** ninguno

---

### TC-MET-073: RLS con SET LOCAL rls.tenant_id permite INSERT correctamente

**Prioridad:** P0
**Precondiciones:**
- Misma configuracion que TC-MET-072

**Datos de prueba:**
```sql
SET LOCAL rls.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
INSERT INTO agent_metrics (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001',
        'cpu.usage_percent', 50.0, 'percent', 'native', '{}', '{}', NOW());
```

**Pasos:**
1. Abrir transaccion
2. Ejecutar `SET LOCAL rls.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`
3. Ejecutar el INSERT

**Expected Result:**
- El INSERT tiene exito
- La fila se puede consultar con el mismo `rls.tenant_id` establecido

**Cleanup:** ROLLBACK o DELETE de la fila

---

## Job de Retencion

### TC-MET-080: MetricsRetentionJob elimina particiones antiguas (>7 dias)

**Prioridad:** P0
**Precondiciones:**
- `MetricsRetentionJob` con mock de `dropOldPartitions`
- Mock simula que existe particion de hace 2 semanas

**Datos de prueba:**
```typescript
const droppedPartitions = ["agent_metrics_2026_w04"];
const deps = {
  dropOldPartitions: vi.fn().mockResolvedValue(droppedPartitions),
  createFuturePartitions: vi.fn().mockResolvedValue([]),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
};
```

**Pasos:**
1. Llamar `job.run()`
2. Verificar el log INFO y las llamadas al mock

**Expected Result:**
- `dropOldPartitions` es llamado exactamente 1 vez
- Log INFO emitido con `dropped: 1` y `droppedNames: ["agent_metrics_2026_w04"]`
- `createFuturePartitions` tambien es llamado (siempre corre en el mismo job)

**Cleanup:** ninguno

---

### TC-MET-081: MetricsRetentionJob es idempotente (doble ejecucion sin errores)

**Prioridad:** P1
**Precondiciones:**
- `MetricsRetentionJob` con mocks que simulan estado ya limpio

**Datos de prueba:**
```typescript
const deps = {
  dropOldPartitions: vi.fn().mockResolvedValue([]),   // ya no hay nada que borrar
  createFuturePartitions: vi.fn().mockResolvedValue([]), // ya existen
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
};
```

**Pasos:**
1. Llamar `job.run()` dos veces consecutivas

**Expected Result:**
- Ambas ejecuciones completan sin error
- Log INFO emitido en ambas con `dropped: 0` y `created: 0`
- No se lanza ninguna excepcion

**Cleanup:** ninguno

---

### TC-MET-082: MetricsRetentionJob sigue creando particiones aunque dropOldPartitions falle

**Prioridad:** P1
**Precondiciones:**
- Mock de `dropOldPartitions` que lanza un error

**Datos de prueba:**
```typescript
const deps = {
  dropOldPartitions: vi.fn().mockRejectedValue(new Error("PostgreSQL lock timeout")),
  createFuturePartitions: vi.fn().mockResolvedValue(["agent_metrics_2026_w12"]),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
};
```

**Pasos:**
1. Llamar `job.run()`

**Expected Result:**
- El job NO lanza excepcion al llamador
- Log ERROR emitido con el error de `dropOldPartitions`
- `createFuturePartitions` SI es llamado a pesar del error anterior
- Log INFO final emitido con `dropped: 0` (fallo) y `created: 1`

**Cleanup:** ninguno

---

### TC-MET-083: MetricsRetentionJob se ejecuta periodicamente con intervalo configurable

**Prioridad:** P1
**Precondiciones:**
- Fake timers habilitados (vi.useFakeTimers())

**Datos de prueba:**
```typescript
const runSpy = vi.spyOn(job, 'run');
const intervalMs = 3600000; // 1 hora
```

**Pasos:**
1. Llamar `job.start()`
2. Avanzar timers 1 segundo (primera ejecucion inmediata via setTimeout(0))
3. Verificar que `run()` fue llamado
4. Avanzar timers 1 hora
5. Verificar llamadas adicionales

**Expected Result:**
- `run()` llamado al inicio (setTimeout 0ms)
- `run()` llamado de nuevo tras 1 hora (setInterval)
- `job.stop()` cancela el interval (tras stop, avanzar 2 horas no produce mas llamadas)

**Cleanup:** vi.useRealTimers()

---

### TC-MET-084: MetricsRetentionJob basado en configuracion de tenant (retentionDays)

**Prioridad:** P2
**Precondiciones:**
- Job configurado con `retentionDays: 30` en vez del default de 7 dias

**Datos de prueba:**
```typescript
const job = new MetricsRetentionJob(deps, {
  retentionDays: 30,
  weeksAhead: 4,
  intervalMs: 3600000
});
```

**Pasos:**
1. Llamar `job.run()` con mock que devuelve una lista de particiones
2. Verificar que `dropOldPartitions` recibe el parametro correcto de retention

**Expected Result:**
- `dropOldPartitions` es invocado (el job no sobreescribe el comportamiento del dep)
- El job funciona correctamente con configuracion personalizada
- Log refleja la ejecucion normal

**Cleanup:** ninguno

---

## Aislamiento Cross-Tenant

### TC-MET-090: Tenant A no puede ver metricas de Tenant B via API

**Prioridad:** P0
**Precondiciones:**
- Metricas de `AGENT_A (TENANT_A)` y `AGENT_B (TENANT_B)` en la BD
- Tokens de autenticacion distintos por tenant

**Datos de prueba:**
```sql
-- Metricas de ambos tenants con el mismo timestamp
INSERT INTO agent_metrics (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001',
   'cpu.usage_percent', 11.1, 'percent', 'native', '{}', '{}', '2026-02-19T10:00:00Z'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-2222-0000-0000-000000000002',
   'cpu.usage_percent', 99.9, 'percent', 'native', '{}', '{}', '2026-02-19T10:00:00Z');
```

**Pasos:**
1. Con token de `TENANT_A`, consultar metricas de `AGENT_A`:
   ```
   GET /agents/aaaaaaaa-1111-0000-0000-000000000001/metrics?from=2026-02-19T00:00:00Z
   Authorization: Bearer <TENANT_A_TOKEN>
   ```
2. Con token de `TENANT_A`, intentar consultar metricas de `AGENT_B`:
   ```
   GET /agents/bbbbbbbb-2222-0000-0000-000000000002/metrics?from=2026-02-19T00:00:00Z
   Authorization: Bearer <TENANT_A_TOKEN>
   ```

**Expected Result:**
- Paso 1: HTTP 200, `data` contiene solo metrica con `value=11.1` (de TENANT_A)
- Paso 2: HTTP 404 (agent no encontrado desde la perspectiva de TENANT_A)
- En ningun caso se expone `value=99.9` de TENANT_B

**Cleanup:** eliminar filas insertadas

---

### TC-MET-091: RLS a nivel de BD impide SELECT cross-tenant aunque se comprometa la capa de aplicacion

**Prioridad:** P0
**Precondiciones:**
- Conexion directa a PostgreSQL como usuario de aplicacion
- Datos de dos tenants en `agent_metrics`

**Datos de prueba:**
- Las filas del TC-MET-090 arriba

**Pasos:**
1. Establecer `SET LOCAL rls.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`
2. Ejecutar:
   ```sql
   SELECT * FROM agent_metrics;
   ```
3. Verificar que solo se ven las filas de `TENANT_A`

**Expected Result:**
- El SELECT devuelve SOLO filas con `tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`
- Las filas de `TENANT_B` son invisibles, aunque la query no tenga clausula WHERE
- RLS filtra automaticamente a nivel de motor de BD

**Cleanup:** ninguno

---

### TC-MET-092: MetricsIngestionService no mezcla metricas de distintos tenants en un mismo bulk INSERT

**Prioridad:** P0
**Precondiciones:**
- `MetricsIngestionService` con repositorio real

**Datos de prueba:**
```typescript
// Dos batches de tenants distintos procesados en paralelo
const batchA = { agent_id: AGENT_A_ID, tenant_id: TENANT_A_ID, ... };
const batchB = { agent_id: AGENT_B_ID, tenant_id: TENANT_B_ID, ... };
```

**Pasos:**
1. Llamar `service.ingest(batchA)` y `service.ingest(batchB)` en paralelo (`Promise.all`)
2. Consultar BD con tenant A:
   ```sql
   SET LOCAL rls.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
   SELECT tenant_id, agent_id FROM agent_metrics;
   ```
3. Consultar BD con tenant B analogamente

**Expected Result:**
- Consulta con tenant A: solo filas de `TENANT_A`
- Consulta con tenant B: solo filas de `TENANT_B`
- No hay mezcla de datos entre tenants
- `bulkInsertMetrics` usa `SET LOCAL rls.tenant_id` con el tenant correcto en cada llamada

**Cleanup:** eliminar filas de test

---

## Inmutabilidad

### TC-MET-100: La tabla agent_metrics no permite UPDATE (solo SELECT, INSERT, DELETE)

**Prioridad:** P0
**Precondiciones:**
- Conexion a PostgreSQL con usuario de aplicacion
- Al menos 1 fila en `agent_metrics`

**Datos de prueba:**
```sql
-- Intentar modificar un valor de metrica ya almacenado
UPDATE agent_metrics
SET metric_value = 999.99
WHERE agent_id = 'aaaaaaaa-1111-0000-0000-000000000001'
LIMIT 1;
```

**Pasos:**
1. Insertar una fila de test con `metric_value = 42.0`
2. Intentar el UPDATE anterior
3. Verificar el error

**Expected Result:**
- El UPDATE falla con error de permisos: `"permission denied for table agent_metrics"` o equivalente de PostgreSQL
- La fila original conserva `metric_value = 42.0`
- La serie temporal es inmutable

**Cleanup:** eliminar la fila de test via DELETE

---

### TC-MET-101: DELETE de metricas antiguas esta permitido (para el job de retencion)

**Prioridad:** P1
**Precondiciones:**
- Conexion a PostgreSQL con usuario de aplicacion

**Datos de prueba:**
```sql
DELETE FROM agent_metrics
WHERE agent_id = 'aaaaaaaa-1111-0000-0000-000000000001'
AND collected_at < '2025-01-01T00:00:00Z';
```

**Pasos:**
1. Intentar el DELETE con `SET LOCAL rls.tenant_id` correcto

**Expected Result:**
- El DELETE tiene exito (no hay error de permisos)
- Las filas eliminadas ya no aparecen en SELECT
- Esto valida que el job de retencion puede funcionar correctamente

**Cleanup:** ninguno (el DELETE es parte del test)

---

### TC-MET-102: MetricQueryResult tiene id pero no expone campo para UPDATE

**Prioridad:** P2
**Precondiciones:**
- API REST en funcionamiento

**Datos de prueba:**
- Response de `GET /agents/:id/metrics`

**Pasos:**
1. Obtener una lista de metricas via API
2. Verificar los campos del response

**Expected Result:**
- El response contiene `id` (de tipo string/bigint)
- NO existe endpoint `PUT /agents/:id/metrics/:metricId` ni `PATCH` equivalente
- La API es de solo lectura para metricas almacenadas

**Cleanup:** ninguno

---

## Ingesta Concurrente y Grandes Batches

### TC-MET-110: Ingesta concurrente de 20 agents simultaneos sin perdida de datos

**Prioridad:** P1
**Precondiciones:**
- `MetricsIngestionService` con repositorio real conectado a BD de test
- 20 agents distintos registrados en `TENANT_A`

**Datos de prueba:**
```typescript
// 20 agents x 10 samples = 200 filas totales
const batches = Array.from({ length: 20 }, (_, i) => ({
  agent_id: `aaaaaaaa-${String(i).padStart(4, '0')}-0000-0000-000000000001`,
  tenant_id: TENANT_A_ID,
  collected_at: new Date().toISOString(),
  samples: Array.from({ length: 10 }, (_, j) => ({
    name: "cpu.usage_percent", value: j * 10, unit: "percent",
    timestamp: new Date().toISOString(),
    agent_id: `aaaaaaaa-${String(i).padStart(4, '0')}-0000-0000-000000000001`,
    tenant_id: TENANT_A_ID, source: "native" as const
  }))
}));
```

**Pasos:**
1. Enviar los 20 batches en paralelo: `await Promise.all(batches.map(b => service.ingest(b)))`
2. Contar filas insertadas en la BD:
   ```sql
   SELECT COUNT(*) FROM agent_metrics WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
   ```

**Expected Result:**
- `COUNT(*) = 200` (todas las filas insertadas sin perdida)
- No hay errores de concurrencia ni deadlocks en los logs
- El tiempo total de ingesta es razonable (< 5 segundos para 200 filas)

**Cleanup:** `DELETE FROM agent_metrics WHERE tenant_id = TENANT_A_ID`

---

### TC-MET-111: Batch de 1000 samples (maximo permitido) se inserta correctamente

**Prioridad:** P1
**Precondiciones:**
- `MetricsIngestionService` con repositorio real
- Agent `AGENT_A_ID` registrado

**Datos de prueba:**
```typescript
const maxBatch = {
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: new Date().toISOString(),
  samples: Array.from({ length: 1000 }, (_, i) => ({
    name: i % 2 === 0 ? "cpu.usage_percent" : "memory.usage_percent",
    value: i % 100,
    unit: "percent",
    timestamp: new Date(Date.now() - i * 1000).toISOString(),
    agent_id: AGENT_A_ID,
    tenant_id: TENANT_A_ID,
    source: "native" as const
  }))
};
```

**Pasos:**
1. Llamar `service.ingest(maxBatch)`
2. Contar filas en la BD para ese agent

**Expected Result:**
- `ingest()` completa sin error
- `COUNT(*) = 1000` filas en `agent_metrics`
- El bulk INSERT ejecuta en una sola query, no 1000 queries individuales
- Tiempo de insercion < 2 segundos

**Cleanup:** `DELETE FROM agent_metrics WHERE agent_id = AGENT_A_ID`

---

### TC-MET-112: Agentes reconectados despues de outage envian buffer completo sin perdida

**Prioridad:** P0
**Precondiciones:**
- Agent con `MetricsBuffer` configurado (max_hours: 1, max_size_mb: 50)
- Servicio de Service Bus inaccesible durante 30 minutos (simular con mock)

**Datos de prueba:**
```typescript
// Simular 60 ciclos de 30s = 30 minutos de metricas acumuladas
// ~240 samples (4 metricas CPU x 60 ciclos)
const bufferedSamples = Array.from({ length: 240 }, (_, i) => ({
  name: ["cpu.usage_percent", "cpu.load_avg_1m", "cpu.load_avg_5m", "cpu.load_avg_15m"][i % 4],
  value: Math.random() * 100,
  unit: i % 4 === 0 ? "percent" : "load",
  timestamp: new Date(Date.now() - (240 - i) * 30000).toISOString(),
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  source: "native" as const
}));
```

**Pasos:**
1. Configurar mock de Service Bus para fallar (simular outage)
2. Ejecutar 60 ciclos de recoleccion, verificar que metricas se acumulan en buffer
3. Restaurar Service Bus (simular reconexion)
4. Disparar evento `stateChanged -> connected` en `ReconnectionService`
5. Verificar que el buffer se envia y la BD recibe las 240 filas

**Expected Result:**
- Tras el outage, el buffer contiene ~240 samples en orden cronologico
- Tras reconectar, el buffer se flushea completamente
- La BD recibe las 240 filas sin gaps ni duplicados
- El buffer queda vacio tras el flush exitoso
- Las metricas llegan en orden cronologico (collected_at ASC)

**Cleanup:** limpiar BD y buffer de test

---

### TC-MET-113: Backfill conflict with live metrics (agent reconnect scenario)

**Prioridad:** P1
**Precondiciones:**
- `MetricsIngestionService` con repositorio real conectado a BD de test
- Agent `AGENT_A_ID` registrado en `TENANT_A`
- Tabla `agent_metrics` limpia para el agent de test

**Datos de prueba:**
```typescript
const now = new Date();

// Batch de backfill: metricas buffereadas de hace 1 hora (simulando reconnect)
const backfillBatch = {
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
  samples: Array.from({ length: 10 }, (_, i) => ({
    name: "cpu.usage_percent",
    value: 30 + i,
    unit: "percent",
    timestamp: new Date(now.getTime() - 60 * 60 * 1000 + i * 60 * 1000).toISOString(), // hace 60..50 min
    agent_id: AGENT_A_ID,
    tenant_id: TENANT_A_ID,
    source: "native" as const
  }))
};

// Batch live: metricas en tiempo real del mismo agente
const liveBatch = {
  agent_id: AGENT_A_ID,
  tenant_id: TENANT_A_ID,
  collected_at: now.toISOString(),
  samples: Array.from({ length: 5 }, (_, i) => ({
    name: "cpu.usage_percent",
    value: 50 + i,
    unit: "percent",
    timestamp: new Date(now.getTime() + i * 1000).toISOString(), // ahora..ahora+4s
    agent_id: AGENT_A_ID,
    tenant_id: TENANT_A_ID,
    source: "native" as const
  }))
};
```

**Pasos:**
1. Enviar ambos batches en paralelo simulando el comportamiento real de reconexion:
   ```typescript
   await Promise.all([
     service.ingest(backfillBatch),
     service.ingest(liveBatch)
   ]);
   ```
2. Contar filas totales en la BD:
   ```sql
   SELECT COUNT(*) FROM agent_metrics
   WHERE agent_id = 'aaaaaaaa-1111-0000-0000-000000000001';
   ```
3. Verificar que no hay conflictos de timestamps:
   ```sql
   SELECT metric_name, metric_value, collected_at
   FROM agent_metrics
   WHERE agent_id = 'aaaaaaaa-1111-0000-0000-000000000001'
   ORDER BY collected_at ASC;
   ```
4. Verificar el orden via la API de consulta:
   ```
   GET /agents/aaaaaaaa-1111-0000-0000-000000000001/metrics
     ?from=2026-02-19T00:00:00Z
   Authorization: Bearer <TENANT_A_TOKEN>
   ```

**Expected Result:**
- `COUNT(*) = 15` (10 backfill + 5 live, todos insertados correctamente).
- No hay errores de constraint violation ni duplicados rechazados.
- Las primeras 10 filas (ordenadas por `collected_at ASC`) corresponden al backfill (timestamps de hace ~1 hora).
- Las ultimas 5 filas corresponden al batch live (timestamps recientes).
- La API devuelve los 15 registros ordenados por `collected_at ASC` sin gaps ni inversiones de orden.
- No hay errores de deadlock en los logs de PostgreSQL.
- Ambos batches pasan la validacion del `MetricsValidator` (el backfill tiene timestamps de hace 1 hora, dentro del rango aceptable).

**Cleanup:** `DELETE FROM agent_metrics WHERE agent_id = 'aaaaaaaa-1111-0000-0000-000000000001'`

---

## Matriz de Cobertura

| Area | Tests P0 | Tests P1 | Tests P2 | Total |
|---|---|---|---|---|
| Nivel 1 Nativo | TC-001, 002, 003, 004, 005 | - | - | 5 |
| Nivel 2 AI Batch | TC-010, 013, 015 | TC-011, 012, 014, 016 | - | 7 |
| Nivel 3 Custom | TC-020, 021, 023 | TC-022 | TC-024 | 5 |
| Buffer Offline | TC-030, 033 | TC-031, 032, 034 | - | 5 |
| Ingesta Cloud | TC-040, 041, 043 | TC-042 | - | 4 |
| Validacion | TC-050, 051, 052 | TC-053, 054, 055 | - | 6 |
| API Consulta | TC-060, 061, 062, 065 | TC-063, 064, 066 | - | 7 |
| Particionado | TC-070, 071, 072, 073 | - | - | 4 |
| Retencion Job | TC-080, 081 | TC-082, 083 | TC-084 | 5 |
| Aislamiento | TC-090, 091, 092 | - | - | 3 |
| Inmutabilidad | TC-100 | TC-101 | TC-102 | 3 |
| Concurrencia | - | TC-110, 111, 112, 113 | - | 4 |
| **TOTAL** | **27** | **22** | **3** | **58** |

---

## Notas de Implementacion

### Entorno de test requerido

- PostgreSQL 15+ con extension `pg_partman` opcional (el particionado es nativo declarativo)
- Azure Service Bus Emulator o instancia real en entorno de test
- OpenCode daemon corriendo en modo test (puede usarse mock via `IAiBatchCollectorClient`)
- Node.js 20+ con soporte nativo de `os` module

### Herramientas recomendadas

- **Vitest** con `vi.useFakeTimers()` para tests de intervalos y timeouts
- **testcontainers** para PostgreSQL en tests de integracion de BD
- **@azure/service-bus** mock para simular topic `agent-metrics` sin infraestructura real
- `supertest` para tests de endpoints HTTP del cloud-api

### Orden de ejecucion recomendado

1. Tests de validacion (TC-MET-050..054) - no requieren infraestructura externa
2. Tests de collectors nivel 1 (TC-MET-001..005) - solo os module, sin OpenCode
3. Tests de buffer offline (TC-MET-030..034) - solo disco local
4. Tests de collectors nivel 2 y 3 (TC-MET-010..024) - requieren mock de OpenCode
5. Tests de ingesta cloud (TC-MET-040..043) - requieren PostgreSQL
6. Tests de API (TC-MET-060..066) - requieren cloud-api completo
7. Tests de particionado y retencion (TC-MET-070..084) - requieren PostgreSQL con particiones
8. Tests de aislamiento e inmutabilidad (TC-MET-090..102) - requieren multi-tenant en BD
9. Tests de concurrencia (TC-MET-110..112) - requieren entorno completo
