# Plan de Pruebas E2E - Modulo de Alertas

**Modulo:** Alert Rules + Alert Evaluation + AI Auto-Analysis
**Version:** 1.0
**Fecha:** 2026-02-19
**Estado:** Draft

---

## Resumen

Este documento cubre los casos de prueba end-to-end para el sistema de alertas de la plataforma IT Agents. El modulo comprende:

- CRUD de reglas de alerta (`alert_rules`)
- Evaluadores de condicion: `threshold`, `absence`, `change`
- Maquina de estados de alertas: `active → resolved | acknowledged | suppressed`
- Deteccion de flapping y supresion automatica
- Auto-analisis IA via OpenCode (prompt enviado al agente)
- Notificaciones WebSocket (`new_alert`)
- Aislamiento multi-tenant via RLS

**Archivos de referencia:**
- `packages/cloud-api/src/routes/alert-rules.ts`
- `packages/cloud-api/src/routes/alerts.ts`
- `packages/cloud-api/src/services/alerts/alert-evaluation-job.ts`
- `packages/cloud-api/src/services/alerts/alert-state-machine.ts`
- `packages/cloud-api/src/services/alerts/flapping-detector.ts`
- `packages/cloud-api/src/services/alerts/alert-analysis-service.ts`
- `packages/cloud-api/src/services/alerts/analysis-prompt-builder.ts`
- `packages/cloud-api/src/services/alerts/evaluators/threshold-evaluator.ts`
- `packages/cloud-api/src/services/alerts/evaluators/absence-evaluator.ts`
- `packages/cloud-api/src/services/alerts/evaluators/change-evaluator.ts`

---

## Entorno y Prerrequisitos Globales

- PostgreSQL con schema completo aplicado (incluyendo tablas `alert_rules` y `alerts`)
- RLS habilitado en ambas tablas por `tenant_id`
- Dos tenants de prueba aprovisionados: `INTEG_TENANT_A` y `INTEG_TENANT_B`
- Al menos un agente registrado y con estado `online` por tenant
- Servidor cloud-api iniciado con `publishToServiceBus` mockeado o real
- Cliente WebSocket disponible para los tests de notificacion
- Variables de entorno de OpenCode configuradas para los tests de AI auto-analysis

---

## Indice de Casos de Prueba

| ID | Nombre | Prioridad | Categoria |
|----|--------|-----------|-----------|
| TC-ALERT-001 | Crear regla threshold minima | P0 | CRUD |
| TC-ALERT-002 | Crear regla con todos los campos | P0 | CRUD |
| TC-ALERT-003 | Validacion campos obligatorios | P0 | CRUD |
| TC-ALERT-004 | Validacion duration_seconds minimo | P1 | CRUD |
| TC-ALERT-005 | Validacion operador threshold invalido | P1 | CRUD |
| TC-ALERT-006 | Validacion analysis_prompt longitud maxima | P1 | CRUD |
| TC-ALERT-007 | Listar reglas del tenant | P0 | CRUD |
| TC-ALERT-008 | Obtener regla por ID | P0 | CRUD |
| TC-ALERT-009 | Obtener regla inexistente retorna 404 | P1 | CRUD |
| TC-ALERT-010 | Actualizar regla parcialmente | P0 | CRUD |
| TC-ALERT-011 | Deshabilitar regla via PUT | P1 | CRUD |
| TC-ALERT-012 | Eliminar regla | P0 | CRUD |
| TC-ALERT-013 | Eliminar regla inexistente retorna 404 | P1 | CRUD |
| TC-ALERT-014 | Regla global (agent_id null) | P1 | CRUD |
| TC-ALERT-015 | Threshold gt: disparo cuando metrica supera umbral | P0 | Evaluacion |
| TC-ALERT-016 | Threshold lt: disparo cuando metrica cae bajo umbral | P0 | Evaluacion |
| TC-ALERT-017 | Threshold gte: disparo en valor exactamente igual | P1 | Evaluacion |
| TC-ALERT-018 | Threshold lte: disparo en valor exactamente igual | P1 | Evaluacion |
| TC-ALERT-019 | Threshold eq: disparo solo en valor exacto | P1 | Evaluacion |
| TC-ALERT-020 | Threshold no dispara cuando condicion no se cumple | P0 | Evaluacion |
| TC-ALERT-021 | Threshold requiere persistencia en duration_seconds | P1 | Evaluacion |
| TC-ALERT-022 | Absence disparo cuando no hay datos | P0 | Evaluacion |
| TC-ALERT-023 | Absence disparo tras timeout_seconds | P0 | Evaluacion |
| TC-ALERT-024 | Absence no dispara con datos recientes | P1 | Evaluacion |
| TC-ALERT-025 | Change disparo en incremento porcentual | P0 | Evaluacion |
| TC-ALERT-026 | Change disparo en decremento porcentual | P0 | Evaluacion |
| TC-ALERT-027 | Change no dispara con cambio menor al umbral | P1 | Evaluacion |
| TC-ALERT-028 | Change sin datos previos no dispara | P1 | Evaluacion |
| TC-ALERT-029 | Disparo de alerta crea registro en alerts | P0 | Estado |
| TC-ALERT-030 | Alerta active -> resolved cuando metrica se recupera | P0 | Estado |
| TC-ALERT-031 | Alerta active -> acknowledged via POST | P0 | Estado |
| TC-ALERT-032 | Alerta acknowledged -> resolved automaticamente | P1 | Estado |
| TC-ALERT-033 | No se crea alerta duplicada si ya hay una active | P0 | Estado |
| TC-ALERT-034 | Listado de alertas con filtro por status | P1 | Filtrado |
| TC-ALERT-035 | Listado de alertas con filtro por severity | P1 | Filtrado |
| TC-ALERT-036 | Listado de alertas con filtro por agent_id | P1 | Filtrado |
| TC-ALERT-037 | Acknowledge de alerta inexistente retorna 404 | P1 | Estado |
| TC-ALERT-038 | WebSocket emite new_alert al dispararse | P0 | WebSocket |
| TC-ALERT-039 | WebSocket no emite evento en falsa recuperacion | P2 | WebSocket |
| TC-ALERT-040 | AI auto-analysis se activa con auto_analyze=true | P0 | AI Analysis |
| TC-ALERT-041 | AI analysis usa prompt personalizado si se provee | P1 | AI Analysis |
| TC-ALERT-042 | AI analysis usa prompt por defecto si no hay customizado | P1 | AI Analysis |
| TC-ALERT-043 | AI analysis respeta cooldown entre analisis | P1 | AI Analysis |
| TC-ALERT-044 | AI analysis no se activa con auto_analyze=false | P0 | AI Analysis |
| TC-ALERT-045 | analysis_command_id se almacena en alerta | P1 | AI Analysis |
| TC-ALERT-046 | Flap detection suprime alerta tras ciclos rapidos | P0 | Flapping |
| TC-ALERT-047 | Flap detection no suprime dentro del limite | P1 | Flapping |
| TC-ALERT-048 | Flap detection resetea tras ventana de tiempo | P2 | Flapping |
| TC-ALERT-049 | flap_count se incrementa en la alerta | P1 | Flapping |
| TC-ALERT-050 | Severity info: alerta creada con nivel correcto | P1 | Severidades |
| TC-ALERT-051 | Severity warning: alerta creada con nivel correcto | P1 | Severidades |
| TC-ALERT-052 | Severity critical: alerta creada con nivel correcto | P0 | Severidades |
| TC-ALERT-053 | Regla especifica de agente solo evalua ese agente | P0 | Multi-agent |
| TC-ALERT-054 | Multiples reglas sobre la misma metrica coexisten | P1 | Multi-agent |
| TC-ALERT-055 | Aislamiento: tenant A no ve alertas de tenant B | P0 | Multi-tenant |
| TC-ALERT-056 | Aislamiento: tenant A no puede eliminar regla de tenant B | P0 | Multi-tenant |
| TC-ALERT-057 | Aislamiento: acknowledge de alerta de otro tenant retorna 404 | P0 | Multi-tenant |
| TC-ALERT-058 | Evaluation job evalua todas las reglas habilitadas | P0 | Job |
| TC-ALERT-059 | Evaluation job omite reglas disabled | P1 | Job |
| TC-ALERT-060 | Evaluation job continua si una regla falla | P1 | Job |
| TC-ALERT-061 | Re-evaluacion tras modificacion de umbral de regla | P1 | Evaluacion |
| TC-ALERT-062 | Late arrival metrics con timestamps desordenados | P1 | Evaluacion |

