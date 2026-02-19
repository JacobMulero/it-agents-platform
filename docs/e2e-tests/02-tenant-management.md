# Plan de Pruebas E2E - Gestion de Tenants

**Modulo:** Tenant Management
**Ficheros relevantes:**
- `packages/cloud-api/src/routes/tenants.ts`
- `packages/cloud-api/src/routes/tenant-settings-routes.ts`
- `packages/cloud-api/src/services/tenants/tenant-service.ts`
- `packages/cloud-api/src/services/tenants/tenant-provisioner.ts`
- `packages/cloud-api/src/services/tenants/limits-enforcer.ts`
- `packages/cloud-api/src/services/approval-policy-service.ts`
- `packages/cloud-api/src/db/tenant-context.ts`
- `packages/cloud-api/src/middleware/super-admin.ts`
- `packages/cloud-api/src/db/migrations/003_create_tenants.sql`
- `packages/cloud-api/src/db/migrations/020_extend_tenants_limits.sql`

**Version:** 1.0.0
**Fecha:** 2026-02-19

---

## Descripcion General

Este plan cubre las operaciones CRUD de tenants (accesibles solo para super-admin), la gestion de settings por tenant, el flujo de onboarding completo, el aislamiento RLS entre tenants, la aplicacion de limites (limits enforcement) y la desactivacion de tenants.

### Schema de la tabla `tenants`

```sql
CREATE TABLE tenants (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         VARCHAR(255) NOT NULL,
  max_agents   INTEGER NOT NULL DEFAULT 10,
  settings     JSONB DEFAULT '{}',
  disabled_at  TIMESTAMPTZ,               -- nullable; si != null, tenant desactivado
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tenants_name_unique UNIQUE (name)
);
```

> La tabla `tenants` NO tiene RLS. Todas las tablas hijas (agents, commands, users, etc.) se aíslan via `withTenantContext(pool, tenantId, callback)` que ejecuta `SET LOCAL ROLE app_user` + `SET LOCAL rls.tenant_id = '<uuid>'`.

### Autorizacion

| Ruta | Requiere |
|------|----------|
| `GET /tenants` | super-admin (header `X-Platform-Admin-Group` en grupo `platformAdminGroupId`) |
| `GET /tenants/:id` | super-admin |
| `POST /tenants` | super-admin |
| `PUT /tenants/:id` | super-admin |
| `DELETE /tenants/:id` | super-admin |
| `GET /tenant/settings/approval-policy` | Bearer token valido + `X-Tenant-Id` |
| `PUT /tenant/settings/approval-policy` | Bearer token valido + `X-Tenant-Id` + `userRole = admin` |

### DEFAULT_TENANT_LIMITS (desde `@it-agents/shared`)

```json
{
  "max_agents": 10,
  "retention_days": 90,
  "command_timeout_ms": 30000,
  "ai_quota_monthly": 1000,
  "storage_mb": 1024
}
```

---

## Entorno de Prueba

### Prerequisitos

- PostgreSQL accesible en `DATABASE_URL` (default: `postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents`)
- Migraciones aplicadas: `001` a `020`
- Roles de DB creados: `app_user`, rol con permisos de escritura en `tenants`
- `cloud-api` levantado o instancia de `createApp(pool, deps)` disponible en tests
- Azure Service Bus mock disponible para operaciones de provisioning

### Constantes de prueba

```typescript
const SUPER_ADMIN_TOKEN = 'Bearer <valid-super-admin-jwt>';
const ADMIN_TOKEN       = 'Bearer <valid-admin-jwt>';
const VIEWER_TOKEN      = 'Bearer <valid-viewer-jwt>';

// Tenant IDs fijos para pruebas de aislamiento
const TENANT_A_ID = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
const TENANT_B_ID = 'cccccccc-0000-0000-0000-bbbbbbbbbbbb';
```

---

## Suite 1: CRUD de Tenants (Super-Admin)

### TC-TENANT-001: Crear tenant con datos minimos

**Prioridad:** P0
**Precondiciones:**
- No existe ningun tenant con `name = "acme-corp"`
- Token de super-admin valido

**Datos de prueba:**
```json
{ "name": "acme-corp" }
```

**Pasos:**
1. `POST /tenants` con `Authorization: Bearer <super-admin-token>` y body `{ "name": "acme-corp" }`
2. Verificar respuesta HTTP
3. Consultar BD: `SELECT * FROM tenants WHERE name = 'acme-corp'`
4. Verificar que `provision()` fue invocado (mock de `createSubscription`)

**Expected Result:**
- HTTP 201
- Body: `{ "id": "<uuid>", "name": "acme-corp" }`
- BD: fila con `max_agents = 10`, `settings.limits = DEFAULT_TENANT_LIMITS`, `settings.approval_policy = 'always-ask'`, `settings.alert_defaults = { cpu_threshold: 90, memory_threshold: 90, disk_threshold: 85 }`, `disabled_at = null`
- `createSubscription` llamado 4 veces (topics: `agent-registration`, `agent-heartbeat`, `agent-commands`, `agent-metrics`)

**Cleanup:**
```sql
DELETE FROM tenants WHERE name = 'acme-corp';
```

---

### TC-TENANT-002: Crear tenant con limites personalizados

**Prioridad:** P1
**Precondiciones:**
- No existe tenant con `name = "enterprise-ltd"`

**Datos de prueba:**
```json
{
  "name": "enterprise-ltd",
  "limits": {
    "max_agents": 50,
    "retention_days": 180,
    "command_timeout_ms": 60000,
    "ai_quota_monthly": 5000,
    "storage_mb": 10240
  }
}
```

**Pasos:**
1. `POST /tenants` con `Authorization: Bearer <super-admin-token>` y el body anterior
2. `GET /tenants/:id` con el `id` retornado

