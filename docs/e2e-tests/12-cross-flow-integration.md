# 12. Pruebas E2E - Integracion de Flujos Cruzados

**Modulo:** Cross-Flow Integration (inter-module boundaries)
**Fecha:** 2026-02-19
**Version:** 1.0
**Estado:** Draft

---

## Tabla de Contenidos

1. [Contexto y Alcance](#contexto-y-alcance)
2. [Arquitectura de Flujos Cruzados](#arquitectura-de-flujos-cruzados)
3. [Precondiciones Globales](#precondiciones-globales)
4. [Datos de Prueba Comunes](#datos-de-prueba-comunes)
5. [Casos de Prueba](#casos-de-prueba)
   - [Bloque A: Tareas Programadas -> Alertas](#bloque-a-tareas-programadas---alertas)
   - [Bloque B: Alertas -> Diagnosticos -> Aprobaciones](#bloque-b-alertas---diagnosticos---aprobaciones)
   - [Bloque C: TTL Checker -> Comandos -> Alertas](#bloque-c-ttl-checker---comandos---alertas)
   - [Bloque D: Actualizaciones -> Lifecycle -> Comandos](#bloque-d-actualizaciones---lifecycle---comandos)
   - [Bloque E: Multi-tenant Isolation End-to-End](#bloque-e-multi-tenant-isolation-end-to-end)
   - [Bloque F: Dashboard WebSocket Integration](#bloque-f-dashboard-websocket-integration)
6. [Matriz de Cobertura](#matriz-de-cobertura)
7. [Orden de Ejecucion Recomendado](#orden-de-ejecucion-recomendado)
8. [Notas de Implementacion](#notas-de-implementacion)

---

## Contexto y Alcance

Este documento cubre los casos de prueba end-to-end que verifican la **integracion entre multiples modulos** de la plataforma IT Agents. Mientras que los planes 01-11 cubren cada modulo de forma aislada, este plan se centra en los **puntos de union** donde los bugs se esconden con mayor frecuencia:

- Flujos que atraviesan 3 o mas subsistemas (tareas -> metricas -> alertas -> diagnosticos -> aprobaciones)
- Transiciones de estado que dependen de eventos de otros modulos (TTL -> comandos pendientes)
- Aislamiento multi-tenant verificado simultaneamente en todos los modulos
- Integracion de eventos WebSocket desde multiples fuentes

**Subsistemas involucrados:**
- Scheduled Tasks (`scheduled_tasks`, `task_executions`)
- Alert Rules & Alerts (`alert_rules`, `alerts`)
- Diagnostics (`diagnostics`, `diagnostic_actions`)
- Approvals (`approval_requests`, `approval_audit_logs`)
- Agent Lifecycle (`agents`, heartbeat, TTL checker)
- Commands (`commands`)
- Agent Updates (`agent_updates`)
- WebSocket (`appEvents`)
- Azure Service Bus (comunicacion cloud <-> agent)

**Archivos de referencia clave (cross-module):**
- `packages/cloud-api/src/services/alerts/alert-evaluation-job.ts`
- `packages/cloud-api/src/services/alerts/alert-analysis-service.ts`
- `packages/cloud-api/src/services/diagnostics/diagnostic-service.ts`
- `packages/cloud-api/src/routes/approval-requests.ts`
- `packages/cloud-api/src/services/lifecycle/ttl-checker.ts`
- `packages/cloud-api/src/services/lifecycle/heartbeat-processor.ts`
- `packages/cloud-api/src/services/commands/command-dispatcher.ts`
- `packages/cloud-api/src/services/updates/update-apply-service.ts`
- `packages/cloud-api/src/events/app-events.ts`

**Fuera de alcance:** Tests de UI del dashboard (React), tests de carga/performance, tests de cada modulo de forma aislada (cubiertos en 01-11).

---

## Arquitectura de Flujos Cruzados

```
                         FLUJO A: Task Failure -> Alert
[Scheduled Task]                                              [Alert System]
  |-- cron tick                                                     ^
  |-- opencode run (prompt)                                         |
  |-- FAIL (3 retries)                                              |
  |-- task_execution.status=failed -----> metric: task.failure_count +1
  |                                       |
                                          v
                                    [Alert Evaluation Job]
                                          |-- threshold evaluator
                                          |-- alert created (active)
                                          |-- WebSocket: new_alert -----> [Dashboard]

                   FLUJO B: Alert -> Diagnostic -> Approval
[Alert System]                                              [Approval System]
  |-- alert fired (auto_analyze=true)                              ^
  |-- analysis prompt -> agent                                     |
  |-- diagnostic created -------> [Diagnostic System]              |
  |                                  |-- AI analysis               |
  |                                  |-- action risk=high          |
  |                                  |-- approval_request -------->|
  |                                                                |
  |                                  [Agent]  <--- decision <------|

                   FLUJO C: TTL -> Commands -> Alerts
[TTL Checker]                                               [Command Dispatcher]
  |-- agent expired (no heartbeat)                                 ^
  |-- status: online -> offline                                    |
  |-- commands pending in queue                                    |
  |                                                                |
  |-- agent reconnects (heartbeat) -----> status: offline -> online
  |                                       |
  |                                       |-- dispatch pending commands ->|

                   FLUJO D: Update -> Lifecycle -> Commands
[Update System]                                             [Agent Lifecycle]
  |-- update notified                                              ^
  |-- download + validate                                          |
  |-- applying (graceful shutdown) -----> drain in-flight commands |
  |-- swap binaries                                                |
  |-- health check -> success ---------------------------------->  |
  |-- new version online                                           |
```

---

## Precondiciones Globales

Las siguientes condiciones deben cumplirse antes de ejecutar cualquier caso de prueba de este plan:

| Item | Valor |
|---|---|
| Base URL | `http://localhost:3000` |
| Auth header | `X-Tenant-Id: <uuid>` |
| Tenant A | `INTEG_TENANT_A` (UUID fijo en tests) |
| Tenant B | `INTEG_TENANT_B` (UUID fijo en tests) |
| BD | Azure PostgreSQL con RLS activo, migraciones 001-020 aplicadas |
| Service Bus | `publishToServiceBus` spy/mock (o real si se dispone de conexion) |
| Agentes | Al menos 1 agente registrado y `online` por tenant |
| WebSocket | Cliente WS disponible para tests de notificacion |
| OpenCode | Variables de entorno configuradas para AI analysis |
| Alert Evaluation | `AlertEvaluationJob` disponible para invocacion manual |

Antes de cada test suite se limpia el estado:

```sql
DELETE FROM approval_audit_logs WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM approval_requests   WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM diagnostic_actions  WHERE diagnostic_id IN (SELECT id FROM diagnostics WHERE tenant_id IN ($TENANT_A, $TENANT_B));
DELETE FROM diagnostics         WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM alerts              WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM alert_rules         WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM task_executions     WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM scheduled_tasks     WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM commands            WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM agent_updates       WHERE tenant_id IN ($TENANT_A, $TENANT_B);
DELETE FROM metrics             WHERE tenant_id IN ($TENANT_A, $TENANT_B);
```

---

## Datos de Prueba Comunes

### Agentes de prueba

```json
// Tenant A
{
  "agent_id": "agent-cross-A1",
  "tenant_id": "INTEG_TENANT_A",
  "hostname": "srv-cross-a1.tenantA.local",
  "os": "linux",
  "version": "1.4.0",
  "status": "online"
}

// Tenant B
{
  "agent_id": "agent-cross-B1",
  "tenant_id": "INTEG_TENANT_B",
  "hostname": "srv-cross-b1.tenantB.local",
  "os": "linux",
  "version": "1.4.0",
  "status": "online"
}
```

### Regla de alerta para fallos de tarea

```json
{
  "name": "Task Failure Rate",
  "metric_name": "task.failure_count",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">=", "value": 3 },
  "duration_seconds": 60,
  "severity": "critical",
  "auto_analyze": true,
  "analysis_prompt": "El agente {{agent_hostname}} ha tenido {{metric_value}} fallos de tareas programadas en los ultimos 60 segundos. Analiza los logs recientes, identifica la causa raiz y sugiere acciones correctivas."
}
```

### Tarea programada de prueba

```json
{
  "name": "Verificacion disco",
  "prompt": "Analiza el uso de disco en todas las particiones montadas. Si alguna supera el 90%, lista los 10 ficheros mas grandes y sugiere cual eliminar.",
  "schedule": "*/5 * * * *",
  "mode": "analysis",
  "retry_policy": { "max_retries": 3, "backoff_seconds": 10 },
  "enabled": true
}
```

---

## Indice de Casos de Prueba

| ID | Nombre | Prioridad | Bloque |
|----|--------|-----------|--------|
| TC-CROSS-001 | Fallo sistematico de tarea genera alerta via metricas | P0 | A: Tasks -> Alerts |
| TC-CROSS-002 | Tarea analysis produce metricas que disparan alerta con auto-diagnostico | P1 | A: Tasks -> Alerts |
| TC-CROSS-003 | Cadena completa: alerta -> diagnostico -> aprobacion -> ejecucion | P0 | B: Alerts -> Diag -> Approvals |
| TC-CROSS-004 | Cadena con rechazo de aprobacion: accion queda dismissed | P1 | B: Alerts -> Diag -> Approvals |
| TC-CROSS-005 | Agente offline/online con comandos pending despachados tras reconexion | P1 | C: TTL -> Commands -> Alerts |
| TC-CROSS-006 | Absence alert por agente offline con auto-resolucion al volver | P1 | C: TTL -> Commands -> Alerts |
| TC-CROSS-007 | Actualizacion espera a comando in-flight antes de aplicar | P0 | D: Updates -> Lifecycle -> Commands |
| TC-CROSS-008 | Rollback de actualizacion preserva scheduled tasks activas | P1 | D: Updates -> Lifecycle -> Commands |
| TC-CROSS-009 | Aislamiento multi-tenant simultaneo en todos los modulos | P0 | E: Multi-tenant Isolation |
| TC-CROSS-010 | Eventos WebSocket de 4 fuentes llegan al dashboard | P1 | F: WebSocket Integration |

---

## Casos de Prueba

## Bloque A: Tareas Programadas -> Alertas

### TC-CROSS-001: Fallo sistematico de tarea genera alerta via metricas
**Prioridad:** P0
**Precondiciones:**
- Tenant A aprovisionado con agente `agent-cross-A1` en estado `online`
- Regla de alerta creada: `metric_name: "task.failure_count"`, operator `">="`, value `3`, `duration_seconds: 60`, `severity: "critical"`
- Tarea programada creada con `retry_policy.max_retries: 3`
- `sendCommand` mockeado para simular fallo del prompt en el agente (responde con `status: "failed"`)
- Cliente WebSocket conectado al canal del tenant A

**Datos de prueba:**
```json
// Regla de alerta
{
  "name": "Task Failure Threshold",
  "metric_name": "task.failure_count",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">=", "value": 3 },
  "duration_seconds": 60,
  "severity": "critical",
  "auto_analyze": false,
  "agent_id": "<agent-cross-A1-id>"
}

// Tarea programada
{
  "name": "Disk check failing",
  "prompt": "Analiza el estado del disco",
  "schedule": "*/1 * * * *",
  "mode": "analysis",
  "retry_policy": { "max_retries": 3, "backoff_seconds": 5 },
  "agent_id": "<agent-cross-A1-id>",
  "enabled": true
}
```

```sql
-- Metricas que se generan tras los 3 reintentos fallidos
-- (insertadas por el task executor al reportar cada fallo)
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (INTEG_TENANT_A, 'agent-cross-A1', 'task.failure_count', 1, now() - interval '45 seconds'),
  (INTEG_TENANT_A, 'agent-cross-A1', 'task.failure_count', 2, now() - interval '30 seconds'),
  (INTEG_TENANT_A, 'agent-cross-A1', 'task.failure_count', 3, now() - interval '10 seconds');
```

**Pasos:**
1. `POST /alert-rules` con la regla de alerta para `task.failure_count >= 3`
2. `POST /scheduled-tasks` con la tarea programada que tiene `retry_policy.max_retries: 3`
3. Simular 3 ejecuciones fallidas de la tarea (mock `sendCommand` para que retorne `status: "failed"` cada vez)
4. Verificar que se crean 3 registros en `task_executions` con `status: "failed"`
5. Verificar que se insertan metricas `task.failure_count` con valores `[1, 2, 3]` en los ultimos 60 segundos
6. Ejecutar `AlertEvaluationJob.evaluate()`
7. Verificar tabla `alerts`
8. Verificar eventos WebSocket recibidos

**Expected Result:**
- Paso 4: `SELECT COUNT(*) FROM task_executions WHERE task_id = <task-id> AND status = 'failed'` = 3
- Paso 5: `SELECT COUNT(*) FROM metrics WHERE metric_name = 'task.failure_count' AND agent_id = 'agent-cross-A1'` >= 3
- Paso 6: El threshold evaluator detecta que el valor mas reciente (3) cumple `>= 3` dentro de la ventana de 60 segundos
- Paso 7: Alerta creada con:
  - `status = "active"`
  - `severity = "critical"`
  - `metric_name = "task.failure_count"`
  - `metric_value = 3`
  - `threshold_value = 3`
  - `fired_at IS NOT NULL`
- Paso 8: Cliente WebSocket recibe evento `new_alert` con `alert.severity = "critical"` en menos de 2 segundos
- La cadena completa task failure -> metric increment -> threshold evaluation -> alert creation -> WebSocket notification funciona end-to-end

**Cleanup:**
```sql
DELETE FROM alerts WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alert_rules WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM task_executions WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM scheduled_tasks WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM metrics WHERE tenant_id = INTEG_TENANT_A;
```

---

### TC-CROSS-002: Tarea analysis produce metricas que disparan alerta con auto-diagnostico
**Prioridad:** P1
**Precondiciones:**
- Tenant A con agente `agent-cross-A1` online
- Regla de alerta con `auto_analyze: true` y `analysis_prompt` personalizado
- Tarea programada en modo `analysis` que genera metricas de uso de disco
- `sendCommand` mockeado para simular respuesta del agente con metricas elevadas

**Datos de prueba:**
```json
// Regla de alerta con auto-analysis
{
  "name": "Disk Critical from Task",
  "metric_name": "disk.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">", "value": 95 },
  "duration_seconds": 60,
  "severity": "critical",
  "auto_analyze": true,
  "analysis_prompt": "La tarea programada de analisis de disco ha reportado {{metric_value}}% de uso en {{agent_hostname}}. Identifica los directorios que mas espacio consumen y sugiere acciones de limpieza.",
  "agent_id": "<agent-cross-A1-id>"
}

// Tarea programada
{
  "name": "Disk usage analysis",
  "prompt": "Reporta el uso de disco de todas las particiones como metricas estructuradas",
  "schedule": "*/5 * * * *",
  "mode": "analysis",
  "agent_id": "<agent-cross-A1-id>",
  "enabled": true
}
```

```sql
-- Metricas generadas por la tarea de analisis (simulando resultado del agente)
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (INTEG_TENANT_A, 'agent-cross-A1', 'disk.usage_percent', 96, now() - interval '50 seconds'),
  (INTEG_TENANT_A, 'agent-cross-A1', 'disk.usage_percent', 97, now() - interval '30 seconds'),
  (INTEG_TENANT_A, 'agent-cross-A1', 'disk.usage_percent', 98, now() - interval '10 seconds');
```

**Pasos:**
1. `POST /alert-rules` con regla `auto_analyze: true` para `disk.usage_percent > 95`
2. Crear tarea programada en modo `analysis`
3. Simular ejecucion de la tarea que genera metricas con valores `[96, 97, 98]`
4. Ejecutar `AlertEvaluationJob.evaluate()`
5. Verificar que la alerta se dispara
6. Verificar que `AlertAnalysisService.onAlertFired` fue invocado
7. Verificar que `sendCommand` fue llamado con `type: "run_prompt"` para el auto-analysis
8. Verificar la alerta en BD

**Expected Result:**
- Alerta creada con `status = "active"`, `severity = "critical"`, `metric_value = 98`
- `sendCommand` llamado con payload:
  - `type: "run_prompt"`
  - `prompt` contiene "98% de uso" (placeholder `{{metric_value}}` sustituido)
  - `source: "alert_analysis"`
  - `alert_id` presente en el payload
- `alerts.analysis_command_id` almacenado con el ID del comando de analisis
- `alert_rules.last_analysis_at` actualizado a `now()`
- El diagnostico generado referencia la alerta via `alert_id`
- La alerta referencia el comando de analisis via `analysis_command_id`
- Relacion bidireccional verificable: `diagnostics.alert_id = alerts.id` AND `alerts.analysis_command_id = commands.id`

**Cleanup:**
```sql
DELETE FROM alerts WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alert_rules WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM commands WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM task_executions WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM scheduled_tasks WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM metrics WHERE tenant_id = INTEG_TENANT_A;
```

---

## Bloque B: Alertas -> Diagnosticos -> Aprobaciones

### TC-CROSS-003: Cadena completa: alerta -> diagnostico -> aprobacion -> ejecucion
**Prioridad:** P0
**Precondiciones:**
- Tenant A con agente `agent-cross-A1` online
- Regla de alerta con `auto_analyze: true`
- `sendCommand` mockeado para:
  - Primera llamada (analysis): retorna `{ id: "cmd-analysis-001" }` y simula respuesta IA con accion de riesgo `high`
  - Segunda llamada (ejecucion post-aprobacion): retorna `{ id: "cmd-exec-001" }` con `status: "completed"`
- Politica de aprobacion del tenant configurada: `risk_threshold: "high"` requiere aprobacion
- Usuario operador autenticado para el dashboard

**Datos de prueba:**
```json
// Regla de alerta
{
  "name": "Memory Critical",
  "metric_name": "memory.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">", "value": 90 },
  "duration_seconds": 60,
  "severity": "critical",
  "auto_analyze": true,
  "agent_id": "<agent-cross-A1-id>"
}

// Metricas que disparan la alerta
```
```sql
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (INTEG_TENANT_A, 'agent-cross-A1', 'memory.usage_percent', 94, now() - interval '50 seconds'),
  (INTEG_TENANT_A, 'agent-cross-A1', 'memory.usage_percent', 95, now() - interval '30 seconds'),
  (INTEG_TENANT_A, 'agent-cross-A1', 'memory.usage_percent', 96, now() - interval '10 seconds');
```

```json
// Respuesta simulada del analisis IA (mock del agente)
{
  "summary": "Proceso java consumiendo 8.5GB de 10GB disponibles. Memory leak probable en heap.",
  "actions": [
    {
      "description": "Reiniciar servicio Java (tomcat)",
      "command": "systemctl restart tomcat",
      "risk": "high",
      "rationale": "Liberara la memoria inmediatamente pero interrumpira conexiones activas"
    },
    {
      "description": "Recolectar heap dump para analisis",
      "command": "jmap -dump:live,format=b,file=/tmp/heap.hprof $(pgrep java)",
      "risk": "low",
      "rationale": "No impacta el servicio, permite analisis posterior"
    }
  ]
}

// Solicitud de aprobacion generada automaticamente
{
  "diagnostic_id": "<diag-id>",
  "action_index": 0,
  "action_description": "Reiniciar servicio Java (tomcat)",
  "risk_level": "high",
  "agent_id": "<agent-cross-A1-id>"
}
```

**Pasos:**
1. `POST /alert-rules` con regla `auto_analyze: true` para `memory.usage_percent > 90`
2. Insertar metricas que violan el umbral (`[94, 95, 96]` todos `> 90`)
3. Ejecutar `AlertEvaluationJob.evaluate()`
4. Verificar que la alerta se crea con `status = "active"`
5. Verificar que el auto-analysis se dispara: `sendCommand` llamado con `type: "run_prompt"`
6. Simular respuesta del agente con el resultado del analisis IA (accion `risk: "high"`)
7. Verificar que se crea un registro en `diagnostics` con `status: "completed"`
8. Verificar que la accion de riesgo `high` genera un `approval_request` con `status: "pending"`
9. `GET /approval-requests` con `X-Tenant-Id: INTEG_TENANT_A` y verificar que la solicitud existe
10. `PUT /approval-requests/<id>/decide` con `{ "decision": "approved", "reason": "Autorizo reinicio fuera de horario pico" }`
11. Verificar que la decision se propaga al agente via `sendCommand` con el comando original
12. Simular respuesta del agente: comando ejecutado con `status: "completed"`
13. Verificar estado final en todas las tablas

**Expected Result:**
- Paso 4: `alerts` tiene registro con `status = "active"`, `severity = "critical"`, `metric_value = 96`
- Paso 5: `sendCommand` llamado con `source: "alert_analysis"`, `alert_id` presente
- Paso 7: `diagnostics` tiene registro con:
  - `alert_id` = ID de la alerta del paso 4
  - `status = "completed"`
  - `actions` array con 2 elementos
- Paso 8: `approval_requests` tiene registro con:
  - `status = "pending"`
  - `risk_level = "high"`
  - `diagnostic_id` = ID del diagnostico
  - `action_index = 0`
- Paso 10: HTTP 200, `approval_requests.status = "approved"`, `decided_at IS NOT NULL`
- Paso 10: `approval_audit_logs` tiene registro con `decision = "approved"`, `reason` presente
- Paso 11: `sendCommand` llamado por segunda vez con el comando de la accion aprobada
- Paso 12: `diagnostic_actions[0].status = "executed"`, `executed_at IS NOT NULL`
- Paso 13: Cadena completa verificada:
  - `alerts.analysis_command_id` -> `commands.id` (comando de analisis)
  - `diagnostics.alert_id` -> `alerts.id`
  - `approval_requests.diagnostic_id` -> `diagnostics.id`
  - `approval_audit_logs.request_id` -> `approval_requests.id`
  - BD: todas las FK cruzadas son consistentes

**Cleanup:**
```sql
DELETE FROM approval_audit_logs WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM approval_requests WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM diagnostic_actions WHERE diagnostic_id IN (SELECT id FROM diagnostics WHERE tenant_id = INTEG_TENANT_A);
DELETE FROM diagnostics WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alerts WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alert_rules WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM commands WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM metrics WHERE tenant_id = INTEG_TENANT_A;
```

---

### TC-CROSS-004: Cadena con rechazo de aprobacion: accion queda dismissed
**Prioridad:** P1
**Precondiciones:**
- Misma configuracion que TC-CROSS-003
- Diagnostico completado con accion de riesgo `high` y `approval_request` en estado `pending`

**Datos de prueba:**
```json
// Reutiliza la misma regla de alerta, metricas y respuesta IA de TC-CROSS-003

// Decision de rechazo
{
  "decision": "rejected",
  "reason": "No autorizo reinicio en horario de produccion. Programar para ventana de mantenimiento."
}
```

**Pasos:**
1. Reproducir pasos 1-9 de TC-CROSS-003 hasta tener un `approval_request` en estado `pending`
2. `PUT /approval-requests/<id>/decide` con `{ "decision": "rejected", "reason": "No autorizo reinicio en horario de produccion" }`
3. Verificar respuesta HTTP y estado de la solicitud
4. Verificar que NO se llama a `sendCommand` para ejecucion del comando
5. `GET /diagnostics/<diag-id>` para verificar estado de la accion
6. Verificar `approval_audit_logs`

**Expected Result:**
- Paso 2: HTTP 200
- Paso 3: `approval_requests.status = "rejected"`, `decided_at IS NOT NULL`, `decided_by` presente
- Paso 4: `sendCommand` NO fue llamado despues de la decision (solo la llamada inicial de analisis)
- Paso 5: `diagnostic_actions[0].status = "dismissed"` (la accion no se ejecuto)
  - `diagnostic_actions[0].dismissed_at IS NOT NULL`
  - `diagnostic_actions[0].dismissed_reason` contiene la razon del rechazo o referencia a la aprobacion
- Paso 6: `approval_audit_logs` tiene exactamente 1 registro con:
  - `decision = "rejected"`
  - `reason = "No autorizo reinicio en horario de produccion"`
  - `created_at IS NOT NULL`
- El diagnostico permanece en `status = "completed"` (no cambia por el rechazo de la accion)
- La alerta original permanece en `status = "active"` (el rechazo no resuelve la alerta)

**Cleanup:**
```sql
DELETE FROM approval_audit_logs WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM approval_requests WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM diagnostic_actions WHERE diagnostic_id IN (SELECT id FROM diagnostics WHERE tenant_id = INTEG_TENANT_A);
DELETE FROM diagnostics WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alerts WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alert_rules WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM commands WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM metrics WHERE tenant_id = INTEG_TENANT_A;
```

---

## Bloque C: TTL Checker -> Comandos -> Alertas

### TC-CROSS-005: Agente offline/online con comandos pending despachados tras reconexion
**Prioridad:** P1
**Precondiciones:**
- Tenant A con agente `agent-cross-A1` en estado `online`
- TTL de heartbeat configurado a 90 segundos
- 2 comandos pendientes (`status: "pending"`) asignados al agente
- Los comandos tienen `expires_at` en el futuro (no expirados)

**Datos de prueba:**
```json
// Agente con ultimo heartbeat hace mas de 90 segundos
{
  "agent_id": "agent-cross-A1",
  "last_heartbeat_at": "2026-02-19T10:00:00Z",
  "status": "online"
}

// Comandos pendientes
[
  {
    "id": "cmd-pending-001",
    "agent_id": "agent-cross-A1",
    "tenant_id": "INTEG_TENANT_A",
    "type": "run_prompt",
    "payload": { "prompt": "Verifica estado de servicios criticos" },
    "status": "pending",
    "expires_at": "2026-02-19T12:00:00Z"
  },
  {
    "id": "cmd-pending-002",
    "agent_id": "agent-cross-A1",
    "tenant_id": "INTEG_TENANT_A",
    "type": "run_prompt",
    "payload": { "prompt": "Lista procesos zombie" },
    "status": "pending",
    "expires_at": "2026-02-19T12:00:00Z"
  }
]
```

```sql
-- Setup: agente con heartbeat expirado
UPDATE agents
SET last_heartbeat_at = now() - interval '100 seconds', status = 'online'
WHERE agent_id = 'agent-cross-A1' AND tenant_id = INTEG_TENANT_A;

-- Comandos pendientes
INSERT INTO commands (id, tenant_id, agent_id, type, payload, status, expires_at, created_at)
VALUES
  ('cmd-pending-001', INTEG_TENANT_A, 'agent-cross-A1', 'run_prompt',
   '{"prompt":"Verifica estado de servicios criticos"}', 'pending',
   now() + interval '2 hours', now() - interval '5 minutes'),
  ('cmd-pending-002', INTEG_TENANT_A, 'agent-cross-A1', 'run_prompt',
   '{"prompt":"Lista procesos zombie"}', 'pending',
   now() + interval '2 hours', now() - interval '3 minutes');
```

**Pasos:**
1. Verificar estado inicial: agente `online` con `last_heartbeat_at` hace 100 segundos
2. Verificar que hay 2 comandos `pending` para el agente
3. Ejecutar `TTLChecker.check()` (simular ciclo del TTL checker)
4. Verificar que el agente pasa a `offline` (90s TTL expirado)
5. Verificar que los comandos siguen en `pending` (no se cancelan por offline)
6. Simular reconexion del agente: enviar heartbeat message via handler
7. Verificar que el agente vuelve a `online`
8. Verificar que el command dispatcher despacha los comandos pendientes no expirados
9. Verificar WebSocket events emitidos durante todo el flujo

**Expected Result:**
- Paso 3-4: `agents.status = "offline"`, `appEvents` emite `agent_status_changed` con `{ previous: "online", current: "offline" }`
- Paso 5: `SELECT COUNT(*) FROM commands WHERE agent_id = 'agent-cross-A1' AND status = 'pending'` = 2 (no se eliminan)
- Paso 6-7: `agents.status = "online"`, `agents.last_heartbeat_at` actualizado a `now()`
- Paso 7: `appEvents` emite `agent_status_changed` con `{ previous: "offline", current: "online" }`
- Paso 8: Ambos comandos despachados:
  - `publishToServiceBus` llamado 2 veces con los payloads de los comandos
  - `commands.status` cambia de `pending` a `dispatched` (o `sent`)
  - `commands.dispatched_at IS NOT NULL`
- Paso 9: Secuencia completa de eventos WebSocket:
  1. `agent_status_changed` (online -> offline)
  2. `agent_status_changed` (offline -> online)
- Los comandos expirados (`expires_at < now()`) NO se despachan (si hubiera alguno)

**Cleanup:**
```sql
DELETE FROM commands WHERE tenant_id = INTEG_TENANT_A;
UPDATE agents SET status = 'online', last_heartbeat_at = now() WHERE tenant_id = INTEG_TENANT_A;
```

---

### TC-CROSS-006: Absence alert por agente offline con auto-resolucion al volver
**Prioridad:** P1
**Precondiciones:**
- Tenant A con agente `agent-cross-A1` en estado `online`
- Regla de alerta de tipo `absence` configurada para `heartbeat.alive` con `timeout_seconds: 120`
- No hay alertas previas activas para esta regla
- Cliente WebSocket conectado

**Datos de prueba:**
```json
// Regla de alerta absence
{
  "name": "Agent Heartbeat Missing",
  "metric_name": "heartbeat.alive",
  "type": "absence",
  "condition": { "type": "absence", "timeout_seconds": 120 },
  "duration_seconds": 30,
  "severity": "warning",
  "auto_analyze": false,
  "agent_id": "<agent-cross-A1-id>"
}
```

```sql
-- Ultima metrica de heartbeat hace mas de 120 segundos
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES (INTEG_TENANT_A, 'agent-cross-A1', 'heartbeat.alive', 1, now() - interval '130 seconds');
```

**Pasos:**
1. `POST /alert-rules` con regla absence para `heartbeat.alive`, `timeout_seconds: 120`
2. Insertar metrica `heartbeat.alive` con `recorded_at = now() - 130 seconds`
3. Ejecutar `AlertEvaluationJob.evaluate()`
4. Verificar que se crea alerta `active` (ausencia de metricas recientes)
5. Verificar evento WebSocket `new_alert`
6. Ejecutar `AlertEvaluationJob.evaluate()` una segunda vez (simular siguiente ciclo)
7. Verificar que NO se crea alerta duplicada
8. Simular que el agente vuelve online: insertar metrica `heartbeat.alive` con `recorded_at = now()`
9. Ejecutar `AlertEvaluationJob.evaluate()` una tercera vez
10. Verificar que la alerta se auto-resuelve

**Expected Result:**
- Paso 3-4: Alerta creada con:
  - `status = "active"`
  - `severity = "warning"`
  - `metric_name = "heartbeat.alive"`
  - `fired_at IS NOT NULL`
- Paso 5: WebSocket recibe exactamente 1 evento `new_alert`
- Paso 6-7: `SELECT COUNT(*) FROM alerts WHERE rule_id = <rule-id> AND status = 'active'` = 1 (sin duplicados)
  - No se emite segundo evento `new_alert` por WebSocket
- Paso 9-10: Alerta actualizada a:
  - `status = "resolved"`
  - `resolved_at IS NOT NULL`
  - El absence evaluator detecta que `elapsed = ~0s < timeout_seconds = 120s`, condicion no cumplida, alerta se resuelve
- Total de alertas en BD para esta regla: 1 (la misma, con status cambiado a `resolved`)
- No se crearon alertas duplicadas en ningun punto del flujo

**Cleanup:**
```sql
DELETE FROM alerts WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alert_rules WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM metrics WHERE tenant_id = INTEG_TENANT_A;
```

---

## Bloque D: Actualizaciones -> Lifecycle -> Comandos

### TC-CROSS-007: Actualizacion espera a comando in-flight antes de aplicar
**Prioridad:** P0
**Precondiciones:**
- Tenant A con agente `agent-cross-A1` en estado `online`, version `1.4.0`
- Un comando `run_prompt` en estado `running` (in-flight) asignado al agente
- Actualizacion a version `1.5.0` notificada al agente
- `graceful-shutdown` configurado con `drain_timeout_ms: 30000`

**Datos de prueba:**
```json
// Comando in-flight
{
  "id": "cmd-inflight-001",
  "agent_id": "agent-cross-A1",
  "tenant_id": "INTEG_TENANT_A",
  "type": "run_prompt",
  "payload": { "prompt": "Genera reporte semanal de incidencias" },
  "status": "running",
  "started_at": "2026-02-19T10:00:00Z"
}

// Actualizacion pendiente
{
  "agent_id": "agent-cross-A1",
  "target_version": "1.5.0",
  "download_url": "https://releases.example.com/agent/1.5.0/agent-linux-amd64",
  "checksum_sha256": "a1b2c3d4e5f6..."
}
```

```sql
-- Comando en ejecucion
INSERT INTO commands (id, tenant_id, agent_id, type, payload, status, started_at, created_at)
VALUES ('cmd-inflight-001', INTEG_TENANT_A, 'agent-cross-A1', 'run_prompt',
  '{"prompt":"Genera reporte semanal de incidencias"}', 'running',
  now() - interval '10 seconds', now() - interval '15 seconds');

-- Actualizacion notificada
INSERT INTO agent_updates (tenant_id, agent_id, target_version, download_url, checksum_sha256, update_status, created_at)
VALUES (INTEG_TENANT_A, 'agent-cross-A1', '1.5.0',
  'https://releases.example.com/agent/1.5.0/agent-linux-amd64',
  'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
  'downloaded', now() - interval '30 seconds');
```

**Pasos:**
1. Verificar estado inicial: agente `online` v1.4.0, comando `running`, actualizacion `downloaded`
2. Simular que el agente inicia el proceso de actualizacion (`update_status: "applying"`)
3. Verificar que el agente entra en fase de graceful shutdown: drena comandos in-flight
4. Simular que el comando in-flight completa (`status: "completed"`, `result` presente)
5. Verificar que el graceful shutdown termina: no hay mas comandos in-flight
6. Simular que la actualizacion se aplica: swap de binarios, health check exitoso
7. Simular nuevo heartbeat del agente con version `1.5.0`
8. Verificar estado final de todas las entidades

**Expected Result:**
- Paso 2: `agent_updates.update_status = "applying"`
- Paso 3: El graceful shutdown NO cancela el comando `running`, espera a que termine
  - Nuevos comandos entrantes se encolan (no se despachan durante `applying`)
- Paso 4: `commands.status = "completed"`, `commands.completed_at IS NOT NULL`, `commands.result` presente
- Paso 5: Graceful shutdown verifica `SELECT COUNT(*) FROM commands WHERE agent_id = 'agent-cross-A1' AND status = 'running'` = 0
- Paso 6: `agent_updates.update_status = "success"`, `agent_updates.applied_at IS NOT NULL`
- Paso 7: `agents.version = "1.5.0"`, `agents.status = "online"`, `agents.last_heartbeat_at` actualizado
- Paso 8: Estado final consistente:
  - `agent_updates.update_status = "success"`
  - `commands.status = "completed"` (no fue cancelado)
  - `agents.version = "1.5.0"`, `agents.status = "online"`
  - Ningun dato perdido: el resultado del comando se conservo
- Secuencia de eventos verificada: el comando termino ANTES del swap de binarios

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM commands WHERE tenant_id = INTEG_TENANT_A;
UPDATE agents SET version = '1.4.0', status = 'online' WHERE tenant_id = INTEG_TENANT_A;
```

---

### TC-CROSS-008: Rollback de actualizacion preserva scheduled tasks activas
**Prioridad:** P1
**Precondiciones:**
- Tenant A con agente `agent-cross-A1` en estado `online`, version `1.4.0`
- 2 tareas programadas activas (`enabled: true`) asignadas al agente
- Actualizacion a version `1.5.0` que falla en el health check (rollback)

**Datos de prueba:**
```json
// Tareas programadas activas
[
  {
    "name": "Check services",
    "prompt": "Verifica que todos los servicios criticos estan corriendo",
    "schedule": "*/10 * * * *",
    "mode": "analysis",
    "agent_id": "<agent-cross-A1-id>",
    "enabled": true
  },
  {
    "name": "Log rotation",
    "prompt": "Rota los logs que superen 100MB y comprime los antiguos",
    "schedule": "0 2 * * *",
    "mode": "maintenance",
    "agent_id": "<agent-cross-A1-id>",
    "enabled": true
  }
]

// Actualizacion que fallara
{
  "agent_id": "agent-cross-A1",
  "target_version": "1.5.0-buggy",
  "download_url": "https://releases.example.com/agent/1.5.0-buggy/agent-linux-amd64",
  "checksum_sha256": "b2c3d4e5f6a1..."
}
```

```sql
-- Tareas programadas
INSERT INTO scheduled_tasks (tenant_id, agent_id, name, prompt, schedule, mode, enabled, created_at)
VALUES
  (INTEG_TENANT_A, 'agent-cross-A1', 'Check services',
   'Verifica que todos los servicios criticos estan corriendo',
   '*/10 * * * *', 'analysis', true, now()),
  (INTEG_TENANT_A, 'agent-cross-A1', 'Log rotation',
   'Rota los logs que superen 100MB y comprime los antiguos',
   '0 2 * * *', 'maintenance', true, now());
```

**Pasos:**
1. Verificar estado inicial: 2 tareas `enabled: true`, agente v1.4.0 online
2. Registrar IDs y configuraciones de las tareas antes de la actualizacion
3. Simular proceso de actualizacion: `downloaded` -> `applying`
4. Simular fallo en health check post-swap
5. Verificar que el sistema ejecuta rollback: restaura version anterior
6. Simular heartbeat del agente tras rollback con version `1.4.0`
7. `GET /scheduled-tasks?agent_id=<agent-cross-A1-id>` para verificar tareas
8. Simular ejecucion de una tarea programada tras el rollback

**Expected Result:**
- Paso 4-5: `agent_updates.update_status = "rollback"`, `agent_updates.rollback_at IS NOT NULL`
- Paso 6: `agents.version = "1.4.0"` (version anterior restaurada), `agents.status = "online"`
- Paso 7: Exactamente 2 tareas retornadas, ambas con `enabled: true`
  - Mismos IDs que los registrados en paso 2
  - Mismos `schedule`, `prompt`, `mode` (sin alteracion)
  - `updated_at` no cambiado por el proceso de rollback
- Paso 8: La ejecucion de la tarea funciona correctamente:
  - `task_executions` recibe nuevo registro con `status` != `failed`
  - El prompt se envia al agente via `sendCommand` con el payload original
- BD: `SELECT COUNT(*) FROM scheduled_tasks WHERE agent_id = 'agent-cross-A1' AND enabled = true` = 2
- Ningun dato de configuracion de tareas se perdio durante el ciclo update -> rollback

**Cleanup:**
```sql
DELETE FROM task_executions WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM scheduled_tasks WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM agent_updates WHERE tenant_id = INTEG_TENANT_A;
UPDATE agents SET version = '1.4.0', status = 'online' WHERE tenant_id = INTEG_TENANT_A;
```

---

## Bloque E: Multi-tenant Isolation End-to-End

### TC-CROSS-009: Aislamiento multi-tenant simultaneo en todos los modulos
**Prioridad:** P0
**Precondiciones:**
- Tenant A (`INTEG_TENANT_A`) y Tenant B (`INTEG_TENANT_B`) aprovisionados
- Cada tenant tiene:
  - 1 agente registrado y online
  - 1 regla de alerta activa
  - 1 alerta en estado `active`
  - 1 tarea programada habilitada
  - 1 comando en estado `pending`
  - 1 diagnostico en estado `completed`
  - 1 solicitud de aprobacion en estado `pending`

**Datos de prueba:**
```sql
-- ============ TENANT A ============
-- Agente A
INSERT INTO agents (tenant_id, agent_id, hostname, os, version, status, last_heartbeat_at)
VALUES (INTEG_TENANT_A, 'agent-iso-A1', 'srv-iso-a1.local', 'linux', '1.4.0', 'online', now());

-- Regla de alerta A
INSERT INTO alert_rules (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
VALUES (INTEG_TENANT_A, 'agent-iso-A1', 'CPU Alta TenantA', 'cpu.usage_percent', 'threshold',
  '{"type":"threshold","operator":">","value":90}', 60, 'critical', true);

-- Alerta A
INSERT INTO alerts (tenant_id, agent_id, rule_id, status, severity, metric_name, metric_value, threshold_value, fired_at)
VALUES (INTEG_TENANT_A, 'agent-iso-A1', (SELECT id FROM alert_rules WHERE tenant_id = INTEG_TENANT_A LIMIT 1),
  'active', 'critical', 'cpu.usage_percent', 95, 90, now());

-- Tarea programada A
INSERT INTO scheduled_tasks (tenant_id, agent_id, name, prompt, schedule, mode, enabled)
VALUES (INTEG_TENANT_A, 'agent-iso-A1', 'Task TenantA', 'Prompt A', '*/5 * * * *', 'analysis', true);

-- Comando A
INSERT INTO commands (tenant_id, agent_id, type, payload, status, created_at)
VALUES (INTEG_TENANT_A, 'agent-iso-A1', 'run_prompt', '{"prompt":"cmd A"}', 'pending', now());

-- Diagnostico A
INSERT INTO diagnostics (tenant_id, agent_id, status, trigger_type, created_at)
VALUES (INTEG_TENANT_A, 'agent-iso-A1', 'completed', 'manual', now());

-- Aprobacion A
INSERT INTO approval_requests (tenant_id, agent_id, status, risk_level, action_description, created_at)
VALUES (INTEG_TENANT_A, 'agent-iso-A1', 'pending', 'high', 'Restart service TenantA', now());

-- ============ TENANT B ============
-- Agente B
INSERT INTO agents (tenant_id, agent_id, hostname, os, version, status, last_heartbeat_at)
VALUES (INTEG_TENANT_B, 'agent-iso-B1', 'srv-iso-b1.local', 'windows', '1.3.0', 'online', now());

-- Regla de alerta B
INSERT INTO alert_rules (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
VALUES (INTEG_TENANT_B, 'agent-iso-B1', 'Disk Full TenantB', 'disk.usage_percent', 'threshold',
  '{"type":"threshold","operator":">","value":95}', 120, 'warning', true);

-- Alerta B
INSERT INTO alerts (tenant_id, agent_id, rule_id, status, severity, metric_name, metric_value, threshold_value, fired_at)
VALUES (INTEG_TENANT_B, 'agent-iso-B1', (SELECT id FROM alert_rules WHERE tenant_id = INTEG_TENANT_B LIMIT 1),
  'active', 'warning', 'disk.usage_percent', 98, 95, now());

-- Tarea programada B
INSERT INTO scheduled_tasks (tenant_id, agent_id, name, prompt, schedule, mode, enabled)
VALUES (INTEG_TENANT_B, 'agent-iso-B1', 'Task TenantB', 'Prompt B', '0 */1 * * *', 'maintenance', true);

-- Comando B
INSERT INTO commands (tenant_id, agent_id, type, payload, status, created_at)
VALUES (INTEG_TENANT_B, 'agent-iso-B1', 'run_prompt', '{"prompt":"cmd B"}', 'pending', now());

-- Diagnostico B
INSERT INTO diagnostics (tenant_id, agent_id, status, trigger_type, created_at)
VALUES (INTEG_TENANT_B, 'agent-iso-B1', 'completed', 'alert', now());

-- Aprobacion B
INSERT INTO approval_requests (tenant_id, agent_id, status, risk_level, action_description, created_at)
VALUES (INTEG_TENANT_B, 'agent-iso-B1', 'pending', 'medium', 'Clear logs TenantB', now());
```

**Pasos:**
1. **Agentes:** `GET /agents` con `X-Tenant-Id: INTEG_TENANT_A` y con `X-Tenant-Id: INTEG_TENANT_B`
2. **Reglas de alerta:** `GET /alert-rules` con cada tenant
3. **Alertas:** `GET /alerts` con cada tenant
4. **Tareas programadas:** `GET /scheduled-tasks` con cada tenant
5. **Comandos:** `GET /commands` con cada tenant (si endpoint disponible)
6. **Diagnosticos:** `GET /agents/<agent-id>/diagnostics` con cada tenant
7. **Aprobaciones:** `GET /approval-requests` con cada tenant
8. **Cross-access intento - alertas:** `GET /alerts/<alert-B-id>` con `X-Tenant-Id: INTEG_TENANT_A`
9. **Cross-access intento - aprobacion:** `PUT /approval-requests/<approval-B-id>/decide` con `X-Tenant-Id: INTEG_TENANT_A` y body `{ "decision": "approved" }`
10. **Cross-access intento - tarea:** `DELETE /scheduled-tasks/<task-B-id>` con `X-Tenant-Id: INTEG_TENANT_A`
11. **Cross-access intento - diagnostico:** `GET /diagnostics/<diag-B-id>` con `X-Tenant-Id: INTEG_TENANT_A`

**Expected Result:**
- Paso 1: Tenant A ve solo `agent-iso-A1` (1 agente). Tenant B ve solo `agent-iso-B1` (1 agente).
- Paso 2: Tenant A ve 1 regla ("CPU Alta TenantA"). Tenant B ve 1 regla ("Disk Full TenantB"). Sin superposicion.
- Paso 3: Tenant A ve 1 alerta `critical`. Tenant B ve 1 alerta `warning`. Cada uno solo las suyas.
- Paso 4: Tenant A ve tarea "Task TenantA". Tenant B ve "Task TenantB".
- Paso 5: Tenant A ve 1 comando con prompt "cmd A". Tenant B ve 1 con "cmd B".
- Paso 6: Tenant A ve diagnostico con `trigger_type: "manual"`. Tenant B ve `trigger_type: "alert"`.
- Paso 7: Tenant A ve aprobacion con `action_description: "Restart service TenantA"`. Tenant B ve "Clear logs TenantB".
- Paso 8: HTTP 404 (RLS impide que Tenant A vea la alerta de Tenant B)
- Paso 9: HTTP 404 (RLS impide que Tenant A decida sobre aprobacion de Tenant B). La aprobacion de Tenant B permanece `pending`.
- Paso 10: HTTP 404 (RLS impide eliminacion cross-tenant). La tarea de Tenant B permanece intacta.
- Paso 11: HTTP 404 (RLS impide acceso cross-tenant al diagnostico)
- BD: verificar con queries directas (sin RLS, via superuser) que los datos de ambos tenants existen pero estan correctamente aislados
- En NINGUN caso un tenant puede leer, modificar o eliminar datos de otro tenant

**Cleanup:**
```sql
DELETE FROM approval_audit_logs WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
DELETE FROM approval_requests WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
DELETE FROM diagnostic_actions WHERE diagnostic_id IN (SELECT id FROM diagnostics WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B));
DELETE FROM diagnostics WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
DELETE FROM alerts WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
DELETE FROM alert_rules WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
DELETE FROM task_executions WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
DELETE FROM scheduled_tasks WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
DELETE FROM commands WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
DELETE FROM agents WHERE tenant_id IN (INTEG_TENANT_A, INTEG_TENANT_B);
```

---

## Bloque F: Dashboard WebSocket Integration

### TC-CROSS-010: Eventos WebSocket de 4 fuentes llegan al dashboard
**Prioridad:** P1
**Precondiciones:**
- Tenant A con agente `agent-cross-A1` online
- Cliente WebSocket conectado y autenticado para Tenant A
- Regla de alerta threshold configurada con `auto_analyze: false`
- Politica de aprobacion configurada para risk `high`
- Un comando `pending` asignado al agente

**Datos de prueba:**
```json
// Regla de alerta para disparar new_alert
{
  "name": "CPU for WS test",
  "metric_name": "cpu.usage_percent",
  "type": "threshold",
  "condition": { "type": "threshold", "operator": ">", "value": 80 },
  "duration_seconds": 30,
  "severity": "warning",
  "agent_id": "<agent-cross-A1-id>"
}

// Metricas para disparar alerta
```
```sql
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
VALUES
  (INTEG_TENANT_A, 'agent-cross-A1', 'cpu.usage_percent', 85, now() - interval '25 seconds'),
  (INTEG_TENANT_A, 'agent-cross-A1', 'cpu.usage_percent', 87, now() - interval '10 seconds');
```

```json
// Solicitud de aprobacion para disparar approval_requested
{
  "agent_id": "agent-cross-A1",
  "action_description": "Restart nginx",
  "risk_level": "high"
}

// Comando para disparar command_completed
{
  "id": "cmd-ws-001",
  "type": "run_prompt",
  "payload": { "prompt": "Test prompt for WS" },
  "status": "pending"
}
```

**Pasos:**
1. Conectar cliente WebSocket al endpoint del servidor, autenticado para Tenant A
2. Registrar un array para capturar todos los eventos recibidos
3. **Disparar evento 1 (agent_status_changed):** Simular que el agente pasa de `online` a `offline` via TTL expiration
4. **Disparar evento 2 (new_alert):** Ejecutar `AlertEvaluationJob.evaluate()` con metricas que violan umbral
5. **Disparar evento 3 (approval_requested):** Crear solicitud de aprobacion para accion de riesgo `high`
6. **Disparar evento 4 (command_completed):** Simular respuesta del agente con comando completado
7. Esperar 5 segundos para recopilar todos los eventos
8. Verificar los 4 tipos de eventos recibidos en el cliente WebSocket

**Expected Result:**
- Cliente WS recibe exactamente 4 eventos (uno de cada tipo), en orden cronologico:
  1. `agent_status_changed`:
     - `agent_id = "agent-cross-A1"`
     - `previous_status = "online"`, `current_status = "offline"`
     - `tenant_id = INTEG_TENANT_A`
  2. `new_alert`:
     - `alert.status = "active"`
     - `alert.severity = "warning"`
     - `alert.metric_name = "cpu.usage_percent"`
  3. `approval_requested`:
     - `approval.status = "pending"`
     - `approval.risk_level = "high"`
     - `approval.action_description = "Restart nginx"`
  4. `command_completed`:
     - `command.id = "cmd-ws-001"`
     - `command.status = "completed"`
- Cada evento tiene campo `type` que identifica el tipo de evento
- Cada evento tiene campo `timestamp` en formato ISO 8601
- Todos los eventos pertenecen a `tenant_id = INTEG_TENANT_A`
- Un cliente WS de Tenant B conectado simultaneamente NO recibe ninguno de estos eventos
- Todos los eventos llegan en menos de 2 segundos tras su emision

**Cleanup:**
```sql
DELETE FROM approval_requests WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alerts WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM alert_rules WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM commands WHERE tenant_id = INTEG_TENANT_A;
DELETE FROM metrics WHERE tenant_id = INTEG_TENANT_A;
UPDATE agents SET status = 'online', last_heartbeat_at = now() WHERE tenant_id = INTEG_TENANT_A;
```

---

## Matriz de Cobertura

| Bloque | TCs | P0 | P1 | P2 | Modulos involucrados |
|--------|-----|----|----|-----|----------------------|
| A: Tasks -> Alerts | 2 | 1 | 1 | 0 | Scheduled Tasks, Metrics, Alerts, WebSocket |
| B: Alerts -> Diag -> Approvals | 2 | 1 | 1 | 0 | Alerts, Diagnostics, Approvals, Commands, Audit Log |
| C: TTL -> Commands -> Alerts | 2 | 0 | 2 | 0 | Lifecycle, TTL Checker, Commands, Alerts, WebSocket |
| D: Updates -> Lifecycle -> Commands | 2 | 1 | 1 | 0 | Agent Updates, Lifecycle, Commands, Scheduled Tasks |
| E: Multi-tenant Isolation | 1 | 1 | 0 | 0 | Todos los modulos (7 tablas) |
| F: WebSocket Integration | 1 | 0 | 1 | 0 | Lifecycle, Alerts, Approvals, Commands, WebSocket |
| **Total** | **10** | **4** | **6** | **0** |  |

---

## Orden de Ejecucion Recomendado

Los tests de flujos cruzados tienen dependencias implicitas en la configuracion del entorno. Se recomienda ejecutarlos en el siguiente orden:

| Orden | TC | Justificacion |
|-------|-----|---------------|
| 1 | TC-CROSS-009 | Multi-tenant isolation primero: si falla, todo lo demas es inseguro |
| 2 | TC-CROSS-001 | Task -> Alert: flujo lineal basico, pocos modulos |
| 3 | TC-CROSS-002 | Task -> Alert con auto-analysis: extension del anterior |
| 4 | TC-CROSS-005 | TTL -> Commands: flujo de lifecycle basico |
| 5 | TC-CROSS-006 | Absence alert con auto-resolucion: extension del anterior |
| 6 | TC-CROSS-007 | Update con comando in-flight: flujo critico de update |
| 7 | TC-CROSS-008 | Rollback con tasks: extension del anterior |
| 8 | TC-CROSS-003 | Cadena completa alert -> diagnostic -> approval: el flujo mas largo |
| 9 | TC-CROSS-004 | Cadena con rechazo: variante del anterior |
| 10 | TC-CROSS-010 | WebSocket integration: requiere todos los modulos funcionando |

**Criterio de bloqueo:** Si TC-CROSS-009 (aislamiento multi-tenant) falla, los demas tests NO deben ejecutarse hasta que se resuelva el problema de aislamiento, ya que operar sin aislamiento correcto compromete la seguridad de la plataforma.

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

let pool: pg.Pool;
let app: Express;
let mockPublish: ReturnType<typeof createMockPublish>;

beforeAll(async () => {
  pool = await setupIntegrationDb();
  mockPublish = createMockPublish();
  app = createApp({ pool, logger: silentLogger, publishToServiceBus: mockPublish.fn });
});

beforeEach(async () => {
  const client = await pool.connect();
  try {
    // Limpiar TODAS las tablas involucradas en cross-flow tests
    await client.query('DELETE FROM approval_audit_logs WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM approval_requests WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM diagnostic_actions WHERE diagnostic_id IN (SELECT id FROM diagnostics WHERE tenant_id IN ($1, $2))', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM diagnostics WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM alerts WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM task_executions WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM scheduled_tasks WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM commands WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM agent_updates WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await client.query('DELETE FROM metrics WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    mockPublish.reset();
  } finally {
    client.release();
  }
});
```

### Helper para flujos multi-step

Dado que los tests de cross-flow involucran multiples pasos secuenciales, se recomienda un helper que encapsule sub-flujos comunes:

```typescript
/**
 * Dispara una alerta insertando metricas y ejecutando el evaluation job.
 * Retorna el ID de la alerta creada.
 */
async function triggerAlert(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
  ruleId: string,
  metricName: string,
  values: number[]
): Promise<string> {
  const client = await pool.connect();
  try {
    for (let i = 0; i < values.length; i++) {
      await client.query(
        `INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at)
         VALUES ($1, $2, $3, $4, now() - ($5 || ' seconds')::interval)`,
        [tenantId, agentId, metricName, values[i], (values.length - i) * 20]
      );
    }
  } finally {
    client.release();
  }

  // Ejecutar evaluacion
  const job = new AlertEvaluationJob(pool, logger);
  await job.evaluate();

  // Retornar ID de la alerta creada
  const { rows } = await pool.query(
    'SELECT id FROM alerts WHERE rule_id = $1 AND tenant_id = $2 AND status = $3 ORDER BY fired_at DESC LIMIT 1',
    [ruleId, tenantId, 'active']
  );
  return rows[0]?.id;
}

/**
 * Simula un heartbeat del agente.
 */
async function sendHeartbeat(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
  version?: string
): Promise<void> {
  await pool.query(
    `UPDATE agents SET status = 'online', last_heartbeat_at = now()
     ${version ? ', version = $3' : ''}
     WHERE tenant_id = $1 AND agent_id = $2`,
    version ? [tenantId, agentId, version] : [tenantId, agentId]
  );
}
```

### Consideraciones de Timeout

Los tests de cross-flow involucran multiples operaciones secuenciales. Se recomiendan los siguientes timeouts:

| Test | Timeout sugerido | Justificacion |
|------|------------------|---------------|
| TC-CROSS-001 | 15s | 3 reintentos de tarea + evaluacion + WS |
| TC-CROSS-002 | 20s | Tarea + evaluacion + auto-analysis |
| TC-CROSS-003 | 30s | Cadena completa de 5 modulos |
| TC-CROSS-004 | 25s | Similar a 003 pero sin ejecucion final |
| TC-CROSS-005 | 15s | TTL check + reconexion + dispatch |
| TC-CROSS-006 | 20s | Absence eval x3 ciclos |
| TC-CROSS-007 | 25s | Graceful shutdown + update + healthcheck |
| TC-CROSS-008 | 25s | Update + rollback + verificacion tasks |
| TC-CROSS-009 | 30s | Mega-test: 11 requests HTTP + queries BD |
| TC-CROSS-010 | 15s | 4 eventos WS con 5s de espera |

### Consideraciones WebSocket

Para los tests que verifican eventos WebSocket (TC-CROSS-001, TC-CROSS-005, TC-CROSS-006, TC-CROSS-010), usar el patron con timeout explicito y colector de eventos:

```typescript
function createWsEventCollector(wsClient: WebSocket, expectedTypes: string[], timeoutMs = 5000) {
  const events: Array<{ type: string; payload: unknown; receivedAt: Date }> = [];

  return new Promise<typeof events>((resolve, reject) => {
    const timeout = setTimeout(() => {
      resolve(events); // Resolver con lo que se haya recibido (puede ser parcial)
    }, timeoutMs);

    wsClient.on('message', (data: Buffer) => {
      const event = JSON.parse(data.toString());
      events.push({ type: event.type, payload: event, receivedAt: new Date() });

      if (events.length === expectedTypes.length) {
        clearTimeout(timeout);
        resolve(events);
      }
    });

    wsClient.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}
```