---

## Casos de Prueba - CRUD de Reglas

### TC-ALERT-001: Crear regla threshold minima
**Prioridad:** P0
**Precondiciones:**
- Tenant A aprovisionado
- No requiere agente (agent_id opcional)

**Datos de prueba:**
```json
{
  "name": "CPU Alta",
  "metric_name": "cpu.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">", "value": 90 },
  "duration_seconds": 60,
  "severity": "critical"
}
```

**Pasos:**
1. `POST /alert-rules` con header `X-Tenant-Id: TENANT_A` y el body anterior
2. Verificar respuesta HTTP
3. Consultar BD: `SELECT * FROM alert_rules WHERE id = <id_retornado>`

**Expected Result:**
- HTTP 201
- `data.id` presente (UUID)
- `data.tenant_id = TENANT_A`
- `data.enabled = true` (default)
- `data.auto_analyze = false` (default)
- `data.agent_id = null`
- `data.analysis_prompt = null`
- BD: registro creado con `tenant_id = TENANT_A`

**Cleanup:** `DELETE FROM alert_rules WHERE tenant_id = TENANT_A`

---

### TC-ALERT-002: Crear regla con todos los campos
**Prioridad:** P0
**Precondiciones:**
- Tenant A aprovisionado
- Agente `agent-001` registrado y online

**Datos de prueba:**
```json
{
  "name": "Memoria Critica Servidor 1",
  "description": "Alerta cuando la memoria supere el 85% durante 5 minutos",
  "metric_name": "memory.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">=", "value": 85 },
  "duration_seconds": 300,
  "severity": "warning",
  "enabled": true,
  "auto_analyze": true,
  "analysis_prompt": "Analiza el uso elevado de memoria en {{metric_name}} con valor {{metric_value}}. Identifica procesos candidatos y sugiere accion.",
  "agent_id": "<agent-001-id>"
}
```

**Pasos:**
1. `POST /alert-rules` con header `X-Tenant-Id: TENANT_A` y el body anterior
2. Verificar respuesta HTTP
3. `GET /alert-rules/<id>` para confirmar persistencia de todos los campos

**Expected Result:**
- HTTP 201 en POST
- `data.description` contiene el texto enviado
- `data.auto_analyze = true`
- `data.analysis_prompt` coincide con el enviado
- `data.agent_id` = ID del agente
- HTTP 200 en GET con todos los campos presentes
- BD: `condition` almacenado como JSONB correctamente

**Cleanup:** `DELETE FROM alert_rules WHERE tenant_id = TENANT_A`

---

### TC-ALERT-003: Validacion campos obligatorios
**Prioridad:** P0
**Precondiciones:** Tenant A aprovisionado

**Datos de prueba:**
```json
// Caso A - sin name
{ "metric_name": "cpu.usage_percent", "type": "threshold", "condition": {}, "duration_seconds": 60, "severity": "info" }

// Caso B - name vacio
{ "name": "", "metric_name": "cpu.usage_percent", "type": "threshold", "condition": { "operator": ">", "value": 80 }, "duration_seconds": 60, "severity": "info" }

// Caso C - sin metric_name
{ "name": "Test", "type": "threshold", "condition": { "operator": ">", "value": 80 }, "duration_seconds": 60, "severity": "info" }

// Caso D - condition sin value (threshold)
{ "name": "Test", "metric_name": "cpu", "type": "threshold", "condition": { "operator": ">" }, "duration_seconds": 60, "severity": "info" }
```

**Pasos:**
1. `POST /alert-rules` con cada caso anterior
2. Verificar codigo de respuesta y cuerpo de error

**Expected Result:**
- Todos los casos: HTTP 400
- `error.code = "VALIDATION_ERROR"`
- `error.message` describe el campo invalido
- BD: ningun registro insertado

**Cleanup:** No requerido

---

### TC-ALERT-004: Validacion duration_seconds minimo
**Prioridad:** P1
**Precondiciones:** Tenant A aprovisionado

**Datos de prueba:**
```json
{
  "name": "Test duration",
  "metric_name": "cpu.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">", "value": 80 },
  "duration_seconds": 10,
  "severity": "info"
}
```

**Pasos:**
1. `POST /alert-rules` con `duration_seconds: 10` (minimo es 30)
2. Verificar respuesta
3. Repetir con `duration_seconds: 29` (un segundo menos del minimo)
4. Repetir con `duration_seconds: 30` (exactamente el minimo)

**Expected Result:**
- `duration_seconds: 10` → HTTP 400, `error.code = "VALIDATION_ERROR"`, mensaje menciona "30"
- `duration_seconds: 29` → HTTP 400
- `duration_seconds: 30` → HTTP 201 (valor minimo valido)

**Cleanup:** `DELETE FROM alert_rules WHERE name = 'Test duration' AND tenant_id = TENANT_A`

---

### TC-ALERT-005: Validacion operador threshold invalido
**Prioridad:** P1
**Precondiciones:** Tenant A aprovisionado

**Datos de prueba:**
```json
{
  "name": "Test operator",
  "metric_name": "cpu.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": "!=", "value": 80 },
  "duration_seconds": 60,
  "severity": "info"
}
```

**Pasos:**
1. `POST /alert-rules` con operador `"!="` (no soportado)
2. Verificar respuesta
3. Probar con `"between"` y con cadena vacia `""`

**Expected Result:**
- HTTP 400 para todos los casos
- `error.code = "VALIDATION_ERROR"`
- Operadores validos `>`, `>=`, `<`, `<=`, `==` retornan HTTP 201

**Cleanup:** No requerido

---

### TC-ALERT-006: Validacion analysis_prompt longitud maxima
**Prioridad:** P1
**Precondiciones:** Tenant A aprovisionado

**Datos de prueba:**
```json
{
  "name": "Test prompt length",
  "metric_name": "cpu.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">", "value": 80 },
  "duration_seconds": 60,
  "severity": "info",
  "auto_analyze": true,
  "analysis_prompt": "<cadena de 2001 caracteres>"
}
```

**Pasos:**
1. Construir `analysis_prompt` de exactamente 2001 caracteres
2. `POST /alert-rules` con ese payload
3. Repetir con 2000 caracteres exactos

**Expected Result:**
- 2001 caracteres → HTTP 400, `error.message` menciona "2000"
- 2000 caracteres → HTTP 201

**Cleanup:** Eliminar regla creada si aplica

---

### TC-ALERT-007: Listar reglas del tenant
**Prioridad:** P0
**Precondiciones:**
- Tenant A con 3 reglas creadas: una `threshold`, una `absence`, una `change`
- Tenant B con 2 reglas propias

**Pasos:**
1. `GET /alert-rules` con header `X-Tenant-Id: TENANT_A`
2. Verificar cantidad y campos
3. `GET /alert-rules` con header `X-Tenant-Id: TENANT_B`