**Expected Result:**
- HTTP 201 en el POST
- HTTP 200 en el GET
- Body del GET contiene `usage.agents_count = 0` y `usage.ai_usage_monthly = 0`
- `settings.limits.max_agents = 50`, `settings.limits.retention_days = 180`

**Cleanup:**
```sql
DELETE FROM tenants WHERE name = 'enterprise-ltd';
```

---

### TC-TENANT-003: Listar todos los tenants

**Prioridad:** P0
**Precondiciones:**
- Existen al menos 2 tenants en BD: `TENANT_A_ID` ("Tenant Alpha") y `TENANT_B_ID` ("Tenant Beta")

**Datos de prueba:** N/A (se usan tenants existentes del setup)

**Pasos:**
1. `GET /tenants` con `Authorization: Bearer <super-admin-token>`

**Expected Result:**
- HTTP 200
- Body es un array con longitud >= 2
- Cada elemento contiene al menos `id`, `name`, `max_agents`, `created_at`
- Los dos tenants seeded aparecen en la lista

**Cleanup:** N/A

---

### TC-TENANT-004: Obtener tenant por ID

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` ("Tenant Alpha") existe en BD con 2 agents seeded

**Datos de prueba:**
```
GET /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa
```

**Pasos:**
1. Seedear 2 agents para `TENANT_A_ID` directamente en BD
2. `GET /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` con `Authorization: Bearer <super-admin-token>`

**Expected Result:**
- HTTP 200
- Body contiene `id = "cccccccc-0000-0000-0000-aaaaaaaaaaaa"`
- Body contiene `usage.agents_count = 2`
- Body contiene `usage.ai_usage_monthly >= 0`
- Campos `name`, `max_agents`, `settings`, `created_at`, `updated_at` presentes

**Cleanup:**
```sql
DELETE FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

### TC-TENANT-005: Obtener tenant inexistente devuelve 404

**Prioridad:** P0
**Precondiciones:** El UUID `00000000-dead-beef-0000-ffffffffffff` no existe en BD

**Datos de prueba:**
```
GET /tenants/00000000-dead-beef-0000-ffffffffffff
```

**Pasos:**
1. `GET /tenants/00000000-dead-beef-0000-ffffffffffff` con `Authorization: Bearer <super-admin-token>`

**Expected Result:**
- HTTP 404
- Body: `{ "error": "Tenant not found" }`

**Cleanup:** N/A

---

### TC-TENANT-006: Actualizar nombre y max_agents de un tenant

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` existe en BD
- No existe otro tenant con `name = "alpha-updated"`

**Datos de prueba:**
```json
{ "name": "alpha-updated", "max_agents": 25 }
```

**Pasos:**
1. `PUT /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` con `Authorization: Bearer <super-admin-token>` y body anterior
2. `GET /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` para verificar cambios

**Expected Result:**
- HTTP 200 en el PUT
- Body del PUT: `{ "id": "cccccccc-0000-0000-0000-aaaaaaaaaaaa" }`
- GET posterior muestra `name = "alpha-updated"` y `max_agents = 25`
- `updated_at` es mas reciente que `created_at`

**Cleanup:**
```sql
UPDATE tenants SET name = 'Tenant Alpha', max_agents = 10 WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

### TC-TENANT-007: Actualizar limites de un tenant con validacion

**Prioridad:** P1
**Precondiciones:**
- Tenant `TENANT_A_ID` existe en BD

**Datos de prueba (casos invalidos):**

| Campo | Valor invalido | Error esperado |
|-------|---------------|----------------|
| `limits.max_agents` | `0` | `max_agents must be >= 1` |
| `limits.retention_days` | `400` | `retention_days must be between 1 and 365` |
| `limits.command_timeout_ms` | `1000` | `command_timeout_ms must be between 5000 and 600000` |
| `limits.ai_quota_monthly` | `-1` | `ai_quota_monthly must be >= 0` |
| `limits.storage_mb` | `50` | `storage_mb must be >= 100` |

**Pasos (por cada caso):**
1. `PUT /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` con `Authorization: Bearer <super-admin-token>` y el campo invalido

**Expected Result:**
- HTTP 400 en cada caso
- Body: `{ "error": "<mensaje descriptivo>" }`

**Cleanup:** N/A (no se persiste nada)

---

### TC-TENANT-008: Eliminar tenant (soft-delete / disable)

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` existe y `disabled_at = null`

**Datos de prueba:** N/A

**Pasos:**
1. `DELETE /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` con `Authorization: Bearer <super-admin-token>`
2. Consultar BD: `SELECT disabled_at FROM tenants WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa'`

**Expected Result:**
- HTTP 204 (no body)
- BD: `disabled_at` tiene un valor TIMESTAMPTZ no nulo (soft-delete, no hard-delete)
- La fila sigue existiendo en la tabla

