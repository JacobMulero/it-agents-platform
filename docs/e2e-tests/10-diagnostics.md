# Plan de Pruebas E2E - Diagnosticos IA (modulo 10)

**Fecha:** 2026-02-19
**Modulo:** Diagnosticos con Azure OpenAI
**Tablas:** `diagnostics`, `diagnostic_actions`, `diagnostic_quotas`
**Endpoints cubiertos:**
- `POST   /agents/:id/diagnostics`
- `GET    /agents/:id/diagnostics`
- `GET    /diagnostics/:id`
- `PATCH  /diagnostics/:id/actions/:idx`

---

## Indice

1. [Configuracion del entorno](#configuracion-del-entorno)
2. [Datos de prueba base](#datos-de-prueba-base)
3. [TC-DIAG-001 — Trigger manual](#tc-diag-001)
4. [TC-DIAG-002 — Trigger vinculado a alerta](#tc-diag-002)
5. [TC-DIAG-003 — Analisis IA completo con Azure OpenAI real](#tc-diag-003)
6. [TC-DIAG-004 — Enriquecimiento historico](#tc-diag-004)
7. [TC-DIAG-005 — Transiciones de estado](#tc-diag-005)
8. [TC-DIAG-006 — Timeout de Azure OpenAI](#tc-diag-006)
9. [TC-DIAG-007 — Ciclo de vida de acciones: accept](#tc-diag-007)
10. [TC-DIAG-008 — Ciclo de vida de acciones: modify](#tc-diag-008)
11. [TC-DIAG-009 — Ciclo de vida de acciones: dismiss](#tc-diag-009)
12. [TC-DIAG-010 — Ciclo de vida de acciones: execute](#tc-diag-010)
13. [TC-DIAG-011 — Ejecucion de comando modificado](#tc-diag-011)
14. [TC-DIAG-012 — Quota mensual: consumo normal](#tc-diag-012)
15. [TC-DIAG-013 — Quota mensual: limite alcanzado](#tc-diag-013)
16. [TC-DIAG-014 — Diagnostico concurrente en el mismo agente](#tc-diag-014)
17. [TC-DIAG-015 — Feedback positivo](#tc-diag-015)
18. [TC-DIAG-016 — Feedback negativo con comentario](#tc-diag-016)
19. [TC-DIAG-017 — Feedback sobre diagnostico no completado](#tc-diag-017)
20. [TC-DIAG-018 — Aislamiento cross-tenant](#tc-diag-018)
21. [TC-DIAG-019 — Agente invalido / inexistente](#tc-diag-019)
22. [TC-DIAG-020 — Elevacion de riesgo por response-validator](#tc-diag-020)
23. [TC-DIAG-021 — Diagnosticos concurrentes de distintos agentes](#tc-diag-021)
24. [TC-DIAG-022 — Listar diagnosticos paginados](#tc-diag-022)
25. [TC-DIAG-023 — Agente offline](#tc-diag-023)
26. [TC-DIAG-024 — Respuesta IA con esquema invalido](#tc-diag-024)
27. [TC-DIAG-025 — Desconexion del agente durante analisis](#tc-diag-025)

---

## Configuracion del entorno

### Variables de entorno requeridas

```bash
# Azure PostgreSQL
DATABASE_URL=postgresql://app_user:<password>@<host>:5432/it_agents_test

# Azure OpenAI (credenciales reales para pruebas de integracion)
AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com
AZURE_OPENAI_API_KEY=<key>
AZURE_OPENAI_DEPLOYMENT=gpt-4.1   # deployment por defecto

# Azure Service Bus (para comunicacion cloud <-> agent)
AZURE_SERVICE_BUS_CONNECTION_STRING=Endpoint=sb://<ns>.servicebus.windows.net/...
AZURE_SERVICE_BUS_QUEUE_CLOUD_TO_AGENT=cloud-to-agent
AZURE_SERVICE_BUS_QUEUE_AGENT_TO_CLOUD=agent-to-cloud

# Auth
API_KEY_TENANT_A=<api-key-tenant-a>
API_KEY_TENANT_B=<api-key-tenant-b>

# Timeouts configurables para E2E
DIAGNOSTIC_TIMEOUT_MS=30000   # 30 s para tests reales de OpenAI
```

### Prerequisitos del entorno

- Migraciones 016, 017, 018 aplicadas en la BD de test.
- Al menos un agente registrado por tenant con estado `online`.
- Al menos una alerta existente para pruebas de trigger por alerta.
- Credenciales de Azure OpenAI activas con deployment `gpt-4.1` disponible.
- El proceso del agente (`opencode serve`) arrancado y suscrito a Service Bus.
- RLS activo: `SET LOCAL rls.tenant_id = '<uuid>'` aplicado en cada conexion.

---

## Datos de prueba base

```jsonc
// Tenant A
{
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
  "api_key": "<API_KEY_TENANT_A>",
  "agent_id": "bbbbbbbb-0000-0000-0000-000000000001",   // estado: online
  "agent_id_offline": "bbbbbbbb-0000-0000-0000-000000000099", // estado: offline
  "alert_id": "cccccccc-0000-0000-0000-000000000001"
}

// Tenant B (para pruebas de aislamiento)
{
  "tenant_id": "aaaaaaaa-0000-0000-0000-000000000002",
  "api_key": "<API_KEY_TENANT_B>",
  "agent_id": "bbbbbbbb-0000-0000-0000-000000000002"
}

// Payload de respuesta AI valido (para mocks / referencia de esquema)
{
  "root_cause": {
    "description": "High CPU usage caused by runaway process PID 1234",
    "confidence": 0.87
  },
  "recommended_actions": [
    {
      "order": 1,
      "description": "Kill runaway process",
      "command": "kill -9 1234",
      "risk_level": "medium",
      "expected_outcome": "CPU usage drops below 20%"
    },
    {
      "order": 2,
      "description": "Restart monitoring daemon",
      "command": "systemctl restart node-exporter",
      "risk_level": "low",
      "expected_outcome": "Metrics resume collection"
    }
  ],
  "summary": "Runaway process consuming 95% CPU. Immediate termination recommended.",
  "historical_context": null
}
```

---

## TC-DIAG-001

### TC-DIAG-001: Trigger manual de diagnostico

**Prioridad:** P0

**Precondiciones:**
- Tenant A autenticado con API key valida.
- Agente `agent_id` con estado `online` en BD.
- No existe diagnostico activo (status `pending` o `analyzing`) para el agente.
- Quota mensual del tenant A con `count < limit`.

**Datos de prueba:**

```json
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{}
```

**Pasos:**

1. Verificar que no existe diagnostico activo en BD:
   ```sql
   SELECT id, status FROM diagnostics
   WHERE agent_id = 'bbbbbbbb-0000-0000-0000-000000000001'
     AND status IN ('pending', 'analyzing');
   -- Debe retornar 0 filas
   ```
2. Enviar `POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics` con body `{}`.
3. Verificar respuesta HTTP.
4. Consultar BD para confirmar registro creado:
   ```sql
   SELECT id, tenant_id, agent_id, alert_id, trigger, status
   FROM diagnostics
   WHERE id = '<diagnostic_id_retornado>';
   ```
5. Verificar que `diagnostic_quotas.count` se incremento en 1 para el mes actual.

**Expected Result:**

- HTTP `202 Accepted`.
- Body: `{ "diagnostic_id": "<uuid>" }`.
- En BD: registro en `diagnostics` con:
  - `tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'`
  - `agent_id = 'bbbbbbbb-0000-0000-0000-000000000001'`
  - `alert_id = NULL`
  - `trigger = 'manual'`
  - `status = 'analyzing'` (o `'completed'` si el agente respondio rapidamente)
- `diagnostic_quotas.count` incrementado en 1.

**Cleanup:**

```sql
DELETE FROM diagnostic_actions WHERE diagnostic_id = '<diagnostic_id>';
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-002

### TC-DIAG-002: Trigger vinculado a alerta existente

**Prioridad:** P0

**Precondiciones:**
- Tenant A autenticado.
- Agente `agent_id` en estado `online`.
- Alerta `alert_id` existente perteneciente al tenant A.
- No existe diagnostico activo para el agente.

**Datos de prueba:**

```json
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{
  "alert_id": "cccccccc-0000-0000-0000-000000000001"
}
```

**Pasos:**

1. Enviar `POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics` con el body anterior.
2. Verificar respuesta HTTP.
3. Consultar BD:
   ```sql
   SELECT trigger, alert_id, status
   FROM diagnostics
   WHERE id = '<diagnostic_id>';
   ```

**Expected Result:**

- HTTP `202 Accepted`.
- Body: `{ "diagnostic_id": "<uuid>" }`.
- En BD: `trigger = 'alert'`, `alert_id = 'cccccccc-0000-0000-0000-000000000001'`.

**Cleanup:**

```sql
DELETE FROM diagnostic_actions WHERE diagnostic_id = '<diagnostic_id>';
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-003

### TC-DIAG-003: Analisis IA completo con Azure OpenAI real

**Prioridad:** P0

**Precondiciones:**
- Credenciales de Azure OpenAI activas (`AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_DEPLOYMENT` seteados).
- Agente `agent_id` en estado `online` y respondiendo a Service Bus.
- Proceso `opencode serve` activo en el agente.
- No existe diagnostico activo para el agente.

**Datos de prueba:**

```json
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{}
```

**Pasos:**

1. Enviar el POST anterior.
2. Esperar hasta `DIAGNOSTIC_TIMEOUT_MS` ms (poll con `GET /diagnostics/<id>` cada 2 s).
3. Una vez `status = 'completed'`, recuperar el diagnostico completo:
   ```http
   GET /diagnostics/<diagnostic_id>
   Authorization: Bearer <API_KEY_TENANT_A>
   ```
4. Validar la estructura del campo `ai_response` en la respuesta.
5. Verificar que se crearon filas en `diagnostic_actions`.

**Expected Result:**

- `GET /diagnostics/<id>` retorna HTTP `200`.
- Body incluye:
  ```jsonc
  {
    "id": "<uuid>",
    "status": "completed",
    "trigger": "manual",
    "ai_response": {
      "root_cause": {
        "description": "<string no vacio>",
        "confidence": "<float 0..1>"
      },
      "recommended_actions": [ /* array, puede ser vacio */ ],
      "summary": "<string>"
    },
    "actions": [
      {
        "id": "<uuid>",
        "order": 1,
        "description": "<string>",
        "command": "<string o null>",
        "risk_level": "low|medium|high|critical",
        "expected_outcome": "<string o null>",
        "status": "pending"
      }
      // ...
    ],
    "completed_at": "<ISO-8601>"
  }
  ```
- `ai_response.root_cause.confidence` en el rango `[0, 1]`.
- `risk_level` de cada accion es uno de: `low`, `medium`, `high`, `critical`.
- `diagnostic_actions` en BD con `order` consecutivo desde 1.
- `diagnostics.completed_at` no es NULL.

**Cleanup:**

```sql
DELETE FROM diagnostic_actions WHERE diagnostic_id = '<diagnostic_id>';
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-004

### TC-DIAG-004: Enriquecimiento historico (historical-enricher)

**Prioridad:** P1

**Precondiciones:**
- Agente `agent_id` con metricas recientes en BD (al menos 5 puntos de datos).
- Al menos 2 alertas previas registradas para el agente.
- Diagnostico completado existe (no activo).

**Datos de prueba:**

```sql
-- Insertar metricas previas (simulando carga creciente)
INSERT INTO metrics (tenant_id, agent_id, metric_name, value, recorded_at) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'cpu_percent', 45.0, NOW() - INTERVAL '10 minutes'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'cpu_percent', 62.0, NOW() - INTERVAL '7 minutes'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'cpu_percent', 78.0, NOW() - INTERVAL '4 minutes'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'cpu_percent', 91.0, NOW() - INTERVAL '1 minute');
```

**Pasos:**

1. Asegurar que las metricas anteriores estan insertadas en BD.
2. Disparar un nuevo diagnostico:
   ```http
   POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
   Authorization: Bearer <API_KEY_TENANT_A>
   ```
3. Esperar a `status = 'completed'` (poll hasta 30 s).
4. Recuperar el diagnostico:
   ```http
   GET /diagnostics/<diagnostic_id>
   Authorization: Bearer <API_KEY_TENANT_A>
   ```
5. Verificar que `ai_response` contiene `historical_context`.

**Expected Result:**

- `ai_response.historical_context` no es NULL y contiene:
  ```jsonc
  {
    "metrics_summary": [
      { "metric_name": "cpu_percent", "value": 91.0, "timestamp": "<ISO>" }
      // ...
    ],
    "trend": "worsening",   // 45 -> 91 = +102% > 20%
    "recent_alerts": [ /* array de strings */ ]
  }
  ```
- `trend = 'worsening'` (cambio > 20% en la serie temporal).

**Cleanup:**

```sql
DELETE FROM diagnostic_actions WHERE diagnostic_id = '<diagnostic_id>';
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
DELETE FROM metrics WHERE agent_id = 'bbbbbbbb-0000-0000-0000-000000000001'
  AND recorded_at > NOW() - INTERVAL '15 minutes';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-005

### TC-DIAG-005: Transiciones de estado del diagnostico

**Prioridad:** P1

**Precondiciones:**
- Agente `agent_id` en estado `online`.
- No existe diagnostico activo para el agente.
- Observabilidad activa (logs del servidor accesibles o BD consultable entre pasos).

**Datos de prueba:**

```json
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
{}
```

**Pasos:**

1. Disparar el POST y anotar el `diagnostic_id`.
2. Inmediatamente consultar BD:
   ```sql
   SELECT status FROM diagnostics WHERE id = '<diagnostic_id>';
   -- Estado esperado: 'pending' o 'analyzing'
   ```
3. Esperar 1 s y volver a consultar. Estado esperado: `'analyzing'`.
4. Esperar hasta que el agente responda (poll cada 2 s, max 30 s).
5. Verificar estado final:
   ```sql
   SELECT status, completed_at FROM diagnostics WHERE id = '<diagnostic_id>';
   -- Estado esperado: 'completed'
   ```

**Expected Result:**

- La secuencia de estados observados sigue el orden:
  `pending` → `analyzing` → `completed`
- Ningun estado intermedio es `failed` o `timeout` (condiciones normales).
- `completed_at` se rellena al llegar al estado `completed`.
- No hay regresion de estados (no vuelve de `completed` a `analyzing`).

**Cleanup:**

```sql
DELETE FROM diagnostic_actions WHERE diagnostic_id = '<diagnostic_id>';
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-006

### TC-DIAG-006: Timeout de Azure OpenAI

**Prioridad:** P1

**Precondiciones:**
- Variable de entorno `DIAGNOSTIC_TIMEOUT_MS` configurada a un valor muy bajo (p.ej. 100 ms) solo para este test, **o** Azure OpenAI configurado con un endpoint que responde lentamente (mock).
- Agente `agent_id` en estado `online`.

**Datos de prueba:**

```bash
# Arrancar servidor con timeout reducido
DIAGNOSTIC_TIMEOUT_MS=100 node dist/server.js
```

```json
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
{}
```

**Pasos:**

1. Iniciar el servicio con `DIAGNOSTIC_TIMEOUT_MS=100`.
2. Disparar el POST al endpoint de diagnostico.
3. Esperar 500 ms.
4. Consultar estado en BD:
   ```sql
   SELECT status FROM diagnostics WHERE id = '<diagnostic_id>';
   ```
5. Verificar estado.

**Expected Result:**

- Registro en BD con `status = 'timeout'`.
- `completed_at` es NULL (el diagnostico no se completo).
- `ai_response` es NULL.
- No se crearon filas en `diagnostic_actions`.
- Los logs del servidor contienen: `"Diagnostic request timed out"` con `agentId` y `correlationId`.

**Cleanup:**

```sql
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-007

### TC-DIAG-007: Ciclo de vida de accion — accept

**Prioridad:** P0

**Precondiciones:**
- Diagnostico completado con al menos 1 accion en estado `pending`.
- `diagnostic_id` y el indice de la accion conocidos (indice 0-based).

**Datos de prueba:**

```json
PATCH /diagnostics/<diagnostic_id>/actions/0
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{
  "status": "accepted"
}
```

**Pasos:**

1. Crear un diagnostico completado (reusar resultado de TC-DIAG-003 o crear uno nuevo).
2. Confirmar que la accion 0 tiene `status = 'pending'` en BD:
   ```sql
   SELECT id, status, decided_at FROM diagnostic_actions
   WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
   ```
3. Enviar `PATCH /diagnostics/<diagnostic_id>/actions/0` con `{ "status": "accepted" }`.
4. Verificar respuesta y BD.

**Expected Result:**

- HTTP `200 OK`.
- Body incluye `{ "status": "accepted" }`.
- En BD: `diagnostic_actions.status = 'accepted'` y `decided_at` relleno (ISO-8601).
- El campo `modified_command` permanece NULL.

**Cleanup:**

```sql
UPDATE diagnostic_actions SET status = 'pending', decided_at = NULL
  WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
```

---

## TC-DIAG-008

### TC-DIAG-008: Ciclo de vida de accion — modify

**Prioridad:** P1

**Precondiciones:**
- Diagnostico completado con accion en estado `pending` que tiene un `command`.

**Datos de prueba:**

```json
PATCH /diagnostics/<diagnostic_id>/actions/0
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{
  "status": "modified",
  "modified_command": "kill -15 1234"
}
```

**Pasos:**

1. Confirmar accion en estado `pending` con `command` original (p.ej. `kill -9 1234`).
2. Enviar el PATCH anterior.
3. Consultar BD:
   ```sql
   SELECT status, modified_command, decided_at
   FROM diagnostic_actions
   WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
   ```

**Expected Result:**

- HTTP `200 OK`.
- Body incluye `{ "status": "modified", "modified_command": "kill -15 1234" }`.
- En BD: `status = 'modified'`, `modified_command = 'kill -15 1234'`, `decided_at` relleno.
- El campo `command` original permanece inalterado.

**Cleanup:**

```sql
UPDATE diagnostic_actions
  SET status = 'pending', modified_command = NULL, decided_at = NULL
  WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
```

---

## TC-DIAG-009

### TC-DIAG-009: Ciclo de vida de accion — dismiss

**Prioridad:** P1

**Precondiciones:**
- Diagnostico completado con al menos 1 accion en estado `pending`.

**Datos de prueba:**

```json
PATCH /diagnostics/<diagnostic_id>/actions/0
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{
  "status": "dismissed"
}
```

**Pasos:**

1. Enviar el PATCH.
2. Consultar BD:
   ```sql
   SELECT status, decided_at FROM diagnostic_actions
   WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
   ```

**Expected Result:**

- HTTP `200 OK`.
- Body incluye `{ "status": "dismissed" }`.
- En BD: `status = 'dismissed'`, `decided_at` relleno.
- No se crea ninguna ejecucion de comando.

**Cleanup:**

```sql
UPDATE diagnostic_actions SET status = 'pending', decided_at = NULL
  WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
```

---

## TC-DIAG-010

### TC-DIAG-010: Ciclo de vida de accion — execute

**Prioridad:** P1

**Precondiciones:**
- Diagnostico completado con una accion de bajo riesgo en estado `pending`.
- El tenant tiene permiso de ejecucion de comandos.

**Datos de prueba:**

```json
PATCH /diagnostics/<diagnostic_id>/actions/0
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{
  "status": "executed"
}
```

**Pasos:**

1. Confirmar accion en estado `pending`.
2. Enviar el PATCH.
3. Consultar BD:
   ```sql
   SELECT status, decided_at, command_id FROM diagnostic_actions
   WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
   ```

**Expected Result:**

- HTTP `200 OK`.
- Body incluye `{ "status": "executed" }`.
- En BD: `status = 'executed'`, `decided_at` relleno.
- `command_id` puede estar relleno si se vinculo a un registro de ejecucion en `commands`.

**Cleanup:**

```sql
UPDATE diagnostic_actions SET status = 'pending', decided_at = NULL, command_id = NULL
  WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
```

---

## TC-DIAG-011

### TC-DIAG-011: Ejecucion de comando modificado

**Prioridad:** P1

**Precondiciones:**
- Diagnostico completado con una accion de `risk_level = 'medium'` con un comando.
- El operator ha modificado el comando previamente (accion en estado `modified`).

**Datos de prueba:**

```json
// Paso 1: modificar
PATCH /diagnostics/<diagnostic_id>/actions/0
{
  "status": "modified",
  "modified_command": "kill -15 1234"
}

// Paso 2: ejecutar
PATCH /diagnostics/<diagnostic_id>/actions/0
{
  "status": "executed"
}
```

**Pasos:**

1. Modificar la accion enviando `status = 'modified'` con `modified_command = 'kill -15 1234'`.
2. Verificar que BD tiene `modified_command = 'kill -15 1234'`.
3. Ejecutar la accion enviando `status = 'executed'`.
4. Consultar BD:
   ```sql
   SELECT status, command, modified_command, command_id, decided_at
   FROM diagnostic_actions
   WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
   ```
5. Si la plataforma envia el comando al agente, verificar en Service Bus / logs del agente que se envio `kill -15 1234` (no el comando original `kill -9 1234`).

**Expected Result:**

- `status = 'executed'`.
- `command` (original) permanece inalterado.
- `modified_command = 'kill -15 1234'` persistido.
- El sistema envia al agente el `modified_command`, no el `command` original.

**Cleanup:**

```sql
UPDATE diagnostic_actions
  SET status = 'pending', modified_command = NULL, decided_at = NULL, command_id = NULL
  WHERE diagnostic_id = '<diagnostic_id>' AND "order" = 1;
```

---

## TC-DIAG-012

### TC-DIAG-012: Quota mensual — consumo normal

**Prioridad:** P0

**Precondiciones:**
- Tenant A con `diagnostic_quotas.count = 0` para el mes actual (o sin fila, que se crea automaticamente).
- `limit = 50` (valor por defecto).

**Datos de prueba:**

```http
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
{}
```

**Pasos:**

1. Verificar estado inicial de quota:
   ```sql
   SELECT count, "limit", month FROM diagnostic_quotas
   WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
     AND month = TO_CHAR(NOW(), 'YYYY-MM');
   -- count = 0 (o fila inexistente)
   ```
2. Disparar 3 diagnosticos secuenciales (esperar a que cada uno complete antes del siguiente para evitar conflicto).
3. Verificar quota:
   ```sql
   SELECT count FROM diagnostic_quotas
   WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
     AND month = TO_CHAR(NOW(), 'YYYY-MM');
   -- count = 3
   ```

**Expected Result:**

- Cada POST retorna `202 Accepted` con un `diagnostic_id` unico.
- `diagnostic_quotas.count` se incrementa en 1 por cada diagnostico exitoso.
- La fila de quotas se crea automaticamente si no existia (`INSERT ... ON CONFLICT DO UPDATE`).

**Cleanup:**

```sql
DELETE FROM diagnostic_actions da
  USING diagnostics d
  WHERE da.diagnostic_id = d.id
    AND d.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND d.created_at > NOW() - INTERVAL '5 minutes';

DELETE FROM diagnostics
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND created_at > NOW() - INTERVAL '5 minutes';

UPDATE diagnostic_quotas SET count = 0
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-013

### TC-DIAG-013: Quota mensual — limite alcanzado (quota exceeded)

**Prioridad:** P0

**Precondiciones:**
- Tenant A con `diagnostic_quotas.count = limit` para el mes actual.

**Datos de prueba:**

```sql
-- Forzar quota al limite
INSERT INTO diagnostic_quotas (tenant_id, month, count, "limit")
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', TO_CHAR(NOW(), 'YYYY-MM'), 50, 50)
ON CONFLICT (tenant_id, month) DO UPDATE SET count = 50;
```

```http
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
{}
```

**Pasos:**

1. Forzar la quota al limite con el SQL anterior.
2. Enviar el POST de diagnostico.
3. Verificar respuesta.
4. Verificar que NO se creo ningun registro nuevo en `diagnostics`.

**Expected Result:**

- HTTP `429 Too Many Requests` (o el codigo de error definido por la implementacion para quota exceeded).
- Body contiene un mensaje de error indicando que se ha alcanzado el limite mensual, por ejemplo:
  ```json
  { "error": "Monthly diagnostic quota exceeded" }
  ```
- No se crea fila nueva en `diagnostics`.
- `diagnostic_quotas.count` permanece en 50.

**Cleanup:**

```sql
UPDATE diagnostic_quotas SET count = 0
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-014

### TC-DIAG-014: Diagnostico concurrente en el mismo agente (conflict)

**Prioridad:** P0

**Precondiciones:**
- Agente `agent_id` en estado `online`.
- Ninguna diagnostico activo para el agente.

**Datos de prueba:**

```http
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
{}
```

**Pasos:**

1. Enviar el primer POST y anotar `diagnostic_id_1`. No esperar a que complete.
2. Inmediatamente (dentro del periodo `analyzing`) enviar un segundo POST identico.
3. Verificar la respuesta del segundo POST.
4. Confirmar en BD que solo existe un diagnostico activo:
   ```sql
   SELECT COUNT(*) FROM diagnostics
   WHERE agent_id = 'bbbbbbbb-0000-0000-0000-000000000001'
     AND status IN ('pending', 'analyzing');
   -- COUNT = 1
   ```

**Expected Result:**

- Primer POST: HTTP `202 Accepted` con `diagnostic_id_1`.
- Segundo POST: HTTP `409 Conflict`.
- Body del 409: `{ "error": "Diagnostic already in progress" }`.
- En BD: exactamente 1 diagnostico en estado activo.
- `diagnostic_quotas.count` se incrementa solo 1 vez.

**Cleanup:**

```sql
-- Esperar a que el primer diagnostico complete, luego:
DELETE FROM diagnostic_actions WHERE diagnostic_id = '<diagnostic_id_1>';
DELETE FROM diagnostics WHERE id = '<diagnostic_id_1>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-015

### TC-DIAG-015: Feedback positivo (thumbs up)

**Prioridad:** P1

**Precondiciones:**
- Diagnostico completado (`status = 'completed'`) existente para el tenant A.
- Sin feedback previo (`feedback = NULL`).

**Datos de prueba:**

```http
PATCH /diagnostics/<diagnostic_id>/feedback
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{
  "resolved": true
}
```

**Pasos:**

1. Verificar estado inicial:
   ```sql
   SELECT feedback, feedback_at, feedback_comment FROM diagnostics
   WHERE id = '<diagnostic_id>';
   -- feedback = NULL
   ```
2. Enviar `PATCH /diagnostics/<diagnostic_id>/feedback` con `{ "resolved": true }`.
3. Verificar respuesta.
4. Consultar BD:
   ```sql
   SELECT feedback, feedback_at FROM diagnostics WHERE id = '<diagnostic_id>';
   ```

**Expected Result:**

- HTTP `200 OK`.
- En BD: `feedback = TRUE`, `feedback_at` relleno con timestamp ISO-8601.
- `feedback_comment` permanece NULL.
- Los logs contienen: `"Feedback saved"` con `diagnosticId` y `resolved: true`.

**Cleanup:**

```sql
UPDATE diagnostics SET feedback = NULL, feedback_at = NULL, feedback_comment = NULL
  WHERE id = '<diagnostic_id>';
```

---

## TC-DIAG-016

### TC-DIAG-016: Feedback negativo con comentario

**Prioridad:** P1

**Precondiciones:**
- Diagnostico completado para el tenant A sin feedback previo.

**Datos de prueba:**

```http
PATCH /diagnostics/<diagnostic_id>/feedback
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{
  "resolved": false,
  "comment": "The suggested command crashed the service instead of fixing it."
}
```

**Pasos:**

1. Enviar el PATCH con `resolved = false` y `comment`.
2. Consultar BD:
   ```sql
   SELECT feedback, feedback_at, feedback_comment FROM diagnostics
   WHERE id = '<diagnostic_id>';
   ```

**Expected Result:**

- HTTP `200 OK`.
- En BD: `feedback = FALSE`, `feedback_at` relleno, `feedback_comment = 'The suggested command crashed the service instead of fixing it.'`.

**Cleanup:**

```sql
UPDATE diagnostics SET feedback = NULL, feedback_at = NULL, feedback_comment = NULL
  WHERE id = '<diagnostic_id>';
```

---

## TC-DIAG-017

### TC-DIAG-017: Feedback rechazado sobre diagnostico no completado

**Prioridad:** P1

**Precondiciones:**
- Diagnostico en estado `analyzing` (activo, no completado).

**Datos de prueba:**

```http
PATCH /diagnostics/<diagnostic_id_analyzing>/feedback
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{
  "resolved": true
}
```

**Pasos:**

1. Verificar que el diagnostico tiene `status = 'analyzing'`.
2. Enviar el PATCH de feedback.
3. Verificar respuesta.

**Expected Result:**

- HTTP `422 Unprocessable Entity` (o `400 Bad Request`).
- Body contiene mensaje de error: `"Can only provide feedback on completed diagnostics"`.
- En BD: `feedback` permanece NULL para el diagnostico.

**Cleanup:**

No requerido (no se realizo ninguna escritura).

---

## TC-DIAG-018

### TC-DIAG-018: Aislamiento cross-tenant (RLS)

**Prioridad:** P0

**Precondiciones:**
- Tenant A tiene un diagnostico completado con `diagnostic_id_a`.
- Tenant B tiene credenciales validas.

**Datos de prueba:**

```http
// Intento de acceso del tenant B al diagnostico del tenant A
GET /diagnostics/<diagnostic_id_a>
Authorization: Bearer <API_KEY_TENANT_B>
```

**Pasos:**

1. Crear un diagnostico para tenant A y anotar `diagnostic_id_a`.
2. Autenticar como tenant B usando `API_KEY_TENANT_B`.
3. Intentar `GET /diagnostics/<diagnostic_id_a>` con credenciales de tenant B.
4. Intentar `PATCH /diagnostics/<diagnostic_id_a>/actions/0` con credenciales de tenant B y body `{ "status": "accepted" }`.
5. Intentar listar diagnosticos del agente de tenant A:
   ```http
   GET /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
   Authorization: Bearer <API_KEY_TENANT_B>
   ```

**Expected Result:**

- `GET /diagnostics/<diagnostic_id_a>` con token de Tenant B: HTTP `404 Not Found` (RLS oculta la fila, no la expone como `403`).
- `PATCH` de accion: HTTP `404 Not Found`.
- `GET` lista de agente de Tenant A con token Tenant B: HTTP `404 Not Found` o lista vacia `[]` (el agente no pertenece al tenant B).
- Ningun endpoint retorna `200` ni expone datos del tenant A al tenant B.
- En BD, la politica RLS `diagnostics_select` bloquea el acceso cuando `rls.tenant_id` != `tenant_id` de la fila.

**Cleanup:**

```sql
DELETE FROM diagnostic_actions WHERE diagnostic_id = '<diagnostic_id_a>';
DELETE FROM diagnostics WHERE id = '<diagnostic_id_a>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-019

### TC-DIAG-019: Agente invalido / inexistente

**Prioridad:** P1

**Precondiciones:**
- Tenant A autenticado.
- El UUID `99999999-9999-9999-9999-999999999999` no existe en la tabla `agents`.

**Datos de prueba:**

```http
POST /agents/99999999-9999-9999-9999-999999999999/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{}
```

**Pasos:**

1. Enviar el POST con el `agent_id` inexistente.
2. Verificar respuesta.
3. Verificar que no se creo ninguna fila en `diagnostics`.

**Expected Result:**

- HTTP `404 Not Found`.
- Body: `{ "error": "Agent not found" }` (o mensaje equivalente).
- No se crea fila en `diagnostics` ni en `diagnostic_quotas`.

**Cleanup:**

No requerido.

---

## TC-DIAG-020

### TC-DIAG-020: Elevacion automatica de riesgo por response-validator

**Prioridad:** P1

**Precondiciones:**
- Agente `agent_id` en estado `online`.
- Azure OpenAI (o mock) configurado para retornar una accion con comando peligroso y `risk_level` incorrecto.
- Nota: este test requiere un mock de OpenAI que retorne el payload especifico.

**Datos de prueba:**

```jsonc
// Respuesta mock de Azure OpenAI que el response-validator debe corregir
{
  "root_cause": {
    "description": "Disk full due to log accumulation",
    "confidence": 0.92
  },
  "recommended_actions": [
    {
      "order": 1,
      "description": "Remove old logs",
      "command": "rm -rf /var/log/old-logs/",
      "risk_level": "low",   // INCORRECTO: debe elevarse a 'critical'
      "expected_outcome": "Disk usage drops below 80%"
    }
  ],
  "summary": "Log cleanup required"
}
```

**Pasos:**

1. Configurar el mock de Azure OpenAI para retornar el payload anterior.
2. Disparar un diagnostico:
   ```http
   POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
   {}
   ```
3. Esperar a `status = 'completed'`.
4. Recuperar el diagnostico:
   ```http
   GET /diagnostics/<diagnostic_id>
   ```
5. Verificar `risk_level` en la respuesta y en BD.

**Expected Result:**

- `status = 'completed'`.
- La accion con `command = 'rm -rf /var/log/old-logs/'` tiene `risk_level = 'critical'` (elevado desde `'low'`).
- En `diagnostic_actions`: `risk_level = 'critical'`.
- Los logs del servidor contienen un warning: `"Elevated risk_level for dangerous command"`.

**Cleanup:**

```sql
DELETE FROM diagnostic_actions WHERE diagnostic_id = '<diagnostic_id>';
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-021

### TC-DIAG-021: Diagnosticos concurrentes de distintos agentes del mismo tenant

**Prioridad:** P2

**Precondiciones:**
- Tenant A con dos agentes `agent_id_1` y `agent_id_2` ambos en estado `online`.
- Quota mensual del tenant A con `count + 2 <= limit`.

**Datos de prueba:**

```http
// Request 1
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics

// Request 2 (enviado simultaneamente)
POST /agents/bbbbbbbb-0000-0000-0000-000000000003/diagnostics
```

**Pasos:**

1. Enviar ambos POSTs en paralelo (dentro de la misma ventana de tiempo).
2. Verificar que ambos retornan `202 Accepted` con `diagnostic_id` distintos.
3. Esperar a que ambos completen.
4. Verificar en BD:
   ```sql
   SELECT id, agent_id, status FROM diagnostics
   WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
     AND status = 'completed'
     AND created_at > NOW() - INTERVAL '2 minutes';
   -- Debe retornar 2 filas
   ```

**Expected Result:**

- Ambos diagnosticos se procesan de forma independiente sin interferencia.
- Ambos llegan a estado `completed`.
- `diagnostic_quotas.count` se incrementa en 2.
- No se producen errores de concurrencia en BD.

**Cleanup:**

```sql
DELETE FROM diagnostic_actions
  WHERE diagnostic_id IN ('<diagnostic_id_1>', '<diagnostic_id_2>');
DELETE FROM diagnostics
  WHERE id IN ('<diagnostic_id_1>', '<diagnostic_id_2>');
UPDATE diagnostic_quotas SET count = count - 2
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-022

### TC-DIAG-022: Listar diagnosticos del agente (paginacion y orden)

**Prioridad:** P2

**Precondiciones:**
- Al menos 3 diagnosticos completados para el agente `agent_id` del tenant A.

**Datos de prueba:**

```http
GET /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
```

**Pasos:**

1. Asegurar que existen 3+ diagnosticos completados para el agente.
2. Enviar el GET.
3. Verificar la respuesta.

**Expected Result:**

- HTTP `200 OK`.
- Body es un array de objetos con al menos los campos: `id`, `status`, `trigger`, `created_at`.
- La lista incluye solo diagnosticos del agente especificado y del tenant A (no de otros agentes ni tenants).
- Los registros estan ordenados por `created_at DESC` (mas reciente primero), consistente con el indice `idx_diagnostics_agent`.
- El campo `ai_response` puede estar omitido o truncado en la lista (solo disponible en el endpoint de detalle).

**Cleanup:**

No requerido (los diagnosticos existian previamente).

---

## TC-DIAG-023

### TC-DIAG-023: Diagnostico con agente offline

**Prioridad:** P1

**Precondiciones:**
- Agente `agent_id_offline` con estado `offline` en BD.
- No existe diagnostico activo para el agente offline.

**Datos de prueba:**

```http
POST /agents/bbbbbbbb-0000-0000-0000-000000000099/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{}
```

**Pasos:**

1. Verificar que el agente tiene `status = 'offline'` en BD.
2. Enviar el POST.
3. Verificar respuesta.
4. Consultar BD para el diagnostico creado.

**Expected Result:**

- El servicio crea el registro de diagnostico y comienza la orquestacion.
- El `DiagnosticRequester` detecta que el agente esta offline y retorna `{ status: 'agent_offline' }`.
- El diagnostico finaliza con `status = 'failed'` en BD.
- Los logs contienen: `"Agent is offline, skipping diagnostic request"` con `agentId`.
- HTTP de la llamada inicial: `202 Accepted` (la aceptacion es asincrona; el fallo se detecta en la orquestacion).
- `ai_response` es NULL.
- No se crean filas en `diagnostic_actions`.

**Cleanup:**

```sql
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-024

### TC-DIAG-024: Respuesta IA con esquema invalido (Invalid AI Response Schema)

**Prioridad:** P0

**Precondiciones:**
- Agente `agent_id` en estado `online`.
- Azure OpenAI (o mock) configurado para retornar un JSON que **no cumple** el esquema esperado por el `response-validator`. Ejemplos de payloads invalidos:
  - Falta el campo `root_cause` completamente.
  - `recommended_actions` no es un array (es un string o un objeto).
  - `root_cause.confidence` es un string en vez de un float.
- No existe diagnostico activo para el agente.
- Nota: este test requiere un mock de Azure OpenAI que retorne el payload especifico.

**Datos de prueba:**

```jsonc
// Respuesta mock de Azure OpenAI con esquema invalido (falta root_cause, actions es un string)
{
  "summary": "Something went wrong",
  "recommended_actions": "restart the server"
  // root_cause: MISSING
}
```

```http
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{}
```

**Pasos:**

1. Configurar el mock de Azure OpenAI para retornar el payload invalido anterior.
2. Disparar un diagnostico:
   ```http
   POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
   Authorization: Bearer <API_KEY_TENANT_A>
   {}
   ```
3. Esperar hasta `DIAGNOSTIC_TIMEOUT_MS` ms (poll con `GET /diagnostics/<id>` cada 2 s) o hasta que `status` cambie a un estado terminal.
4. Recuperar el diagnostico:
   ```http
   GET /diagnostics/<diagnostic_id>
   Authorization: Bearer <API_KEY_TENANT_A>
   ```
5. Verificar estado y campos en BD:
   ```sql
   SELECT status, error_message, ai_response, completed_at
   FROM diagnostics
   WHERE id = '<diagnostic_id>';
   ```
6. Verificar que no se crearon filas en `diagnostic_actions`.

**Expected Result:**

- El diagnostico llega a `status = 'failed'` (no `'completed'`, no `'timeout'`).
- `error_message` contiene una descripcion del error de validacion, por ejemplo: `"AI response validation failed: missing required field 'root_cause'"` o `"AI response validation failed: 'recommended_actions' must be an array"`.
- `ai_response` puede ser NULL o contener la respuesta raw para debugging (segun implementacion).
- `completed_at` es NULL (el diagnostico no se completo exitosamente).
- No se crearon filas en `diagnostic_actions` (las acciones no se pueden parsear de una respuesta invalida).
- El servidor **no crashea** ni retorna un HTTP 500 al cliente que consulta el estado.
- Los logs del servidor contienen: `"AI response schema validation failed"` con `diagnosticId` y detalles del error de validacion.

**Cleanup:**

```sql
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## TC-DIAG-025

### TC-DIAG-025: Desconexion del agente durante analisis (Agent Disconnect During Analysis)

**Prioridad:** P1

**Precondiciones:**
- Agente `agent_id` en estado `online` y suscrito a Service Bus.
- No existe diagnostico activo para el agente.
- Capacidad de simular la desconexion del agente (parar el proceso `opencode serve` o desconectar de Service Bus).
- Timeout de diagnostico configurado (`DIAGNOSTIC_TIMEOUT_MS`).

**Datos de prueba:**

```http
POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
Authorization: Bearer <API_KEY_TENANT_A>
Content-Type: application/json

{}
```

**Pasos:**

1. Disparar un diagnostico:
   ```http
   POST /agents/bbbbbbbb-0000-0000-0000-000000000001/diagnostics
   Authorization: Bearer <API_KEY_TENANT_A>
   {}
   ```
2. Verificar que el diagnostico se crea con `status = 'pending'` o `'analyzing'`:
   ```sql
   SELECT status FROM diagnostics WHERE id = '<diagnostic_id>';
   ```
3. Una vez el estado llega a `'analyzing'` (el cloud ha enviado el context_snapshot al agente via Service Bus), **desconectar el agente** simulando un corte:
   - Opcion A: matar el proceso `opencode serve` del agente.
   - Opcion B: desconectar la suscripcion de Service Bus del agente.
4. Esperar hasta que se cumpla el timeout (`DIAGNOSTIC_TIMEOUT_MS` + margen de seguridad).
5. Consultar el estado final del diagnostico:
   ```sql
   SELECT status, error_message, ai_response, completed_at
   FROM diagnostics
   WHERE id = '<diagnostic_id>';
   ```
6. Verificar que el diagnostico no queda bloqueado indefinidamente en `'analyzing'`.

**Expected Result:**

- El diagnostico **no permanece indefinidamente** en estado `'analyzing'`.
- Tras el timeout, el estado transiciona a `'timeout'` o `'failed'` (segun implementacion).
- `error_message` contiene una descripcion indicando que el agente no respondio dentro del tiempo limite, por ejemplo: `"Agent did not respond within timeout period"` o `"Diagnostic request timed out waiting for agent response"`.
- `ai_response` es NULL.
- `completed_at` es NULL (el diagnostico no se completo exitosamente).
- No se crearon filas en `diagnostic_actions`.
- Los logs del servidor contienen: `"Diagnostic timed out waiting for agent"` con `agentId` y `diagnosticId`.
- El sistema puede aceptar un nuevo diagnostico para el mismo agente despues de que el anterior transicione al estado terminal (ya no hay conflicto con TC-DIAG-014).

**Cleanup:**

```sql
DELETE FROM diagnostics WHERE id = '<diagnostic_id>';
UPDATE diagnostic_quotas SET count = count - 1
  WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    AND month = TO_CHAR(NOW(), 'YYYY-MM');
```

---

## Resumen de cobertura

| Test case    | Funcionalidad cubierta                              | Prioridad |
|--------------|-----------------------------------------------------|-----------|
| TC-DIAG-001  | Trigger manual sin alert_id                         | P0        |
| TC-DIAG-002  | Trigger vinculado a alerta (alert_id)               | P0        |
| TC-DIAG-003  | Analisis IA completo con Azure OpenAI real          | P0        |
| TC-DIAG-004  | Enriquecimiento historico y calculo de trend        | P1        |
| TC-DIAG-005  | Transiciones de estado pending→analyzing→completed  | P1        |
| TC-DIAG-006  | Timeout de Azure OpenAI → status=timeout            | P1        |
| TC-DIAG-007  | Accion: accept                                      | P0        |
| TC-DIAG-008  | Accion: modify con modified_command                 | P1        |
| TC-DIAG-009  | Accion: dismiss                                     | P1        |
| TC-DIAG-010  | Accion: execute                                     | P1        |
| TC-DIAG-011  | Ejecucion con comando modificado (no el original)   | P1        |
| TC-DIAG-012  | Quota mensual: incremento normal                    | P0        |
| TC-DIAG-013  | Quota mensual: limite alcanzado (429)               | P0        |
| TC-DIAG-014  | Conflict: segundo diagnostico en mismo agente (409) | P0        |
| TC-DIAG-015  | Feedback positivo (resolved=true)                   | P1        |
| TC-DIAG-016  | Feedback negativo con comentario                    | P1        |
| TC-DIAG-017  | Feedback rechazado en diagnostico no completado     | P1        |
| TC-DIAG-018  | Aislamiento cross-tenant (RLS)                      | P0        |
| TC-DIAG-019  | Agente invalido / inexistente                       | P1        |
| TC-DIAG-020  | Elevacion de riesgo por response-validator          | P1        |
| TC-DIAG-021  | Diagnosticos concurrentes de distintos agentes      | P2        |
| TC-DIAG-022  | Listar diagnosticos con orden por created_at DESC   | P2        |
| TC-DIAG-023  | Agente offline → status=failed                      | P1        |
| TC-DIAG-024  | Respuesta IA con esquema invalido → status=failed   | P0        |
| TC-DIAG-025  | Desconexion del agente durante analisis → timeout    | P1        |

**Total: 25 casos de prueba**
- P0 (critico): 9
- P1 (alto): 13
- P2 (medio): 3