**Expected Result:**
- Tenant A: HTTP 200, `data` array de longitud 3
- Cada regla contiene `id`, `name`, `type`, `condition`, `enabled`, `auto_analyze`
- Tenant B: HTTP 200, `data` array de longitud 2
- Las reglas de tenant B no aparecen en la respuesta de tenant A

**Cleanup:** Eliminar reglas de prueba

---

### TC-ALERT-008: Obtener regla por ID
**Prioridad:** P0
**Precondiciones:** Regla `rule-abc` creada para tenant A

**Pasos:**
1. `GET /alert-rules/<rule-abc-id>` con header `X-Tenant-Id: TENANT_A`
2. Verificar todos los campos del objeto retornado

**Expected Result:**
- HTTP 200
- `data.id` = ID solicitado
- `data.condition` es objeto JSONB deserializado (no string)
- `data.created_at` y `data.updated_at` presentes en formato ISO 8601

**Cleanup:** No requerido

---

### TC-ALERT-009: Obtener regla inexistente retorna 404
**Prioridad:** P1
**Precondiciones:** Tenant A aprovisionado

**Datos de prueba:** UUID inexistente `00000000-0000-0000-0000-ffffffffffff`

**Pasos:**
1. `GET /alert-rules/00000000-0000-0000-0000-ffffffffffff` con header `X-Tenant-Id: TENANT_A`

**Expected Result:**
- HTTP 404
- `error.code = "NOT_FOUND"`

**Cleanup:** No requerido

---

### TC-ALERT-010: Actualizar regla parcialmente
**Prioridad:** P0
**Precondiciones:** Regla threshold creada para tenant A

**Datos de prueba:**
```json
{ "name": "CPU Alta Actualizada", "duration_seconds": 120 }
```

**Pasos:**
1. Crear regla con nombre "CPU Alta Original", `duration_seconds: 60`
2. `PUT /alert-rules/<id>` con el body anterior
3. `GET /alert-rules/<id>` para confirmar cambios

**Expected Result:**
- HTTP 200 en PUT
- `data.name = "CPU Alta Actualizada"`
- `data.duration_seconds = 120`
- Los demas campos no cambian (tipo, condicion, severity, etc.)
- `data.updated_at` es posterior a `data.created_at`

**Cleanup:** Eliminar regla

---

### TC-ALERT-011: Deshabilitar regla via PUT
**Prioridad:** P1
**Precondiciones:** Regla habilitada (`enabled: true`) para tenant A

**Datos de prueba:**
```json
{ "enabled": false }
```

**Pasos:**
1. Crear regla con `enabled: true`
2. `PUT /alert-rules/<id>` con `{ "enabled": false }`
3. Verificar que el job de evaluacion no procesa la regla en el siguiente ciclo

**Expected Result:**
- HTTP 200
- `data.enabled = false`
- En la siguiente ejecucion del `AlertEvaluationJob.evaluate()`, la regla no genera nuevas alertas aunque la metrica supere el umbral

**Cleanup:** Eliminar regla

---

### TC-ALERT-012: Eliminar regla
**Prioridad:** P0
**Precondiciones:** Regla existente para tenant A

**Pasos:**
1. Crear regla y registrar `<id>`
2. `DELETE /alert-rules/<id>` con header `X-Tenant-Id: TENANT_A`
3. `GET /alert-rules/<id>` para confirmar eliminacion

**Expected Result:**
- HTTP 204 en DELETE (sin body)
- HTTP 404 en GET posterior
- BD: registro no existe en `alert_rules`

**Cleanup:** No requerido (ya eliminado)

---

### TC-ALERT-013: Eliminar regla inexistente retorna 404
**Prioridad:** P1
**Precondiciones:** Tenant A aprovisionado

**Pasos:**
1. `DELETE /alert-rules/00000000-0000-0000-0000-ffffffffffff` con header `X-Tenant-Id: TENANT_A`

**Expected Result:**
- HTTP 404
- `error.code = "NOT_FOUND"`

**Cleanup:** No requerido

---

### TC-ALERT-014: Regla global con agent_id null
**Prioridad:** P1
**Precondiciones:** Tenant A con multiples agentes online

**Datos de prueba:**
```json
{
  "name": "Disco global critico",
  "metric_name": "disk.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">", "value": 95 },
  "duration_seconds": 60,
  "severity": "critical"
}
```

**Pasos:**
1. `POST /alert-rules` sin campo `agent_id`
2. Verificar que `agent_id` queda como null en la respuesta y en BD

**Expected Result:**
- HTTP 201
- `data.agent_id = null`
- BD: `agent_id IS NULL`
- Nota: evaluacion para todos los agentes es mejora futura (el job actual hace early return si `agent_id` es null)

**Cleanup:** Eliminar regla

---

## Casos de Prueba - Evaluacion Threshold

### TC-ALERT-015: Threshold gt: disparo cuando metrica supera umbral
**Prioridad:** P0
**Precondiciones:**
- Tenant A con agente `agent-001` online
- Regla: `metric_name: "cpu.usage_percent"`, operator `">"`, value `90`, `duration_seconds: 60`
- Metricas insertadas en BD para los ultimos 60 segundos con valores `[92, 94, 91]`

**Datos de prueba:**
```sql
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (TENANT_A, 'agent-001', 'cpu.usage_percent', 92, now() - interval '50 seconds'),
  (TENANT_A, 'agent-001', 'cpu.usage_percent', 94, now() - interval '30 seconds'),
  (TENANT_A, 'agent-001', 'cpu.usage_percent', 91, now() - interval '10 seconds');
```

**Pasos:**
1. Insertar metricas con valores por encima del umbral
2. Ejecutar `AlertEvaluationJob.evaluate()`
3. Verificar tabla `alerts`

**Expected Result:**
- Registro en `alerts` con `status = "active"`, `severity = "critical"`, `metric_value = 91` (valor mas reciente)
- `threshold_value = 90`
- `message` menciona el nombre de la regla y la metrica
- `fired_at` presente

**Cleanup:** `DELETE FROM alerts WHERE tenant_id = TENANT_A; DELETE FROM metrics WHERE tenant_id = TENANT_A`

---

### TC-ALERT-016: Threshold lt: disparo cuando metrica cae bajo umbral
**Prioridad:** P0
**Precondiciones:**
- Regla: `metric_name: "disk.free_gb"`, operator `"<"`, value `10`, `duration_seconds: 60`
- Metricas con valores `[8, 7, 6]` todos por debajo de 10

**Datos de prueba:**
```sql
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (TENANT_A, 'agent-001', 'disk.free_gb', 8, now() - interval '50 seconds'),
  (TENANT_A, 'agent-001', 'disk.free_gb', 7, now() - interval '30 seconds'),
  (TENANT_A, 'agent-001', 'disk.free_gb', 6, now() - interval '10 seconds');
```

**Pasos:**
1. Insertar metricas por debajo del umbral
2. Ejecutar `AlertEvaluationJob.evaluate()`
3. Verificar tabla `alerts`

**Expected Result:**
- Alerta en estado `active` creada
- `metric_value = 6` (mas reciente), `threshold_value = 10`
- `emitAlertFired` llamado una vez

**Cleanup:** Eliminar metricas y alertas de prueba

---

### TC-ALERT-017: Threshold gte: disparo en valor exactamente igual al umbral
**Prioridad:** P1
**Precondiciones:**
- Regla con operator `">="`, value `80`
- Metricas con valor exactamente `[80, 80, 80]`

**Pasos:**
1. Insertar metricas con valor exacto al umbral
2. Ejecutar evaluacion
3. Verificar si se dispara la alerta

**Expected Result:**
- Alerta `active` creada (80 >= 80 es verdadero)
- Con operator `">"` el mismo escenario NO dispara la alerta

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-018: Threshold lte: disparo en valor exactamente igual al umbral
**Prioridad:** P1
**Precondiciones:**
- Regla con operator `"<="`, value `50`
- Metricas con valor exactamente `[50, 50, 50]`