**Cleanup:**
```sql
UPDATE tenants SET disabled_at = NULL WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

## Suite 2: Unicidad de Nombre

### TC-TENANT-010: Crear tenant con nombre duplicado devuelve 409

**Prioridad:** P0
**Precondiciones:**
- Tenant con `name = "duplicated-corp"` ya existe en BD

**Datos de prueba:**
```json
{ "name": "duplicated-corp" }
```

**Pasos:**
1. Crear tenant "duplicated-corp" via `POST /tenants` (primer intento, debe ir OK)
2. Intentar crear otro tenant con el mismo nombre: `POST /tenants` con body `{ "name": "duplicated-corp" }`

**Expected Result:**
- Primera creacion: HTTP 201
- Segunda creacion: HTTP 409
- Body segunda: `{ "error": "Tenant name already exists" }`
- En BD solo existe una fila con ese nombre

**Cleanup:**
```sql
DELETE FROM tenants WHERE name = 'duplicated-corp';
```

---

### TC-TENANT-011: Unicidad de nombre es case-sensitive

**Prioridad:** P2
**Precondiciones:** No existe ningun tenant con `name = "CaseSensitive"` ni `name = "casesensitive"`

**Datos de prueba:**
```json
[{ "name": "CaseSensitive" }, { "name": "casesensitive" }]
```

**Pasos:**
1. `POST /tenants` con `{ "name": "CaseSensitive" }` — debe crear con HTTP 201
2. `POST /tenants` con `{ "name": "casesensitive" }` — verificar comportamiento

**Expected Result:**
- El constraint `tenants_name_unique` en PostgreSQL es case-sensitive por defecto
- Segunda creacion: HTTP 201 (se crea porque son nombres distintos)
- Ambas filas existen en BD con sus respectivos nombres

**Cleanup:**
```sql
DELETE FROM tenants WHERE name IN ('CaseSensitive', 'casesensitive');
```

---

### TC-TENANT-012: Actualizar nombre a uno ya existente

**Prioridad:** P1
**Precondiciones:**
- Existen tenants con `name = "tenant-x"` y `name = "tenant-y"`

**Datos de prueba:**
```json
{ "name": "tenant-y" }
```

**Pasos:**
1. Obtener el ID de "tenant-x" via `GET /tenants`
2. `PUT /tenants/<id-tenant-x>` con body `{ "name": "tenant-y" }`

**Expected Result:**
- HTTP 400 o HTTP 409 (segun implementacion del updateTenant en el repositorio)
- El nombre "tenant-x" no cambia en BD

**Cleanup:** N/A

---

## Suite 3: Limites de Agentes (max_agents)

### TC-TENANT-020: Registro de agente bloqueado al alcanzar max_agents

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` con `max_agents = 2`
- Ya existen exactamente 2 agents activos para ese tenant

**Datos de prueba:**
```sql
-- Setup: crear tenant con max_agents = 2
INSERT INTO tenants (id, name, max_agents) VALUES ('cccccccc-0000-0000-0000-aaaaaaaaaaaa', 'Tenant Alpha', 2)
ON CONFLICT (id) DO UPDATE SET max_agents = 2;
-- Seedear 2 agents
INSERT INTO agents (tenant_id, name, hostname, fingerprint, status) VALUES
  ('cccccccc-0000-0000-0000-aaaaaaaaaaaa', 'agent-01', 'srv01.local', 'sha256:aaa', 'online'),
  ('cccccccc-0000-0000-0000-aaaaaaaaaaaa', 'agent-02', 'srv02.local', 'sha256:bbb', 'online');
```

**Pasos:**
1. Llamar a `LimitsEnforcer.checkAgentLimit('cccccccc-0000-0000-0000-aaaaaaaaaaaa')`
2. O bien intentar registrar un tercer agente via el flujo de registration

**Expected Result:**
- `checkAgentLimit` lanza `Error('Agent limit reached')`
- Ningun agente adicional es creado en BD

**Cleanup:**
```sql
DELETE FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
UPDATE tenants SET max_agents = 10 WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

### TC-TENANT-021: Registro permitido cuando hay capacidad disponible

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` con `max_agents = 5`
- Existen 3 agents activos

**Datos de prueba:** Token de registro valido para `TENANT_A_ID`

**Pasos:**
1. Llamar a `LimitsEnforcer.checkAgentLimit('cccccccc-0000-0000-0000-aaaaaaaaaaaa')`

**Expected Result:**
- `checkAgentLimit` retorna sin lanzar excepcion (count 3 < limit 5)

**Cleanup:**
```sql
DELETE FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

### TC-TENANT-022: Cache de limites (TTL 5 minutos)

**Prioridad:** P2
**Precondiciones:** Instancia fresca de `LimitsEnforcer`

**Datos de prueba:** Mock de `getTenantLimits` que retorna `{ max_agents: 10, ai_quota_monthly: 100 }`

**Pasos:**
1. Llamar a `checkAgentLimit(tenantId)` (primera vez: hit a BD)
2. Llamar a `checkAgentLimit(tenantId)` de nuevo inmediatamente (segunda vez: debe usar cache)
3. Verificar cuantas veces se llamo `getTenantLimits`

**Expected Result:**
- `getTenantLimits` fue invocado exactamente 1 vez (la segunda llamada usa cache)

**Cleanup:** N/A (test unitario en memoria)

---

### TC-TENANT-023: Invalidacion de cache tras actualizar limites

**Prioridad:** P2
**Precondiciones:** `LimitsEnforcer` con cache activa para un tenant

**Datos de prueba:** Mock de `getTenantLimits`

**Pasos:**
1. Llamar a `checkAgentLimit(tenantId)` — cache se llena
2. Llamar a `enforcer.invalidateCache(tenantId)`
3. Llamar a `checkAgentLimit(tenantId)` de nuevo

**Expected Result:**
- `getTenantLimits` fue invocado 2 veces (la tercera llamada bypass cache por invalidacion)

**Cleanup:** N/A

---

## Suite 4: Tenant Desactivado

### TC-TENANT-030: Tenant desactivado bloquea operaciones

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` con `disabled_at` != null (tenant desactivado)

**Datos de prueba:**
```sql
UPDATE tenants SET disabled_at = NOW() WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

**Pasos:**
1. Intentar listar agents del tenant: `GET /agents` con `X-Tenant-Id: cccccccc-0000-0000-0000-aaaaaaaaaaaa`
2. Intentar crear un registration token: `POST /registration-tokens` con `X-Tenant-Id: cccccccc-0000-0000-0000-aaaaaaaaaaaa`
3. Intentar registrar un nuevo agente

**Expected Result:**
- HTTP 403 en las operaciones del tenant desactivado
- Body: `{ "error": { "code": "TENANT_DISABLED", "message": "..." } }` (o equivalente segun middleware)
- Ningun efecto secundario en BD

**Cleanup:**
```sql
UPDATE tenants SET disabled_at = NULL WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

