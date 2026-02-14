# HIST-050: Health checks y observabilidad del cloud

> **Estado**: Pendiente de sprint planning
> **Fase**: 8 - Polish y produccion
> **Depende de**: [HIST-012](./HIST-012-api-rest-autenticacion.md)
> **Tamano**: M
> **Story Points**: 8

## Historia de Usuario

**Como** admin de plataforma **quiero** health checks y metricas del propio cloud **para** monitorizar la salud de la plataforma y diagnosticar problemas operacionales

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-012 existe la API REST con autenticacion. El endpoint GET /health ya existe pero solo retorna un 200 estatico. No hay health checks reales contra dependencias (BD, Service Bus, Azure OpenAI), ni metricas internas del servidor, ni logs estructurados con correlation IDs. En produccion con Kubernetes, se necesitan readiness y liveness probes diferenciadas.

### Objetivo
Implementar observabilidad completa del cloud-api:
1. **Health checks**: Endpoint /health con checks reales contra BD, Service Bus y Azure OpenAI
2. **Readiness/Liveness probes**: Endpoints separados para Kubernetes (/health/ready, /health/live)
3. **Metricas internas**: requests/segundo, latencia P50/P95/P99, tasa de errores, profundidad de colas Service Bus
4. **Logs estructurados**: JSON logging con correlation IDs que tracen requests end-to-end

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Health check flow:**
```
GET /health
      |
  HealthCheckService ejecuta checks en paralelo:
      |
  ┌──────────────┐  ┌─────────────────┐  ┌──────────────────┐
  │ PostgreSQL   │  │ Service Bus     │  │ Azure OpenAI     │
  │ SELECT 1     │  │ Management API  │  │ GET /models      │
  │ Timeout: 5s  │  │ peek message    │  │ Timeout: 5s      │
  └──────┬───────┘  └────────┬────────┘  └────────┬─────────┘
         │                   │                     │
  ┌──────+───────────────────+─────────────────────+──────┐
  │                    Agregacion                          │
  │  Todos OK -> { status: 'healthy', checks: {...} }     │
  │  Alguno falla -> { status: 'degraded', checks: {...} }│
  │  Todos fallan -> { status: 'unhealthy', checks: {...} }│
  └───────────────────────────────────────────────────────┘
      |
  Response con status code:
    healthy -> 200
    degraded -> 200 (sigue sirviendo, alerta)
    unhealthy -> 503
```

**Kubernetes probes:**
```
/health/live   (liveness)  -> Proceso corriendo? Deadlock detectado?
  - Solo verifica que el event loop responde
  - NO verifica dependencias externas
  - Si falla: Kubernetes mata y reinicia el pod
  - Timeout: 1s

/health/ready  (readiness) -> Puede servir trafico?
  - Verifica BD conectada (pool activo)
  - Verifica Service Bus conectado
  - Si falla: Kubernetes deja de enviar trafico al pod
  - NO mata el pod (puede estar arrancando)
  - Timeout: 3s
```

**Correlation IDs:**
```
Request llega a cloud-api
      |
  Middleware: extrae X-Correlation-ID del header
  Si no existe: genera UUID v4
      |
  Almacena en AsyncLocalStorage (Node.js)
      |
  Cada log dentro de esta request incluye:
  { correlation_id, timestamp, level, message, ...context }
      |
  Response incluye header X-Correlation-ID
  (permite trazar request del dashboard al cloud y viceversa)
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── health/
│   ├── index.ts                          # Re-exporta
│   ├── health-check-service.ts           # Orquesta checks contra dependencias
│   ├── checks/
│   │   ├── database-check.ts             # Check PostgreSQL
│   │   ├── service-bus-check.ts          # Check Service Bus
│   │   └── openai-check.ts              # Check Azure OpenAI
│   └── health-routes.ts                  # GET /health, /health/live, /health/ready
├── observability/
│   ├── index.ts
│   ├── metrics-collector.ts             # Recolecta metricas internas
│   ├── metrics-routes.ts                # GET /metrics (formato Prometheus o JSON)
│   ├── logger.ts                        # Logger JSON estructurado
│   ├── correlation-middleware.ts         # Middleware para correlation IDs
│   └── request-logger-middleware.ts      # Log de cada request con duracion
├── __tests__/
│   └── health/
│       ├── health-check-service.test.ts
│       ├── checks/
│       │   ├── database-check.test.ts
│       │   ├── service-bus-check.test.ts
│       │   └── openai-check.test.ts
│       └── health-routes.test.ts
│   └── observability/
│       ├── metrics-collector.test.ts
│       ├── correlation-middleware.test.ts
│       └── request-logger-middleware.test.ts
```