**Pasos:**
1. Insertar metricas con valor exacto al umbral
2. Ejecutar evaluacion

**Expected Result:**
- Alerta `active` creada (50 <= 50 es verdadero)
- Con operator `"<"` el mismo escenario NO dispara la alerta

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-019: Threshold eq: disparo solo en valor exacto
**Prioridad:** P1
**Precondiciones:**
- Regla con operator `"=="`, value `100`

**Datos de prueba:**
```
Caso A: metricas [100, 100, 100] → dispara
Caso B: metricas [99, 100, 101] → NO dispara (evaluateThreshold requiere ALL match)
Caso C: metricas [100, 100, 99]  → NO dispara
```

**Pasos:**
1. Ejecutar evaluacion para cada caso
2. Verificar estado de la tabla `alerts`

**Expected Result:**
- Solo Caso A genera alerta `active`
- Casos B y C: ningun registro en `alerts`

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-020: Threshold no dispara cuando condicion no se cumple
**Prioridad:** P0
**Precondiciones:**
- Regla: operator `">"`, value `90`
- Metricas con valores `[70, 75, 80]` (todos por debajo del umbral)

**Pasos:**
1. Insertar metricas por debajo del umbral
2. Ejecutar `AlertEvaluationJob.evaluate()`
3. Verificar tabla `alerts`

**Expected Result:**
- Ningun registro en `alerts` para esta regla
- `emitAlertFired` NO llamado

**Cleanup:** Eliminar metricas de prueba

---

### TC-ALERT-021: Threshold requiere persistencia en duration_seconds
**Prioridad:** P1
**Precondiciones:**
- Regla: operator `">"`, value `90`, `duration_seconds: 300` (5 minutos)
- Solo una metrica reciente a 250 segundos atras (fuera de la ventana de evaluacion)

**Datos de prueba:**
```sql
-- Solo una metrica, pero fuera de la ventana de 300s
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES (TENANT_A, 'agent-001', 'cpu.usage_percent', 95, now() - interval '10 seconds');
-- (Solo el punto de los ultimos 10s; el job consulta los ultimos duration_seconds)
```

**Pasos:**
1. Insertar metrica con valor violando umbral, pero que el job solo encuentra 1 punto donde `allMatch = true`
2. Ejecutar evaluacion con solo la metrica de los ultimos 10 segundos (dentro de ventana 300s)
3. Comparar con escenario donde hay metricas consistentes durante toda la ventana

**Expected Result:**
- Con un solo punto en la ventana de 300s y valor 95 > 90: el evaluador retorna `triggered: true` (todos los puntos encontrados cumplen la condicion)
- Con un punto en ventana de 300s con valor 85 < 90: `triggered: false`
- El numero de puntos no es relevante; lo que importa es que todos los puntos encontrados en la ventana cumplan la condicion

**Cleanup:** Eliminar datos de prueba

---

## Casos de Prueba - Evaluacion Absence

### TC-ALERT-022: Absence disparo cuando no hay datos previos
**Prioridad:** P0
**Precondiciones:**
- Regla: `type: "absence"`, `condition: { "timeout_seconds": 300 }`, agente `agent-001`
- NO hay ninguna metrica registrada para ese agente y metrica

**Pasos:**
1. Llamar `evaluateAbsence(300, null, now)`
2. Verificar resultado

**Expected Result:**
- `{ triggered: true }` cuando `lastMetricAt = null`
- Alerta creada con `status = "active"`

**Cleanup:** Eliminar alerta generada

---

### TC-ALERT-023: Absence disparo tras timeout_seconds
**Prioridad:** P0
**Precondiciones:**
- Regla: `type: "absence"`, `timeout_seconds: 300`
- Ultima metrica registrada hace 301 segundos

**Datos de prueba:**
```
lastMetricAt = now - 301 segundos
timeout_seconds = 300
now = tiempo actual
```

**Pasos:**
1. Registrar ultima metrica con timestamp `now - 301s`
2. Ejecutar evaluacion con `now` actual
3. Verificar tabla `alerts`

**Expected Result:**
- `elapsed = 301000ms > 300000ms` → `triggered: true`
- Alerta `active` creada
- Con `lastMetricAt = now - 299s`: `triggered: false`, no se crea alerta

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-024: Absence no dispara con datos recientes
**Prioridad:** P1
**Precondiciones:**
- Regla absence con `timeout_seconds: 60`
- Metrica registrada hace 30 segundos

**Pasos:**
1. Insertar metrica con `recorded_at = now - 30s`
2. Ejecutar evaluacion

**Expected Result:**
- `elapsed = 30000ms < 60000ms` → `triggered: false`
- Ningun registro en `alerts` para esta regla
- Si existia una alerta active previa, permanece sin cambios (no se resuelve por el evaluador de absence directamente)

**Cleanup:** Eliminar datos de prueba

---

## Casos de Prueba - Evaluacion Change

### TC-ALERT-025: Change disparo en incremento porcentual
**Prioridad:** P0
**Precondiciones:**
- Regla: `type: "change"`, `condition: { "change_percent": 50, "direction": "increase" }`
- Valor previo `100`, valor actual `160` (60% de incremento)

**Datos de prueba:**
```
previous = { value: 100, timestamp: "2026-02-19T10:00:00Z" }
current  = { value: 160, timestamp: "2026-02-19T10:01:00Z" }
condition = { change_percent: 50, direction: "increase" }
```

**Pasos:**
1. Llamar `evaluateChange(condition, previous, current)`
2. Verificar resultado

**Expected Result:**
- `pctChange = |160-100|/100 * 100 = 60%`
- `60 >= 50` → `triggered: true`
- `previousValue = 100`, `currentValue = 160`

**Cleanup:** No requerido (prueba unitaria del evaluador)

---

### TC-ALERT-026: Change disparo en decremento porcentual
**Prioridad:** P0
**Precondiciones:**
- Regla: `condition: { "change_percent": 30, "direction": "decrease" }`
- Valor previo `200`, valor actual `130` (35% de decremento)

**Pasos:**
1. Llamar `evaluateChange` con los valores anteriores
2. Verificar `triggered`

**Expected Result:**
- `pctChange = |130-200|/200 * 100 = 35%`
- `35 >= 30` → `triggered: true`

**Cleanup:** No requerido

---

### TC-ALERT-027: Change no dispara con cambio menor al umbral
**Prioridad:** P1
**Precondiciones:**
- Regla: `condition: { "change_percent": 50 }`
- Valor previo `100`, valor actual `130` (30% de cambio)

**Pasos:**
1. Llamar `evaluateChange` con cambio del 30%

**Expected Result:**
- `30 < 50` → `triggered: false`

**Cleanup:** No requerido

---

### TC-ALERT-028: Change sin datos previos no dispara
**Prioridad:** P1
**Precondiciones:** `previous = null`

**Pasos:**
1. Llamar `evaluateChange(condition, null, current)`

**Expected Result:**
- `triggered: false` (no se puede calcular cambio sin punto previo)

**Cleanup:** No requerido

---

## Casos de Prueba - Estado de Alertas

### TC-ALERT-029: Disparo de alerta crea registro en alerts
**Prioridad:** P0
**Precondiciones:**
- Regla threshold con `severity: "critical"` para agente `agent-001`
- Metricas violando umbral durante `duration_seconds`

**Pasos:**
1. Insertar metricas que violan la condicion
2. Ejecutar `AlertEvaluationJob.evaluate()`
3. `GET /alerts` con header `X-Tenant-Id: TENANT_A`