### TC-TENANT-031: Reactivar tenant (limpiar disabled_at)

**Prioridad:** P1
**Precondiciones:**
- Tenant `TENANT_A_ID` con `disabled_at` != null

**Datos de prueba:**
```json
{ "disabled_at": null }
```

**Pasos:**
1. `PUT /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` con `Authorization: Bearer <super-admin-token>` y `{ "disabled_at": null }`
2. Verificar BD: `SELECT disabled_at FROM tenants WHERE id = '...'`
3. Intentar listar agents del tenant reactivado

**Expected Result:**
- HTTP 200 en el PUT
- BD: `disabled_at = null`
- `GET /agents` con `X-Tenant-Id` del tenant retorna HTTP 200

**Cleanup:** N/A

---

## Suite 5: Gestion de Settings del Tenant

### TC-TENANT-040: Obtener politica de aprobacion por defecto

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` existe
- `settings.approval_policy` no configurado en BD (o configurado al default)

**Datos de prueba:** N/A

**Pasos:**
1. `GET /tenant/settings/approval-policy` con headers:
   - `Authorization: Bearer <valid-token>`
   - `X-Tenant-Id: cccccccc-0000-0000-0000-aaaaaaaaaaaa`

**Expected Result:**
- HTTP 200
- Body:
  ```json
  {
    "data": {
      "mode": "critical-only",
      "default_timeout_minutes": 60
    }
  }
  ```

**Cleanup:** N/A

---

### TC-TENANT-041: Actualizar politica de aprobacion como admin

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` existe
- Requester tiene `userRole = 'admin'`
- Mock de Service Bus publish configurado

**Datos de prueba:**
```json
{
  "mode": "always-ask",
  "default_timeout_minutes": 30,
  "allowlist": [
    { "action": "restart_service", "description": "Reiniciar servicios seguros" }
  ]
}
```

**Pasos:**
1. `PUT /tenant/settings/approval-policy` con headers:
   - `Authorization: Bearer <admin-token>`
   - `X-Tenant-Id: cccccccc-0000-0000-0000-aaaaaaaaaaaa`
   - `X-User-Role: admin`
2. `GET /tenant/settings/approval-policy` para verificar persistencia

**Expected Result:**
- HTTP 200 en el PUT
- Body: `{ "data": { "mode": "always-ask", "default_timeout_minutes": 30, "allowlist": [...] } }`
- BD: `settings->'approval_policy'->>'mode' = 'always-ask'`
- Service Bus publish invocado con `{ type: 'policy_changed', tenant_id: '...', policy: {...} }`
- GET posterior retorna la politica actualizada

**Cleanup:**
```sql
UPDATE tenants
SET settings = jsonb_set(settings, '{approval_policy}', '{"mode":"critical-only","default_timeout_minutes":60}')
WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

### TC-TENANT-042: Actualizar politica de aprobacion como viewer (prohibido)

**Prioridad:** P0
**Precondiciones:**
- Tenant `TENANT_A_ID` existe
- Requester tiene `userRole = 'viewer'`

**Datos de prueba:**
```json
{ "mode": "never", "default_timeout_minutes": 15 }
```

**Pasos:**
1. `PUT /tenant/settings/approval-policy` con headers:
   - `Authorization: Bearer <viewer-token>`
   - `X-Tenant-Id: cccccccc-0000-0000-0000-aaaaaaaaaaaa`
   - `X-User-Role: viewer`

**Expected Result:**
- HTTP 403
- Body: `{ "error": { "code": "FORBIDDEN", "message": "Admin role required" } }`
- BD: `approval_policy` no modificada

**Cleanup:** N/A

---

### TC-TENANT-043: Obtener settings sin tenant context devuelve 403

**Prioridad:** P0
**Precondiciones:** N/A

**Datos de prueba:** Request sin `X-Tenant-Id`

**Pasos:**
1. `GET /tenant/settings/approval-policy` con solo `Authorization: Bearer <valid-token>` (sin `X-Tenant-Id`)

**Expected Result:**
- HTTP 403
- Body: `{ "error": { "code": "FORBIDDEN", "message": "No tenant context" } }`

**Cleanup:** N/A

---

### TC-TENANT-044: Validacion de campos de approval-policy invalidos

**Prioridad:** P1
**Precondiciones:**
- Tenant `TENANT_A_ID` existe
- Requester con `userRole = 'admin'`

**Datos de prueba (casos invalidos):**

| Payload | Error esperado |
|---------|---------------|
| `{ "mode": "unknown-mode", "default_timeout_minutes": 60 }` | VALIDATION_ERROR: mode invalido |
| `{ "mode": "always-ask", "default_timeout_minutes": -1 }` | VALIDATION_ERROR: timeout invalido |
| `{ "mode": "always-ask" }` (sin default_timeout_minutes) | VALIDATION_ERROR: campo requerido |

**Pasos (por cada caso):**
1. `PUT /tenant/settings/approval-policy` con el payload invalido y headers de admin

**Expected Result:**
- HTTP 400
- Body: `{ "error": { "code": "VALIDATION_ERROR", "message": "<descripcion>" } }`

**Cleanup:** N/A

---

### TC-TENANT-045: Fallo de Service Bus no revierte la actualizacion de policy

**Prioridad:** P1
**Precondiciones:**
- Tenant `TENANT_A_ID` existe
- Mock de Service Bus configurado para lanzar error

**Datos de prueba:**
```json
{ "mode": "never", "default_timeout_minutes": 20 }
```

**Pasos:**
1. Configurar mock: `publishToServiceBus` lanza `new Error('Service Bus unavailable')`
2. `PUT /tenant/settings/approval-policy` con `Authorization: Bearer <admin-token>` y `X-Tenant-Id`
3. Consultar BD para verificar que el setting se guardo

**Expected Result:**
- HTTP 200 (la respuesta es exitosa a pesar del fallo en Service Bus)
- BD: `settings->'approval_policy'->>'mode' = 'never'` (dato persistido)
- Log de `warn` emitido: `Service Bus publish failed for policy_changed: ...`

**Cleanup:**
```sql
UPDATE tenants
SET settings = jsonb_set(settings, '{approval_policy}', '{"mode":"critical-only","default_timeout_minutes":60}')
WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

