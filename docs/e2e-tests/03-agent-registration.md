# Plan de Pruebas E2E - Registro de Agentes

**Modulo:** Agent Registration
**Version:** 1.0.0
**Fecha:** 2026-02-19
**Autor:** Documentation Specialist

---

## Indice

1. [Descripcion General](#descripcion-general)
2. [Arquitectura del Flujo de Registro](#arquitectura-del-flujo-de-registro)
3. [Entorno y Prerequisitos](#entorno-y-prerequisitos)
4. [Datos de Prueba Globales](#datos-de-prueba-globales)
5. [Suite 01 - CRUD de Registration Tokens](#suite-01---crud-de-registration-tokens)
6. [Suite 02 - Registro Exitoso](#suite-02---registro-exitoso)
7. [Suite 03 - Errores de Validacion de Token](#suite-03---errores-de-validacion-de-token)
8. [Suite 04 - Limites de Tenant](#suite-04---limites-de-tenant)
9. [Suite 05 - Idempotencia](#suite-05---idempotencia)
10. [Suite 06 - Registro Concurrente](#suite-06---registro-concurrente)
11. [Suite 07 - Aislamiento Cross-Tenant](#suite-07---aislamiento-cross-tenant)
12. [Suite 08 - Formato de Mensajes Service Bus](#suite-08---formato-de-mensajes-service-bus)
13. [Suite 09 - Entrega de API Key](#suite-09---entrega-de-api-key)
14. [Suite 10 - Provisioning Inconsistency](#suite-10---provisioning-inconsistency)
15. [Matriz de Cobertura](#matriz-de-cobertura)

---

## Descripcion General

Este documento define el plan de pruebas End-to-End para el proceso de registro de agentes en la plataforma IT Agents. El registro es el mecanismo por el cual un agente on-premises se da de alta en el cloud, obteniendo credenciales persistentes (API key) que le permiten operar de forma autenticada.

El flujo es **asincronico via Azure Service Bus**: la solicitud de registro viaja por el topic `agent-registration` y la respuesta llega al agente a traves del topic `agent-responses` usando `correlationId` para correlacionar peticion y respuesta.

### Alcance

| Area                        | Incluido |
|-----------------------------|----------|
| CRUD de registration tokens | SI       |
| Registro one-use token      | SI       |
| Registro multi-use token    | SI       |
| Todos los errores de validacion | SI   |
| Idempotencia por fingerprint | SI      |
| Limite de agentes por tenant | SI      |
| Registro concurrente        | SI       |
| Aislamiento cross-tenant    | SI       |
| Formato mensajes Service Bus | SI      |
| Entrega y almacenamiento API key | SI  |
| Renovacion de API key       | NO (fuera de scope) |
| Actualizacion de agente     | NO (ver suite 06)   |

---

## Arquitectura del Flujo de Registro

```
Admin                Cloud API              Service Bus              Agent
  |                      |                       |                     |
  |-- POST /registration-tokens -->|             |                     |
  |<-- 201 { id, token } ---------|             |                     |
  |                      |                       |                     |
  |  (provision token to agent via env var)      |                     |
  |                      |                       |                     |
  |                      |         agent-registration topic            |
  |                      |<-- { registration_token, fingerprint, ... }-|
  |                      |                       |                     |
  |                      |-- hash(token) --> DB lookup                 |
  |                      |-- validateToken()                           |
  |                      |-- validateTenantLimits()                    |
  |                      |-- generateApiKey() (32 bytes hex)           |
  |                      |-- createAgent()                             |
  |                      |-- createAgentConfiguration()                |
  |                      |-- incrementTokenUseCount()                  |
  |                      |                       |                     |
  |                      |         agent-responses topic               |
  |                      |-- { agent_id, api_key, tenant_id, name } -->|
  |                      |                       |                     |
  |                      |                       |   save encrypted    |
  |                      |                       |   ~/.it-agents/     |
  |                      |                       |   credentials.enc   |
```

---

## Entorno y Prerequisitos

### Infraestructura requerida

- Azure Service Bus namespace con topics: `agent-registration`, `agent-responses`
- Azure PostgreSQL con esquema de la plataforma y RLS habilitado
- Cloud API desplegada y saludable (`GET /health` → 200)
- Al menos dos tenants de prueba aprovisionados: `tenant-alpha` y `tenant-beta`
- Cuenta admin con permisos para ambos tenants

### Variables de entorno del test runner

```bash
CLOUD_API_BASE_URL=https://cloud-api.test.example.com
SERVICE_BUS_CONNECTION_STRING=Endpoint=sb://...
TENANT_ALPHA_ADMIN_TOKEN=<JWT Bearer token>
TENANT_BETA_ADMIN_TOKEN=<JWT Bearer token>
TEST_DB_CONNECTION_STRING=postgresql://...
```

### Estado inicial de la base de datos

Antes de ejecutar la suite completa:

```sql
-- Limpiar agentes y tokens de prueba de ejecuciones anteriores
DELETE FROM agents WHERE hostname LIKE 'test-agent-%';
DELETE FROM registration_tokens WHERE label LIKE 'e2e-test-%';
```

---

## Datos de Prueba Globales

### Tenants

| Alias         | tenant_id                              | max_agents |
|---------------|----------------------------------------|------------|
| tenant-alpha  | `a1b2c3d4-0000-0000-0000-000000000001` | 10         |
| tenant-beta   | `a1b2c3d4-0000-0000-0000-000000000002` | 2          |

### Fingerprints de agentes de prueba

| Alias         | fingerprint (SHA-256 hex)                                          |
|---------------|--------------------------------------------------------------------|
| agent-fp-001  | `3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b` |
| agent-fp-002  | `4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c` |
| agent-fp-003  | `5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d` |
| agent-fp-dup  | `6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e` |

### Mensaje base de registro (Service Bus payload)

```json
{
  "registration_token": "<plain token from POST /registration-tokens>",
  "fingerprint": "<fingerprint alias from table above>",
  "hostname": "test-agent-001.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04.3 LTS",
  "agent_version": "1.2.0",
  "requested_name": "Test Agent 001"
}
```

---

## Suite 01 - CRUD de Registration Tokens

### TC-REG-001: Crear token one-use sin expiracion

**Prioridad:** P0
**Precondiciones:**
- Admin autenticado en tenant-alpha
- No existe token con label `e2e-test-one-use-basic`

**Datos de prueba:**
```json
POST /registration-tokens
Authorization: Bearer <TENANT_ALPHA_ADMIN_TOKEN>
Content-Type: application/json

{
  "type": "one-use",
  "label": "e2e-test-one-use-basic"
}
```

**Pasos:**
1. Enviar `POST /registration-tokens` con el body anterior.
2. Capturar `id` y `token` de la respuesta.
3. Verificar en DB: `SELECT * FROM registration_tokens WHERE id = '<id>'`.

**Expected Result:**
- HTTP 201
- Body contiene: `{ id, token, type: "one-use", max_uses: 1, use_count: 0, revoked: false, expires_at: null, label: "e2e-test-one-use-basic", tenant_id: "<tenant-alpha-id>" }`
- `token` es una cadena hexadecimal de 64 caracteres (32 bytes)
- En DB: `token_hash` = SHA-256 del `token` devuelto, `revoked = false`, `use_count = 0`
- `token` no aparece en DB (solo el hash)

**Cleanup:** `DELETE /registration-tokens/<id>`

---

### TC-REG-002: Crear token multi-use con max_uses y expires_at

**Prioridad:** P0
**Precondiciones:**
- Admin autenticado en tenant-alpha

**Datos de prueba:**
```json
POST /registration-tokens
Authorization: Bearer <TENANT_ALPHA_ADMIN_TOKEN>
Content-Type: application/json

{
  "type": "multi-use",
  "max_uses": 5,
  "expires_at": "2026-12-31T23:59:59Z",
  "label": "e2e-test-multi-use-5"
}
```

**Pasos:**
1. Enviar `POST /registration-tokens` con el body anterior.
2. Capturar `id` y `token`.
3. Verificar en DB los valores persistidos.

**Expected Result:**
- HTTP 201
- Body: `{ type: "multi-use", max_uses: 5, use_count: 0, expires_at: "2026-12-31T23:59:59Z", revoked: false }`
- En DB: `max_uses = 5`, `expires_at = 2026-12-31T23:59:59Z`

**Cleanup:** `DELETE /registration-tokens/<id>`

---

### TC-REG-003: Listar tokens con estado activo calculado

**Prioridad:** P1
**Precondiciones:**
- Existen en tenant-alpha: un token activo, un token revocado y un token expirado

**Datos de prueba:**
- Token activo: `label = "e2e-test-list-active"`, sin expires_at
- Token revocado: `label = "e2e-test-list-revoked"` → revocar via DELETE
- Token expirado: `label = "e2e-test-list-expired"`, `expires_at = "2025-01-01T00:00:00Z"`

**Pasos:**
1. Crear los tres tokens via `POST /registration-tokens`.
2. Revocar el segundo via `DELETE /registration-tokens/<id-revocado>`.
3. Enviar `GET /registration-tokens` con `Authorization: Bearer <TENANT_ALPHA_ADMIN_TOKEN>`.
4. Filtrar la respuesta para los tres tokens de prueba.

**Expected Result:**
- HTTP 200
- Array que incluye los tres tokens de prueba
- Token activo: `active: true`
- Token revocado: `active: false`, `revoked: true`, `revoked_at` presente
- Token expirado: `active: false`, `revoked: false`, `expires_at` en el pasado
- Los tokens de otros tenants NO aparecen en la respuesta (RLS)

**Cleanup:** Eliminar los tres tokens creados.

---

### TC-REG-004: Revocar token existente

**Prioridad:** P0
**Precondiciones:**
- Existe token activo con `label = "e2e-test-revoke"` en tenant-alpha
- `revoked = false`

**Datos de prueba:**
```
DELETE /registration-tokens/<token-id>
Authorization: Bearer <TENANT_ALPHA_ADMIN_TOKEN>
```

**Pasos:**
1. Crear token via `POST /registration-tokens` con `label = "e2e-test-revoke"`. Capturar `id`.
2. Enviar `DELETE /registration-tokens/<id>`.
3. Verificar en DB: `SELECT revoked, revoked_at FROM registration_tokens WHERE id = '<id>'`.
4. Intentar usar el token revocado para registrar un agente (ver TC-REG-013).

**Expected Result:**
- HTTP 200 (o 204)
- En DB: `revoked = true`, `revoked_at` = timestamp actual (±5s)
- Token ya no aparece como activo en `GET /registration-tokens`

**Cleanup:** Token ya revocado; eliminacion opcional.

---

### TC-REG-005: Revocar token de otro tenant - acceso denegado

**Prioridad:** P0
**Precondiciones:**
- Token creado en tenant-alpha con `label = "e2e-test-cross-revoke"`
- Admin de tenant-beta intenta revocarlo

**Datos de prueba:**
```
DELETE /registration-tokens/<token-alpha-id>
Authorization: Bearer <TENANT_BETA_ADMIN_TOKEN>
```

**Pasos:**
1. Crear token en tenant-alpha. Capturar `id`.
2. Enviar `DELETE /registration-tokens/<id>` con credenciales de tenant-beta.
3. Verificar en DB que `revoked` sigue siendo `false` para ese token.

**Expected Result:**
- HTTP 404 (el token no existe en el scope del tenant-beta debido a RLS)
- En DB: token de tenant-alpha sin cambios

**Cleanup:** `DELETE /registration-tokens/<id>` con credenciales de tenant-alpha.

---

### TC-REG-006: Crear token con body invalido

**Prioridad:** P1
**Precondiciones:**
- Admin autenticado en tenant-alpha

**Datos de prueba:**
```json
POST /registration-tokens
Authorization: Bearer <TENANT_ALPHA_ADMIN_TOKEN>
Content-Type: application/json

{
  "type": "invalid-type",
  "max_uses": -1
}
```

**Pasos:**
1. Enviar `POST /registration-tokens` con `type = "invalid-type"` y `max_uses = -1`.

**Expected Result:**
- HTTP 400
- Body contiene errores de validacion para `type` y `max_uses`
- No se crea ningun registro en DB

**Cleanup:** Ninguno.

---

## Suite 02 - Registro Exitoso

### TC-REG-007: Registro exitoso con token one-use

**Prioridad:** P0
**Precondiciones:**
- Token one-use activo en tenant-alpha (`label = "e2e-test-reg-success-one"`, `use_count = 0`, no expirado, no revocado)
- No existe agente con fingerprint `agent-fp-001` en tenant-alpha
- Listener activo en topic `agent-responses`

**Datos de prueba:**

Token creation:
```json
POST /registration-tokens
{ "type": "one-use", "label": "e2e-test-reg-success-one" }
```

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token-from-step-1>",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-001.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04.3 LTS",
  "agent_version": "1.2.0",
  "requested_name": "Test Agent 001"
}
```
Message properties: `correlationId = "test-corr-007"`, `messageId = "msg-007"`

**Pasos:**
1. Crear token one-use via `POST /registration-tokens`. Capturar `token` (plain) e `id`.
2. Publicar mensaje en topic `agent-registration` con el payload anterior y `correlationId = "test-corr-007"`.
3. Esperar mensaje en topic `agent-responses` con `correlationId = "test-corr-007"` (timeout: 30s).
4. Verificar en DB: `SELECT * FROM agents WHERE fingerprint = 'agent-fp-001-value'`.
5. Verificar en DB: `SELECT use_count FROM registration_tokens WHERE id = '<id>'`.
6. Verificar en DB: `SELECT * FROM agent_configurations WHERE agent_id = '<agent-id>'`.

**Expected Result:**
- Mensaje recibido en `agent-responses` con `correlationId = "test-corr-007"`:
  ```json
  {
    "agent_id": "<uuid>",
    "api_key": "<64-char-hex-string>",
    "tenant_id": "a1b2c3d4-0000-0000-0000-000000000001",
    "name": "Test Agent 001"
  }
  ```
- `api_key` tiene exactamente 64 caracteres hexadecimales (32 bytes)
- En DB tabla `agents`:
  - `status = "pending"`
  - `hostname = "test-agent-001.local"`
  - `fingerprint = "3b4c5d6e7f..."` (512 chars max)
  - `os_info = { "os": "linux", "os_version": "Ubuntu 22.04.3 LTS" }`
  - `version = "1.2.0"`
  - `api_key_hash` = SHA-256 de la `api_key` devuelta
  - `last_heartbeat_at = null`
- En DB tabla `registration_tokens`: `use_count = 1`
- En DB tabla `agent_configurations`: registro creado con defaults del tenant

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '3b4c5d6e...';
DELETE FROM registration_tokens WHERE label = 'e2e-test-reg-success-one';
```

---

### TC-REG-008: Registro exitoso con token multi-use (primer uso)

**Prioridad:** P0
**Precondiciones:**
- Token multi-use activo en tenant-alpha (`max_uses = 3`, `use_count = 0`, `label = "e2e-test-reg-multi"`)
- No existe agente con fingerprint `agent-fp-002` en tenant-alpha

**Datos de prueba:**

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token-multi>",
  "fingerprint": "4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c",
  "hostname": "test-agent-002.local",
  "os": "windows",
  "os_version": "Windows Server 2022",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-008"`

**Pasos:**
1. Crear token multi-use via `POST /registration-tokens` con `max_uses = 3`. Capturar `token` e `id`.
2. Publicar mensaje en `agent-registration`.
3. Esperar respuesta en `agent-responses` con `correlationId = "test-corr-008"` (timeout: 30s).
4. Verificar en DB: `use_count` del token.
5. Verificar en DB: agente creado sin `name` (campo `requested_name` omitido → name autogenerado desde hostname).

**Expected Result:**
- Mensaje de respuesta exitoso con `agent_id`, `api_key`, `tenant_id`
- `name` generado automaticamente (ej: `"test-agent-002"` o similar derivado de hostname)
- En DB: `use_count = 1` (token aun disponible para 2 usos mas)
- Token no revocado, `use_count < max_uses`

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '4c5d6e7f...';
DELETE FROM registration_tokens WHERE label = 'e2e-test-reg-multi';
```

---

### TC-REG-009: Registro exitoso con token multi-use (ultimo uso)

**Prioridad:** P1
**Precondiciones:**
- Token multi-use en tenant-alpha con `max_uses = 1`, `use_count = 0` (equivale a one-use pero tipo multi-use)
- No existe agente con fingerprint `agent-fp-003`

**Datos de prueba:**

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token-last-use>",
  "fingerprint": "5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d",
  "hostname": "test-agent-003.local",
  "os": "linux",
  "os_version": "Debian 12.4",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-009"`

**Pasos:**
1. Crear token multi-use con `max_uses = 1`. Capturar `token` e `id`.
2. Publicar mensaje en `agent-registration`.
3. Esperar respuesta exitosa.
4. Verificar en DB: `use_count = 1`, que es igual a `max_uses`.
5. Intentar un segundo registro con el mismo token y un fingerprint distinto (ver TC-REG-015 - token_exhausted).

**Expected Result:**
- Primer registro: respuesta exitosa con `agent_id` y `api_key`
- En DB: `use_count = 1 = max_uses`
- El token queda exhausto para futuros registros

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '5d6e7f8a...';
DELETE FROM registration_tokens WHERE id = '<id>';
```

---

## Suite 03 - Errores de Validacion de Token

### TC-REG-010: token_not_found - token inexistente

**Prioridad:** P0
**Precondiciones:**
- Ningun token en la DB con hash SHA-256 del valor de prueba

**Datos de prueba:**

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-notfound.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-010"`

**Pasos:**
1. Publicar mensaje en `agent-registration`.
2. Esperar respuesta en `agent-responses` con `correlationId = "test-corr-010"` (timeout: 30s).
3. Verificar que NO se crea ningun agente en DB.

**Expected Result:**
- Mensaje de error en `agent-responses`:
  ```json
  {
    "error": "token_not_found",
    "message": "<descripcion del error>"
  }
  ```
- No se crea registro en tabla `agents`
- No se modifica ninguna fila en `registration_tokens`

**Cleanup:** Ninguno.

---

### TC-REG-011: token_expired - token con expires_at en el pasado

**Prioridad:** P0
**Precondiciones:**
- Token en tenant-alpha con `expires_at = "2025-01-01T00:00:00Z"` (fecha pasada), no revocado

**Datos de prueba:**

Token creation:
```json
POST /registration-tokens
{
  "type": "one-use",
  "expires_at": "2025-01-01T00:00:00Z",
  "label": "e2e-test-expired"
}
```

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token-expired>",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-expired.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-011"`

**Pasos:**
1. Crear token con `expires_at` en el pasado.
2. Publicar mensaje en `agent-registration`.
3. Esperar respuesta de error (timeout: 30s).
4. Verificar en DB que no se creo agente y que `use_count` no cambio.

**Expected Result:**
- Mensaje de error en `agent-responses`:
  ```json
  { "error": "token_expired" }
  ```
- `use_count` del token permanece en 0
- No se crea agente en DB

**Cleanup:** `DELETE /registration-tokens/<id>`

---

### TC-REG-012: token_expired - token que expira durante el proceso

**Prioridad:** P2
**Precondiciones:**
- Token con `expires_at` dentro de los proximos 2 segundos
- Sistema de prueba capaz de publicar el mensaje en Service Bus antes de que expire

**Datos de prueba:**

Token creation:
```json
POST /registration-tokens
{
  "type": "one-use",
  "expires_at": "<now + 2 seconds>",
  "label": "e2e-test-near-expiry"
}
```

Service Bus message: payload estandar con `correlationId = "test-corr-012"`.

**Pasos:**
1. Crear token con `expires_at = now + 2s`.
2. Esperar 3 segundos.
3. Publicar mensaje en `agent-registration`.
4. Esperar respuesta.

**Expected Result:**
- Mensaje de error `token_expired`
- No se crea agente

**Cleanup:** `DELETE /registration-tokens/<id>`

---

### TC-REG-013: token_revoked - token previamente revocado

**Prioridad:** P0
**Precondiciones:**
- Token en tenant-alpha con `revoked = true` (revocado via DELETE endpoint)

**Datos de prueba:**

Token creation y revocacion:
```
POST /registration-tokens → capturar id y token
DELETE /registration-tokens/<id>
```

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token-revoked>",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-revoked.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-013"`

**Pasos:**
1. Crear token.
2. Revocar token via `DELETE /registration-tokens/<id>`.
3. Publicar mensaje en `agent-registration` usando el token plain capturado en paso 1.
4. Esperar respuesta de error.
5. Verificar en DB que no se creo agente y que `use_count` sigue en 0.

**Expected Result:**
- Mensaje de error: `{ "error": "token_revoked" }`
- No se crea agente
- `use_count = 0` (no se incrementa para tokens revocados)

**Cleanup:** Token ya revocado.

---

### TC-REG-014: token_revoked - token revocado que tiene usos previos

**Prioridad:** P1
**Precondiciones:**
- Token multi-use con `use_count = 2`, `max_uses = 5`, luego revocado

**Datos de prueba:**

Preparacion:
1. Crear token `multi-use`, `max_uses = 5`, `label = "e2e-test-revoked-with-uses"`.
2. Registrar dos agentes con fingerprints distintos usando ese token.
3. Revocar el token via `DELETE /registration-tokens/<id>`.

Service Bus message: payload con nuevo fingerprint y `correlationId = "test-corr-014"`.

**Pasos:**
1. Realizar los pasos de preparacion.
2. Intentar registrar un tercer agente con el token ya revocado.
3. Esperar respuesta.

**Expected Result:**
- Mensaje de error: `{ "error": "token_revoked" }`
- `use_count` no incrementa a 3
- Los dos agentes previos permanecen activos en DB

**Cleanup:**
```sql
DELETE FROM agents WHERE hostname LIKE 'test-agent-revoked-use-%';
DELETE FROM registration_tokens WHERE label = 'e2e-test-revoked-with-uses';
```

---

### TC-REG-015: token_exhausted - token one-use ya utilizado

**Prioridad:** P0
**Precondiciones:**
- Token one-use con `use_count = 1` (ya utilizado una vez)

**Datos de prueba:**

Preparacion: usar TC-REG-007 como base para tener un token one-use exhausto.

Service Bus message (segundo intento):
```json
{
  "registration_token": "<plain-token-exhausted>",
  "fingerprint": "4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c",
  "hostname": "test-agent-second.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-015"`

**Pasos:**
1. Verificar que el token tiene `use_count = 1 = max_uses`.
2. Publicar mensaje con un fingerprint diferente al ya registrado.
3. Esperar respuesta de error.

**Expected Result:**
- Mensaje de error: `{ "error": "token_exhausted" }`
- No se crea nuevo agente
- `use_count` permanece en 1

**Cleanup:** Ningun agente nuevo creado.

---

### TC-REG-016: token_exhausted - token multi-use alcanza max_uses

**Prioridad:** P0
**Precondiciones:**
- Token multi-use con `max_uses = 2`, actualmente con `use_count = 2`

**Datos de prueba:**

Preparacion:
1. Crear token `multi-use`, `max_uses = 2`.
2. Registrar agente con `agent-fp-001` → `use_count = 1`.
3. Registrar agente con `agent-fp-002` → `use_count = 2 = max_uses`.

Tercer intento:
```json
{
  "registration_token": "<plain-token>",
  "fingerprint": "5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d",
  "hostname": "test-agent-third.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-016"`

**Pasos:**
1. Realizar la preparacion.
2. Publicar mensaje para el tercer agente.
3. Esperar respuesta de error.

**Expected Result:**
- Mensaje de error: `{ "error": "token_exhausted" }`
- No se crea tercer agente
- `use_count = 2` (sin cambios)

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint IN ('agent-fp-001-val', 'agent-fp-002-val');
DELETE FROM registration_tokens WHERE label = 'e2e-test-exhausted-multi';
```

---

### TC-REG-017: Mensaje de registro con campos obligatorios faltantes

**Prioridad:** P1
**Precondiciones:** Ninguna especial.

**Datos de prueba:**

Caso A - falta `fingerprint`:
```json
{
  "registration_token": "<valid-token>",
  "hostname": "test-agent.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```

Caso B - falta `hostname`:
```json
{
  "registration_token": "<valid-token>",
  "fingerprint": "3b4c5d6e...",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```

Caso C - falta `registration_token`:
```json
{
  "fingerprint": "3b4c5d6e...",
  "hostname": "test-agent.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```

Cada caso usa `correlationId` distinto: `"test-corr-017a"`, `"test-corr-017b"`, `"test-corr-017c"`.

**Pasos:**
1. Crear token valido para tenant-alpha.
2. Publicar los tres mensajes invalidos en `agent-registration`.
3. Esperar respuestas de error para cada `correlationId`.

**Expected Result:**
- Para cada caso: mensaje de error con codigo de validacion apropiado (ej. `"error": "validation_error"`, campo faltante indicado)
- No se crea ningun agente en DB

**Cleanup:** `DELETE /registration-tokens/<id-del-token-valido>`

---

## Suite 04 - Limites de Tenant

### TC-REG-018: tenant_limit_reached - tenant en el limite exacto

**Prioridad:** P0
**Precondiciones:**
- tenant-beta tiene `max_agents = 2`
- tenant-beta ya tiene exactamente 2 agentes activos en DB
- Token valido activo en tenant-beta

**Datos de prueba:**

Preparacion en DB (o via registros previos):
```sql
-- Verificar estado antes del test
SELECT COUNT(*) FROM agents WHERE tenant_id = 'a1b2c3d4-0000-0000-0000-000000000002';
-- Debe retornar 2
```

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token-tenant-beta>",
  "fingerprint": "6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e",
  "hostname": "test-agent-limit.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-018"`

**Pasos:**
1. Verificar que tenant-beta tiene exactamente 2 agentes.
2. Crear token one-use en tenant-beta.
3. Publicar mensaje de registro.
4. Esperar respuesta de error.
5. Verificar que el conteo de agentes en tenant-beta sigue siendo 2.
6. Verificar que `use_count` del token no incremento.

**Expected Result:**
- Mensaje de error: `{ "error": "tenant_limit_reached" }`
- Agente NO creado en DB
- `COUNT(*) FROM agents WHERE tenant_id = 'tenant-beta-id'` = 2
- `use_count = 0` (la validacion falla antes de incrementar)

**Cleanup:** `DELETE /registration-tokens/<id-token-beta>`

---

### TC-REG-019: tenant_limit_reached - registro justo por debajo del limite

**Prioridad:** P1
**Precondiciones:**
- tenant-beta con `max_agents = 2` y exactamente 1 agente activo
- Token valido en tenant-beta

**Datos de prueba:**

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token-beta-2>",
  "fingerprint": "7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f",
  "hostname": "test-agent-under-limit.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-019"`

**Pasos:**
1. Verificar que tenant-beta tiene 1 agente.
2. Publicar mensaje de registro.
3. Esperar respuesta exitosa.

**Expected Result:**
- Registro exitoso con `agent_id` y `api_key`
- tenant-beta ahora tiene 2 agentes (en el limite, no superado)

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '7f8a9b0c...';
DELETE FROM registration_tokens WHERE id = '<id>';
```

---

## Suite 05 - Idempotencia

### TC-REG-020: Re-registro con mismo fingerprint - retorna agente existente

**Prioridad:** P0
**Precondiciones:**
- Agente ya registrado en tenant-alpha con fingerprint `agent-fp-dup` y `agent_id = <existing-id>`
- Token multi-use activo con usos restantes

**Datos de prueba:**

Preparacion: agente ya existe en DB con:
```
fingerprint = "6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e"
tenant_id = "a1b2c3d4-0000-0000-0000-000000000001"
name = "Existing Agent"
status = "active"
```

Service Bus message (segundo intento):
```json
{
  "registration_token": "<plain-token-multi>",
  "fingerprint": "6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e",
  "hostname": "test-agent-dup.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-020"`

**Pasos:**
1. Verificar que el agente ya existe en DB con el fingerprint dado.
2. Publicar mensaje de registro con el mismo fingerprint.
3. Esperar respuesta.
4. Verificar en DB: `SELECT COUNT(*) FROM agents WHERE fingerprint = '6e7f8a...'` (debe ser 1, no 2).
5. Verificar que el `agent_id` en la respuesta coincide con el agente existente.

**Expected Result:**
- Respuesta exitosa (no error): `{ agent_id: "<existing-id>", api_key: "<existing-or-new>", tenant_id: "...", name: "Existing Agent" }`
- Solo existe 1 fila en `agents` con ese fingerprint para ese tenant
- No se crea duplicado

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '6e7f8a9b...';
DELETE FROM registration_tokens WHERE label = 'e2e-test-idempotent';
```

---

### TC-REG-021: Re-registro con mismo fingerprint en diferente tenant - crea nuevo agente

**Prioridad:** P1
**Precondiciones:**
- Agente ya registrado en tenant-alpha con fingerprint `agent-fp-001`
- Token valido en tenant-beta

**Datos de prueba:**

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token-tenant-beta>",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-cross-tenant-fp.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-021"`

**Pasos:**
1. Verificar que `agent-fp-001` ya existe en tenant-alpha.
2. Publicar mensaje usando token de tenant-beta con el mismo fingerprint.
3. Esperar respuesta.
4. Verificar en DB: `SELECT * FROM agents WHERE fingerprint = 'agent-fp-001-val'`.

**Expected Result:**
- Registro exitoso para tenant-beta (el fingerprint solo es unico dentro de un tenant)
- En DB: 2 filas con ese fingerprint, una por cada tenant
- Los `agent_id` son distintos
- Los `tenant_id` son distintos

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '3b4c5d6e...' AND tenant_id = 'tenant-beta-id';
DELETE FROM registration_tokens WHERE label = 'e2e-test-cross-tenant-fp';
```

---

### TC-REG-022: Re-registro no incrementa use_count del token

**Prioridad:** P1
**Precondiciones:**
- Agente ya registrado en tenant-alpha con fingerprint `agent-fp-dup`
- Token multi-use con `use_count = 1` (usado para el registro original)

**Datos de prueba:**

Service Bus message (re-registro):
```json
{
  "registration_token": "<plain-token-multi>",
  "fingerprint": "6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e",
  "hostname": "test-agent-dup.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-022"`

**Pasos:**
1. Anotar `use_count` actual del token (debe ser >= 1).
2. Publicar mensaje de re-registro con el mismo fingerprint.
3. Esperar respuesta.
4. Verificar en DB: `use_count` del token.

**Expected Result:**
- Respuesta exitosa devolviendo el agente existente
- `use_count` del token NO incrementa (idempotencia no consume usos)

**Cleanup:** Segun estado previo.

---

## Suite 06 - Registro Concurrente

### TC-REG-023: Dos agentes registrandose simultaneamente con token multi-use

**Prioridad:** P1
**Precondiciones:**
- Token multi-use con `max_uses = 5`, `use_count = 0`
- Dos fingerprints distintos no registrados en tenant-alpha

**Datos de prueba:**

Mensaje A: `correlationId = "test-corr-023a"`, fingerprint = `agent-fp-001`
Mensaje B: `correlationId = "test-corr-023b"`, fingerprint = `agent-fp-002`

Ambos mensajes publicados en `agent-registration` con <200ms de diferencia.

**Pasos:**
1. Crear token multi-use.
2. Publicar ambos mensajes en `agent-registration` casi simultaneamente (paralelo).
3. Esperar ambas respuestas en `agent-responses` (timeout: 45s cada una).
4. Verificar en DB: `use_count` del token.
5. Verificar en DB: existencia de ambos agentes.

**Expected Result:**
- Ambas respuestas son exitosas con `agent_id` y `api_key` distintos
- `use_count = 2` en el token
- Exactamente 2 agentes creados en DB (sin duplicados)
- No hay condicion de carrera: no puede haber `use_count = 1` con 2 agentes creados

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint IN ('fp-001-val', 'fp-002-val');
DELETE FROM registration_tokens WHERE label = 'e2e-test-concurrent';
```

---

### TC-REG-024: Registro concurrente con token one-use - solo uno debe tener exito

**Prioridad:** P1
**Precondiciones:**
- Token one-use con `max_uses = 1`, `use_count = 0`
- Dos fingerprints distintos no registrados

**Datos de prueba:**

Mensaje A: `correlationId = "test-corr-024a"`, fingerprint = `agent-fp-001`, publicado T+0ms
Mensaje B: `correlationId = "test-corr-024b"`, fingerprint = `agent-fp-002`, publicado T+50ms

**Pasos:**
1. Crear token one-use.
2. Publicar ambos mensajes con ~50ms de diferencia.
3. Esperar ambas respuestas.
4. Verificar en DB: `use_count` y conteo de agentes creados.

**Expected Result:**
- Exactamente una respuesta exitosa y una con error `token_exhausted`
- `use_count = 1` en DB
- Exactamente 1 agente creado
- No puede haber: 2 exitos, 2 errores, o `use_count = 2`

**Cleanup:**
```sql
DELETE FROM agents WHERE hostname LIKE 'test-agent-concurrent-%';
DELETE FROM registration_tokens WHERE label = 'e2e-test-one-use-concurrent';
```

---

### TC-REG-025: Registro concurrente mismo fingerprint - solo un agente creado

**Prioridad:** P1
**Precondiciones:**
- Token multi-use con usos disponibles
- Fingerprint `agent-fp-dup` NO registrado aun

**Datos de prueba:**

Mensaje A y B con el mismo fingerprint `agent-fp-dup`, publicados <100ms de diferencia.

**Pasos:**
1. Publicar ambos mensajes con el mismo fingerprint simultaneamente.
2. Esperar ambas respuestas.
3. Verificar en DB: `SELECT COUNT(*) FROM agents WHERE fingerprint = 'fp-dup-val' AND tenant_id = 'tenant-alpha-id'`.

**Expected Result:**
- Ambas respuestas pueden ser exitosas (idempotencia)
- Exactamente 1 agente en DB (sin duplicados por race condition)
- Ambas respuestas devuelven el mismo `agent_id`

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '6e7f8a9b...';
```

---

## Suite 07 - Aislamiento Cross-Tenant

### TC-REG-026: Token de tenant-alpha no puede registrar agente en tenant-beta

**Prioridad:** P0
**Precondiciones:**
- Token valido creado por tenant-alpha

**Nota:** El tenant asociado al agente lo determina el token, no el mensaje. El registro usa el tenant del token. Este test verifica que no es posible manipular el `tenant_id` desde el mensaje.

**Datos de prueba:**

Service Bus message con intento de inyeccion de tenant:
```json
{
  "registration_token": "<plain-token-alpha>",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-cross.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0",
  "tenant_id": "a1b2c3d4-0000-0000-0000-000000000002"
}
```
Message properties: `correlationId = "test-corr-026"`

**Pasos:**
1. Crear token en tenant-alpha.
2. Publicar mensaje incluyendo campo `tenant_id` apuntando a tenant-beta.
3. Esperar respuesta.
4. Verificar en DB: `tenant_id` del agente creado.

**Expected Result:**
- Registro exitoso
- Agente creado en tenant-alpha (el campo `tenant_id` del mensaje es ignorado)
- En DB: `agent.tenant_id = 'tenant-alpha-id'` (NO tenant-beta)

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '3b4c5d6e...';
DELETE FROM registration_tokens WHERE label = 'e2e-test-cross-tenant-inject';
```

---

### TC-REG-027: Hash de token buscado sin contexto de RLS (cross-tenant lookup)

**Prioridad:** P0
**Precondiciones:**
- Token creado en tenant-alpha
- Cloud API configurada para buscar tokens sin RLS en la tabla `registration_tokens`

**Datos de prueba:**

Este test verifica el comportamiento interno de la API. El hash del token se busca en la DB sin filtro de `tenant_id` (porque en el momento de la busqueda aun no se conoce el tenant). La validacion posterior usa el tenant del token encontrado.

**Pasos:**
1. Crear token en tenant-alpha. Capturar `token` plain e `id`.
2. Verificar en DB directamente que la busqueda por `token_hash` funciona sin filtro de tenant:
   ```sql
   SELECT id, tenant_id FROM registration_tokens WHERE token_hash = sha256('<token>');
   ```
3. Registrar agente exitosamente con ese token.
4. Verificar que el agente tiene el `tenant_id` correcto (tenant-alpha).

**Expected Result:**
- La busqueda en DB sin RLS encuentra el token por hash
- El agente se asigna al tenant correcto (el del token)
- No hay fuga de datos: solo se devuelve el tenant del token encontrado

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '...';
DELETE FROM registration_tokens WHERE id = '<id>';
```

---

### TC-REG-028: Listing de tokens no muestra tokens de otro tenant (RLS)

**Prioridad:** P0
**Precondiciones:**
- tenant-alpha tiene tokens con labels `e2e-test-rls-alpha-*`
- tenant-beta tiene tokens con labels `e2e-test-rls-beta-*`

**Datos de prueba:**
```
GET /registration-tokens
Authorization: Bearer <TENANT_ALPHA_ADMIN_TOKEN>
```

**Pasos:**
1. Crear token en tenant-alpha con `label = "e2e-test-rls-alpha-1"`.
2. Crear token en tenant-beta con `label = "e2e-test-rls-beta-1"`.
3. Llamar `GET /registration-tokens` con credenciales de tenant-alpha.
4. Verificar que el response no contiene ningun token con `label` prefijado `e2e-test-rls-beta-`.

**Expected Result:**
- HTTP 200
- Response contiene tokens de tenant-alpha
- Response NO contiene tokens de tenant-beta (RLS en accion)

**Cleanup:**
```
DELETE /registration-tokens/<id-alpha>
DELETE /registration-tokens/<id-beta> (con credenciales de tenant-beta)
```

---

## Suite 08 - Formato de Mensajes Service Bus

### TC-REG-029: Mensaje de registro con requested_name opcional ausente

**Prioridad:** P1
**Precondiciones:**
- Token one-use activo en tenant-alpha

**Datos de prueba:**

Service Bus message sin `requested_name`:
```json
{
  "registration_token": "<plain-token>",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-noname.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0"
}
```
Message properties: `correlationId = "test-corr-029"`

**Pasos:**
1. Publicar mensaje sin `requested_name`.
2. Esperar respuesta.
3. Verificar el campo `name` en la respuesta y en DB.

**Expected Result:**
- Registro exitoso
- Campo `name` en la respuesta es no-nulo (nombre autogenerado)
- En DB: `agents.name` tiene valor derivado del hostname u otro mecanismo de default

**Cleanup:** Eliminar agente y token.

---

### TC-REG-030: Mensaje de registro con campos extra ignorados

**Prioridad:** P2
**Precondiciones:**
- Token one-use activo en tenant-alpha

**Datos de prueba:**

Service Bus message con campos adicionales no definidos en el esquema:
```json
{
  "registration_token": "<plain-token>",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-extra.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04",
  "agent_version": "1.2.0",
  "extra_field": "should-be-ignored",
  "malicious_payload": "<script>alert(1)</script>"
}
```
Message properties: `correlationId = "test-corr-030"`

**Pasos:**
1. Publicar mensaje con campos extra.
2. Esperar respuesta.
3. Verificar que el registro fue exitoso y los campos extra no se persistieron.

**Expected Result:**
- Registro exitoso
- En DB: no existen columnas `extra_field` o `malicious_payload` en el agente
- Los campos extra son ignorados silenciosamente

**Cleanup:** Eliminar agente y token.

---

### TC-REG-031: Verificar estructura completa del mensaje de respuesta exitoso

**Prioridad:** P0
**Precondiciones:**
- Token one-use activo en tenant-alpha

**Datos de prueba:**

Service Bus message estandar con `correlationId = "test-corr-031"`.

**Pasos:**
1. Realizar registro exitoso.
2. Capturar el mensaje completo de `agent-responses`.
3. Validar cada campo del mensaje de respuesta.

**Expected Result:**

Mensaje en `agent-responses`:
```json
{
  "agent_id": "<uuid-v4>",
  "api_key": "<string-64-hex-chars>",
  "tenant_id": "<uuid-v4>",
  "name": "<string-non-empty>"
}
```

Propiedades del mensaje:
- `correlationId` = `"test-corr-031"` (mismo que la solicitud)
- Content type: `application/json`

Validaciones adicionales:
- `agent_id` tiene formato UUID v4
- `api_key` tiene exactamente 64 caracteres hexadecimales `[0-9a-f]`
- `tenant_id` = `"a1b2c3d4-0000-0000-0000-000000000001"` (tenant-alpha)
- `name` no esta vacio ni es null

**Cleanup:** Eliminar agente y token.

---

### TC-REG-032: Verificar estructura del mensaje de respuesta de error

**Prioridad:** P1
**Precondiciones:** Ninguna especial.

**Datos de prueba:**

Token inexistente: `"registration_token": "ffffffffffffffffffffffff..."` con `correlationId = "test-corr-032"`.

**Pasos:**
1. Publicar mensaje con token invalido.
2. Capturar el mensaje de error en `agent-responses`.
3. Validar estructura del mensaje de error.

**Expected Result:**

Mensaje en `agent-responses`:
```json
{
  "error": "token_not_found",
  "message": "<string descripcion legible>"
}
```

Propiedades del mensaje:
- `correlationId` = `"test-corr-032"` (correlacion mantenida en errores)
- No contiene `agent_id`, `api_key` ni `tenant_id`

**Cleanup:** Ninguno.

---

## Suite 09 - Entrega de API Key

### TC-REG-033: API key devuelta es de 64 caracteres hexadecimales

**Prioridad:** P0
**Precondiciones:**
- Token one-use activo

**Datos de prueba:** Mensaje estandar, `correlationId = "test-corr-033"`.

**Pasos:**
1. Realizar registro exitoso.
2. Extraer `api_key` del mensaje de respuesta.
3. Validar formato: `^[0-9a-f]{64}$`.
4. Verificar en DB: `api_key_hash = SHA-256(api_key_plaintext)`.

**Expected Result:**
- `api_key` tiene exactamente 64 caracteres hexadecimales en minusculas
- `api_key_hash` en DB = `SHA-256(api_key)` de la respuesta
- La `api_key` en texto plano NO se almacena en ninguna columna de DB

**Cleanup:** Eliminar agente y token.

---

### TC-REG-034: API key no repetida entre registros distintos

**Prioridad:** P0
**Precondiciones:**
- Dos tokens one-use activos en tenant-alpha
- Dos fingerprints distintos no registrados

**Datos de prueba:**

Registro 1: `correlationId = "test-corr-034a"`, fingerprint `agent-fp-001`
Registro 2: `correlationId = "test-corr-034b"`, fingerprint `agent-fp-002`

**Pasos:**
1. Realizar dos registros independientes.
2. Capturar `api_key` de cada respuesta.
3. Comparar ambas `api_key`.

**Expected Result:**
- `api_key_1 != api_key_2` (alta probabilidad estadistica con 32 bytes aleatorios)
- Ambas tienen formato correcto de 64 chars hex

**Cleanup:** Eliminar ambos agentes y tokens.

---

### TC-REG-035: API key solo entregada una vez - no re-entregada en re-registro

**Prioridad:** P1
**Precondiciones:**
- Agente ya registrado con fingerprint `agent-fp-dup`
- Se conoce la `api_key` original (guardada del registro inicial)

**Datos de prueba:**

Re-registro (idempotente): mensaje con mismo fingerprint, `correlationId = "test-corr-035"`.

**Pasos:**
1. Verificar el agente existente con fingerprint `agent-fp-dup`.
2. Publicar mensaje de re-registro.
3. Comparar la `api_key` de la respuesta con la `api_key` original.

**Expected Result:**
- Puede devolver la misma `api_key` (si la plataforma la almacena cifrada) o una nueva
- En cualquier caso: el agente existente tiene exactamente 1 registro en DB
- El comportamiento es consistente y documentado

**Nota:** Este test documenta el comportamiento actual. Si la plataforma genera una nueva `api_key` en re-registro, el nuevo hash debe actualizarse en DB.

**Cleanup:** Segun estado previo.

---

### TC-REG-036: Verificar que api_key_hash en DB corresponde a la api_key recibida

**Prioridad:** P0
**Precondiciones:**
- Acceso a DB de prueba para consultar `api_key_hash`

**Datos de prueba:** Registro estandar, `correlationId = "test-corr-036"`.

**Pasos:**
1. Realizar registro exitoso. Capturar `agent_id` y `api_key`.
2. Consultar DB:
   ```sql
   SELECT api_key_hash FROM agents WHERE id = '<agent_id>';
   ```
3. Calcular SHA-256 de la `api_key` recibida: `sha256(hex_decode(api_key))`.
4. Comparar el hash calculado con el `api_key_hash` de la DB.

**Expected Result:**
- `sha256(hex_decode(api_key_from_response)) == api_key_hash_from_db`
- La funcion de hash es SHA-256 (verificar con la implementacion de `generateApiKey()`)

**Cleanup:** Eliminar agente y token.

---

## Suite 10 - Provisioning Inconsistency

### TC-REG-037: DB success pero fallo en envio de respuesta a Service Bus - re-registro idempotente

**Prioridad:** P0
**Precondiciones:**
- Token one-use activo en tenant-alpha (`label = "e2e-test-provisioning-inconsistency"`, `use_count = 0`)
- No existe agente con fingerprint `agent-fp-001` en tenant-alpha
- Mock de Service Bus configurado para:
  - Recibir correctamente el mensaje en `agent-registration` (procesamiento normal)
  - Fallar al enviar la respuesta al topic `agent-responses` (simular error de red/timeout)
- Listener activo en topic `agent-responses`

**Datos de prueba:**

Token creation:
```json
POST /registration-tokens
{ "type": "one-use", "label": "e2e-test-provisioning-inconsistency" }
```

Service Bus message a topic `agent-registration`:
```json
{
  "registration_token": "<plain-token>",
  "fingerprint": "3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b",
  "hostname": "test-agent-inconsistent.local",
  "os": "linux",
  "os_version": "Ubuntu 22.04.3 LTS",
  "agent_version": "1.2.0",
  "requested_name": "Inconsistent Agent"
}
```
Message properties: `correlationId = "test-corr-037"`

**Pasos:**

*Fase 1 - Provocar inconsistencia:*
1. Crear token one-use via `POST /registration-tokens`. Capturar `token` (plain) e `id`.
2. Configurar mock: `publishToServiceBus('agent-responses', ...)` lanza `new Error('Service Bus send failed')` en la primera invocacion.
3. Publicar mensaje en topic `agent-registration` con el payload anterior y `correlationId = "test-corr-037"`.
4. Esperar timeout en `agent-responses` (no deberia llegar respuesta).
5. Verificar en DB que el agente fue creado a pesar del fallo en la respuesta:
   ```sql
   SELECT id, status, fingerprint FROM agents
   WHERE fingerprint = '3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b'
     AND tenant_id = 'a1b2c3d4-0000-0000-0000-000000000001';
   ```
6. Anotar el `agent_id` y el `use_count` del token.

*Fase 2 - Re-registro idempotente:*
7. Restaurar mock: `publishToServiceBus('agent-responses', ...)` funciona normalmente.
8. Publicar nuevo mensaje en `agent-registration` con el mismo fingerprint y el mismo token, `correlationId = "test-corr-037b"`.
9. Esperar respuesta en `agent-responses` con `correlationId = "test-corr-037b"` (timeout: 30s).
10. Verificar en DB:
    ```sql
    SELECT COUNT(*) FROM agents
    WHERE fingerprint = '3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b'
      AND tenant_id = 'a1b2c3d4-0000-0000-0000-000000000001';
    ```
11. Verificar `use_count` del token.

**Expected Result:**

*Fase 1 (Inconsistencia):*
- No se recibe mensaje en `agent-responses` (fallo simulado en el envio)
- En DB: existe 1 fila en `agents` con el fingerprint dado (el agente se creo en DB correctamente)
- En DB: `use_count` del token = 1 (el token se consumio)
- El agente queda registrado en la nube pero el agente on-premises no recibio sus credenciales

*Fase 2 (Re-registro idempotente):*
- Mensaje recibido en `agent-responses` con `correlationId = "test-corr-037b"`:
  ```json
  {
    "agent_id": "<mismo-agent-id-de-fase-1>",
    "api_key": "<64-char-hex-string>",
    "tenant_id": "a1b2c3d4-0000-0000-0000-000000000001",
    "name": "Inconsistent Agent"
  }
  ```
- El `agent_id` en la respuesta es el mismo que el de la Fase 1 (idempotencia por fingerprint)
- En DB: sigue existiendo exactamente 1 fila en `agents` con ese fingerprint (no se creo duplicado)
- En DB: `use_count` del token NO incrementa a 2 (el re-registro idempotente no consume usos adicionales)
- La `api_key` devuelta es funcional: su SHA-256 coincide con el `api_key_hash` almacenado en DB

> **Nota critica:** Este test verifica un escenario de fallo parcial en un flujo distribuido. La plataforma debe garantizar que un agente que quedo "registrado pero sin credenciales" pueda recuperarse reenviando el mensaje de registro. La idempotencia por fingerprint es el mecanismo de recovery.

**Cleanup:**
```sql
DELETE FROM agents WHERE fingerprint = '3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b'
  AND tenant_id = 'a1b2c3d4-0000-0000-0000-000000000001';
DELETE FROM registration_tokens WHERE label = 'e2e-test-provisioning-inconsistency';
```

---

## Matriz de Cobertura

| Area de Prueba                            | Tests                                  | P0 | P1 | P2 |
|-------------------------------------------|----------------------------------------|----|----|----|
| CRUD - Crear token                        | TC-REG-001, TC-REG-002, TC-REG-006     | 2  | 0  | 1  |
| CRUD - Listar tokens                      | TC-REG-003, TC-REG-028                 | 1  | 1  | 0  |
| CRUD - Revocar token                      | TC-REG-004, TC-REG-005                 | 2  | 0  | 0  |
| Registro exitoso one-use                  | TC-REG-007                             | 1  | 0  | 0  |
| Registro exitoso multi-use                | TC-REG-008, TC-REG-009                 | 1  | 1  | 0  |
| Error: token_not_found                    | TC-REG-010                             | 1  | 0  | 0  |
| Error: token_expired                      | TC-REG-011, TC-REG-012                 | 1  | 0  | 1  |
| Error: token_revoked                      | TC-REG-013, TC-REG-014                 | 1  | 1  | 0  |
| Error: token_exhausted                    | TC-REG-015, TC-REG-016                 | 2  | 0  | 0  |
| Error: campos faltantes                   | TC-REG-017                             | 0  | 1  | 0  |
| Error: tenant_limit_reached               | TC-REG-018, TC-REG-019                 | 1  | 1  | 0  |
| Idempotencia - mismo fingerprint          | TC-REG-020, TC-REG-021, TC-REG-022     | 1  | 2  | 0  |
| Registro concurrente                      | TC-REG-023, TC-REG-024, TC-REG-025     | 0  | 3  | 0  |
| Aislamiento cross-tenant                  | TC-REG-026, TC-REG-027, TC-REG-028     | 2  | 1  | 0  |
| Formato mensaje Service Bus               | TC-REG-029..TC-REG-032                 | 1  | 1  | 2  |
| Entrega y validacion de API key           | TC-REG-033..TC-REG-036                 | 3  | 1  | 0  |
| Provisioning inconsistency (recovery)     | TC-REG-037                             | 1  | 0  | 0  |
| **TOTAL**                                 | **37 casos**                           | **21** | **13** | **3** |

### Reglas de ejecucion

- Los tests P0 se ejecutan en cada pipeline de CI/CD (merge a main)
- Los tests P1 se ejecutan en pipeline de staging (pre-release)
- Los tests P2 se ejecutan en pipeline semanal de regresion completa
- Los tests de la Suite 06 (concurrencia) requieren entorno con Service Bus real; no se ejecutan con mocks
- Cleanup obligatorio despues de cada test para garantizar idempotencia del suite completo

### Dependencias entre suites

```
Suite 01 (CRUD tokens) → Suite 02 (Registro exitoso) → Suite 05 (Idempotencia)
Suite 02                → Suite 03 (Errores) [prepara tokens exhaustos]
Suite 02                → Suite 04 (Limites) [prepara agentes en limite]
Suite 02                → Suite 06 (Concurrencia)
Suite 01 + Suite 02     → Suite 07 (Cross-tenant)
Suite 02                → Suite 08 + 09 (Formato y API key)
Suite 02 + Suite 05     → Suite 10 (Provisioning inconsistency)
```