**Expected Result:**
- HTTP 200
- `data[0].status = "active"`
- `data[0].severity = "critical"`
- `data[0].metric_name` coincide con la regla
- `data[0].metric_value` es el valor mas reciente de las metricas
- `data[0].threshold_value` coincide con el valor en la condicion
- `data[0].fired_at` presente, `data[0].resolved_at = null`
- `data[0].flap_count = 0`
- BD: registro en `alerts` con `tenant_id = TENANT_A`

**Cleanup:** Eliminar alertas y metricas de prueba

---

### TC-ALERT-030: Alerta active a resolved cuando metrica se recupera
**Prioridad:** P0
**Precondiciones:**
- Alerta `active` existente para regla threshold `cpu > 90`
- Agente `agent-001`

**Pasos:**
1. Crear alerta `active` (via job de evaluacion con metricas altas)
2. Actualizar metricas a valores normales (por ejemplo `[60, 65, 70]`)
3. Ejecutar `AlertEvaluationJob.evaluate()` de nuevo
4. `GET /alerts/<alert-id>`

**Expected Result:**
- `data.status = "resolved"`
- `data.resolved_at` presente en formato ISO 8601
- BD: `status = 'resolved'`, `resolved_at IS NOT NULL`
- No se crea nueva alerta duplicada

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-031: Alerta active a acknowledged via POST
**Prioridad:** P0
**Precondiciones:**
- Alerta `active` con ID conocido en tenant A

**Pasos:**
1. `POST /alerts/<alert-id>/acknowledge` con header `X-Tenant-Id: TENANT_A`
2. `GET /alerts/<alert-id>` para verificar estado

**Expected Result:**
- HTTP 200 en POST
- `data.status = "acknowledged"`
- `data.acknowledged_at` presente
- `data.acknowledged_by` puede ser el usuario autenticado o un valor de sistema
- BD: `status = 'acknowledged'`, `acknowledged_at IS NOT NULL`

**Cleanup:** Eliminar alerta de prueba

---

### TC-ALERT-032: Alerta acknowledged a resolved automaticamente
**Prioridad:** P1
**Precondiciones:**
- Alerta en estado `acknowledged`
- La metrica se recupera (valores por debajo del umbral)

**Pasos:**
1. Crear alerta y hacer acknowledge
2. Insertar metricas normales
3. Ejecutar `AlertEvaluationJob.evaluate()`
4. `GET /alerts/<alert-id>`

**Expected Result:**
- `data.status = "resolved"` (la maquina de estados permite `acknowledged -> resolved`)
- `data.resolved_at` presente

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-033: No se crea alerta duplicada si ya hay una active
**Prioridad:** P0
**Precondiciones:**
- Alerta `active` ya existente para la regla R1 y agente `agent-001`
- Metricas continuan violando el umbral

**Pasos:**
1. Verificar que existe exactamente 1 alerta `active` para la regla
2. Ejecutar `AlertEvaluationJob.evaluate()` dos veces mas
3. Contar registros en `alerts` para esa regla

**Expected Result:**
- Sigue habiendo exactamente 1 alerta en estado `active`
- `emitAlertFired` NO se llama en las ejecuciones adicionales
- BD: `SELECT COUNT(*) FROM alerts WHERE rule_id = <R1> AND status = 'active'` = 1

**Cleanup:** Eliminar datos de prueba

---

## Casos de Prueba - Filtrado de Alertas

### TC-ALERT-034: Listado de alertas con filtro por status
**Prioridad:** P1
**Precondiciones:**
- Tenant A con 3 alertas: 2 `active`, 1 `resolved`

**Pasos:**
1. `GET /alerts?status=active` con `X-Tenant-Id: TENANT_A`
2. `GET /alerts?status=resolved` con `X-Tenant-Id: TENANT_A`
3. `GET /alerts` sin filtro

**Expected Result:**
- `?status=active` → 2 alertas
- `?status=resolved` → 1 alerta
- Sin filtro → 3 alertas

**Cleanup:** Eliminar alertas de prueba

---

### TC-ALERT-035: Listado de alertas con filtro por severity
**Prioridad:** P1
**Precondiciones:**
- Tenant A con 3 alertas: `severity: "info"`, `severity: "warning"`, `severity: "critical"`

**Pasos:**
1. `GET /alerts?severity=critical` con `X-Tenant-Id: TENANT_A`
2. `GET /alerts?severity=warning`
3. `GET /alerts?severity=info`

**Expected Result:**
- Cada query retorna exactamente 1 alerta con la severidad correcta

**Cleanup:** Eliminar alertas de prueba

---

### TC-ALERT-036: Listado de alertas con filtro por agent_id
**Prioridad:** P1
**Precondiciones:**
- Tenant A con 4 alertas: 2 de `agent-001`, 2 de `agent-002`

**Pasos:**
1. `GET /alerts?agent_id=<agent-001-id>` con `X-Tenant-Id: TENANT_A`

**Expected Result:**
- HTTP 200, `data` con 2 alertas pertenecientes a `agent-001`
- Ninguna alerta de `agent-002` en la respuesta

**Cleanup:** Eliminar alertas de prueba

---

### TC-ALERT-037: Acknowledge de alerta inexistente retorna 404
**Prioridad:** P1
**Precondiciones:** Tenant A aprovisionado

**Pasos:**
1. `POST /alerts/00000000-0000-0000-0000-ffffffffffff/acknowledge` con `X-Tenant-Id: TENANT_A`

**Expected Result:**
- HTTP 404
- `error.code = "NOT_FOUND"`

**Cleanup:** No requerido

---

## Casos de Prueba - WebSocket

### TC-ALERT-038: WebSocket emite new_alert al dispararse
**Prioridad:** P0
**Precondiciones:**
- Cliente WebSocket conectado y suscrito al canal del tenant A
- Regla threshold configurada para agente `agent-001`
- Metricas que violan el umbral preparadas

**Pasos:**
1. Conectar cliente WebSocket al endpoint del servidor
2. Suscribir al canal de tenant A (si aplica autenticacion de WS)
3. Insertar metricas que violan el umbral
4. Ejecutar `AlertEvaluationJob.evaluate()`
5. Escuchar eventos en el cliente WebSocket durante 5 segundos

**Expected Result:**
- Cliente WS recibe exactamente 1 evento de tipo `new_alert`
- El payload del evento contiene:
  - `alert.id` (UUID)
  - `alert.status = "active"`
  - `alert.severity` coincide con la regla
  - `alert.metric_name` coincide con la regla
  - `rule.id` del objeto regla incluido
- El evento llega en menos de 2 segundos tras la evaluacion

**Cleanup:** Desconectar cliente WS; eliminar datos de prueba

---

### TC-ALERT-039: WebSocket no emite evento en recuperacion automatica
**Prioridad:** P2
**Precondiciones:**
- Alerta `active` existente
- Metricas que se recuperan (valores normales)

**Pasos:**
1. Conectar cliente WebSocket
2. Insertar metricas normales
3. Ejecutar `AlertEvaluationJob.evaluate()` (auto-resolve)
4. Escuchar eventos durante 5 segundos

**Expected Result:**
- Cliente WS NO recibe evento `new_alert` adicional
- La resolucion automatica no emite evento por WebSocket (solo el disparo inicial lo hace)
- La alerta en BD pasa a `resolved`

**Cleanup:** Desconectar WS; eliminar datos

---

## Casos de Prueba - AI Auto-Analysis

### TC-ALERT-040: AI auto-analysis se activa con auto_analyze=true
**Prioridad:** P0
**Precondiciones:**
- Regla con `auto_analyze: true`, `analysis_prompt: null` (usa prompt por defecto)
- `sendCommand` configurado (mock o real via Azure Service Bus)
- Alerta disparada