## Suite 6: Aislamiento RLS entre Tenants

### TC-TENANT-050: Agents de un tenant no visibles para otro tenant

**Prioridad:** P0
**Precondiciones:**
- Tenants `TENANT_A_ID` y `TENANT_B_ID` existen
- `TENANT_A_ID` tiene 1 agent: `name = "private-agent-a"`
- `TENANT_B_ID` tiene 0 agents

**Datos de prueba:**
```sql
INSERT INTO agents (tenant_id, name, hostname, fingerprint, status)
VALUES ('cccccccc-0000-0000-0000-aaaaaaaaaaaa', 'private-agent-a', 'srvA.local', 'sha256:aaa', 'online');
```

**Pasos:**
1. `GET /agents` con `X-Tenant-Id: cccccccc-0000-0000-0000-bbbbbbbbbbbb` (Tenant B)
2. `GET /agents` con `X-Tenant-Id: cccccccc-0000-0000-0000-aaaaaaaaaaaa` (Tenant A)

**Expected Result:**
- Tenant B: HTTP 200, `data = []` (lista vacia)
- Tenant A: HTTP 200, `data` contiene 1 elemento con `name = "private-agent-a"`

**Cleanup:**
```sql
DELETE FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa' AND name = 'private-agent-a';
```

---

### TC-TENANT-051: Tenant B no puede acceder a comandos de Tenant A

**Prioridad:** P0
**Precondiciones:**
- Tenant A tiene un agent con un comando pendiente

**Datos de prueba:**
```typescript
const agentA = await seedAgent(pool, TENANT_A_ID, { status: 'online' });
// crear un comando para agentA...
```

**Pasos:**
1. Crear un comando para `agentA` via `POST /agents/<agentA.id>/commands` con `X-Tenant-Id: TENANT_A_ID`
2. Capturar `command_id`
3. Intentar `GET /commands/<command_id>` con `X-Tenant-Id: TENANT_B_ID`

**Expected Result:**
- Paso 1: HTTP 201
- Paso 3: HTTP 404 (el comando no es visible bajo el contexto RLS de Tenant B)

**Cleanup:**
```sql
DELETE FROM commands WHERE tenant_id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
DELETE FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

### TC-TENANT-052: withTenantContext aplica SET LOCAL ROLE y rls.tenant_id

**Prioridad:** P0
**Precondiciones:** Pool de BD accesible

**Datos de prueba:**
```typescript
const tenantId = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

**Pasos:**
1. Llamar a `withTenantContext(pool, tenantId, async (client) => { ... })` con un callback que ejecuta:
   - `SELECT current_user` — debe retornar `app_user`
   - `SELECT current_setting('rls.tenant_id')` — debe retornar `tenantId`
2. Fuera del callback, verificar que `current_user` volvio al rol original

**Expected Result:**
- Dentro del callback: `current_user = 'app_user'`
- Dentro del callback: `current_setting('rls.tenant_id') = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa'`
- Despues del callback: rol de BD restaurado al rol de conexion original (SET LOCAL aplica solo a la transaccion)

**Cleanup:** N/A

---

### TC-TENANT-053: withTenantContext rechaza UUID invalido

**Prioridad:** P1
**Precondiciones:** N/A

**Datos de prueba:**
```typescript
const invalidIds = [
  "not-a-uuid",
  "'; DROP TABLE tenants; --",
  "",
  "12345"
];
```

**Pasos (por cada ID invalido):**
1. Llamar a `withTenantContext(pool, invalidId, async () => {})`

**Expected Result:**
- Lanza `Error('Invalid tenant ID: <value>')` antes de conectar a la BD
- Ningun query ejecutado contra la BD

**Cleanup:** N/A

---

### TC-TENANT-054: Rollback automatico en error dentro del callback

**Prioridad:** P1
**Precondiciones:** Pool de BD accesible, Tenant A existe

**Datos de prueba:**
```typescript
const tenantId = TENANT_A_ID;
```

**Pasos:**
1. Llamar a `withTenantContext(pool, tenantId, async (client) => { throw new Error('test error'); })`
2. Verificar estado de la transaccion

**Expected Result:**
- La promesa rechaza con `Error('test error')`
- La transaccion fue rollbackeada (el client no queda en estado invalido)
- El pool sigue funcional para llamadas posteriores

**Cleanup:** N/A

---

## Suite 7: Cascade Delete

### TC-TENANT-060: Eliminar tenant elimina todos sus datos relacionados

**Prioridad:** P0
**Precondiciones:**
- Tenant de prueba `cccccccc-0000-0000-0000-dddddddddddd` ("delete-test-tenant") creado con datos completos

**Datos de prueba:**
```sql
-- Setup completo
INSERT INTO tenants (id, name) VALUES ('cccccccc-0000-0000-0000-dddddddddddd', 'delete-test-tenant');
INSERT INTO agents (tenant_id, name, hostname, fingerprint, status) VALUES
  ('cccccccc-0000-0000-0000-dddddddddddd', 'agent-del', 'del.local', 'sha256:del', 'online');
INSERT INTO registration_tokens (tenant_id, token_hash) VALUES
  ('cccccccc-0000-0000-0000-dddddddddddd', 'hash-del-001');
INSERT INTO users (tenant_id, azure_oid, email, role) VALUES
  ('cccccccc-0000-0000-0000-dddddddddddd', 'oid-del', 'del@test.com', 'admin');
```