</details>

---

## Fuera de Alcance

- Dashboard de metricas del cloud (se usa herramienta externa: Grafana, Azure Monitor, etc.)
- Alerting sobre metricas del cloud (se configura en la herramienta de monitoreo externa)
- Distributed tracing completo (OpenTelemetry) - correlation IDs son suficiente para MVP
- APM (Application Performance Monitoring) completo
- Metricas de negocio (tenants activos, agents registrados/mes) - se consultan via BD
- Custom metrics endpoint para agents (agents ya tienen sus propios health checks locales en HIST-046)
- Integracion con Azure Application Insights (puede anadirse despues)

---

## Acceptance Criteria

- [ ] GET /health retorna estado agregado con checks individuales de BD, Service Bus y Azure OpenAI
- [ ] Cada check tiene: nombre, status (healthy/unhealthy), latencia en ms, mensaje de error (si aplica)
- [ ] Si todos los checks pasan: status 'healthy', HTTP 200
- [ ] Si algun check falla pero otros pasan: status 'degraded', HTTP 200
- [ ] Si todos los checks fallan: status 'unhealthy', HTTP 503
- [ ] Checks ejecutados en paralelo con timeout individual de 5s
- [ ] GET /health/live retorna 200 si el event loop responde (no verifica dependencias)
- [ ] GET /health/ready retorna 200 si BD y Service Bus estan conectados, 503 si no
- [ ] GET /metrics retorna metricas internas: total_requests, request_duration_ms (histograma), error_count, active_connections
- [ ] Metricas segmentadas por: endpoint, metodo HTTP, status code
- [ ] Todos los logs en formato JSON con campos: timestamp, level, message, correlation_id, service, context
- [ ] Middleware de correlation ID: extrae X-Correlation-ID del header, genera UUID si no existe, lo incluye en todos los logs del request
- [ ] Response incluye header X-Correlation-ID para trazabilidad
- [ ] Middleware de request logging: loguea cada request con metodo, path, status code, duracion en ms, correlation_id
- [ ] Endpoints /health/* y /metrics NO requieren autenticacion (para que Kubernetes pueda acceder)
- [ ] Endpoints /health/* y /metrics NO pasan por middleware de tenant (no tienen tenant_id)

---

## Notas Tecnicas

- **Health check de BD**: Ejecutar `SELECT 1` con timeout de 5s. Si la query se ejecuta, la conexion esta viva. Adicionalmente verificar que el pool tiene conexiones disponibles (`pool.totalCount`, `pool.idleCount`, `pool.waitingCount` de pg Pool).

- **Health check de Service Bus**: Usar `ServiceBusAdministrationClient` para verificar que el namespace es accesible. Alternativa: intentar peek de un mensaje del topic principal con timeout. NO enviar mensajes de test.

- **Health check de Azure OpenAI**: Hacer un GET al endpoint de modelos (`/openai/models`) con timeout de 5s. Si responde, la conexion esta viva. NO hacer una inference call (consume quota y es lento).

- **Metricas con prom-client**: Usar la libreria `prom-client` para exponer metricas en formato Prometheus (compatible con Grafana, Azure Monitor, etc.). Metricas clave:
  ```
  http_requests_total{method, route, status_code}  - Counter
  http_request_duration_ms{method, route}           - Histogram (P50, P95, P99)
  http_active_requests                              - Gauge
  db_pool_total_connections                         - Gauge
  db_pool_idle_connections                          - Gauge
  db_pool_waiting_requests                          - Gauge
  service_bus_messages_sent_total                   - Counter
  service_bus_messages_received_total               - Counter
  ```

- **Logger estructurado**: Usar `pino` como libreria de logging (rapido, JSON nativo). Configurar:
  ```typescript
  import pino from 'pino';
  const logger = pino({
    level: process.env.LOG_LEVEL || 'info',
    formatters: {
      level: (label) => ({ level: label }),
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
  ```

- **AsyncLocalStorage para correlation IDs**: Node.js `AsyncLocalStorage` permite propagar el correlation ID a traves de toda la cadena asincrona sin pasarlo explicitamente como parametro.
  ```typescript
  import { AsyncLocalStorage } from 'node:async_hooks';
  const correlationStore = new AsyncLocalStorage<{ correlationId: string }>();
  ```

- **Liveness check**: Extremadamente simple. Solo verifica que el event loop no esta bloqueado. Patron comun: un timer que se ejecuta cada segundo. Si el timer se retrasa mas de 5s, el event loop esta bloqueado. Para el endpoint, basta con responder 200.

- **Readiness check**: Verifica que el servidor puede servir trafico. Si la BD no esta disponible o Service Bus no esta conectado, no deberia recibir trafico. Importante: NO incluir Azure OpenAI en readiness (es un servicio de enriquecimiento, no critico para servir).

- **Seguridad**: Los endpoints de health y metrics NO requieren auth, pero DEBEN estar limitados a red interna en produccion (configurar en Kubernetes con NetworkPolicy o en el ingress).

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/health/health-check-service.ts` [POR CREAR] | CREAR | Orquesta checks en paralelo, agrega resultados |
| `packages/cloud-api/src/health/checks/database-check.ts` [POR CREAR] | CREAR | Check PostgreSQL: SELECT 1 + pool stats |
| `packages/cloud-api/src/health/checks/service-bus-check.ts` [POR CREAR] | CREAR | Check Service Bus: namespace accesible |
| `packages/cloud-api/src/health/checks/openai-check.ts` [POR CREAR] | CREAR | Check Azure OpenAI: endpoint de modelos |
| `packages/cloud-api/src/health/health-routes.ts` [POR CREAR] | CREAR | GET /health, /health/live, /health/ready |
| `packages/cloud-api/src/health/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/observability/metrics-collector.ts` [POR CREAR] | CREAR | Metricas con prom-client |
| `packages/cloud-api/src/observability/metrics-routes.ts` [POR CREAR] | CREAR | GET /metrics |
| `packages/cloud-api/src/observability/logger.ts` [POR CREAR] | CREAR | Logger pino configurado con JSON |
| `packages/cloud-api/src/observability/correlation-middleware.ts` [POR CREAR] | CREAR | Middleware X-Correlation-ID con AsyncLocalStorage |
| `packages/cloud-api/src/observability/request-logger-middleware.ts` [POR CREAR] | CREAR | Log de cada request |
| `packages/cloud-api/src/observability/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/__tests__/health/health-check-service.test.ts` [POR CREAR] | CREAR | Tests de orquestacion de checks |
| `packages/cloud-api/src/__tests__/health/checks/database-check.test.ts` [POR CREAR] | CREAR | Tests de check BD |
| `packages/cloud-api/src/__tests__/health/checks/service-bus-check.test.ts` [POR CREAR] | CREAR | Tests de check Service Bus |
| `packages/cloud-api/src/__tests__/health/checks/openai-check.test.ts` [POR CREAR] | CREAR | Tests de check OpenAI |
| `packages/cloud-api/src/__tests__/health/health-routes.test.ts` [POR CREAR] | CREAR | Tests de endpoints de health |
| `packages/cloud-api/src/__tests__/observability/metrics-collector.test.ts` [POR CREAR] | CREAR | Tests de metricas |
| `packages/cloud-api/src/__tests__/observability/correlation-middleware.test.ts` [POR CREAR] | CREAR | Tests de correlation IDs |
| `packages/cloud-api/src/__tests__/observability/request-logger-middleware.test.ts` [POR CREAR] | CREAR | Tests de request logging |
| `packages/cloud-api/src/routes/*.ts` [MODIFICAR] | MODIFICAR | Registrar health y metrics routes sin auth |
| `packages/cloud-api/src/index.ts` [MODIFICAR] | MODIFICAR | Registrar middlewares de observabilidad |
| `packages/cloud-api/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencias pino, prom-client |

</details>

---

## Tareas

### Tarea 1: Implementar health checks con checks de dependencias

**Bloqueada por**: ninguna (HIST-012 debe estar completada)

#### Branch Strategy
```
feature/HIST-050-health-observability                  <- branch de la HU
 └── feature/HIST-050-T1-health-checks                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `health-check-service.ts` que orquesta checks en paralelo contra BD, Service Bus y Azure OpenAI. Crear los checks individuales en `checks/`. Crear `health-routes.ts` con los 3 endpoints: GET /health (completo), GET /health/live (liveness), GET /health/ready (readiness). Los endpoints no requieren autenticacion.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `database-check.test.ts` - BD accesible -> retorna { name: 'database', status: 'healthy', latency_ms: N } |
| RED 2 | Escribir test: BD no accesible (timeout) -> retorna { name: 'database', status: 'unhealthy', error: 'Connection timeout' } |
| RED 3 | Escribir test: `service-bus-check.test.ts` - Service Bus accesible -> healthy |
| RED 4 | Escribir test: `openai-check.test.ts` - OpenAI accesible -> healthy |
| RED 5 | Escribir test: `health-check-service.test.ts` - todos healthy -> status 'healthy', HTTP 200 |
| RED 6 | Escribir test: BD unhealthy, otros healthy -> status 'degraded', HTTP 200 |
| RED 7 | Escribir test: todos unhealthy -> status 'unhealthy', HTTP 503 |
| RED 8 | Escribir test: GET /health/live -> 200 siempre (solo event loop) |
| RED 9 | Escribir test: GET /health/ready con BD desconectada -> 503 |
| GREEN | Implementar checks, health-check-service y routes |
| REFACTOR | Verificar timeout de checks, paralelismo, formato de respuesta |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "health"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- GET /health con BD corriendo -> healthy
- Detener BD -> GET /health -> degraded
- GET /health/live -> siempre 200
- GET /health/ready con BD detenida -> 503

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-050-T1-health-checks` desde `feature/HIST-050-health-observability`
2. **Usar skill `/brainstorming`** -> explorar patrones de health check, Kubernetes probes
3. **Entrar en plan mode** -> disenar API de checks, formato de respuesta, timeouts
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-050-health-observability`

---

### Tarea 2: Implementar metricas internas y logging estructurado

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-050-health-observability                    <- branch de la HU
 └── feature/HIST-050-T2-metrics-logging                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `metrics-collector.ts` con prom-client para recopilar metricas HTTP (requests, latencia, errores) y de infraestructura (pool BD, Service Bus). Crear `metrics-routes.ts` para exponer GET /metrics. Crear `logger.ts` con pino en formato JSON. Crear `correlation-middleware.ts` con AsyncLocalStorage para propagar correlation IDs. Crear `request-logger-middleware.ts` para loguear cada request. Registrar todos los middlewares en la aplicacion.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `metrics-collector.test.ts` - tras hacer request a la API, http_requests_total incrementa |
| RED 2 | Escribir test: request con latencia medida -> http_request_duration_ms tiene observacion |
| RED 3 | Escribir test: GET /metrics -> retorna texto en formato Prometheus |
| RED 4 | Escribir test: `correlation-middleware.test.ts` - request con header X-Correlation-ID -> response incluye mismo header |
| RED 5 | Escribir test: request sin X-Correlation-ID -> response incluye UUID generado |
| RED 6 | Escribir test: correlation ID disponible en AsyncLocalStorage dentro del handler |
| RED 7 | Escribir test: `request-logger-middleware.test.ts` - request completada -> log JSON con method, path, status, duration_ms, correlation_id |
| GREEN | Implementar metrics, logger, middlewares |
| REFACTOR | Verificar que el logger incluye correlation_id en todos los logs, limpiar formatos |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "metrics"` -> pasan
- `pnpm --filter @it-agents/cloud-api test -- --grep "correlation"` -> pasan
- `pnpm --filter @it-agents/cloud-api test -- --grep "request-logger"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Hacer varias requests a la API -> GET /metrics muestra contadores incrementados
- Verificar en stdout que los logs son JSON valido con correlation_id
- Enviar request con X-Correlation-ID: "test-123" -> response tiene mismo header

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-050-T2-metrics-logging` desde `feature/HIST-050-health-observability`
2. **Usar skill `/brainstorming`** -> explorar prom-client vs custom metrics, pino vs winston
3. **Entrar en plan mode** -> disenar metricas clave, formato de logs, propagacion de correlation ID
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-050-health-observability`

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
