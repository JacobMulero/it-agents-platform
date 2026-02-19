# Plan de Tests E2E - Sistema de Aprobaciones (Human-in-the-Loop)

**Modulo:** Approval Flow
**Fase:** HIST-034 / HIST-035 / HIST-036 / HIST-037 / HIST-038
**Fecha:** 2026-02-19
**Estado:** Draft

---

## Tabla de Contenidos

1. [Contexto y Alcance](#contexto-y-alcance)
2. [Arquitectura del Flujo](#arquitectura-del-flujo)
3. [Precondiciones Globales](#precondiciones-globales)
4. [Datos de Prueba Comunes](#datos-de-prueba-comunes)
5. [Casos de Prueba](#casos-de-prueba)
   - [Bloque A: Creacion de Solicitud de Aprobacion](#bloque-a-creacion-de-solicitud-de-aprobacion)
   - [Bloque B: Flujo de Aprobacion](#bloque-b-flujo-de-aprobacion)
   - [Bloque C: Flujo de Rechazo](#bloque-c-flujo-de-rechazo)
   - [Bloque D: Expiracion por Timeout](#bloque-d-expiracion-por-timeout)
   - [Bloque E: Inmutabilidad del Audit Trail](#bloque-e-inmutabilidad-del-audit-trail)
   - [Bloque F: Control de Acceso RBAC](#bloque-f-control-de-acceso-rbac)
   - [Bloque G: Configuracion de Politica de Aprobacion](#bloque-g-configuracion-de-politica-de-aprobacion)
   - [Bloque H: Notificacion por WebSocket](#bloque-h-notificacion-por-websocket)
   - [Bloque I: Decisiones Concurrentes](#bloque-i-decisiones-concurrentes)
   - [Bloque J: Aislamiento Multi-Tenant](#bloque-j-aislamiento-multi-tenant)
   - [Bloque K: Evaluacion de Politica en el Agente](#bloque-k-evaluacion-de-politica-en-el-agente)
   - [Bloque L: Filtrado del Audit Log](#bloque-l-filtrado-del-audit-log)
   - [Bloque M: Notificacion de Expiracion al Agente](#bloque-m-notificacion-de-expiracion-al-agente)
6. [Matriz de Cobertura](#matriz-de-cobertura)

---

## Contexto y Alcance

El sistema de aprobaciones implementa un flujo human-in-the-loop que permite a administradores y operadores revisar y decidir sobre acciones de riesgo iniciadas por agentes. El flujo completo abarca:

- Evaluacion de riesgo en el agente (`policy-evaluator.ts`)
- Envio de solicitud al cloud via Azure Service Bus (`approval-requester.ts`)
- Persistencia en `approval_requests` con RLS por tenant
- Notificacion en tiempo real al dashboard via WebSocket (`approval_requested` event)
- Decision del operador via `PUT /api/approval-requests/:id/decide`
- Propagacion de la decision al agente via Service Bus (`agent-commands` topic)
- Registro inmutable en `approval_audit_logs`
- Expiracion automatica de solicitudes pendientes (`expire-approvals.ts`)

**Fuera de alcance:** tests de UI del dashboard (React), tests de carga/performance.

---

## Arquitectura del Flujo

```
Agent                    Azure SB               Cloud API              Dashboard
  |                          |                      |                      |
  |-- policy-evaluator ------>|                      |                      |
  |   (risk >= threshold)     |                      |                      |
  |-- approval_request ------>|                      |                      |
  |   (SB topic: agent-events)|                      |                      |
  |                           |-- handleApproval --->|                      |
  |                           |   RequestMessage()   |                      |
  |                           |                      |-- INSERT approval --->|
  |                           |                      |   _requests (DB)     |
  |                           |                      |-- emitWsEvent ------->|
  |                           |                      |   approval_requested  |
  |                           |                      |                      |-- Admin decides
  |                           |                      |<-- PUT /decide -------|
  |                           |                      |   {approved|rejected} |
  |                           |                      |-- UPDATE status ----->|
  |                           |                      |-- INSERT audit_log -->|
  |<-- approval_decision ---- |<-- publishToSB ------|                      |
  |   (SB topic: agent-commands)                     |                      |
```

---

## Precondiciones Globales

Las siguientes condiciones deben cumplirse antes de ejecutar cualquier caso de prueba:

1. Entorno de integracion levantado: PostgreSQL, Azure Service Bus (emulado o real), servidor cloud-api.
2. Migraciones aplicadas: `014_create_approval_requests.sql`, `015_create_approval_audit_logs.sql`.
3. Tenant A (`TENANT_A_ID`) y Tenant B (`TENANT_B_ID`) provisionados con datos base.
4. Agente registrado bajo Tenant A: `AGENT_A_ID`.
5. Usuarios registrados con distintos roles:
   - `ADMIN_USER_ID` / role=`admin` (Tenant A)
   - `OPERATOR_USER_ID` / role=`operator` (Tenant A)
   - `VIEWER_USER_ID` / role=`viewer` (Tenant A)
   - `ADMIN_B_ID` / role=`admin` (Tenant B)
6. Politica de aprobacion por defecto del tenant: `critical-only`, `default_timeout_minutes: 60`.
7. Headers de autenticacion configurados para cada usuario (Azure Entra ID token o API key segun contexto).

---

## Datos de Prueba Comunes

```json
{
  "approvalRequestLow": {
    "type": "approval_request",
    "agent_id": "{{AGENT_A_ID}}",
    "tenant_id": "{{TENANT_A_ID}}",
    "action": "read-log /var/log/syslog",
    "context": { "trigger": "manual", "lines": 100 },
    "risk_level": "low",
    "timeout_minutes": 30
  },
  "approvalRequestMedium": {
    "type": "approval_request",
    "agent_id": "{{AGENT_A_ID}}",
    "tenant_id": "{{TENANT_A_ID}}",
    "action": "restart-service nginx",
    "context": { "trigger": "alert", "cpu_pct": 95 },
    "risk_level": "medium",
    "timeout_minutes": 60
  },
  "approvalRequestHigh": {
    "type": "approval_request",
    "agent_id": "{{AGENT_A_ID}}",
    "tenant_id": "{{TENANT_A_ID}}",
    "action": "disk-cleanup /tmp",
    "context": { "trigger": "cron", "disk_pct": 92 },
    "risk_level": "high",
    "timeout_minutes": 60
  },
  "approvalRequestCritical": {
    "type": "approval_request",
    "agent_id": "{{AGENT_A_ID}}",
    "tenant_id": "{{TENANT_A_ID}}",
    "action": "reboot-server",
    "context": { "trigger": "manual", "reason": "kernel panic recovery" },
    "risk_level": "critical",
    "timeout_minutes": 15
  },
  "decisionApproved": {
    "decision": "approved"
  },
  "decisionApprovedWithComment": {
    "decision": "approved",
    "comment": "Revisado y autorizado durante ventana de mantenimiento"
  },
  "decisionRejected": {
    "decision": "rejected",
    "comment": "Demasiado riesgo durante horas pico"
  },
  "decisionInvalid": {
    "decision": "maybe"
  }
}
```

---

## Casos de Prueba

---

### Bloque A: Creacion de Solicitud de Aprobacion

---

### TC-APPR-001: Creacion de solicitud con risk_level=high via Service Bus

**Prioridad:** P0
**Precondiciones:**
- Tenant A y agente A provisionados
- Cloud API escuchando el topic de Service Bus `agent-events`

**Datos de prueba:**
```json
{
  "type": "approval_request",
  "request_id": "req-tc001",
  "agent_id": "{{AGENT_A_ID}}",
  "tenant_id": "{{TENANT_A_ID}}",
  "action": "disk-cleanup /tmp",
  "context": { "trigger": "cron", "disk_pct": 92 },
  "risk_level": "high",
  "timeout_minutes": 60
}
```

**Pasos:**
1. Publicar mensaje en Service Bus topic `agent-events` con el payload anterior.
2. Esperar procesamiento por `handleApprovalRequestMessage()` (max 5s).
3. Verificar en BD con query directa:
   ```sql
   SELECT * FROM approval_requests
   WHERE agent_id = '{{AGENT_A_ID}}' AND action = 'disk-cleanup /tmp';
   ```
4. Llamar al endpoint:
   ```http
   GET /api/approval-requests
   Authorization: Bearer {{ADMIN_TOKEN}}
   X-Tenant-Id: {{TENANT_A_ID}}
   ```

**Expected Result:**
- Registro en `approval_requests` con `status='pending'`, `risk_level='high'`, `decided_by=NULL`, `decided_at=NULL`.
- Campo `timeout_at` = `NOW() + 60 minutes` (tolerancia ±5s).
- `GET /api/approval-requests` devuelve HTTP 200 con array que incluye la solicitud creada.
- Evento WebSocket `approval_requested` emitido al tenant A (verificar en Bloque H).
- Entrada en `approval_audit_logs` con `event_type='request_created'`, `actor_id=NULL`.

**Cleanup:** `DELETE FROM approval_requests WHERE action = 'disk-cleanup /tmp' AND tenant_id = '{{TENANT_A_ID}}'`

---

### TC-APPR-002: Creacion de solicitud con risk_level=critical

**Prioridad:** P0
**Precondiciones:** Idem TC-APPR-001.

**Datos de prueba:**
```json
{
  "type": "approval_request",
  "request_id": "req-tc002",
  "agent_id": "{{AGENT_A_ID}}",
  "tenant_id": "{{TENANT_A_ID}}",
  "action": "reboot-server",
  "context": { "trigger": "manual", "reason": "kernel panic recovery" },
  "risk_level": "critical",
  "timeout_minutes": 15
}
```

**Pasos:**
1. Publicar mensaje en Service Bus topic `agent-events`.
2. Esperar procesamiento (max 5s).
3. `GET /api/approval-requests/{{NEW_ID}}` con token de admin.

**Expected Result:**
- HTTP 200 con `risk_level='critical'`, `status='pending'`.
- `timeout_at` = `NOW() + 15 minutes`.
- La solicitud aparece la primera en la lista (orden: critical > high > medium > low, luego ASC por `created_at`).
- Audit log con `event_type='request_created'`.

**Cleanup:** `DELETE FROM approval_requests WHERE action = 'reboot-server' AND tenant_id = '{{TENANT_A_ID}}'`

---

### TC-APPR-003: Creacion de solicitud con todos los risk_levels

**Prioridad:** P1
**Precondiciones:** Idem TC-APPR-001.

**Datos de prueba:** Cuatro mensajes consecutivos con `risk_level` = `low`, `medium`, `high`, `critical`.

**Pasos:**
1. Publicar los cuatro mensajes en Service Bus.
2. Esperar procesamiento de todos (max 10s).
3. `GET /api/approval-requests` con token de admin.

**Expected Result:**
- HTTP 200 con array de 4 elementos.
- Orden de respuesta: critical primero, luego high, medium, low.
- Todos tienen `status='pending'`.
- Cuatro entradas en `approval_audit_logs` con `event_type='request_created'`.

**Cleanup:** `DELETE FROM approval_requests WHERE agent_id = '{{AGENT_A_ID}}' AND tenant_id = '{{TENANT_A_ID}}'`

---

### TC-APPR-004: Mensaje Service Bus invalido es ignorado silenciosamente

**Prioridad:** P2
**Precondiciones:** Cloud API activa.

**Datos de prueba:**
```json
{
  "type": "approval_request",
  "action": "missing-required-fields"
}
```

**Pasos:**
1. Publicar mensaje malformado en Service Bus (sin `agent_id`, `tenant_id`, `timeout_minutes`).
2. Esperar 3 segundos.
3. `GET /api/approval-requests` con token de admin de Tenant A.

**Expected Result:**
- Ninguna solicitud creada en BD.
- HTTP 200 con array vacio (o sin cambios respecto al estado previo).
- Log de error en cloud-api: `Invalid approval_request message received, ignoring`.
- No se lanza excepcion no controlada (el proceso sigue activo).

**Cleanup:** Ninguno.

---

### TC-APPR-005: GET /api/approval-requests con paginacion

**Prioridad:** P2
**Precondiciones:** Tenant A tiene al menos 5 solicitudes pendientes creadas previamente.

**Datos de prueba:** `limit=2`, `offset=0` y `limit=2`, `offset=2`.

**Pasos:**
1. Crear 5 solicitudes pending en Tenant A.
2. `GET /api/approval-requests?limit=2&offset=0` con token de admin.
3. `GET /api/approval-requests?limit=2&offset=2` con token de admin.

**Expected Result:**
- Primera llamada: HTTP 200, array con 2 elementos.
- Segunda llamada: HTTP 200, array con 2 elementos distintos.
- Orden consistente entre llamadas (determinista por risk_level + created_at).

**Cleanup:** `DELETE FROM approval_requests WHERE tenant_id = '{{TENANT_A_ID}}'`

---

### Bloque B: Flujo de Aprobacion

---

### TC-APPR-010: Aprobacion completa: solicitud -> aprobacion -> notificacion al agente

**Prioridad:** P0
**Precondiciones:**
- Solicitud `PENDING_HIGH_ID` existente con `risk_level='high'`, `status='pending'`.
- Service Bus disponible para publicar en `agent-commands`.
- Token de admin valido.

**Datos de prueba:**
```http
PUT /api/approval-requests/{{PENDING_HIGH_ID}}/decide
Authorization: Bearer {{ADMIN_TOKEN}}
Content-Type: application/json

{
  "decision": "approved"
}
```

**Pasos:**
1. Verificar estado inicial: `GET /api/approval-requests/{{PENDING_HIGH_ID}}` -> status=pending.
2. Enviar decision de aprobacion:
   ```http
   PUT /api/approval-requests/{{PENDING_HIGH_ID}}/decide
   Authorization: Bearer {{ADMIN_TOKEN}}
   Content-Type: application/json
   {"decision": "approved"}
   ```
3. Verificar estado actualizado: `GET /api/approval-requests/{{PENDING_HIGH_ID}}`.
4. Verificar mensaje en Service Bus topic `agent-commands`.
5. Verificar audit log:
   ```sql
   SELECT * FROM approval_audit_logs
   WHERE approval_request_id = '{{PENDING_HIGH_ID}}'
   ORDER BY created_at;
   ```

**Expected Result:**
- Paso 2: HTTP 200 con body `{ "id": "...", "status": "approved", "decided_by": "{{ADMIN_USER_ID}}", "decided_at": "<timestamp>", "decision_comment": null }`.
- Paso 3: `status='approved'`, `decided_by='{{ADMIN_USER_ID}}'`, `decided_at` poblado, `decision_comment=null`.
- Paso 4: Mensaje en `agent-commands`:
  ```json
  {
    "type": "approval_decision",
    "request_id": "{{PENDING_HIGH_ID}}",
    "decision": "approved",
    "decided_by": "{{ADMIN_USER_ID}}",
    "comment": null
  }
  ```
- Paso 5: Dos entradas en `approval_audit_logs` para este request: `request_created` y `decision_made`. La entrada `decision_made` tiene `actor_id='{{ADMIN_USER_ID}}'`, `actor_email` poblado, `snapshot` que incluye el estado final del request.

**Cleanup:** N/A (solicitud ya resuelta, no bloquea otros tests).

---

### TC-APPR-011: Aprobacion con comentario

**Prioridad:** P1
**Precondiciones:** Solicitud `PENDING_CRITICAL_ID` existente con `status='pending'`.

**Datos de prueba:**
```json
{
  "decision": "approved",
  "comment": "Revisado y autorizado durante ventana de mantenimiento"
}
```

**Pasos:**
1. `PUT /api/approval-requests/{{PENDING_CRITICAL_ID}}/decide` con el payload anterior y token de admin.
2. `GET /api/approval-requests/{{PENDING_CRITICAL_ID}}`.
3. Verificar audit log: `SELECT snapshot FROM approval_audit_logs WHERE approval_request_id = '{{PENDING_CRITICAL_ID}}' AND event_type = 'decision_made'`.

**Expected Result:**
- HTTP 200 con `decision_comment='Revisado y autorizado durante ventana de mantenimiento'`.
- Campo `decision_comment` persistido en BD.
- El campo `comment` en el mensaje Service Bus coincide con el comentario enviado.
- `snapshot` en el audit log contiene el `decision_comment`.

**Cleanup:** N/A.

---

### TC-APPR-012: Operador (role=operator) puede aprobar

**Prioridad:** P1
**Precondiciones:** Solicitud pending existente, `OPERATOR_USER_ID` con role=operator.

**Datos de prueba:**
```json
{ "decision": "approved" }
```

**Pasos:**
1. `PUT /api/approval-requests/{{PENDING_ID}}/decide` con token de operador.

**Expected Result:**
- HTTP 200, decision aplicada correctamente.
- `decided_by = '{{OPERATOR_USER_ID}}'` en BD.

**Cleanup:** N/A.

---

### Bloque C: Flujo de Rechazo

---

### TC-APPR-020: Rechazo con comentario obligatorio

**Prioridad:** P0
**Precondiciones:** Solicitud `PENDING_MEDIUM_ID` existente con `status='pending'`.

**Datos de prueba:**
```json
{
  "decision": "rejected",
  "comment": "Demasiado riesgo durante horas pico"
}
```

**Pasos:**
1. `GET /api/approval-requests/{{PENDING_MEDIUM_ID}}` -> verificar status=pending.
2. `PUT /api/approval-requests/{{PENDING_MEDIUM_ID}}/decide` con el payload de rechazo y token de admin.
3. `GET /api/approval-requests/{{PENDING_MEDIUM_ID}}`.
4. Verificar mensaje en Service Bus topic `agent-commands`.
5. Verificar audit log.

**Expected Result:**
- Paso 2: HTTP 200 con `status='rejected'`, `decision_comment='Demasiado riesgo durante horas pico'`.
- Paso 3: `status='rejected'`, `decided_by='{{ADMIN_USER_ID}}'`, `decided_at` poblado.
- Paso 4: Mensaje `approval_decision` con `decision='rejected'` y `comment='Demasiado riesgo durante horas pico'` en topic `agent-commands`.
- Paso 5: Audit log con `event_type='decision_made'`, `actor_id='{{ADMIN_USER_ID}}'`, snapshot contiene `status: 'rejected'` y `decision_comment`.

**Cleanup:** N/A.

---

### TC-APPR-021: Rechazo sin comentario

**Prioridad:** P1
**Precondiciones:** Solicitud pending existente.

**Datos de prueba:**
```json
{ "decision": "rejected" }
```

**Pasos:**
1. `PUT /api/approval-requests/{{PENDING_ID}}/decide` sin campo `comment`.

**Expected Result:**
- HTTP 200 con `status='rejected'`, `decision_comment=null`.
- Mensaje en Service Bus: `comment: undefined` (o campo ausente).

**Cleanup:** N/A.

---

### TC-APPR-022: Decision con valor invalido es rechazada

**Prioridad:** P1
**Precondiciones:** Solicitud pending existente.

**Datos de prueba:**
```json
{ "decision": "maybe" }
```

**Pasos:**
1. `PUT /api/approval-requests/{{PENDING_ID}}/decide` con decision invalida.

**Expected Result:**
- HTTP 400 con body `{ "error": "Invalid decision, must be approved or rejected" }`.
- Estado del registro en BD no cambia (sigue `status='pending'`).
- No se publica ningun mensaje en Service Bus.
- No se crea entrada en `approval_audit_logs`.

**Cleanup:** N/A.

---

### TC-APPR-023: Decision sobre solicitud inexistente

**Prioridad:** P1
**Precondiciones:** ID no existente en BD.

**Datos de prueba:**
```json
{ "decision": "approved" }
```

**Pasos:**
1. `PUT /api/approval-requests/00000000-0000-0000-0000-000000000000/decide` con token de admin.

**Expected Result:**
- HTTP 404 con body `{ "error": "not_found" }`.

**Cleanup:** N/A.

---

### Bloque D: Expiracion por Timeout

---

### TC-APPR-030: Job de expiracion marca solicitudes con timeout_at en el pasado

**Prioridad:** P0
**Precondiciones:**
- Solicitud `EXPIRABLE_ID` creada con `timeout_minutes=1`.
- Job `expire-approvals.ts` configurado con `intervalMs`.

**Datos de prueba:**
```sql
-- Setup: forzar timeout al pasado
UPDATE approval_requests
SET timeout_at = NOW() - INTERVAL '1 second'
WHERE id = '{{EXPIRABLE_ID}}';
```

**Pasos:**
1. Crear solicitud con `timeout_minutes=1`.
2. Ejecutar `UPDATE` para forzar `timeout_at` al pasado (o esperar 1 minuto).
3. Invocar `expireApprovals({ pool, logger })` directamente o esperar ciclo del job (15s por defecto).
4. `GET /api/approval-requests/{{EXPIRABLE_ID}}` con token de admin.

**Expected Result:**
- HTTP 200 con `status='expired'`.
- `decided_at` poblado con timestamp del momento de expiracion.
- `decided_by=NULL` (la expiracion no tiene actor humano).
- La solicitud ya no aparece en `GET /api/approval-requests` (que lista solo `pending`).
- Entrada en `approval_audit_logs` con `event_type='request_expired'`, `actor_id=NULL`.

**Cleanup:** `DELETE FROM approval_requests WHERE id = '{{EXPIRABLE_ID}}'`

---

### TC-APPR-031: Solicitud expirada no puede ser aprobada

**Prioridad:** P0
**Precondiciones:** Solicitud `EXPIRED_ID` con `status='expired'`.

**Datos de prueba:**
```json
{ "decision": "approved" }
```

**Pasos:**
1. Verificar estado: `GET /api/approval-requests/{{EXPIRED_ID}}` -> status=expired.
2. Intentar decision: `PUT /api/approval-requests/{{EXPIRED_ID}}/decide` con `{"decision": "approved"}`.

**Expected Result:**
- HTTP 409 con body `{ "error": "request_expired" }`.
- Estado en BD no cambia (`status` sigue `expired`).
- No se publica ningun mensaje en Service Bus.
- No se crea nueva entrada en `approval_audit_logs`.

**Cleanup:** N/A.

---

### TC-APPR-032: Solicitud expirada no puede ser rechazada

**Prioridad:** P1
**Precondiciones:** Idem TC-APPR-031.

**Datos de prueba:**
```json
{ "decision": "rejected", "comment": "Intento tardio" }
```

**Pasos:**
1. `PUT /api/approval-requests/{{EXPIRED_ID}}/decide` con decision rejected.

**Expected Result:**
- HTTP 409 con body `{ "error": "request_expired" }`.

**Cleanup:** N/A.

---

### TC-APPR-033: El job de expiracion solo afecta solicitudes pending con timeout en el pasado

**Prioridad:** P1
**Precondiciones:** Tres solicitudes en BD: una `pending` con timeout pasado, una `pending` con timeout futuro, una `approved`.

**Pasos:**
1. Crear las tres solicitudes con los estados descritos.
2. Invocar `expireApprovals()`.
3. Verificar estado de las tres solicitudes.

**Expected Result:**
- Solo la solicitud `pending` con timeout pasado cambia a `expired`.
- La solicitud `pending` con timeout futuro mantiene `status='pending'`.
- La solicitud `approved` mantiene `status='approved'`.

**Cleanup:** `DELETE FROM approval_requests WHERE tenant_id = '{{TENANT_A_ID}}'`

---

### TC-APPR-034: Job de expiracion con advisory lock evita doble procesamiento

**Prioridad:** P2
**Precondiciones:** Dos instancias de cloud-api activas (o simulacion de concurrencia).

**Datos de prueba:** 10 solicitudes pending con timeout en el pasado.

**Pasos:**
1. Crear 10 solicitudes pending expiradas.
2. Invocar `expireApprovals()` dos veces concurrentemente.
3. Verificar que cada solicitud tiene exactamente una entrada `request_expired` en `approval_audit_logs`.

**Expected Result:**
- Las 10 solicitudes pasan a `expired`.
- Sin duplicados en `approval_audit_logs` (exactamente un `request_expired` por solicitud).
- La segunda llamada a `expireApprovals` retorna sin hacer cambios (advisory lock adquirido por la primera).

**Cleanup:** `DELETE FROM approval_requests WHERE tenant_id = '{{TENANT_A_ID}}'`

---

### TC-APPR-035: Agente recibe timeout local cuando el cloud no responde

**Prioridad:** P1
**Precondiciones:** `ApprovalRequester` configurado con `timeoutMinutes=0.01` (0.6 segundos para test).

**Pasos:**
1. Llamar `approvalRequester.requestApproval({ action: 'test', riskLevel: 'high', timeoutMinutes: 0.01, context: {} })`.
2. No invocar `receiveDecision()`.
3. Esperar que el Promise se resuelva.

**Expected Result:**
- `ApprovalDecisionResult.decision === 'timeout'`.
- `decidedBy` y `comment` son `undefined`.
- La entrada en `this.pending` se elimina correctamente (no memory leak).

**Cleanup:** `approvalRequester.dispose()`.

---

### Bloque E: Inmutabilidad del Audit Trail

---

### TC-APPR-040: No se pueden actualizar registros del audit log

**Prioridad:** P0
**Precondiciones:**
- Al menos una entrada en `approval_audit_logs` para Tenant A (`AUDIT_LOG_ID`).
- Acceso directo a BD con rol `app_user`.

**Datos de prueba:**
```sql
UPDATE approval_audit_logs
SET actor_email = 'hacked@evil.com'
WHERE id = '{{AUDIT_LOG_ID}}';
```

**Pasos:**
1. Obtener `AUDIT_LOG_ID` de una entrada existente.
2. Intentar ejecutar el UPDATE con rol `app_user`.

**Expected Result:**
- Error de PostgreSQL: `ERROR: permission denied for table approval_audit_logs` o violacion de RLS policy (no existe politica UPDATE).
- La entrada en BD permanece inalterada.
- `actor_email` sigue siendo el valor original.

**Cleanup:** N/A.

---

### TC-APPR-041: No se pueden eliminar registros del audit log

**Prioridad:** P0
**Precondiciones:** Idem TC-APPR-040.

**Datos de prueba:**
```sql
DELETE FROM approval_audit_logs WHERE id = '{{AUDIT_LOG_ID}}';
```

**Pasos:**
1. Intentar DELETE con rol `app_user`.

**Expected Result:**
- Error de PostgreSQL: permiso denegado o violacion de RLS (no existe politica DELETE).
- La fila permanece en la tabla.
- `SELECT COUNT(*) FROM approval_audit_logs WHERE id = '{{AUDIT_LOG_ID}}'` devuelve 1.

**Cleanup:** N/A.

---

### TC-APPR-042: Solo se permite INSERT en approval_audit_logs

**Prioridad:** P0
**Precondiciones:** Acceso a BD con rol `app_user`, tenant context configurado.

**Datos de prueba:**
```sql
INSERT INTO approval_audit_logs
  (tenant_id, approval_request_id, event_type, snapshot)
VALUES
  ('{{TENANT_A_ID}}', '{{APPROVAL_REQUEST_ID}}', 'request_created', '{}');
```

**Pasos:**
1. Configurar `SET LOCAL rls.tenant_id = '{{TENANT_A_ID}}'`.
2. Ejecutar el INSERT con rol `app_user`.
3. Verificar que la fila existe.

**Expected Result:**
- INSERT ejecutado correctamente.
- `SELECT` devuelve la nueva fila.
- No existe politica UPDATE ni DELETE (verificar con `SELECT * FROM pg_policies WHERE tablename = 'approval_audit_logs'`).

**Cleanup:** `DELETE` no es posible via `app_user`; limpiar con rol `superuser` en el entorno de test.

---

### TC-APPR-043: FORCE ROW LEVEL SECURITY impide acceso sin tenant context

**Prioridad:** P0
**Precondiciones:** BD con `FORCE ROW LEVEL SECURITY` activo en `approval_audit_logs`.

**Datos de prueba:**
```sql
-- Sin SET LOCAL rls.tenant_id
SELECT * FROM approval_audit_logs;
```

**Pasos:**
1. Conectar como `app_user` sin configurar `rls.tenant_id`.
2. Ejecutar SELECT.

**Expected Result:**
- Resultado vacio (0 filas) o error de contexto RLS.
- Ningun registro expuesto sin tenant context correcto.

**Cleanup:** N/A.

---

### TC-APPR-044: El snapshot en el audit log refleja el estado en el momento del evento

**Prioridad:** P1
**Precondiciones:** Solicitud pending. Audit log con entrada `request_created`.

**Pasos:**
1. Crear solicitud pending. Capturar `APPROVAL_ID`.
2. Aprobar: `PUT /api/approval-requests/{{APPROVAL_ID}}/decide` con `{"decision": "approved", "comment": "OK"}`.
3. Consultar audit log:
   ```sql
   SELECT event_type, snapshot FROM approval_audit_logs
   WHERE approval_request_id = '{{APPROVAL_ID}}'
   ORDER BY created_at;
   ```

**Expected Result:**
- Dos filas en orden: `request_created`, `decision_made`.
- `request_created.snapshot.approval_request.status = 'pending'`.
- `decision_made.snapshot.approval_request.status = 'approved'`.
- `decision_made.snapshot.approval_request.decision_comment = 'OK'`.
- Los snapshots son inmutables: modificar el request original no altera el snapshot guardado.

**Cleanup:** N/A.

---

### Bloque F: Control de Acceso RBAC

---

### TC-APPR-050: Viewer no puede decidir sobre solicitudes

**Prioridad:** P0
**Precondiciones:** `VIEWER_USER_ID` con role=viewer, solicitud pending existente.

**Datos de prueba:**
```json
{ "decision": "approved" }
```

**Pasos:**
1. `PUT /api/approval-requests/{{PENDING_ID}}/decide` con token de viewer.

**Expected Result:**
- HTTP 403 con body que indica permiso denegado.
- El estado de la solicitud en BD no cambia.
- No se publica mensaje en Service Bus.

**Cleanup:** N/A.

---

### TC-APPR-051: Request sin autenticacion es rechazada

**Prioridad:** P0
**Precondiciones:** Ninguna.

**Pasos:**
1. `GET /api/approval-requests` sin header Authorization.
2. `PUT /api/approval-requests/{{ANY_ID}}/decide` sin header Authorization.

**Expected Result:**
- HTTP 401 en ambos casos.
- Body `{ "error": "Missing tenant" }` o equivalente del middleware de autenticacion.

**Cleanup:** N/A.

---

### TC-APPR-052: Request con tenant incorrecto (token de Tenant B intentando ver Tenant A)

**Prioridad:** P0
**Precondiciones:** Admin de Tenant B con token valido, solicitudes pending en Tenant A.

**Pasos:**
1. `GET /api/approval-requests` con token de admin de Tenant B.
2. `GET /api/approval-requests/{{PENDING_TENANT_A_ID}}` con token de admin de Tenant B.

**Expected Result:**
- `GET /api/approval-requests`: HTTP 200 con array vacio (RLS filtra por tenant_id de Tenant B).
- `GET /api/approval-requests/{{PENDING_TENANT_A_ID}}`: HTTP 404 (RLS no devuelve el registro).

**Cleanup:** N/A.

---

### TC-APPR-053: Operador puede listar pero no puede acceder a configuracion de politica (admin-only)

**Prioridad:** P1
**Precondiciones:** `OPERATOR_USER_ID` con role=operator.

**Pasos:**
1. `GET /api/approval-requests` con token de operador.
2. `GET /api/audit/approvals` con token de operador.

**Expected Result:**
- Paso 1: HTTP 200 (operador puede listar solicitudes).
- Paso 2: HTTP 403 (audit trail es admin-only).

**Cleanup:** N/A.

---

### TC-APPR-054: Admin puede acceder al audit trail

**Prioridad:** P1
**Precondiciones:** `ADMIN_USER_ID` con role=admin, al menos 3 entradas en `approval_audit_logs`.

**Pasos:**
1. `GET /api/audit/approvals` con token de admin.

**Expected Result:**
- HTTP 200 con array de entradas del audit log.
- Solo entradas del tenant del admin (RLS activo).

**Cleanup:** N/A.

---

### Bloque G: Configuracion de Politica de Aprobacion

---

### TC-APPR-060: Configurar politica mode=always-ask

**Prioridad:** P1
**Precondiciones:** Tenant A existe, admin autenticado.

**Datos de prueba:**
```json
{
  "mode": "always-ask",
  "default_timeout_minutes": 30
}
```

**Pasos:**
1. `PUT /api/tenants/settings/approval-policy` (o endpoint equivalente) con el payload anterior y token de admin.
2. Verificar en BD:
   ```sql
   SELECT settings->'approval_policy' FROM tenants WHERE id = '{{TENANT_A_ID}}';
   ```
3. Verificar mensaje `policy_changed` en Service Bus.

**Expected Result:**
- HTTP 200 con la politica guardada.
- BD actualizada: `settings.approval_policy.mode = 'always-ask'`.
- Mensaje en Service Bus: `{ "type": "policy_changed", "tenant_id": "{{TENANT_A_ID}}", "policy": { "mode": "always-ask", ... } }`.

**Cleanup:** Restaurar politica original (`critical-only`).

---

### TC-APPR-061: Configurar politica mode=allowlist con entradas validas

**Prioridad:** P1
**Precondiciones:** Admin autenticado.

**Datos de prueba:**
```json
{
  "mode": "allowlist",
  "allowlist": [
    { "action": "read-log *", "description": "Lectura de logs permitida" },
    { "action": "restart-service nginx", "description": "Restart nginx siempre permitido" }
  ],
  "default_timeout_minutes": 60
}
```

**Pasos:**
1. `PUT` con el payload anterior.
2. Verificar en BD.

**Expected Result:**
- HTTP 200, politica guardada con el allowlist completo.
- `allowlist` array correctamente persistido en `settings` JSONB.

**Cleanup:** Restaurar politica original.

---

### TC-APPR-062: Politica invalida: mode=allowlist sin allowlist array

**Prioridad:** P1
**Precondiciones:** Admin autenticado.

**Datos de prueba:**
```json
{
  "mode": "allowlist",
  "default_timeout_minutes": 60
}
```

**Pasos:**
1. `PUT` con el payload anterior.

**Expected Result:**
- HTTP 400 con body `{ "error": "allowlist mode requires a non-empty allowlist array" }`.
- BD no actualizada.

**Cleanup:** N/A.

---

### TC-APPR-063: Politica invalida: timeout fuera de rango (0 minutos)

**Prioridad:** P1
**Precondiciones:** Admin autenticado.

**Datos de prueba:**
```json
{
  "mode": "critical-only",
  "default_timeout_minutes": 0
}
```

**Pasos:**
1. `PUT` con el payload anterior.

**Expected Result:**
- HTTP 400 con body `{ "error": "default_timeout_minutes must be between 1 and 1440" }`.

**Cleanup:** N/A.

---

### TC-APPR-064: Politica invalida: timeout fuera de rango (1441 minutos)

**Prioridad:** P2
**Precondiciones:** Admin autenticado.

**Datos de prueba:**
```json
{
  "mode": "critical-only",
  "default_timeout_minutes": 1441
}
```

**Pasos:**
1. `PUT` con el payload anterior.

**Expected Result:**
- HTTP 400 con body `{ "error": "default_timeout_minutes must be between 1 and 1440" }`.

**Cleanup:** N/A.

---

### TC-APPR-065: Politica mode=autonomous: el agente no envia solicitudes

**Prioridad:** P1
**Precondiciones:**
- Politica del tenant configurada como `autonomous`.
- `ApprovalPolicyCache` del agente sincronizada con la politica del tenant.

**Datos de prueba:**
```typescript
const policy = { mode: 'autonomous', default_timeout_minutes: 60 };
const result = shouldRequestApproval('reboot-server', 'critical', policy);
```

**Pasos:**
1. Llamar a `shouldRequestApproval('reboot-server', 'critical', policy)` donde `policy.mode = 'autonomous'`.

**Expected Result:**
- `result.needsApproval === false`.
- `result.reason === 'Policy: autonomous'`.
- El agente ejecuta la accion directamente sin enviar solicitud al cloud.

**Cleanup:** N/A.

---

### TC-APPR-066: Politica mode=critical-only: aprobacion solo para high y critical

**Prioridad:** P1
**Precondiciones:** `PolicyConfig` con `mode='critical-only'`.

**Datos de prueba:**
```typescript
const policy = { mode: 'critical-only', default_timeout_minutes: 60 };
```

**Pasos:**
1. Llamar `shouldRequestApproval('read-log /var/log/app.log', 'low', policy)`.
2. Llamar `shouldRequestApproval('restart-service apache', 'medium', policy)`.
3. Llamar `shouldRequestApproval('disk-cleanup /tmp', 'high', policy)`.
4. Llamar `shouldRequestApproval('reboot-server', 'critical', policy)`.

**Expected Result:**
- Paso 1: `needsApproval=false`, reason incluye `low below threshold`.
- Paso 2: `needsApproval=false`, reason incluye `medium below threshold`.
- Paso 3: `needsApproval=true`, reason incluye `risk=high`.
- Paso 4: `needsApproval=true`, reason incluye `risk=critical`.

**Cleanup:** N/A.

---

### TC-APPR-067: Politica mode=allowlist: accion con wildcard es permitida sin aprobacion

**Prioridad:** P1
**Precondiciones:** Politica allowlist con `action: "read-log *"`.

**Datos de prueba:**
```typescript
const policy = {
  mode: 'allowlist',
  allowlist: [{ action: 'read-log *', description: 'Logs OK' }],
  default_timeout_minutes: 60
};
```

**Pasos:**
1. Llamar `shouldRequestApproval('read-log /var/log/nginx.log', 'medium', policy)`.
2. Llamar `shouldRequestApproval('delete-file /etc/hosts', 'medium', policy)`.

**Expected Result:**
- Paso 1: `needsApproval=false` (wildcard match).
- Paso 2: `needsApproval=true` (no match en allowlist).

**Cleanup:** N/A.

---

### Bloque H: Notificacion por WebSocket

---

### TC-APPR-070: Evento approval_requested emitido al crear una solicitud

**Prioridad:** P0
**Precondiciones:**
- Cliente WebSocket conectado al namespace/room de Tenant A en el dashboard.
- Token de admin valido para la conexion WebSocket.

**Datos de prueba:** Mensaje Service Bus con `risk_level='critical'`.

**Pasos:**
1. Establecer conexion WebSocket autenticada al dashboard para Tenant A.
2. Suscribirse al evento `approval_requested`.
3. Publicar mensaje `approval_request` en Service Bus.
4. Esperar recepcion del evento WebSocket (max 5s).

**Expected Result:**
- Evento recibido con estructura:
  ```json
  {
    "type": "approval_requested",
    "requestId": "{{UUID}}",
    "agentId": "{{AGENT_A_ID}}",
    "action": "reboot-server",
    "riskLevel": "critical",
    "timeout": 15,
    "timestamp": "{{ISO8601}}"
  }
  ```
- El evento llega antes del timeout de 5 segundos.
- Solo los clientes del Tenant A reciben el evento (no Tenant B).

**Cleanup:** Cerrar conexion WebSocket.

---

### TC-APPR-071: Clientes de otros tenants no reciben eventos de Tenant A

**Prioridad:** P0
**Precondiciones:**
- Cliente WebSocket A conectado para Tenant A.
- Cliente WebSocket B conectado para Tenant B.

**Pasos:**
1. Conectar cliente A (Tenant A) y cliente B (Tenant B).
2. Publicar mensaje `approval_request` para Tenant A en Service Bus.
3. Verificar eventos recibidos por ambos clientes.

**Expected Result:**
- Cliente A recibe evento `approval_requested`.
- Cliente B NO recibe ningun evento.

**Cleanup:** Cerrar conexiones WebSocket.

---

### TC-APPR-072: Reconexion WebSocket no pierde eventos durante la caida

**Prioridad:** P2
**Precondiciones:** Dashboard con soporte de reconexion automatica.

**Pasos:**
1. Conectar cliente WebSocket para Tenant A.
2. Desconectar el cliente (simular caida de red).
3. Publicar solicitud de aprobacion en Service Bus mientras el cliente esta desconectado.
4. Reconectar el cliente.
5. Llamar `GET /api/approval-requests` para sincronizar estado.

**Expected Result:**
- Tras reconexion, el cliente puede recuperar la solicitud pending via HTTP polling.
- El sistema no depende exclusivamente del evento WebSocket para la consistencia (HTTP es la fuente de verdad).

**Cleanup:** Cerrar conexion WebSocket.

---

### Bloque I: Decisiones Concurrentes

---

### TC-APPR-080: Dos decisiones concurrentes sobre la misma solicitud: solo una gana

**Prioridad:** P0
**Precondiciones:** Solicitud `CONCURRENT_ID` con `status='pending'`.

**Pasos:**
1. Lanzar dos requests HTTP concurrentes (Promise.all) sobre la misma solicitud:
   - Request 1: `PUT /api/approval-requests/{{CONCURRENT_ID}}/decide` con `{"decision": "approved"}` y token de admin.
   - Request 2: `PUT /api/approval-requests/{{CONCURRENT_ID}}/decide` con `{"decision": "rejected"}` y token de operator.
2. Esperar ambas respuestas.
3. Verificar estado final en BD.
4. Verificar entradas en `approval_audit_logs`.

**Expected Result:**
- Exactamente una de las dos requests retorna HTTP 200 (la que gana el UPDATE atomico `WHERE status='pending'`).
- La otra retorna HTTP 409 con `{ "error": "already_decided" }`.
- El estado final en BD es consistente (`status` = valor de la decision ganadora).
- Solo una entrada `decision_made` en `approval_audit_logs` (no duplicados).
- Solo un mensaje publicado en Service Bus topic `agent-commands`.

**Cleanup:** N/A.

---

### TC-APPR-081: Decision sobre solicitud ya aprobada devuelve already_decided

**Prioridad:** P1
**Precondiciones:** Solicitud `APPROVED_ID` con `status='approved'`.

**Datos de prueba:**
```json
{ "decision": "rejected" }
```

**Pasos:**
1. `PUT /api/approval-requests/{{APPROVED_ID}}/decide` con `{"decision": "rejected"}`.

**Expected Result:**
- HTTP 409 con body `{ "error": "already_decided" }`.
- Estado en BD permanece `approved`.

**Cleanup:** N/A.

---

### TC-APPR-082: Decision sobre solicitud ya rechazada devuelve already_decided

**Prioridad:** P1
**Precondiciones:** Solicitud `REJECTED_ID` con `status='rejected'`.

**Datos de prueba:**
```json
{ "decision": "approved" }
```

**Pasos:**
1. `PUT /api/approval-requests/{{REJECTED_ID}}/decide` con `{"decision": "approved"}`.

**Expected Result:**
- HTTP 409 con body `{ "error": "already_decided" }`.

**Cleanup:** N/A.

---

### Bloque J: Aislamiento Multi-Tenant

---

### TC-APPR-090: Admin de Tenant B no puede decidir sobre solicitudes de Tenant A

**Prioridad:** P0
**Precondiciones:**
- Solicitud `PENDING_TENANT_A_ID` en Tenant A.
- `ADMIN_B_ID` con role=admin en Tenant B.

**Datos de prueba:**
```json
{ "decision": "approved" }
```

**Pasos:**
1. `PUT /api/approval-requests/{{PENDING_TENANT_A_ID}}/decide` con token de admin de Tenant B.

**Expected Result:**
- HTTP 404 (RLS filtra la solicitud por tenant_id = Tenant B, no encuentra la solicitud de Tenant A).
- Estado de la solicitud en BD no cambia.
- No se publica mensaje en Service Bus.

**Cleanup:** N/A.

---

### TC-APPR-091: Audit logs de Tenant A no son visibles desde Tenant B

**Prioridad:** P0
**Precondiciones:**
- Entradas en `approval_audit_logs` para Tenant A.
- Admin de Tenant B autenticado.

**Pasos:**
1. `GET /api/audit/approvals` con token de admin de Tenant B.

**Expected Result:**
- HTTP 200 con array vacio (RLS en `approval_audit_logs` filtra por `tenant_id`).
- Ningun dato de Tenant A es expuesto.

**Cleanup:** N/A.

---

### TC-APPR-092: Cascade delete: eliminar tenant elimina sus approval_requests y audit_logs

**Prioridad:** P2
**Precondiciones:** Tenant de test `TENANT_DEL_ID` con solicitudes y audit logs.

**Pasos:**
1. Crear `TENANT_DEL_ID` con agente, solicitudes y audit logs.
2. `DELETE FROM tenants WHERE id = '{{TENANT_DEL_ID}}'` (con rol superuser en test).
3. Verificar que no quedan registros huerfanos.

**Expected Result:**
- `SELECT COUNT(*) FROM approval_requests WHERE tenant_id = '{{TENANT_DEL_ID}}'` devuelve 0.
- `SELECT COUNT(*) FROM approval_audit_logs WHERE tenant_id = '{{TENANT_DEL_ID}}'` devuelve 0.
- ON DELETE CASCADE de FK correctamente configurado.

**Cleanup:** N/A (el tenant fue eliminado en el test).

---

### Bloque K: Evaluacion de Politica en el Agente

---

### TC-APPR-100: Agente solicita aprobacion cuando la politica lo requiere

**Prioridad:** P0
**Precondiciones:**
- `ApprovalPolicyCache` del agente con politica `critical-only`.
- `ApprovalRequester` configurado y conectado a Service Bus.
- `MOCK_SEND` captura mensajes salientes.

**Pasos:**
1. Instanciar `ApprovalRequester` con `send = MOCK_SEND`.
2. Llamar `approvalRequester.requestApproval({ action: 'reboot-server', riskLevel: 'critical', timeoutMinutes: 30, context: {} })`.
3. Verificar `MOCK_SEND` invocado.
4. Simular respuesta: llamar `approvalRequester.receiveDecision(requestId, { decision: 'approved', decided_by: 'admin-id' })`.
5. Verificar que el Promise se resuelve.

**Expected Result:**
- Paso 3: `MOCK_SEND` llamado con `{ type: 'approval_request', action: 'reboot-server', risk_level: 'critical', ... }`.
- Paso 5: Promise resuelto con `{ decision: 'approved', decidedBy: 'admin-id', comment: undefined }`.
- Sin memory leaks: `pending` Map vacio tras resolucion.

**Cleanup:** `approvalRequester.dispose()`.

---

### TC-APPR-101: Agente NO solicita aprobacion para acciones en el allowlist

**Prioridad:** P1
**Precondiciones:**
- Politica `mode='allowlist'` con `allowlist = [{ action: 'read-log *' }]`.
- `MOCK_SEND` configurado.

**Pasos:**
1. Llamar `shouldRequestApproval('read-log /var/log/app.log', 'medium', allowlistPolicy)`.
2. Verificar resultado.

**Expected Result:**
- `needsApproval === false`.
- `MOCK_SEND` NO es invocado (el agente ejecuta directamente sin solicitar aprobacion).

**Cleanup:** N/A.

---

### TC-APPR-102: ApprovalPolicyCache persiste y carga politica desde disco

**Prioridad:** P1
**Precondiciones:** `ApprovalPolicyCache` con `FsDeps` mockeados.

**Pasos:**
1. Instanciar `ApprovalPolicyCache` con `filePath='/tmp/policy-test.json'` y `FsDeps` mock.
2. Llamar `cache.set({ mode: 'always-ask', default_timeout_minutes: 45 })`.
3. Llamar `cache.persist()`.
4. Verificar que `writeFile` fue llamado con el JSON correcto.
5. Instanciar nueva cache con `readFile` mock que devuelve el JSON guardado.
6. Llamar `cache.loadFromDisk()`.
7. Verificar `cache.get()`.

**Expected Result:**
- Paso 4: `writeFile` llamado con `'{"mode":"always-ask","default_timeout_minutes":45}'` (o equivalente).
- Paso 7: `cache.get()` devuelve `{ mode: 'always-ask', default_timeout_minutes: 45 }`.

**Cleanup:** N/A.

---

### TC-APPR-103: ApprovalPolicyCache usa politica por defecto si el fichero no existe

**Prioridad:** P2
**Precondiciones:** `FsDeps.readFile` lanza error (fichero no encontrado).

**Pasos:**
1. Instanciar `ApprovalPolicyCache` con `readFile` que rechaza la Promise.
2. Llamar `cache.loadFromDisk()`.
3. Verificar `cache.get()`.

**Expected Result:**
- No se lanza excepcion.
- `cache.get()` devuelve la politica por defecto: `{ mode: 'critical-only', default_timeout_minutes: 60 }`.

**Cleanup:** N/A.

---

### TC-APPR-104: AgentReceiveDecision tarde es ignorada silenciosamente

**Prioridad:** P2
**Precondiciones:** `ApprovalRequester` con entrada `pending` ya resuelta o eliminada.

**Pasos:**
1. Llamar `approvalRequester.receiveDecision('nonexistent-req-id', { decision: 'approved', decided_by: 'x' })`.

**Expected Result:**
- Sin excepcion lanzada.
- Log de warning: `Received late decision for request nonexistent-req-id, ignoring`.
- El `pending` Map no se modifica.

**Cleanup:** N/A.

---

### Bloque L: Filtrado del Audit Log

---

### TC-APPR-110: Filtrar audit log por rango de fechas

**Prioridad:** P1
**Precondiciones:**
- Entradas en `approval_audit_logs` distribuidas en distintas fechas.
- Admin autenticado.

**Datos de prueba:**
```
GET /api/audit/approvals?from=2026-02-01T00:00:00Z&to=2026-02-15T23:59:59Z
```

**Pasos:**
1. Crear entradas de audit con `created_at` en distintas fechas (antes, dentro y despues del rango).
2. `GET /api/audit/approvals?from=2026-02-01T00:00:00Z&to=2026-02-15T23:59:59Z` con token de admin.

**Expected Result:**
- HTTP 200 con solo entradas cuyo `created_at` esta entre `from` y `to` (inclusive).
- Entradas fuera del rango no incluidas.
- Ordenadas por `created_at DESC`.

**Cleanup:** N/A.

---

### TC-APPR-111: Filtrar audit log por agent_id

**Prioridad:** P1
**Precondiciones:**
- Entradas de audit para agente A y agente B en el mismo tenant.
- Admin autenticado.

**Datos de prueba:**
```
GET /api/audit/approvals?agentId={{AGENT_A_ID}}
```

**Pasos:**
1. `GET /api/audit/approvals?agentId={{AGENT_A_ID}}` con token de admin.

**Expected Result:**
- HTTP 200 con solo entradas donde `snapshot->'approval_request'->>'agent_id' = '{{AGENT_A_ID}}'`.

**Cleanup:** N/A.

---

### TC-APPR-112: Filtrar audit log por actor_id

**Prioridad:** P1
**Precondiciones:**
- Decisiones tomadas por `ADMIN_USER_ID` y `OPERATOR_USER_ID`.
- Admin autenticado.

**Datos de prueba:**
```
GET /api/audit/approvals?actorId={{ADMIN_USER_ID}}
```

**Pasos:**
1. `GET /api/audit/approvals?actorId={{ADMIN_USER_ID}}` con token de admin.

**Expected Result:**
- HTTP 200 con solo entradas donde `actor_id = '{{ADMIN_USER_ID}}'`.
- Entradas de `OPERATOR_USER_ID` no incluidas.

**Cleanup:** N/A.

---

### TC-APPR-113: Filtrar audit log por event_type

**Prioridad:** P1
**Precondiciones:**
- Entradas de tipo `request_created`, `decision_made` y `request_expired` en la BD.
- Admin autenticado.

**Datos de prueba:**
```
GET /api/audit/approvals?eventType=request_expired
```

**Pasos:**
1. `GET /api/audit/approvals?eventType=request_expired` con token de admin.

**Expected Result:**
- HTTP 200 con solo entradas de tipo `request_expired`.

**Cleanup:** N/A.

---

### TC-APPR-114: Paginacion del audit log (limit/offset)

**Prioridad:** P2
**Precondiciones:** Al menos 10 entradas en `approval_audit_logs` para Tenant A.

**Datos de prueba:**
```
GET /api/audit/approvals?limit=3&offset=0
GET /api/audit/approvals?limit=3&offset=3
```

**Pasos:**
1. Primera llamada con `limit=3&offset=0`.
2. Segunda llamada con `limit=3&offset=3`.
3. Verificar que no hay solapamiento entre las dos paginas.

**Expected Result:**
- Primera llamada: HTTP 200 con 3 entradas.
- Segunda llamada: HTTP 200 con 3 entradas distintas.
- Todas ordenadas `DESC` por `created_at`.

**Cleanup:** N/A.

---

### TC-APPR-115: Limit maximo del audit log es 100

**Prioridad:** P2
**Precondiciones:** Admin autenticado.

**Datos de prueba:**
```
GET /api/audit/approvals?limit=500
```

**Pasos:**
1. `GET /api/audit/approvals?limit=500` con token de admin.

**Expected Result:**
- HTTP 200 con maximo 100 entradas (el servidor aplica `Math.min(limit, 100)`).
- No devuelve error, simplemente limita el resultado.

**Cleanup:** N/A.

---

### TC-APPR-116: Combinacion de multiples filtros

**Prioridad:** P1
**Precondiciones:** Datos variados en `approval_audit_logs`.

**Datos de prueba:**
```
GET /api/audit/approvals?agentId={{AGENT_A_ID}}&eventType=decision_made&from=2026-02-01T00:00:00Z&limit=10
```

**Pasos:**
1. `GET /api/audit/approvals` con los filtros combinados.

**Expected Result:**
- HTTP 200 con entradas que cumplen TODOS los filtros simultanamente (AND logico).
- Solo `decision_made` del agente A desde la fecha indicada.

**Cleanup:** N/A.

---

### Bloque M: Notificacion de Expiracion al Agente

---

### TC-APPR-120: Notificacion de expiracion al agente via Service Bus

**Prioridad:** P0
**Precondiciones:**
- Solicitud `EXPIRABLE_AGENT_ID` creada con `timeout_minutes=1`, `status='pending'`, `agent_id='{{AGENT_A_ID}}'`.
- `ApprovalRequester` del agente con la solicitud registrada en su `pending` Map y en `ApprovalCache`.
- Service Bus disponible (real o mock) para publicar en `agent-commands`.
- Job `expire-approvals.ts` configurado.

**Datos de prueba:**
```sql
-- Setup: forzar timeout al pasado
UPDATE approval_requests
SET timeout_at = NOW() - INTERVAL '1 second'
WHERE id = '{{EXPIRABLE_AGENT_ID}}';
```

```typescript
// Estado previo del agente
const pendingEntry = approvalRequester.pending.get('{{EXPIRABLE_AGENT_ID}}');
// pendingEntry existe con { action: 'disk-cleanup /tmp', riskLevel: 'high', ... }

const cacheEntry = approvalCache.getPending('{{EXPIRABLE_AGENT_ID}}');
// cacheEntry existe
```

**Pasos:**
1. Crear solicitud de aprobacion via Service Bus con `timeout_minutes=1` para agente A.
2. Verificar que el agente registra la solicitud en su `pending` Map y `ApprovalCache`.
3. Forzar `timeout_at` al pasado en BD (o esperar el timeout real).
4. Invocar `expireApprovals({ pool, logger })` o esperar ciclo del job.
5. Verificar estado de la solicitud en BD: `GET /api/approval-requests/{{EXPIRABLE_AGENT_ID}}`.
6. Capturar mensaje publicado en Service Bus topic `agent-commands`.
7. Simular recepcion del mensaje de expiracion en el agente: `approvalRequester.receiveDecision(requestId, { decision: 'expired' })`.
8. Verificar estado interno del agente tras recibir la notificacion.
9. Enviar nueva solicitud de aprobacion desde el agente para verificar operacion normal.

**Expected Result:**
- Paso 5: `status='expired'`, `decided_at` poblado, `decided_by=NULL`.
- Paso 6: Mensaje en `agent-commands` con estructura:
  ```json
  {
    "type": "approval_decision",
    "request_id": "{{EXPIRABLE_AGENT_ID}}",
    "decision": "expired",
    "decided_by": null,
    "comment": null
  }
  ```
- Paso 7: El `ApprovalRequester.receiveDecision` resuelve el Promise pendiente con `{ decision: 'expired', decidedBy: undefined, comment: undefined }`.
- Paso 8:
  - La entrada en `approvalRequester.pending` Map se elimina correctamente (no memory leak).
  - `ApprovalCache.getPending('{{EXPIRABLE_AGENT_ID}}')` retorna `undefined` (entrada limpiada).
  - No se lanza ninguna excepcion durante la limpieza del estado.
- Paso 9: El agente puede enviar una nueva solicitud de aprobacion sin errores. `MOCK_SEND` es invocado correctamente con la nueva solicitud. Confirma que la expiracion previa no deja el agente en estado inconsistente.
- Audit log: entrada con `event_type='request_expired'`, `actor_id=NULL`.
- Log del agente: mensaje de nivel `info` indicando `Approval request {{EXPIRABLE_AGENT_ID}} expired, cleaning up`.

**Cleanup:** `DELETE FROM approval_requests WHERE id = '{{EXPIRABLE_AGENT_ID}}'`; `approvalRequester.dispose()`.

---

## Matriz de Cobertura

| Area                              | TCs                                         | Prioridad Maxima |
|-----------------------------------|---------------------------------------------|------------------|
| Creacion via Service Bus          | TC-APPR-001 a TC-APPR-005                  | P0               |
| Flujo de aprobacion completo      | TC-APPR-010 a TC-APPR-012                  | P0               |
| Flujo de rechazo                  | TC-APPR-020 a TC-APPR-023                  | P0               |
| Expiracion por timeout            | TC-APPR-030 a TC-APPR-035                  | P0               |
| Inmutabilidad del audit trail     | TC-APPR-040 a TC-APPR-044                  | P0               |
| Control de acceso RBAC            | TC-APPR-050 a TC-APPR-054                  | P0               |
| Configuracion de politica         | TC-APPR-060 a TC-APPR-067                  | P1               |
| Notificacion WebSocket            | TC-APPR-070 a TC-APPR-072                  | P0               |
| Decisiones concurrentes           | TC-APPR-080 a TC-APPR-082                  | P0               |
| Aislamiento multi-tenant          | TC-APPR-090 a TC-APPR-092                  | P0               |
| Evaluacion de politica en agente  | TC-APPR-100 a TC-APPR-104                  | P0               |
| Filtrado del audit log            | TC-APPR-110 a TC-APPR-116                  | P1               |
| Notificacion de expiracion agente | TC-APPR-120                                 | P0               |

**Total de casos de prueba:** 43
**P0 (Criticos):** 23
**P1 (Importantes):** 16
**P2 (Complementarios):** 4

---

*Documento generado: 2026-02-19*
*Modulos cubiertos: `approval-request-handler.ts`, `approval-flow-service.ts`, `approval-request-repository.ts`, `approval-audit-service.ts`, `approval-policy-service.ts`, `approval-policy-validator.ts`, `expire-approvals.ts`, `policy-evaluator.ts`, `approval-requester.ts`, `approval-cache.ts`, routes `approval-requests.ts`*