**Pasos:**
1. Verificar conteos previos en BD para cada tabla hija
2. `DELETE /tenants/cccccccc-0000-0000-0000-dddddddddddd` con `Authorization: Bearer <super-admin-token>`
3. Verificar estado en BD para cada tabla hija

**Expected Result:**
- HTTP 204 en el DELETE
- BD post-delete:

| Tabla | Condicion | Resultado esperado |
|-------|-----------|-------------------|
| `tenants` | `id = 'cccccccc-0000-0000-0000-dddddddddddd'` | `disabled_at` != null (soft-delete) o fila eliminada |
| `agents` | `tenant_id = '...'` | 0 filas (cascade) |
| `registration_tokens` | `tenant_id = '...'` | 0 filas (cascade) |
| `users` | `tenant_id = '...'` | 0 filas (cascade) |
| `commands` | `tenant_id = '...'` | 0 filas (cascade) |

**Cleanup:**
```sql
-- Si soft-delete:
DELETE FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-dddddddddddd';
DELETE FROM registration_tokens WHERE tenant_id = 'cccccccc-0000-0000-0000-dddddddddddd';
DELETE FROM users WHERE tenant_id = 'cccccccc-0000-0000-0000-dddddddddddd';
DELETE FROM tenants WHERE id = 'cccccccc-0000-0000-0000-dddddddddddd';
```

---

## Suite 8: Flujo de Onboarding

### TC-TENANT-070: Flujo completo de onboarding de nuevo tenant

**Prioridad:** P0
**Precondiciones:**
- No existe tenant con `name = "onboarding-test-corp"`
- Mock de `createSubscription` configurado

**Datos de prueba:**
```json
{
  "name": "onboarding-test-corp",
  "limits": {
    "max_agents": 5,
    "retention_days": 30,
    "command_timeout_ms": 15000,
    "ai_quota_monthly": 200,
    "storage_mb": 512
  }
}
```

**Pasos:**
1. `POST /tenants` con `Authorization: Bearer <super-admin-token>` y body anterior — capturar `tenantId`
2. Verificar BD: `SELECT * FROM tenants WHERE id = '<tenantId>'`
3. Verificar que las 4 subscripciones de Service Bus fueron creadas (mock spy)
4. `GET /tenants/<tenantId>` para verificar settings inicializados
5. `GET /tenant/settings/approval-policy` con `X-Tenant-Id: <tenantId>` para verificar policy default

**Expected Result:**
- Paso 1: HTTP 201, body con `id` y `name`
- Paso 2: Fila en BD con `disabled_at = null`, `settings.limits.max_agents = 5`, `settings.approval_policy = 'always-ask'`, `settings.alert_defaults` presente
- Paso 3: `createSubscription` llamado 4 veces con topics:
  - `agent-registration` + filterExpression `tenant_id = '<tenantId>'`
  - `agent-heartbeat` + filterExpression `tenant_id = '<tenantId>'`
  - `agent-commands` + filterExpression `tenant_id = '<tenantId>'`
  - `agent-metrics` + filterExpression `tenant_id = '<tenantId>'`
- Paso 4: `usage.agents_count = 0`
- Paso 5: `{ "data": { "mode": "critical-only", "default_timeout_minutes": 60 } }`

**Cleanup:**
```sql
DELETE FROM tenants WHERE name = 'onboarding-test-corp';
```

---

### TC-TENANT-071: Rollback de provisioning si createSubscription falla

**Prioridad:** P0
**Precondiciones:**
- Mock de `createSubscription` configurado para fallar en el segundo topic (`agent-heartbeat`)
- No existe tenant con `name = "rollback-test-corp"`

**Datos de prueba:**
```typescript
// Mock: falla en el segundo topic
createSubscription
  .mockResolvedValueOnce(undefined)  // agent-registration: OK
  .mockRejectedValueOnce(new Error('Service Bus error'))  // agent-heartbeat: falla
```

**Pasos:**
1. Llamar a `TenantProvisioner.provision(tenantId)` con el mock configurado
2. Verificar que `deleteSubscription` fue llamado para el topic exitoso

**Expected Result:**
- `provision()` lanza `Error('Provisioning failed: agent-heartbeat')`
- `deleteSubscription` llamado 1 vez con `('agent-registration', tenantId)` (rollback del primer topic)
- `deleteSubscription` NO llamado para `agent-heartbeat` (no fue creado)

**Cleanup:** N/A (test unitario)

---

### TC-TENANT-072: Onboarding no crea tenant si provision falla

**Prioridad:** P0
**Precondiciones:**
- `TenantService.create` con `provision` mockeado para lanzar error
- No existe tenant con `name = "provision-fail-corp"`

**Datos de prueba:**
```typescript
provision: vi.fn().mockRejectedValue(new Error('Provisioning failed: agent-heartbeat'))
```

**Pasos:**
1. Llamar a `TenantService.create({ name: 'provision-fail-corp' })` con el mock de provision que falla
2. Verificar BD

**Expected Result:**
- `create()` lanza la excepcion del provision
- BD: `0` filas con `name = 'provision-fail-corp'` (el tenant fue creado antes del provision, pero el test debe confirmar el comportamiento de atomicidad segun la implementacion actual)

> **Nota de implementacion:** La version actual de `TenantService.create` llama a `createTenant` y despues a `provision`. Si `provision` falla, el tenant ya fue insertado. Este caso documenta el comportamiento actual y puede ser un candidato a refactoring con transaccion atomica.

**Cleanup:**
```sql
DELETE FROM tenants WHERE name = 'provision-fail-corp';
```

---

## Suite 9: Creacion Concurrente de Tenants

### TC-TENANT-080: Dos requests simultaneos con el mismo nombre (race condition)

**Prioridad:** P1
**Precondiciones:**
- No existe tenant con `name = "concurrent-corp"`
- BD con constraint `tenants_name_unique`

**Datos de prueba:**
```typescript
const body = { name: 'concurrent-corp' };
```

