# HIST-024: Cloud: ingesta y almacenamiento de metricas

> **Estado**: Pendiente de sprint planning
> **Fase**: 4 - Monitoreo y metricas
> **Depende de**: [HIST-015](./HIST-015-service-bus-topics.md), [HIST-011](./HIST-011-esquema-bd-postgresql.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** cloud **quiero** recibir y almacenar metricas de los agents **para** consultarlas desde el dashboard

---

## Descripcion Tecnica

### Contexto Actual
Tras fases anteriores el cloud tiene: esquema PostgreSQL con RLS (HIST-011), API REST autenticada (HIST-012), Service Bus topics configurados (HIST-015) y procesamiento de heartbeats (HIST-014). El agent ya recolecta metricas (HIST-023) y las envia via Service Bus. El cloud necesita recibir esos batches, almacenarlos en PostgreSQL con indices optimizados, y exponerlos via API.

### Objetivo
Modulo de ingesta de metricas en el package `cloud-api` que:
1. Recibe batches de metricas del topic `agent-metrics` de Service Bus
2. Valida y almacena en PostgreSQL con RLS por tenant
3. Proporciona API para consultar metricas por agent, rango temporal y tipo
4. Ejecuta truncado automatico de metricas > 7 dias
5. Maneja rafagas post-reconexion sin degradar rendimiento

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Service Bus topic: agent-metrics
      |
  Cloud MetricsIngestionService recibe batch
      |
  Valida:
    - agent_id existe y pertenece al tenant
    - timestamps no en el futuro (tolerar clock skew de 60s)
    - tipos de metricas conocidos (descartar desconocidos con log WARN)
    - tamano del batch < max (default 1000 samples)
      |
  [Batch valido?]
    |          |
   Si         No
    |          |
  INSERT     Dead-letter / log ERROR
  batch en
  PostgreSQL
    |
  ┌───────────────────────────────────────┐
  │ Tabla: agent_metrics                  │
  │ Particionada por rango temporal       │
  │ (particiones semanales)               │
  │                                       │
  │ Columnas:                             │
  │   id (BIGINT GENERATED ALWAYS)        │
  │   tenant_id (UUID, FK, RLS)           │
  │   agent_id (UUID, FK)                 │
  │   metric_name (TEXT)                  │
  │   metric_value (DOUBLE PRECISION)     │
  │   metric_unit (TEXT)                  │
  │   tags (JSONB)                        │
  │   collected_at (TIMESTAMPTZ)          │
  │   received_at (TIMESTAMPTZ DEFAULT)   │
  │   created_at (TIMESTAMPTZ DEFAULT)    │
  │                                       │
  │ Indices:                              │
  │   (tenant_id, agent_id, collected_at) │
  │   (tenant_id, metric_name,            │
  │    collected_at)                      │
  │                                       │
  │ RLS: tenant_id = current_setting(     │
  │   'app.current_tenant_id')            │
  └───────────────────────────────────────┘
      |
  API: GET /agents/:id/metrics
    ?from=2026-02-01T00:00:00Z
    &to=2026-02-07T23:59:59Z
    &type=cpu.usage_percent
    &interval=5m (downsampling opcional)
      |
  Job periodico: truncar metricas > 7 dias
  (DROP particiones antiguas, no DELETE)
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── services/
│   ├── metrics/
│   │   ├── index.ts                         # Re-exporta
│   │   ├── metrics-ingestion-service.ts    # Recibe y almacena batches
│   │   ├── metrics-query-service.ts        # Consultas de metricas
│   │   ├── metrics-retention-job.ts        # Truncado automatico
│   │   └── metrics-validator.ts            # Validacion de batches
│   └── ...
├── routes/
│   └── metrics.ts                           # Endpoints REST
├── repositories/
│   └── metrics-repository.ts               # Data access layer
├── migrations/
│   └── 00X_create_agent_metrics.ts          # Migracion con particionado
└── __tests__/
    ├── services/
    │   └── metrics/
    │       ├── metrics-ingestion-service.test.ts
    │       ├── metrics-query-service.test.ts
    │       ├── metrics-retention-job.test.ts
    │       └── metrics-validator.test.ts
    ├── routes/
    │   └── metrics.test.ts
    └── repositories/
        └── metrics-repository.test.ts
```

</details>

---

## Fuera de Alcance

- Recoleccion de metricas en el agent (HIST-023)
- Alertas sobre metricas (HIST-025)
- Visualizacion en dashboard (HIST-030)
- Warm storage (agregaciones 5 min, 30 dias) - Fase Futura
- Cold storage (blob, agregaciones 1h) - Fase Futura
- Downsampling automatico en queries (se puede anadir despues)
- Metricas del propio cloud (HIST-050)
- Exportacion a CSV (HIST-030 o posterior)

---

## Acceptance Criteria

- [ ] Cloud recibe batches de metricas del topic `agent-metrics` de Service Bus
- [ ] Validacion de cada batch: agent_id existe, tenant_id correcto, timestamps no futuros (tolerancia 60s clock skew), tipos de metricas reconocidos
- [ ] Batches invalidos se rechazan con log ERROR (no dead-letter para evitar reprocessing infinito)
- [ ] Almacenamiento en tabla `agent_metrics` en PostgreSQL con RLS habilitado (FORCE ROW LEVEL SECURITY)
- [ ] Tabla particionada por rango temporal (particiones semanales por `collected_at`)
- [ ] Indices: `(tenant_id, agent_id, collected_at)` y `(tenant_id, metric_name, collected_at)`
- [ ] API: `GET /agents/:id/metrics?from=&to=&type=` con paginacion
- [ ] Parametro `from` obligatorio, `to` opcional (default: ahora), `type` opcional (default: todos)
- [ ] Respuesta de API limita a max 10000 puntos por query (paginacion si hay mas)
- [ ] Job periodico (cada hora) que elimina metricas > 7 dias (via DROP PARTITION, no DELETE)
- [ ] Bulk INSERT de metricas (no una query por metrica) para rendimiento
- [ ] Manejo de thundering herd: rate limiting en ingesta por agent_id (max N batches/minuto)

---

## Notas Tecnicas

- **Particionado**: usar PostgreSQL declarative partitioning (`PARTITION BY RANGE (collected_at)`). Crear particiones semanales automaticamente con job o trigger. Beneficio: DROP PARTITION es O(1) vs DELETE que escanea tabla.
- **Batch INSERT**: usar `INSERT INTO ... VALUES (...), (...), (...)` con unnest o COPY para rendimiento. Con 100 agents enviando 6 collectors cada 30s = ~720 inserts/min. Con particionado y bulk insert, PostgreSQL maneja esto sin problema.
- **Thundering herd**: despues de un outage, N agents reconectan y envian 1h de metricas buffereadas simultaneamente. Mitigacion: queue en memoria con worker pool (ej: 10 workers concurrentes para inserts), backpressure en el receiver de Service Bus (prefetchCount bajo). NO rechazar metricas, solo procesar mas lento.
- **Clock skew**: los timestamps vienen del agent (reloj del servidor). Puede haber skew de segundos o minutos. Almacenar `collected_at` (del agent) y `received_at` (del cloud). Rechazar metricas con `collected_at` > now() + 60s.
- **RLS**: la tabla debe tener `FORCE ROW LEVEL SECURITY` y policy `USING (tenant_id = current_setting('app.current_tenant_id')::uuid)`. No olvidar `WITH CHECK` para inserts.
- **Riesgo**: si el particionado falla (particion no creada), los inserts fallan. Mitigar con un job que crea particiones futuras con antelacion (crear las proximas 4 semanas).
- **Volumen estimado**: 100 agents x 6 collectors x 2 reads/min = 1200 rows/min = 72K rows/hora = ~12M rows/semana. Con particionado semanal, cada particion tiene ~12M rows. Indices BRIN podrian ser mas eficientes que B-tree para `collected_at` en particiones.
- **Indices**: considerar BRIN index para `collected_at` (datos temporales naturalmente ordenados) + B-tree para `(tenant_id, agent_id)`.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/services/metrics/metrics-ingestion-service.ts` [POR CREAR] | CREAR | Recibe batches de Service Bus y almacena |
| `packages/cloud-api/src/services/metrics/metrics-query-service.ts` [POR CREAR] | CREAR | Consultas de metricas con filtros |
| `packages/cloud-api/src/services/metrics/metrics-retention-job.ts` [POR CREAR] | CREAR | Job periodico de truncado |
| `packages/cloud-api/src/services/metrics/metrics-validator.ts` [POR CREAR] | CREAR | Validacion de batches entrantes |
| `packages/cloud-api/src/services/metrics/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/routes/metrics.ts` [POR CREAR] | CREAR | Endpoints REST para metricas |
| `packages/cloud-api/src/repositories/metrics-repository.ts` [POR CREAR] | CREAR | Data access layer para metricas |
| `packages/cloud-api/src/migrations/00X_create_agent_metrics.ts` [POR CREAR] | CREAR | Migracion: tabla particionada, indices, RLS |
| `packages/cloud-api/src/__tests__/services/metrics/metrics-ingestion-service.test.ts` [POR CREAR] | CREAR | Tests de ingesta |
| `packages/cloud-api/src/__tests__/services/metrics/metrics-query-service.test.ts` [POR CREAR] | CREAR | Tests de consulta |
| `packages/cloud-api/src/__tests__/services/metrics/metrics-retention-job.test.ts` [POR CREAR] | CREAR | Tests del job de truncado |
| `packages/cloud-api/src/__tests__/services/metrics/metrics-validator.test.ts` [POR CREAR] | CREAR | Tests de validacion |
| `packages/cloud-api/src/__tests__/routes/metrics.test.ts` [POR CREAR] | CREAR | Tests de endpoints REST |
| `packages/cloud-api/src/__tests__/repositories/metrics-repository.test.ts` [POR CREAR] | CREAR | Tests del repository |

</details>

---

## Tareas

### Tarea 1: Crear migracion de tabla agent_metrics con particionado y RLS

**Bloqueada por**: ninguna (HIST-011 y HIST-015 deben estar completadas)

#### Branch Strategy
```
feature/HIST-024-ingesta-metricas                      <- branch de la HU
 └── feature/HIST-024-T1-migracion                     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear migracion que crea la tabla `agent_metrics` particionada por rango temporal (`collected_at`) con particiones semanales. Habilitar RLS con FORCE ROW LEVEL SECURITY. Crear indices optimizados. Crear job SQL o funcion que genere particiones futuras automaticamente (4 semanas adelante). Crear policy RLS con USING y WITH CHECK.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `metrics-repository.test.ts` - INSERT en `agent_metrics` sin `SET app.current_tenant_id` -> falla por RLS |
| RED 2 | Escribir test: INSERT con tenant_id correcto y `SET app.current_tenant_id` -> exito |
| RED 3 | Escribir test: SELECT con tenant_id A no devuelve metricas de tenant B (RLS isolation) |
| RED 4 | Escribir test: INSERT con `collected_at` de hace 2 semanas -> se inserta en la particion correcta |
| GREEN | Crear migracion con tabla particionada, indices, RLS policies, funcion de creacion de particiones |
| REFACTOR | Verificar que DROP PARTITION funciona para limpieza, verificar plan de queries con EXPLAIN |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "metrics-repository"` -> pasan
- Migracion ejecuta sin errores en BD de test
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar migracion en PostgreSQL local -> verificar tabla, particiones e indices con `\d+ agent_metrics`
- Insertar datos y verificar con `EXPLAIN ANALYZE` que los indices se usan correctamente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-024-T1-migracion` desde `feature/HIST-024-ingesta-metricas`
2. **Usar skill `/brainstorming`** -> explorar particionado declarativo, BRIN vs B-tree, RLS policies
3. **Entrar en plan mode** -> disenar esquema, particiones, indices
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-024-ingesta-metricas`

---

### Tarea 2: Implementar validacion e ingesta de batches de metricas

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-024-ingesta-metricas                              <- branch de la HU
 └── feature/HIST-024-T2-ingestion                             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `MetricsValidator` que valida cada batch entrante (agent_id, tenant_id, timestamps, tipos, tamano). Implementar `MetricsIngestionService` que escucha el topic `agent-metrics` de Service Bus, valida batches y hace bulk INSERT en PostgreSQL. Incluir rate limiting por agent_id para mitigar thundering herd. Usar worker pool con concurrencia configurable para procesar batches.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `metrics-validator.test.ts` - batch con agent_id valido y timestamps correctos -> valida OK |
| RED 2 | Escribir test: `metrics-validator.test.ts` - batch con timestamp en el futuro (+120s) -> rechaza |
| RED 3 | Escribir test: `metrics-validator.test.ts` - batch con > 1000 samples -> rechaza |
| RED 4 | Escribir test: `metrics-validator.test.ts` - batch con agent_id inexistente -> rechaza |
| RED 5 | Escribir test: `metrics-ingestion-service.test.ts` - recibe batch valido del mock de Service Bus -> llama repository.bulkInsert con las metricas |
| RED 6 | Escribir test: `metrics-ingestion-service.test.ts` - recibe batch invalido -> logea ERROR, no inserta, no crashea |
| RED 7 | Escribir test: `metrics-ingestion-service.test.ts` - rafaga de 50 batches del mismo agent -> solo N procesados concurrentemente (rate limit) |
| GREEN | Implementar MetricsValidator, MetricsIngestionService, MetricsRepository.bulkInsert |
| REFACTOR | Extraer constantes (MAX_BATCH_SIZE, MAX_CLOCK_SKEW_SECONDS), optimizar bulk insert |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "metrics-validator\|metrics-ingestion"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar batch de metricas via Service Bus -> verificar que aparecen en PostgreSQL
- Enviar batch con timestamp futuro -> verificar rechazo en logs

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-024-T2-ingestion` desde `feature/HIST-024-ingesta-metricas`
2. **Usar skill `/brainstorming`** -> explorar estrategia de bulk insert, rate limiting, backpressure
3. **Entrar en plan mode** -> disenar pipeline de ingesta, worker pool
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-024-ingesta-metricas`

---

### Tarea 3: Implementar API de consulta de metricas

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-024-ingesta-metricas                       <- branch de la HU
 └── feature/HIST-024-T3-api-query                      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar endpoint `GET /agents/:id/metrics` con parametros `from` (obligatorio), `to` (opcional, default now), `type` (opcional, default todos), `limit` (default 1000, max 10000), `offset` (paginacion). Implementar `MetricsQueryService` que construye queries optimizadas usando los indices. Asegurar que RLS filtra automaticamente por tenant.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `metrics.test.ts` (route) - GET /agents/:id/metrics?from=2026-02-01 -> 200 con array de metricas |
| RED 2 | Escribir test: GET sin parametro `from` -> 400 Bad Request |
| RED 3 | Escribir test: GET con `type=cpu.usage_percent` -> solo devuelve metricas CPU |
| RED 4 | Escribir test: GET con `limit=10` -> devuelve max 10 resultados con header de paginacion |
| RED 5 | Escribir test: `metrics-query-service.test.ts` - query por rango temporal devuelve metricas ordenadas por collected_at ASC |
| RED 6 | Escribir test: query de metricas de agent de otro tenant -> devuelve 404 (RLS oculta) |
| GREEN | Implementar route, MetricsQueryService, MetricsRepository.query |
| REFACTOR | Verificar plan de queries con EXPLAIN, anadir caching si necesario |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "metrics.*route\|metrics-query"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Llamar API con curl -> verificar formato de respuesta
- Verificar que un usuario de tenant A no puede ver metricas de tenant B

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-024-T3-api-query` desde `feature/HIST-024-ingesta-metricas`
2. **Usar skill `/brainstorming`** -> explorar formato de respuesta, paginacion, downsampling
3. **Entrar en plan mode** -> disenar API contract, query builder
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-024-ingesta-metricas`

---

### Tarea 4: Implementar job de retencion (truncado automatico)

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-024-ingesta-metricas                         <- branch de la HU
 └── feature/HIST-024-T4-retention-job                    <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `MetricsRetentionJob` que corre cada hora y elimina particiones con datos > 7 dias. Usar `DROP TABLE` de la particion (no DELETE) para eficiencia O(1). El job debe ser seguro para ejecutar concurrentemente (idempotente) en caso de multiples instancias del cloud. Crear particiones futuras automaticamente (4 semanas adelante) en el mismo job.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `metrics-retention-job.test.ts` - particion de hace 2 semanas existe -> tras ejecutar job, particion eliminada |
| RED 2 | Escribir test: particion de hace 5 dias -> NO se elimina (< 7 dias) |
| RED 3 | Escribir test: ejecutar job dos veces consecutivas (idempotente) -> no falla |
| RED 4 | Escribir test: tras ejecutar job, existen particiones para las proximas 4 semanas |
| RED 5 | Escribir test: particion futura ya existe -> no se intenta crear de nuevo (idempotente) |
| GREEN | Implementar MetricsRetentionJob con DROP PARTITION y creacion de particiones futuras |
| REFACTOR | Anadir logging detallado de particiones eliminadas/creadas, verificar advisory lock para concurrencia |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "metrics-retention"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear particion antigua manualmente, ejecutar job -> verificar que se elimina
- Verificar que particiones futuras se crean correctamente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-024-T4-retention-job` desde `feature/HIST-024-ingesta-metricas`
2. **Usar skill `/brainstorming`** -> explorar estrategia de particionado, advisory locks, scheduling
3. **Entrar en plan mode** -> disenar job idempotente, naming de particiones
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-024-ingesta-metricas`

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