**Pasos:**
1. Crear regla con `auto_analyze: true`
2. Disparar alerta (metricas violando umbral + evaluacion)
3. Verificar que `AlertAnalysisService.onAlertFired` fue invocado
4. Verificar llamada a `sendCommand`
5. Verificar BD en tabla `alerts` y `alert_rules`

**Expected Result:**
- `sendCommand` llamado con `type: "run_prompt"`
- Payload contiene `prompt` generado por `buildAnalysisPrompt`
- Payload contiene `source: "alert_analysis"`, `alert_id`, `rule_id`
- `alert_rules.last_analysis_at` actualizado
- `alerts.analysis_command_id` almacenado con el ID del comando

**Cleanup:** Eliminar regla, alerta y comando de prueba

---

### TC-ALERT-041: AI analysis usa prompt personalizado si se provee
**Prioridad:** P1
**Precondiciones:**
- Regla con `auto_analyze: true`, `analysis_prompt: "Diagnostica {{metric_name}} = {{metric_value}}. Root cause?"`

**Pasos:**
1. Disparar alerta para esa regla
2. Capturar el prompt enviado en `sendCommand`

**Expected Result:**
- El prompt enviado al agente es `"Diagnostica cpu.usage_percent = 95. Root cause?"` (con placeholders sustituidos)
- NO se usa el prompt por defecto del sistema
- `{{alert_name}}`, `{{condition}}`, `{{duration}}` tambien se sustituyen si aparecen en el template

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-042: AI analysis usa prompt por defecto si no hay customizado
**Prioridad:** P1
**Precondiciones:**
- Regla con `auto_analyze: true`, `analysis_prompt: null`

**Pasos:**
1. Disparar alerta
2. Capturar prompt enviado en `sendCommand`

**Expected Result:**
- El prompt enviado contiene la estructura por defecto:
  - Menciona el nombre de la alerta
  - Incluye `Metric:`, `Condition:`, `Duration:`, `Current value:`
  - Solicita "Likely root cause", "Impact assessment", "Recommended actions"
- Los placeholders `{{alert_name}}`, `{{metric_name}}`, etc. estan sustituidos con valores reales

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-043: AI analysis respeta cooldown entre analisis
**Prioridad:** P1
**Precondiciones:**
- Regla con `auto_analyze: true`
- `last_analysis_at` seteado a `now - 5 minutos` (dentro del cooldown de 15 minutos)

**Pasos:**
1. Crear regla con `last_analysis_at` reciente (menos de 15 minutos)
2. Disparar segunda alerta para la misma regla
3. Verificar si `sendCommand` es invocado

**Expected Result:**
- `sendCommand` NO es llamado (cooldown activo)
- Log de nivel `info` con mensaje indicando cooldown activo
- `alerts.analysis_command_id` permanece `null` para la segunda alerta

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-044: AI analysis no se activa con auto_analyze=false
**Prioridad:** P0
**Precondiciones:**
- Regla con `auto_analyze: false`

**Pasos:**
1. Disparar alerta para la regla
2. Verificar si `sendCommand` es invocado

**Expected Result:**
- `sendCommand` NO es llamado
- `alerts.analysis_command_id = null`
- `alert_rules.last_analysis_at` no cambia

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-045: analysis_command_id se almacena en alerta
**Prioridad:** P1
**Precondiciones:**
- `sendCommand` retorna `{ id: "cmd-uuid-123" }`
- Regla con `auto_analyze: true`

**Pasos:**
1. Mockear `sendCommand` para retornar `{ id: "cmd-uuid-123" }`
2. Disparar alerta y ejecutar analisis
3. `GET /alerts/<alert-id>`

**Expected Result:**
- `data.analysis_command_id = "cmd-uuid-123"`
- `data.analyzed_at` o `data.ai_analysis` puede estar pendiente (el resultado llega de forma asincrona via handler)
- BD: `analysis_command_id = 'cmd-uuid-123'`

**Cleanup:** Eliminar datos de prueba

---

## Casos de Prueba - Flap Detection

### TC-ALERT-046: Flap detection suprime alerta tras ciclos rapidos
**Prioridad:** P0
**Precondiciones:**
- `FlappingDetector` configurado con `maxTransitions: 3`, `windowMs: 30 * 60 * 1000`
- Regla threshold para agente `agent-001`

**Pasos:**
1. Registrar 4 transiciones para la misma `alertKey` dentro de la ventana de 30 minutos:
   ```
   detector.recordTransition("tenant-A:rule-R1:agent-001")  // x4 en < 30 min
   ```
2. Llamar `detector.isFlapping("tenant-A:rule-R1:agent-001")`
3. Verificar que la alerta pasa a estado `suppressed`

**Expected Result:**
- `isFlapping()` retorna `true` cuando `recent.length > maxTransitions` (> 3 = 4 o mas)
- La alerta se crea con `status = "suppressed"` en vez de `"active"`
- `alerts.flap_count` refleja el numero de transiciones registradas

**Cleanup:** Eliminar alerta de prueba

---

### TC-ALERT-047: Flap detection no suprime dentro del limite
**Prioridad:** P1
**Precondiciones:**
- `FlappingDetector` con `maxTransitions: 3`
- Solo 3 transiciones registradas (igual al limite, no supera)

**Pasos:**
1. Registrar exactamente 3 transiciones
2. Llamar `isFlapping()`

**Expected Result:**
- `recent.length = 3`, `3 > 3` es `false` → `isFlapping()` retorna `false`
- La alerta NO se suprime; se mantiene en estado `active`

**Cleanup:** No requerido

---

### TC-ALERT-048: Flap detection resetea tras ventana de tiempo
**Prioridad:** P2
**Precondiciones:**
- `FlappingDetector` con `windowMs: 100` (100ms para test rapido)
- 4 transiciones registradas

**Pasos:**
1. Registrar 4 transiciones en el detector
2. Esperar 150ms (ventana expirada)
3. Llamar `isFlapping()`

**Expected Result:**
- `isFlapping()` retorna `false` (todos los timestamps son anteriores al cutoff)
- El estado interno del detector limpia los timestamps expirados

**Cleanup:** No requerido

---

### TC-ALERT-049: flap_count se incrementa en la alerta
**Prioridad:** P1
**Precondiciones:**
- Alerta que ha ciclado activo/resuelto varias veces

**Pasos:**
1. Disparar alerta (active)
2. Recuperar metrica (resolved)
3. Volver a disparar (active de nuevo)
4. Consultar `alerts.flap_count`

**Expected Result:**
- `flap_count` incrementa con cada ciclo activo-resuelto
- Si se alcanzan 4+ transiciones en 30 minutos: `status = "suppressed"`

**Cleanup:** Eliminar datos de prueba

---

## Casos de Prueba - Severidades

### TC-ALERT-050: Severity info: alerta creada con nivel correcto
**Prioridad:** P1
**Precondiciones:** Regla con `severity: "info"`

**Pasos:**
1. Disparar alerta para la regla con severity info
2. `GET /alerts` para tenant A

**Expected Result:**
- `data[0].severity = "info"`
- BD: `severity = 'info'`

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-051: Severity warning: alerta creada con nivel correcto
**Prioridad:** P1
**Precondiciones:** Regla con `severity: "warning"`

**Pasos:**
1. Disparar alerta para la regla con severity warning
2. Verificar campo en respuesta y BD

**Expected Result:**
- `data[0].severity = "warning"`

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-052: Severity critical: alerta creada con nivel correcto
**Prioridad:** P0
**Precondiciones:** Regla con `severity: "critical"`

**Pasos:**
1. Disparar alerta para la regla con severity critical
2. Verificar campo en respuesta, BD y payload WebSocket

**Expected Result:**
- `data[0].severity = "critical"`
- Evento WebSocket `new_alert` incluye `severity: "critical"`

**Cleanup:** Eliminar datos de prueba