**Pasos:**
1. Lanzar 2 requests simultaneos en paralelo:
   ```typescript
   const [res1, res2] = await Promise.all([
     request(app).post('/tenants').set('Authorization', SUPER_ADMIN_TOKEN).send(body),
     request(app).post('/tenants').set('Authorization', SUPER_ADMIN_TOKEN).send(body),
   ]);
   ```
2. Evaluar los status codes
3. Consultar BD: `SELECT COUNT(*) FROM tenants WHERE name = 'concurrent-corp'`

**Expected Result:**
- Exactamente 1 de los 2 requests retorna HTTP 201
- El otro retorna HTTP 409 (name already exists) o HTTP 500 (unique constraint violation)
- BD: exactamente `COUNT(*) = 1`

**Cleanup:**
```sql
DELETE FROM tenants WHERE name = 'concurrent-corp';
```

---

### TC-TENANT-081: Multiples tenants con nombres distintos en paralelo

**Prioridad:** P2
**Precondiciones:** BD accesible con migraciones aplicadas

**Datos de prueba:**
```typescript
const names = ['parallel-corp-01', 'parallel-corp-02', 'parallel-corp-03', 'parallel-corp-04', 'parallel-corp-05'];
```

**Pasos:**
1. Lanzar 5 requests en paralelo, cada uno con un nombre distinto:
   ```typescript
   const results = await Promise.all(
     names.map(name =>
       request(app).post('/tenants').set('Authorization', SUPER_ADMIN_TOKEN).send({ name })
     )
   );
   ```
2. Verificar todos los status codes
3. Consultar BD para contar tenants creados

**Expected Result:**
- Todos los 5 requests retornan HTTP 201
- BD: 5 filas con los nombres esperados
- No hay deadlocks ni errores de concurrencia

**Cleanup:**
```sql
DELETE FROM tenants WHERE name LIKE 'parallel-corp-%';
```

---

## Suite 10: Autorizacion de Endpoints Super-Admin

### TC-TENANT-090: Acceso sin token devuelve 401

**Prioridad:** P0
**Precondiciones:** N/A

**Datos de prueba:**

| Endpoint | Metodo |
|----------|--------|
| `/tenants` | GET |
| `/tenants` | POST |
| `/tenants/<uuid>` | GET |
| `/tenants/<uuid>` | PUT |
| `/tenants/<uuid>` | DELETE |

**Pasos (por cada endpoint):**
1. Enviar request sin header `Authorization`

**Expected Result:**
- HTTP 401
- Body: `{ "error": { "code": "UNAUTHORIZED", "message": "Missing authorization header" } }`

**Cleanup:** N/A

---

### TC-TENANT-091: Acceso con token valido pero sin permisos de super-admin devuelve 403

**Prioridad:** P0
**Precondiciones:**
- Token valido de usuario sin pertenencia al grupo `platformAdminGroupId`

**Datos de prueba:** `Authorization: Bearer <regular-user-token>`

**Pasos:**
1. `GET /tenants` con token de usuario regular
2. `POST /tenants` con token de usuario regular

**Expected Result:**
- HTTP 403
- Body: `{ "error": "Forbidden: platform admin access required" }`

**Cleanup:** N/A

---

## Suite 11: Side-Effects en Service Bus tras Rename

### TC-TENANT-100: Rename de tenant no afecta filtros de Service Bus (filtrado por UUID)

**Prioridad:** P1
**Precondiciones:**
- Tenant `TENANT_A_ID` ("Tenant Alpha") existe con suscripciones de Service Bus activas
- Las 4 suscripciones (agent-registration, agent-heartbeat, agent-commands, agent-metrics) tienen `filterExpression = "tenant_id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa'"`
- Al menos 1 agente registrado y operativo en `TENANT_A_ID`

**Datos de prueba:**
```json
{ "name": "alpha-renamed" }
```

**Pasos:**
1. Verificar estado previo: `GET /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` — capturar `name = "Tenant Alpha"`
2. Verificar que el agente existente puede enviar heartbeats y estos se procesan correctamente (pre-rename baseline)
3. `PUT /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` con `Authorization: Bearer <super-admin-token>` y body `{ "name": "alpha-renamed" }`
4. Verificar respuesta HTTP 200
5. `GET /tenants/cccccccc-0000-0000-0000-aaaaaaaaaaaa` — verificar `name = "alpha-renamed"`
6. Verificar que las suscripciones de Service Bus siguen activas y con el mismo `filterExpression` basado en UUID (no en nombre)
7. Enviar un heartbeat desde el agente registrado al topic `agent-heartbeat` con `tenant_id = "cccccccc-0000-0000-0000-aaaaaaaaaaaa"` en las propiedades del mensaje
8. Verificar que el heartbeat se procesa correctamente (la suscripcion lo recibe)
9. Enviar un mensaje de registro al topic `agent-registration` con un token valido del tenant renombrado
10. Verificar que el registro se procesa correctamente

**Expected Result:**
- HTTP 200 en el PUT (rename exitoso)
- `name` actualizado a `"alpha-renamed"` en BD
- El `id` del tenant NO cambia (sigue siendo `cccccccc-0000-0000-0000-aaaaaaaaaaaa`)
- Las suscripciones de Service Bus NO se recrean ni se modifican (el filtrado es por UUID, no por nombre)
- El heartbeat post-rename se procesa correctamente (el filtro `tenant_id = '<uuid>'` sigue matcheando)
- El registro post-rename funciona correctamente
- No hay mensajes perdidos ni rechazados por los filtros de Service Bus tras el rename

**Cleanup:**
```sql
UPDATE tenants SET name = 'Tenant Alpha' WHERE id = 'cccccccc-0000-0000-0000-aaaaaaaaaaaa';
```

---

## Suite 12: Soft-Delete vs Hard-Delete Lifecycle