---

## Casos de Prueba - Multi-Agent

### TC-ALERT-053: Regla especifica de agente solo evalua ese agente
**Prioridad:** P0
**Precondiciones:**
- Tenant A con dos agentes: `agent-001` y `agent-002`
- Regla R1 con `agent_id = "agent-001"` y threshold `cpu > 90`
- Metricas: `agent-001` tiene cpu=95, `agent-002` tiene cpu=95

**Pasos:**
1. Insertar metricas de cpu=95 para ambos agentes
2. Ejecutar `AlertEvaluationJob.evaluate()`
3. Consultar alertas generadas

**Expected Result:**
- Solo se crea 1 alerta con `agent_id = "agent-001"`
- No se genera alerta para `agent-002` (la regla no le aplica)
- BD: `SELECT COUNT(*) FROM alerts WHERE rule_id = R1` = 1

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-054: Multiples reglas sobre la misma metrica coexisten
**Prioridad:** P1
**Precondiciones:**
- Tenant A, agente `agent-001`
- Regla R1: `cpu > 90`, severity `critical`
- Regla R2: `cpu > 80`, severity `warning`
- Metricas de cpu=85 (viola R2 pero no R1)

**Pasos:**
1. Crear ambas reglas para el mismo agente y metrica
2. Insertar metricas con valor 85
3. Ejecutar evaluacion

**Expected Result:**
- Se crea alerta `warning` para R2 (85 > 80 es true)
- NO se crea alerta `critical` para R1 (85 > 90 es false)
- Con metricas de valor 95: se crean ambas alertas simultaneamente

**Cleanup:** Eliminar datos de prueba

---

## Casos de Prueba - Aislamiento Multi-Tenant

### TC-ALERT-055: Tenant A no ve alertas de tenant B
**Prioridad:** P0
**Precondiciones:**
- Tenant A con 2 alertas activas
- Tenant B con 3 alertas activas

**Pasos:**
1. `GET /alerts` con `X-Tenant-Id: TENANT_A`
2. `GET /alerts` con `X-Tenant-Id: TENANT_B`

**Expected Result:**
- Tenant A recibe exactamente 2 alertas (solo las suyas)
- Tenant B recibe exactamente 3 alertas (solo las suyas)
- Ninguna alerta de B aparece en la respuesta de A y viceversa
- RLS de PostgreSQL garantiza el aislamiento a nivel de BD

**Cleanup:** Eliminar alertas de prueba

---

### TC-ALERT-056: Tenant A no puede eliminar regla de tenant B
**Prioridad:** P0
**Precondiciones:**
- Regla R_B creada para tenant B, con ID conocido

**Pasos:**
1. `DELETE /alert-rules/<R_B-id>` con header `X-Tenant-Id: TENANT_A`

**Expected Result:**
- HTTP 404 (la regla no existe en el contexto de tenant A por RLS)
- La regla de tenant B permanece intacta en BD

**Cleanup:** Eliminar regla de prueba de tenant B

---

### TC-ALERT-057: Acknowledge de alerta de otro tenant retorna 404
**Prioridad:** P0
**Precondiciones:**
- Alerta `alert-B` activa en tenant B, con ID conocido

**Pasos:**
1. `POST /alerts/<alert-B-id>/acknowledge` con header `X-Tenant-Id: TENANT_A`

**Expected Result:**
- HTTP 404 (el findAlert con tenant A no encuentra la alerta de tenant B)
- La alerta de tenant B permanece en estado `active`
- BD: `acknowledged_at IS NULL` en la alerta de tenant B

**Cleanup:** Eliminar alerta de prueba de tenant B

---

## Casos de Prueba - Evaluation Job

### TC-ALERT-058: Evaluation job evalua todas las reglas habilitadas
**Prioridad:** P0
**Precondiciones:**
- Tenant A con 3 reglas habilitadas para 3 agentes distintos
- Metricas violando umbral para los 3 agentes

**Pasos:**
1. Crear 3 reglas con `enabled: true`
2. Insertar metricas violando cada condicion
3. Ejecutar `AlertEvaluationJob.evaluate()` una vez
4. Contar alertas generadas

**Expected Result:**
- Exactamente 3 alertas creadas (una por regla/agente)
- `emitAlertFired` llamado 3 veces
- Log de nivel `info` por cada alerta disparada

**Cleanup:** Eliminar reglas, metricas y alertas

---

### TC-ALERT-059: Evaluation job omite reglas disabled
**Prioridad:** P1
**Precondiciones:**
- Tenant A con 2 reglas: R1 (`enabled: true`), R2 (`enabled: false`)
- Metricas violando ambas condiciones

**Pasos:**
1. Insertar metricas que violan ambas reglas
2. Ejecutar `AlertEvaluationJob.evaluate()`
3. Consultar alertas generadas

**Expected Result:**
- Solo se crea alerta para R1
- No se crea alerta para R2
- `listEnabledRules` filtra por `enabled = true`

**Cleanup:** Eliminar datos de prueba

---

### TC-ALERT-060: Evaluation job continua si una regla falla
**Prioridad:** P1
**Precondiciones:**
- 3 reglas: R1 (valida), R2 (agente inexistente → error de BD), R3 (valida)
- `queryMetrics` lanza excepcion para R2

**Pasos:**
1. Configurar mock de `queryMetrics` para lanzar error en segunda invocacion
2. Ejecutar `AlertEvaluationJob.evaluate()`
3. Verificar alertas generadas y logs

**Expected Result:**
- R1 genera alerta correctamente
- R2 falla con log de nivel `error`: `"Error evaluating alert rule"` con `rule_id` de R2
- R3 se evalua correctamente despues del error de R2
- El job NO aborta al fallar una regla individual
- Ningun crash del proceso

**Cleanup:** Eliminar datos de prueba

---

## Casos de Prueba - Re-evaluacion y Late Arrival

### TC-ALERT-061: Re-evaluacion tras modificacion de umbral de regla
**Prioridad:** P1
**Precondiciones:**
- Tenant A con agente `agent-001` online
- Regla R1: `metric_name: "cpu.usage_percent"`, operator `">"`, value `80`, `duration_seconds: 60`
- Alerta `active` existente generada por R1 (metricas actuales con valor 85, que supera el umbral de 80)

**Datos de prueba:**
```sql
-- Metricas actuales que violan el umbral original (80) pero NO el nuevo umbral (90)
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (TENANT_A, 'agent-001', 'cpu.usage_percent', 85, now() - interval '50 seconds'),
  (TENANT_A, 'agent-001', 'cpu.usage_percent', 84, now() - interval '30 seconds'),
  (TENANT_A, 'agent-001', 'cpu.usage_percent', 86, now() - interval '10 seconds');
```

**Pasos:**
1. Crear regla R1 con `condition.value = 80` y disparar alerta (metricas con valor 85)
2. Verificar que la alerta esta en estado `active`
3. Modificar la regla: `PUT /alert-rules/<R1-id>` con `{ "condition": { "type": "threshold", "operator": ">", "value": 90 } }`
4. Verificar que la regla se actualizo correctamente (value = 90)
5. Ejecutar `AlertEvaluationJob.evaluate()` (siguiente ciclo de evaluacion)
6. `GET /alerts/<alert-id>` para verificar el estado de la alerta

**Expected Result:**
- Paso 3: HTTP 200 en PUT, regla actualizada con `condition.value = 90`
- Paso 5: El evaluador usa el nuevo umbral (90). Las metricas actuales (85, 84, 86) NO superan el nuevo umbral
- Paso 6: `data.status = "resolved"` (la alerta se resuelve automaticamente porque la condicion ya no se cumple con el nuevo umbral)
- `data.resolved_at` presente en formato ISO 8601
- BD: No se crea nueva alerta `active` porque las metricas no violan el umbral actualizado
- Si las metricas fueran 95: la alerta permaneceria `active` (95 > 90 sigue siendo verdadero)