### TC-TENANT-101: Ciclo completo de desactivacion, persistencia de datos y hard-delete

**Prioridad:** P1
**Precondiciones:**
- Tenant de prueba `cccccccc-0000-0000-0000-eeeeeeeeeeee` ("lifecycle-test-tenant") creado con datos completos
- Al menos 1 agente, 1 registration_token y 1 usuario asociados al tenant

**Datos de prueba:**
```sql
-- Setup completo
INSERT INTO tenants (id, name, max_agents) VALUES ('cccccccc-0000-0000-0000-eeeeeeeeeeee', 'lifecycle-test-tenant', 10);
INSERT INTO agents (tenant_id, name, hostname, fingerprint, status) VALUES
  ('cccccccc-0000-0000-0000-eeeeeeeeeeee', 'agent-lifecycle', 'lifecycle.local', 'sha256:lifecycle', 'online');
INSERT INTO registration_tokens (tenant_id, token_hash) VALUES
  ('cccccccc-0000-0000-0000-eeeeeeeeeeee', 'hash-lifecycle-001');
INSERT INTO users (tenant_id, azure_oid, email, role) VALUES
  ('cccccccc-0000-0000-0000-eeeeeeeeeeee', 'oid-lifecycle', 'lifecycle@test.com', 'admin');
```

**Pasos:**

*Fase 1 - Soft-Delete (desactivacion):*
1. `DELETE /tenants/cccccccc-0000-0000-0000-eeeeeeeeeeee` con `Authorization: Bearer <super-admin-token>`
2. Verificar HTTP 204
3. Consultar BD: `SELECT disabled_at FROM tenants WHERE id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee'` — debe tener `disabled_at != null`
4. Verificar que los datos hijos siguen existiendo en BD:
   ```sql
   SELECT COUNT(*) FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';           -- debe ser >= 1
   SELECT COUNT(*) FROM registration_tokens WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee'; -- debe ser >= 1
   SELECT COUNT(*) FROM users WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';              -- debe ser >= 1
   ```

*Fase 2 - Tenant desactivado no puede operar:*
5. Intentar `GET /agents` con `X-Tenant-Id: cccccccc-0000-0000-0000-eeeeeeeeeeee` — debe devolver HTTP 403 (`TENANT_DISABLED`)
6. Intentar `POST /registration-tokens` con `X-Tenant-Id: cccccccc-0000-0000-0000-eeeeeeeeeeee` — debe devolver HTTP 403
7. Verificar que `GET /tenants/cccccccc-0000-0000-0000-eeeeeeeeeeee` (super-admin) todavia retorna el tenant con `disabled_at` visible

*Fase 3 - Hard-Delete (eliminacion total con cascade):*
8. Ejecutar hard-delete directamente en BD (ya que el endpoint DELETE solo hace soft-delete):
   ```sql
   DELETE FROM tenants WHERE id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';
   ```
9. Verificar cascade en todas las tablas hijas:
   ```sql
   SELECT COUNT(*) FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';
   SELECT COUNT(*) FROM registration_tokens WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';
   SELECT COUNT(*) FROM users WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';
   ```

**Expected Result:**

*Fase 1 (Soft-Delete):*
- HTTP 204 en el DELETE
- `disabled_at` != null en la fila del tenant
- Todas las tablas hijas conservan sus datos intactos (no se borran con soft-delete)

*Fase 2 (Operaciones bloqueadas):*
- HTTP 403 con `TENANT_DISABLED` en operaciones del tenant desactivado
- El tenant sigue visible para super-admin via `GET /tenants/:id`

*Fase 3 (Hard-Delete):*
- La fila del tenant desaparece de la tabla `tenants`
- Todas las tablas hijas tienen 0 filas para ese `tenant_id` (cascade delete via FK constraints)

| Tabla | Post Soft-Delete | Post Hard-Delete |
|-------|-----------------|-----------------|
| `tenants` | Fila con `disabled_at` != null | 0 filas |
| `agents` | Datos intactos | 0 filas (cascade) |
| `registration_tokens` | Datos intactos | 0 filas (cascade) |
| `users` | Datos intactos | 0 filas (cascade) |
| `commands` | Datos intactos | 0 filas (cascade) |

> **Nota:** Actualmente no existe un proceso de purga automatica que convierta soft-deletes en hard-deletes tras X dias. Este test documenta el comportamiento manual. Un futuro proceso de purga (cron job o similar) deberia ser cubierto en un TC adicional cuando se implemente.

**Cleanup:**
```sql
-- Si el test fallo antes de la Fase 3:
DELETE FROM agents WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';
DELETE FROM registration_tokens WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';
DELETE FROM users WHERE tenant_id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';
DELETE FROM tenants WHERE id = 'cccccccc-0000-0000-0000-eeeeeeeeeeee';
```

---

## Matriz de Cobertura

| Area | TCs | Prioridad Minima |
|------|-----|-----------------|
| CRUD basico (list, get, create, update, delete) | TC-001 a TC-008 | P0 |
| Unicidad de nombre | TC-010 a TC-012 | P0 |
| Limites de agentes (max_agents) | TC-020 a TC-023 | P0 |
| Tenant desactivado | TC-030 a TC-031 | P0 |
| Settings (approval-policy) | TC-040 a TC-045 | P0 |
| Aislamiento RLS | TC-050 a TC-054 | P0 |
| Cascade delete | TC-060 | P0 |
| Onboarding flow + provisioning | TC-070 a TC-072 | P0 |
| Concurrencia | TC-080 a TC-081 | P1 |
| Autorizacion super-admin | TC-090 a TC-091 | P0 |
| Service Bus side-effects tras rename | TC-100 | P1 |
| Soft-delete vs hard-delete lifecycle | TC-101 | P1 |

**Total test cases:** 31
**P0:** 22 | **P1:** 7 | **P2:** 2