**Cleanup:** `DELETE FROM alerts WHERE tenant_id = TENANT_A; DELETE FROM alert_rules WHERE tenant_id = TENANT_A; DELETE FROM metrics WHERE tenant_id = TENANT_A`

---

### TC-ALERT-062: Late arrival metrics con timestamps desordenados
**Prioridad:** P1
**Precondiciones:**
- Tenant A con agente `agent-001` online
- Regla threshold: `metric_name: "cpu.usage_percent"`, operator `">"`, value `90`, `duration_seconds: 300` (5 minutos)
- Regla absence: `metric_name: "disk.usage_percent"`, `timeout_seconds: 120`

**Datos de prueba:**
```sql
-- Escenario A: Late arrival para threshold
-- Metrica reciente (10s atras) llega primero, luego llega metrica de hace 5 minutos
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (TENANT_A, 'agent-001', 'cpu.usage_percent', 70, now() - interval '10 seconds'),  -- reciente, bajo umbral
  (TENANT_A, 'agent-001', 'cpu.usage_percent', 95, now() - interval '300 seconds'); -- late arrival, sobre umbral

-- Escenario B: Late arrival para absence
-- Ultima metrica registrada hace 150s, luego llega late arrival con timestamp de hace 60s
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (TENANT_A, 'agent-001', 'disk.usage_percent', 50, now() - interval '150 seconds'), -- antigua
  (TENANT_A, 'agent-001', 'disk.usage_percent', 55, now() - interval '60 seconds');  -- late arrival, mas reciente
```

**Pasos:**
1. **Escenario A (threshold):**
   a. Insertar metrica reciente con valor 70 (bajo umbral) con `recorded_at = now - 10s`
   b. Insertar metrica late arrival con valor 95 (sobre umbral) con `recorded_at = now - 300s`
   c. Ejecutar `AlertEvaluationJob.evaluate()`
   d. Verificar tabla `alerts`
2. **Escenario B (absence):**
   a. Insertar metrica con `recorded_at = now - 150s` (supera `timeout_seconds: 120`)
   b. Insertar metrica late arrival con `recorded_at = now - 60s` (dentro del timeout)
   c. Ejecutar `AlertEvaluationJob.evaluate()`
   d. Verificar tabla `alerts`
3. **Escenario C (threshold, todos late arrival sobre umbral):**
   a. Insertar 3 metricas late arrival todas con valores > 90, timestamps distribuidos en los ultimos 300s
   b. Ejecutar evaluacion
   c. Verificar si se dispara alerta

**Expected Result:**
- **Escenario A:** NO se dispara alerta threshold. El evaluador consulta todos los puntos dentro de la ventana de `duration_seconds` (300s). Encuentra 2 puntos: valor 95 (a -300s) y valor 70 (a -10s). Como NO todos los puntos cumplen la condicion (70 < 90), `triggered: false`
- **Escenario B:** NO se dispara alerta absence. El evaluador busca la metrica mas reciente (`MAX(recorded_at)`). El late arrival con `recorded_at = now - 60s` es la metrica mas reciente. `elapsed = 60s < timeout_seconds = 120s`, por tanto `triggered: false`
- **Escenario C:** Se dispara alerta threshold si todos los puntos late arrival dentro de la ventana cumplen la condicion, independientemente del orden de insercion
- En ningun escenario se producen falsos positivos por el orden de insercion de las metricas
- La query `ORDER BY recorded_at` garantiza evaluacion correcta independientemente del orden de llegada

**Cleanup:** `DELETE FROM alerts WHERE tenant_id = TENANT_A; DELETE FROM alert_rules WHERE tenant_id = TENANT_A; DELETE FROM metrics WHERE tenant_id = TENANT_A`

---

## Matriz de Cobertura

| Area | TCs | P0 | P1 | P2 |
|------|-----|----|----|-----|
| CRUD Reglas | 14 | 7 | 7 | 0 |
| Evaluacion Threshold | 7 | 3 | 4 | 0 |
| Evaluacion Absence | 3 | 2 | 1 | 0 |
| Evaluacion Change | 4 | 2 | 2 | 0 |
| Estado Alertas | 9 | 5 | 4 | 0 |
| Filtrado | 3 | 0 | 3 | 0 |
| WebSocket | 2 | 1 | 0 | 1 |
| AI Auto-Analysis | 6 | 2 | 4 | 0 |
| Flap Detection | 4 | 1 | 2 | 1 |
| Severidades | 3 | 1 | 2 | 0 |
| Multi-Agent | 2 | 1 | 1 | 0 |
| Multi-Tenant | 3 | 3 | 0 | 0 |
| Evaluation Job | 3 | 1 | 2 | 0 |
| Re-evaluacion y Late Arrival | 2 | 0 | 2 | 0 |
| **Total** | **65** | **29** | **34** | **2** |

---

## Notas de Implementacion

### Setup de Integracion

Los tests de integracion deben seguir el patron establecido en `tasks-templates-e2e.test.ts`:

```typescript
import {
  setupIntegrationDb,
  seedTenant,
  seedAgent,
  cleanupTenant,
  silentLogger,
  createMockPublish,
  INTEG_TENANT_A,
  INTEG_TENANT_B,
} from '../helpers/integration-setup.js';
import { createApp } from '../../server.js';

beforeEach(async () => {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM alerts WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM metrics WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
  } finally {
    client.release();
  }
});
```

### Insercion de Metricas para Evaluacion

El `AlertEvaluationJob` consulta metricas via `queryMetrics(tenantId, agentId, metricName, fromSeconds)`. El helper debe insertar datos compatibles con esa query:

```typescript
async function seedMetrics(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
  metricName: string,
  points: Array<{ value: number; secondsAgo: number }>
) {
  const client = await pool.connect();
  try {
    for (const point of points) {
      await client.query(
        `INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
         VALUES ($1, $2, $3, $4, now() - ($5 || ' seconds')::interval)`,
        [tenantId, agentId, metricName, point.value, point.secondsAgo]
      );
    }
  } finally {
    client.release();
  }
}
```

### Consideraciones WebSocket

Para los tests de WebSocket (TC-ALERT-038, TC-ALERT-039), usar un cliente `ws` o `socket.io-client` con timeout explicito:

```typescript
const wsClient = new WebSocket(`ws://localhost:${port}`);
await new Promise<void>((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error('WS timeout')), 5000);
  wsClient.on('message', (data) => {
    const event = JSON.parse(data.toString());
    if (event.type === 'new_alert') {
      clearTimeout(timeout);
      resolve();
    }
  });
});
```

### Tests de AI Auto-Analysis

Para los tests TC-ALERT-040 a TC-ALERT-045, `sendCommand` debe ser mockeado en la mayoria de los casos para evitar dependencia de Azure Service Bus en el entorno de test:

```typescript
const mockSendCommand = vi.fn().mockResolvedValue({ id: 'cmd-test-uuid' });
```

Para TC-ALERT-040 con `real OpenAI`, configurar el entorno con las credenciales de Azure OpenAI y verificar que el resultado de la IA se almacena en `alerts.ai_analysis` via el handler `alert-analysis-handler.ts`.

### Maquina de Estados - Transiciones Validas

Segun `alert-state-machine.ts`, las unicas transiciones validas son:

| Desde | Hacia |
|-------|-------|
| active | resolved |
| active | acknowledged |
| active | suppressed |
| resolved | active |
| acknowledged | resolved |
| suppressed | active |

Cualquier otra transicion (ej. `resolved -> acknowledged`) debe ser rechazada y documentada en casos de prueba adicionales si el negocio lo requiere.
