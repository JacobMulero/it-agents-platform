# Plan de Pruebas E2E - Sistema de Actualizaciones de Agentes

**Modulo:** Agent Update / Upgrade System
**Fecha:** 2026-02-19
**Version:** 1.0.0
**Historias relacionadas:** HIST-046 (agent update apply with graceful shutdown and rollback)

---

## Indice

1. [Resumen](#resumen)
2. [Arquitectura del sistema de actualizaciones](#arquitectura-del-sistema-de-actualizaciones)
3. [Datos de prueba compartidos](#datos-de-prueba-compartidos)
4. [Flujo completo de actualizacion exitosa](#flujo-completo-de-actualizacion-exitosa)
5. [Fallos en la descarga](#fallos-en-la-descarga)
6. [Validacion de checksum](#validacion-de-checksum)
7. [Rollback por fallo en health check](#rollback-por-fallo-en-health-check)
8. [Fallo fatal](#fallo-fatal)
9. [Graceful shutdown durante actualizacion](#graceful-shutdown-durante-actualizacion)
10. [Actualizacion masiva (bulk update)](#actualizacion-masiva-bulk-update)
11. [Historial de actualizaciones](#historial-de-actualizaciones)
12. [Actualizaciones concurrentes](#actualizaciones-concurrentes)
    - [TC-UPD-082: Actualizacion a la misma version (idempotencia)](#tc-upd-082-actualizacion-a-la-misma-version-idempotencia)
13. [Validacion de transiciones de estado](#validacion-de-transiciones-de-estado)
14. [Aislamiento cross-tenant](#aislamiento-cross-tenant)
15. [RLS con app.current_tenant_id](#rls-con-appcurrent_tenant_id)
16. [Recuperacion tras crash](#recuperacion-tras-crash)

---

## Resumen

Este plan cubre los casos de prueba end-to-end para el sistema de actualizaciones de agentes de la plataforma IT Agents. El flujo involucra: trigger desde el admin via API REST, notificacion al agente via Azure Service Bus, descarga del binario, validacion de checksum SHA-256, aplicacion con graceful shutdown, health check, rollback en caso de fallo, y reporte del estado final.

### Tabla de estados del campo `update_status`

| Estado | Descripcion |
|---|---|
| `notified` | Cloud ha registrado la actualizacion y notificado al agente |
| `downloading` | El agente ha comenzado la descarga |
| `downloaded` | Descarga completada y checksum validado |
| `download_failed` | Error durante la descarga o checksum invalido |
| `applying` | El agente esta aplicando la actualizacion |
| `success` | Actualizacion aplicada correctamente |
| `rollback` | Health check fallo, se restauro la version anterior |
| `failed` | Error fatal irrecuperable |

### Transiciones de estado validas

```
notified -> downloading -> downloaded -> applying -> success
notified -> downloading -> download_failed
notified -> downloading -> downloaded -> applying -> rollback
notified -> downloading -> downloaded -> applying -> failed
```

---

## Arquitectura del sistema de actualizaciones

```
Admin API                 Azure Service Bus          Agent
---------                 -----------------          -----
POST /agents/:id/update
  -> create agent_updates (notified)
  -> send notification  ->  notification  ->  update-download-service.ts
                                               POST /updates/:id/status {downloading}
                                               [download binary]
                                               checksum-validator.ts (SHA-256)
                                               POST /updates/:id/status {downloaded}
                                               update-apply-service.ts
                                                 graceful-shutdown.ts (drain in-flight)
                                                 backup to ~/.it-agents/backup/<prev>/
                                                 swap binaries
                                                 health-checker.ts
                                                 POST /updates/:id/status {success|rollback|failed}
```

### Tabla `agent_updates`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | UUID | PK |
| `agent_id` | UUID | FK -> agents |
| `tenant_id` | UUID | FK CASCADE, RLS via `app.current_tenant_id` |
| `version` | TEXT | Version objetivo (e.g. `1.2.0`) |
| `status` | update_status | Enum de estados |
| `download_url` | TEXT | URL firmada del binario |
| `checksum_sha256` | TEXT | Hash SHA-256 esperado |
| `error_message` | TEXT | Nullable, mensaje de error |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

> **Nota critica RLS:** La tabla `agent_updates` usa `current_setting('app.current_tenant_id')` en sus politicas RLS, a diferencia del resto de tablas que usan `current_setting('rls.tenant_id')`. Esto requiere que el middleware establezca `app.current_tenant_id` antes de cualquier operacion sobre esta tabla.

---

## Datos de prueba compartidos

```json
{
  "tenantA": {
    "tenant_id": "aaaaaaaa-0000-0000-0000-000000000001",
    "api_key": "key-tenant-a",
    "agent_id": "agent-aaa-0000-0000-0000-000000000001",
    "agent_fingerprint": "fp-agent-a"
  },
  "tenantB": {
    "tenant_id": "bbbbbbbb-0000-0000-0000-000000000002",
    "api_key": "key-tenant-b",
    "agent_id": "agent-bbb-0000-0000-0000-000000000002",
    "agent_fingerprint": "fp-agent-b"
  },
  "versions": {
    "current": "1.1.0",
    "target": "1.2.0",
    "rollback_candidate": "1.2.1-bad"
  },
  "checksums": {
    "valid_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "invalid_sha256": "0000000000000000000000000000000000000000000000000000000000000000"
  },
  "download_url": {
    "valid": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=valid",
    "unreachable": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=expired",
    "corrupted": "https://storage.example.com/releases/agent-1.2.0-linux-amd64-corrupted"
  }
}
```

---

## Flujo completo de actualizacion exitosa

### TC-UPD-001: Flujo completo notified -> success

**Prioridad:** P0

**Precondiciones:**
- Agente `agent-aaa` registrado, estado `online`, version actual `1.1.0`
- No existe ninguna actualizacion activa para este agente
- Azure Service Bus disponible y agente subscrito al topic de notificaciones
- Binario `1.2.0` disponible en `download_url` con checksum correcto
- Health check del nuevo binario devuelve OK

**Datos de prueba:**
```json
{
  "version": "1.2.0",
  "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=valid",
  "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

**Pasos:**

1. Admin activa la actualizacion:
   ```http
   POST /agents/agent-aaa-0000-0000-0000-000000000001/update
   Authorization: Bearer <admin_token>
   Content-Type: application/json

   {
     "version": "1.2.0",
     "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=valid",
     "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
   }
   ```

2. Verificar respuesta HTTP 202 con el registro creado:
   ```json
   {
     "id": "<update_id>",
     "agent_id": "agent-aaa-0000-0000-0000-000000000001",
     "version": "1.2.0",
     "status": "notified"
   }
   ```

3. Verificar en BD que se creo el registro con `status = 'notified'`:
   ```sql
   SELECT status, version, error_message
   FROM agent_updates
   WHERE id = '<update_id>';
   -- Esperado: status='notified', version='1.2.0', error_message=NULL
   ```

4. El agente recibe la notificacion via Service Bus (simulado o real). El agente llama a `update-download-service.ts` y reporta inicio de descarga:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a
   Content-Type: application/json

   { "status": "downloading" }
   ```

5. Verificar HTTP 200 y `status = 'downloading'` en BD.

6. La descarga completa. `checksum-validator.ts` valida SHA-256. El agente reporta descarga completada:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a
   Content-Type: application/json

   { "status": "downloaded" }
   ```

7. Verificar HTTP 200 y `status = 'downloaded'` en BD.

8. `update-apply-service.ts` inicia: `graceful-shutdown.ts` drena operaciones, crea backup en `~/.it-agents/backup/1.1.0/`, intercambia binarios. El agente reporta inicio de aplicacion:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a
   Content-Type: application/json

   { "status": "applying" }
   ```

9. Verificar HTTP 200 y `status = 'applying'` en BD.

10. `health-checker.ts` confirma que el nuevo binario responde correctamente. El agente reporta exito:
    ```http
    POST /updates/<update_id>/status
    X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
    X-Agent-Fingerprint: fp-agent-a
    Content-Type: application/json

    { "status": "success" }
    ```

11. Verificar HTTP 200 y estado final en BD:
    ```sql
    SELECT status, error_message, updated_at
    FROM agent_updates
    WHERE id = '<update_id>';
    -- Esperado: status='success', error_message=NULL
    ```

12. Verificar que la version del agente se actualizo:
    ```http
    GET /agents/agent-aaa-0000-0000-0000-000000000001
    Authorization: Bearer <admin_token>
    ```
    Respuesta esperada: `"version": "1.2.0"`

**Expected Result:**
- Registro `agent_updates` con `status = 'success'`, `error_message = NULL`
- Version del agente actualizada a `1.2.0` en tabla `agents`
- Todas las transiciones de estado persistidas correctamente
- `updated_at` mas reciente que `created_at`

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
UPDATE agents SET version = '1.1.0' WHERE id = 'agent-aaa-0000-0000-0000-000000000001';
```

---

### TC-UPD-002: Transicion de estado notified -> downloading -> downloaded en secuencia

**Prioridad:** P0

**Precondiciones:**
- Actualizacion creada en estado `notified` con ID conocido
- Agente autenticado con `X-Agent-ID` y `X-Agent-Fingerprint` validos

**Datos de prueba:**
```json
{ "update_id": "<pre_created_update_id>", "expected_transitions": ["notified", "downloading", "downloaded"] }
```

**Pasos:**

1. Verificar estado inicial `notified`:
   ```http
   GET /agents/agent-aaa-0000-0000-0000-000000000001/updates
   Authorization: Bearer <admin_token>
   ```
   Verificar que el update aparece con `status = 'notified'`.

2. Transicion a `downloading`:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   { "status": "downloading" }
   ```
   Esperado: HTTP 200.

3. Transicion a `downloaded`:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   { "status": "downloaded" }
   ```
   Esperado: HTTP 200.

4. Verificar que `updated_at` cambio en cada transicion.

**Expected Result:**
- Tres entradas de estado secuenciales correctas en `agent_updates`
- `updated_at` se actualiza en cada transicion
- HTTP 200 en cada llamada de reporte de estado

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

## Fallos en la descarga

### TC-UPD-010: Fallo de descarga por URL inaccesible

**Prioridad:** P1

**Precondiciones:**
- Actualizacion creada con `download_url` que devuelve HTTP 404 o timeout
- Agente en estado online

**Datos de prueba:**
```json
{
  "version": "1.2.0",
  "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=expired",
  "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

**Pasos:**

1. Crear actualizacion con URL inaccesible:
   ```http
   POST /agents/agent-aaa-0000-0000-0000-000000000001/update
   Authorization: Bearer <admin_token>

   {
     "version": "1.2.0",
     "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=expired",
     "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
   }
   ```
   Guardar `<update_id>` de la respuesta.

2. Agente reporta inicio de descarga:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   { "status": "downloading" }
   ```

3. `update-download-service.ts` falla al conectar con la URL. Agente reporta fallo con mensaje de error:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   {
     "status": "download_failed",
     "error_message": "HTTP 404: resource not found at download_url"
   }
   ```

4. Verificar HTTP 200.

5. Verificar estado en BD:
   ```sql
   SELECT status, error_message
   FROM agent_updates
   WHERE id = '<update_id>';
   -- Esperado: status='download_failed', error_message NOT NULL
   ```

6. Verificar que la version del agente NO cambio:
   ```http
   GET /agents/agent-aaa-0000-0000-0000-000000000001
   Authorization: Bearer <admin_token>
   ```
   Respuesta: `"version": "1.1.0"` (sin cambios).

**Expected Result:**
- `status = 'download_failed'`
- `error_message` contiene descripcion del error
- Version del agente permanece en `1.1.0`
- El agente sigue operativo

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

### TC-UPD-011: Fallo de descarga por timeout de red

**Prioridad:** P1

**Precondiciones:**
- URL de descarga disponible pero responde muy lento (simular con proxy de delay)
- Timeout configurado en `update-download-service.ts` (e.g. 30s)

**Datos de prueba:**
```json
{
  "version": "1.2.0",
  "download_url": "https://slowproxy.example.com/releases/agent-1.2.0",
  "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

**Pasos:**

1. Crear actualizacion con URL de descarga lenta.

2. Agente reporta `downloading`.

3. Despues del timeout, agente reporta:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   {
     "status": "download_failed",
     "error_message": "Download timeout after 30000ms"
   }
   ```

4. Verificar `status = 'download_failed'` en BD con mensaje de timeout.

**Expected Result:**
- `status = 'download_failed'`
- `error_message` indica timeout
- No hay archivos parciales en el sistema de ficheros del agente

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

## Validacion de checksum

### TC-UPD-020: Checksum SHA-256 invalido rechaza la actualizacion

**Prioridad:** P0

**Precondiciones:**
- Binario descargado correctamente pero checksum SHA-256 no coincide
- `checksum-validator.ts` activo en el agente

**Datos de prueba:**
```json
{
  "version": "1.2.0",
  "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64-corrupted",
  "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

**Pasos:**

1. Crear actualizacion con URL de binario corrupto (hash real diferente al declarado):
   ```http
   POST /agents/agent-aaa-0000-0000-0000-000000000001/update
   Authorization: Bearer <admin_token>

   {
     "version": "1.2.0",
     "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64-corrupted",
     "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
   }
   ```

2. Agente reporta `downloading`.

3. Descarga completa. `checksum-validator.ts` calcula SHA-256 del fichero descargado y NO coincide con `checksum_sha256` del registro.

4. Agente borra el fichero descargado y reporta fallo:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   {
     "status": "download_failed",
     "error_message": "Checksum mismatch: expected e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855, got <actual_hash>"
   }
   ```

5. Verificar estado en BD:
   ```sql
   SELECT status, error_message
   FROM agent_updates
   WHERE id = '<update_id>';
   -- Esperado: status='download_failed', error_message contiene 'Checksum mismatch'
   ```

6. Verificar que el fichero corrupto NO existe en el sistema de ficheros del agente.

7. Verificar que la version del agente permanece en `1.1.0`.

**Expected Result:**
- `status = 'download_failed'`
- `error_message` contiene "Checksum mismatch" con los hashes esperado y actual
- Binario corrupto eliminado del disco del agente
- Agente sigue en version `1.1.0` y operativo

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

### TC-UPD-021: Checksum SHA-256 valido permite continuar

**Prioridad:** P0

**Precondiciones:**
- Binario descargado con checksum correcto
- `checksum-validator.ts` calcula el mismo hash que el declarado

**Datos de prueba:**
```json
{
  "version": "1.2.0",
  "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=valid",
  "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

**Pasos:**

1. Crear actualizacion con URL y checksum correctos.

2. Agente reporta `downloading`.

3. Descarga completa. `checksum-validator.ts` valida correctamente.

4. Agente reporta `downloaded` sin `error_message`.

5. Verificar `status = 'downloaded'` en BD con `error_message = NULL`.

**Expected Result:**
- `status = 'downloaded'`
- `error_message = NULL`
- Flujo continua hacia `applying`

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

## Rollback por fallo en health check

### TC-UPD-030: Rollback automatico cuando health check falla tras swap de binarios

**Prioridad:** P0

**Precondiciones:**
- Actualizacion en estado `downloaded`
- `update-apply-service.ts` ejecuta el flujo completo
- `health-checker.ts` detecta que el nuevo binario no responde correctamente
- Backup de la version anterior disponible en `~/.it-agents/backup/1.1.0/`

**Datos de prueba:**
```json
{
  "update_id": "<update_id_in_downloaded_state>",
  "previous_version": "1.1.0",
  "target_version": "1.2.0-bad-health"
}
```

**Pasos:**

1. Agente reporta inicio de aplicacion:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   { "status": "applying" }
   ```

2. `graceful-shutdown.ts` espera a que operaciones en vuelo terminen.

3. `update-apply-service.ts` guarda estado de recovery y realiza backup en `~/.it-agents/backup/1.1.0/`.

4. Intercambio de binarios completo.

5. `health-checker.ts` ejecuta verificacion: el nuevo binario falla (timeout, crash, respuesta invalida).

6. `update-apply-service.ts` inicia rollback: restaura binarios desde `~/.it-agents/backup/1.1.0/`.

7. Agente reporta rollback con detalle del fallo:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   {
     "status": "rollback",
     "error_message": "Health check failed: new binary did not respond within 10s. Rolled back to 1.1.0."
   }
   ```

8. Verificar estado en BD:
   ```sql
   SELECT status, error_message
   FROM agent_updates
   WHERE id = '<update_id>';
   -- Esperado: status='rollback', error_message contiene descripcion del fallo
   ```

9. Verificar que el agente opera con la version anterior:
   ```http
   GET /agents/agent-aaa-0000-0000-0000-000000000001
   Authorization: Bearer <admin_token>
   ```
   Respuesta: `"version": "1.1.0"`.

10. Verificar que el agente responde a peticiones normales tras el rollback.

**Expected Result:**
- `status = 'rollback'`
- `error_message` describe el fallo del health check y confirma el rollback
- Version del agente restaurada a `1.1.0`
- Agente completamente operativo con la version anterior
- Backup limpiado de `~/.it-agents/backup/1.1.0/` (opcional, segun implementacion)

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
UPDATE agents SET version = '1.1.0' WHERE id = 'agent-aaa-0000-0000-0000-000000000001';
```

---

### TC-UPD-031: Rollback restaura correctamente el estado de recovery guardado

**Prioridad:** P1

**Precondiciones:**
- `update-state.ts` ha persistido el estado antes del swap
- Fichero de estado en `~/.it-agents/backup/<previousVersion>/update-state.json`

**Datos de prueba:**
```json
{
  "state_file": "~/.it-agents/backup/1.1.0/update-state.json",
  "expected_content": { "update_id": "<id>", "previous_version": "1.1.0", "stage": "pre-swap" }
}
```

**Pasos:**

1. Verificar que el fichero de estado existe antes del health check.

2. Simular fallo de health check.

3. `update-apply-service.ts` lee el estado guardado para determinar que version restaurar.

4. Rollback completo con `status = 'rollback'`.

5. Verificar que el fichero de estado fue eliminado tras el rollback exitoso.

**Expected Result:**
- Fichero de estado leido correctamente durante el rollback
- Fichero de estado eliminado tras rollback exitoso
- `status = 'rollback'` en BD

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

## Fallo fatal

### TC-UPD-040: Fallo fatal irrecuperable durante la aplicacion

**Prioridad:** P1

**Precondiciones:**
- Actualizacion en estado `applying`
- Error critico que impide tanto la aplicacion como el rollback (e.g. disco lleno, permisos)

**Datos de prueba:**
```json
{
  "update_id": "<update_id_in_applying_state>",
  "error_scenario": "disk_full_during_backup"
}
```

**Pasos:**

1. Agente reporta `applying`.

2. Durante el backup o swap, ocurre un error fatal que no permite rollback.

3. Agente reporta fallo fatal:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   {
     "status": "failed",
     "error_message": "Fatal error during update: no space left on device. Manual intervention required."
   }
   ```

4. Verificar estado en BD:
   ```sql
   SELECT status, error_message
   FROM agent_updates
   WHERE id = '<update_id>';
   -- Esperado: status='failed', error_message NOT NULL
   ```

5. Verificar que el agente aparece con alerta en el dashboard o como `offline`/`error` en la tabla `agents`.

**Expected Result:**
- `status = 'failed'`
- `error_message` describe el error fatal
- Sistema registra la necesidad de intervencion manual
- El agente puede aparecer como `offline` o en estado de error

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

### TC-UPD-041: Error_message se persiste correctamente en todos los estados de fallo

**Prioridad:** P1

**Precondiciones:**
- Capacidad de inducir fallos en cada etapa

**Datos de prueba:**
```json
{
  "failure_states": ["download_failed", "rollback", "failed"],
  "max_error_message_length": 1000
}
```

**Pasos:**

1. Para cada estado de fallo, provocar el error correspondiente.

2. Verificar que `error_message` en BD es no-nulo y descriptivo.

3. Verificar que mensajes de error largos se truncan correctamente si hay limite.

**Expected Result:**
- `error_message` siempre presente en estados de fallo
- Mensajes descriptivos y accionables
- No hay `error_message` en estados de exito (`success`, `downloaded`, `downloading`)

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE agent_id = 'agent-aaa-0000-0000-0000-000000000001' AND status IN ('download_failed', 'rollback', 'failed');
```

---

## Graceful shutdown durante actualizacion

### TC-UPD-050: Graceful shutdown espera a que operaciones en vuelo completen

**Prioridad:** P0

**Precondiciones:**
- Agente procesando comandos activos (e.g. 3 tareas en ejecucion)
- Actualizacion llega mientras las tareas estan en progreso

**Datos de prueba:**
```json
{
  "in_flight_tasks": 3,
  "task_duration_ms": 5000,
  "graceful_shutdown_timeout_ms": 30000
}
```

**Pasos:**

1. Iniciar 3 tareas de larga duracion en el agente (simulado o real).

2. Disparar actualizacion del agente mientras las tareas estan activas.

3. Agente recibe notificacion. `graceful-shutdown.ts` entra en modo drain: no acepta nuevas tareas.

4. Verificar que el agente responde con error a nuevas peticiones durante el drain:
   ```http
   POST /agents/agent-aaa-0000-0000-0000-000000000001/tasks
   Authorization: Bearer <admin_token>

   { "prompt": "list running processes" }
   ```
   Esperado: HTTP 503 o similar con mensaje "Agent updating, not accepting new tasks".

5. Las 3 tareas existentes completan su ejecucion.

6. `graceful-shutdown.ts` confirma que no hay mas operaciones en vuelo.

7. `update-apply-service.ts` continua con el swap de binarios.

8. Flujo de actualizacion continua normalmente hasta `success` o `rollback`.

**Expected Result:**
- Nuevas tareas rechazadas durante el drain con codigo apropiado
- Tareas existentes completadas antes del swap
- Actualizacion aplicada exitosamente tras el drain
- Tiempo total de drain registrado en logs

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

### TC-UPD-051: Timeout de graceful shutdown cuando tareas no terminan

**Prioridad:** P1

**Precondiciones:**
- Tarea en vuelo que nunca termina (loop infinito simulado)
- `graceful-shutdown.ts` configurado con timeout (e.g. 60s)

**Datos de prueba:**
```json
{
  "stuck_task_id": "<task_id_that_never_completes>",
  "graceful_shutdown_timeout_ms": 60000
}
```

**Pasos:**

1. Iniciar tarea que no termina.

2. Disparar actualizacion.

3. Esperar el timeout de graceful shutdown.

4. Tras el timeout, `graceful-shutdown.ts` fuerza la terminacion de tareas pendientes.

5. Verificar que el flujo de actualizacion continua.

6. Verificar que las tareas interrumpidas tienen un estado de error apropiado.

**Expected Result:**
- Graceful shutdown completa tras el timeout, no queda bloqueado indefinidamente
- Tareas interrumpidas marcadas como failed con razon "interrupted by agent update"
- Actualizacion continua tras el timeout

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

## Actualizacion masiva (bulk update)

### TC-UPD-060: Bulk update a multiples agentes simultaneamente

**Prioridad:** P1

**Precondiciones:**
- 5 agentes registrados y online para el tenant A
- Todos en version `1.1.0`

**Datos de prueba:**
```json
{
  "agent_ids": [
    "agent-001", "agent-002", "agent-003", "agent-004", "agent-005"
  ],
  "version": "1.2.0",
  "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=valid",
  "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

**Pasos:**

1. Disparar bulk update:
   ```http
   POST /agents/update
   Authorization: Bearer <admin_token>
   Content-Type: application/json

   {
     "agent_ids": ["agent-001", "agent-002", "agent-003", "agent-004", "agent-005"],
     "version": "1.2.0",
     "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=valid",
     "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
   }
   ```

2. Verificar respuesta HTTP 202 con lista de `update_id` por agente:
   ```json
   {
     "updates": [
       { "agent_id": "agent-001", "update_id": "<id1>", "status": "notified" },
       { "agent_id": "agent-002", "update_id": "<id2>", "status": "notified" },
       ...
     ]
   }
   ```

3. Verificar en BD que se crearon 5 registros en `agent_updates` con `status = 'notified'`.

4. Cada agente procesa su actualizacion de forma independiente. Simular todos completando con `success`.

5. Verificar que los 5 agentes tienen `status = 'success'` en BD.

**Expected Result:**
- 5 registros creados en `agent_updates` con `status = 'notified'`
- Cada agente recibe su propia notificacion via Service Bus
- Actualizaciones procesadas en paralelo sin interferencia entre si
- Los 5 agentes actualizados a `1.2.0`

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE agent_id IN ('agent-001', 'agent-002', 'agent-003', 'agent-004', 'agent-005') AND version = '1.2.0';
UPDATE agents SET version = '1.1.0' WHERE id IN ('agent-001', 'agent-002', 'agent-003', 'agent-004', 'agent-005');
```

---

### TC-UPD-061: Bulk update respeta el limite de 100 agentes

**Prioridad:** P1

**Precondiciones:**
- Intentar bulk update con mas de 100 agentes

**Datos de prueba:**
```json
{
  "agent_ids_count": 101,
  "description": "Array con 101 agent_ids"
}
```

**Pasos:**

1. Construir array de 101 agent IDs.

2. Enviar bulk update:
   ```http
   POST /agents/update
   Authorization: Bearer <admin_token>

   {
     "agent_ids": ["agent-001", ..., "agent-101"],
     "version": "1.2.0",
     "download_url": "...",
     "checksum_sha256": "..."
   }
   ```

3. Verificar respuesta HTTP 400 con mensaje de error:
   ```json
   {
     "error": "Bulk update limit exceeded: maximum 100 agents per request, got 101"
   }
   ```

4. Verificar que NO se creo ningun registro en `agent_updates`.

**Expected Result:**
- HTTP 400 Bad Request
- Mensaje de error indicando el limite (100)
- Ningun registro creado en BD

**Cleanup:** No requerido (no se crea nada).

---

### TC-UPD-062: Bulk update con agentes parcialmente inexistentes

**Prioridad:** P2

**Precondiciones:**
- Mix de agent_ids: algunos existen, algunos no existen en el tenant

**Datos de prueba:**
```json
{
  "agent_ids": ["agent-001", "non-existent-agent", "agent-003"]
}
```

**Pasos:**

1. Enviar bulk update con agent IDs mixtos.

2. Verificar comportamiento: o bien HTTP 400 rechazando todo, o bien respuesta parcial indicando cuales se procesaron y cuales no.

3. Verificar en BD que solo se crearon registros para agentes validos.

**Expected Result:**
- El sistema maneja IDs invalidos de forma clara (error explicito o respuesta parcial documentada)
- Agentes validos reciben su actualizacion correctamente
- No hay registros huerfanos en `agent_updates`

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE agent_id = 'agent-001' AND version = '1.2.0';
```

---

## Historial de actualizaciones

### TC-UPD-070: Listar historial de actualizaciones de un agente

**Prioridad:** P1

**Precondiciones:**
- Agente con 3 actualizaciones previas (versiones `1.0.0`, `1.1.0`, `1.2.0`) en estados variados
- Una actualizacion en `success`, una en `rollback`, una en `failed`

**Datos de prueba:**
```json
{
  "agent_id": "agent-aaa-0000-0000-0000-000000000001",
  "expected_count": 3
}
```

**Pasos:**

1. Consultar historial:
   ```http
   GET /agents/agent-aaa-0000-0000-0000-000000000001/updates
   Authorization: Bearer <admin_token>
   ```

2. Verificar respuesta HTTP 200 con array de actualizaciones:
   ```json
   {
     "updates": [
       { "id": "...", "version": "1.2.0", "status": "failed", "created_at": "..." },
       { "id": "...", "version": "1.1.0", "status": "rollback", "created_at": "..." },
       { "id": "...", "version": "1.0.0", "status": "success", "created_at": "..." }
     ],
     "total": 3
   }
   ```

3. Verificar que el historial esta ordenado por `created_at` descendente.

4. Verificar que cada entrada incluye `id`, `version`, `status`, `error_message`, `created_at`, `updated_at`.

**Expected Result:**
- HTTP 200 con lista de actualizaciones
- Ordenado por fecha descendente (mas reciente primero)
- Todos los campos requeridos presentes
- `error_message` presente donde aplica

**Cleanup:** No requerido.

---

### TC-UPD-071: Historial vacio para agente sin actualizaciones

**Prioridad:** P2

**Precondiciones:**
- Agente recien registrado sin ninguna actualizacion

**Pasos:**

1. Consultar historial:
   ```http
   GET /agents/agent-new-0000-0000-0000-000000000099/updates
   Authorization: Bearer <admin_token>
   ```

2. Verificar respuesta HTTP 200 con lista vacia:
   ```json
   { "updates": [], "total": 0 }
   ```

**Expected Result:**
- HTTP 200 (no 404)
- Lista vacia con `total: 0`

**Cleanup:** No requerido.

---

## Actualizaciones concurrentes

### TC-UPD-080: Segunda actualizacion rechazada cuando ya hay una activa (busy_updating)

**Prioridad:** P0

**Precondiciones:**
- Agente con actualizacion en progreso (`status = 'downloading'` o `'applying'`)
- Ningun mecanismo de cola activado

**Datos de prueba:**
```json
{
  "active_update_status": "downloading",
  "new_version": "1.3.0"
}
```

**Pasos:**

1. Crear actualizacion para el agente (queda en `notified` -> agente reporta `downloading`).

2. Mientras el agente tiene `status = 'downloading'`, intentar otra actualizacion:
   ```http
   POST /agents/agent-aaa-0000-0000-0000-000000000001/update
   Authorization: Bearer <admin_token>

   {
     "version": "1.3.0",
     "download_url": "...",
     "checksum_sha256": "..."
   }
   ```

3. Verificar respuesta HTTP 409 Conflict:
   ```json
   {
     "error": "Agent is already being updated",
     "current_update_id": "<active_update_id>",
     "current_status": "downloading"
   }
   ```

4. Verificar que NO se creo un segundo registro en `agent_updates`.

5. Verificar que la actualizacion original continua sin interrupcion.

**Expected Result:**
- HTTP 409 Conflict
- Mensaje indica que el agente esta ocupado actualizandose
- Solo un registro activo por agente en estados `notified/downloading/downloaded/applying`
- Primera actualizacion continua sin afectarse

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE agent_id = 'agent-aaa-0000-0000-0000-000000000001' AND version IN ('1.2.0', '1.3.0');
```

---

### TC-UPD-081: Nueva actualizacion permitida tras completar la anterior

**Prioridad:** P1

**Precondiciones:**
- Primera actualizacion completada con `status = 'success'`

**Pasos:**

1. Crear segunda actualizacion tras la primera completar:
   ```http
   POST /agents/agent-aaa-0000-0000-0000-000000000001/update
   Authorization: Bearer <admin_token>

   {
     "version": "1.3.0",
     "download_url": "...",
     "checksum_sha256": "..."
   }
   ```

2. Verificar HTTP 202 (no 409).

3. Verificar que se crea un nuevo registro en `agent_updates` con `status = 'notified'`.

**Expected Result:**
- HTTP 202 con nuevo `update_id`
- Flujo de segunda actualizacion inicia normalmente

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE agent_id = 'agent-aaa-0000-0000-0000-000000000001' AND version = '1.3.0';
UPDATE agents SET version = '1.2.0' WHERE id = 'agent-aaa-0000-0000-0000-000000000001';
```

---

### TC-UPD-082: Actualizacion a la misma version (idempotencia)

**Prioridad:** P1

**Precondiciones:**
- Agente `agent-aaa` registrado, estado `online`, version actual `1.2.0`
- No existe ninguna actualizacion activa para este agente
- El agente ya tiene instalada la version `1.2.0` (la misma que se intenta desplegar)

**Datos de prueba:**
```json
{
  "version": "1.2.0",
  "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=valid",
  "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

**Pasos:**

1. Verificar que el agente tiene version `1.2.0`:
   ```http
   GET /agents/agent-aaa-0000-0000-0000-000000000001
   Authorization: Bearer <admin_token>
   ```
   Respuesta esperada: `"version": "1.2.0"`.

2. Intentar actualizar a la misma version:
   ```http
   POST /agents/agent-aaa-0000-0000-0000-000000000001/update
   Authorization: Bearer <admin_token>
   Content-Type: application/json

   {
     "version": "1.2.0",
     "download_url": "https://storage.example.com/releases/agent-1.2.0-linux-amd64?sig=valid",
     "checksum_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
   }
   ```

3. Verificar la respuesta HTTP. Se espera uno de dos comportamientos validos:

   **Opcion A (rechazo directo):**
   - HTTP `409 Conflict` o `422 Unprocessable Entity`.
   - Body contiene mensaje descriptivo:
     ```json
     {
       "error": "Agent is already running version 1.2.0"
     }
     ```
   - No se crea ningun registro en `agent_updates`.

   **Opcion B (aceptacion idem con resolucion rapida):**
   - HTTP `202 Accepted` con `update_id`.
   - Se crea registro en `agent_updates` con `status = 'notified'`.
   - El agente detecta que ya tiene la version `1.2.0` y reporta `success` inmediatamente sin descargar ni aplicar nada.

4. Para **Opcion A**, verificar en BD que no se creo registro:
   ```sql
   SELECT COUNT(*) FROM agent_updates
   WHERE agent_id = 'agent-aaa-0000-0000-0000-000000000001'
     AND version = '1.2.0'
     AND created_at > NOW() - INTERVAL '1 minute';
   -- Esperado: 0
   ```

5. Para **Opcion B**, esperar hasta 5 s y verificar resolucion rapida:
   ```sql
   SELECT status, error_message, updated_at - created_at AS duration
   FROM agent_updates
   WHERE id = '<update_id>';
   -- Esperado: status='success', duration muy corto (< 2 s)
   ```

6. En ambos casos, verificar que la version del agente permanece en `1.2.0`:
   ```http
   GET /agents/agent-aaa-0000-0000-0000-000000000001
   Authorization: Bearer <admin_token>
   ```
   Respuesta: `"version": "1.2.0"`.

7. Verificar que el agente sigue operativo y acepta tareas normalmente.

**Expected Result:**
- El sistema maneja la actualizacion a la misma version de forma controlada (rechazo o resolucion rapida)
- No se produce descarga ni swap de binarios innecesarios
- No se produce rollback ni error fatal
- La version del agente permanece en `1.2.0`
- El agente sigue completamente operativo

**Cleanup:**
```sql
-- Solo necesario si se creo registro (Opcion B)
DELETE FROM agent_updates
  WHERE agent_id = 'agent-aaa-0000-0000-0000-000000000001'
    AND version = '1.2.0'
    AND created_at > NOW() - INTERVAL '5 minutes';
```

---

## Validacion de transiciones de estado

### TC-UPD-090: Transicion de estado invalida es rechazada

**Prioridad:** P0

**Precondiciones:**
- Actualizacion en estado `notified`

**Datos de prueba:**
```json
{
  "current_status": "notified",
  "invalid_transitions": ["downloaded", "applying", "success", "rollback", "failed"]
}
```

**Pasos:**

1. Con actualizacion en estado `notified`, intentar saltar directamente a `downloaded`:
   ```http
   POST /updates/<update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   { "status": "downloaded" }
   ```

2. Verificar HTTP 422 Unprocessable Entity:
   ```json
   {
     "error": "Invalid status transition",
     "current_status": "notified",
     "requested_status": "downloaded",
     "allowed_transitions": ["downloading"]
   }
   ```

3. Verificar que el estado en BD permanece `notified`.

4. Repetir con otras transiciones invalidas: `notified` -> `applying`, `notified` -> `success`.

**Expected Result:**
- HTTP 422 para cada transicion invalida
- Estado en BD no modificado
- Respuesta indica las transiciones validas permitidas

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

### TC-UPD-091: Reporte de estado de actualizacion por agente no propietario rechazado

**Prioridad:** P0

**Precondiciones:**
- Actualizacion `<update_id>` pertenece al `agent-aaa`
- `agent-bbb` intenta reportar estado de esa actualizacion

**Pasos:**

1. `agent-bbb` intenta reportar estado de la actualizacion de `agent-aaa`:
   ```http
   POST /updates/<update_id_of_agent_aaa>/status
   X-Agent-ID: agent-bbb-0000-0000-0000-000000000002
   X-Agent-Fingerprint: fp-agent-b

   { "status": "downloading" }
   ```

2. Verificar HTTP 403 Forbidden o HTTP 404 Not Found.

3. Verificar que el estado de la actualizacion de `agent-aaa` no fue modificado.

**Expected Result:**
- HTTP 403 o 404
- La actualizacion original permanece intacta

**Cleanup:** No requerido.

---

### TC-UPD-092: Estado final no puede ser sobreescrito

**Prioridad:** P1

**Precondiciones:**
- Actualizacion ya en estado `success`

**Pasos:**

1. Intentar cambiar estado de `success` a `downloading`:
   ```http
   POST /updates/<completed_update_id>/status
   X-Agent-ID: agent-aaa-0000-0000-0000-000000000001
   X-Agent-Fingerprint: fp-agent-a

   { "status": "downloading" }
   ```

2. Verificar HTTP 422 indicando que la actualizacion ya esta en estado final.

3. Verificar que BD mantiene `status = 'success'`.

**Expected Result:**
- HTTP 422
- Estados finales (`success`, `rollback`, `failed`, `download_failed`) son inmutables

**Cleanup:** No requerido.

---

## Aislamiento cross-tenant

### TC-UPD-100: Admin de tenant B no puede ver actualizaciones de tenant A

**Prioridad:** P0

**Precondiciones:**
- Actualizacion `<update_id_tenant_a>` existe para tenant A
- Admin autenticado con credenciales de tenant B

**Pasos:**

1. Admin de tenant B consulta historial del agente de tenant A:
   ```http
   GET /agents/agent-aaa-0000-0000-0000-000000000001/updates
   Authorization: Bearer <token_tenant_b>
   ```

2. Verificar HTTP 403 o HTTP 404.

3. Intentar reportar estado de la actualizacion de tenant A usando agent de tenant B:
   ```http
   POST /updates/<update_id_tenant_a>/status
   X-Agent-ID: agent-bbb-0000-0000-0000-000000000002
   X-Agent-Fingerprint: fp-agent-b

   { "status": "downloading" }
   ```

4. Verificar HTTP 403 o 404.

**Expected Result:**
- Ningun endpoint devuelve datos de otro tenant
- HTTP 403 o 404 en todos los intentos cross-tenant
- La actualizacion de tenant A permanece sin cambios

**Cleanup:** No requerido.

---

### TC-UPD-101: Trigger de actualizacion de agente de otro tenant rechazado

**Prioridad:** P0

**Precondiciones:**
- `agent-aaa` pertenece a tenant A
- Admin autenticado con credenciales de tenant B

**Pasos:**

1. Admin de tenant B intenta actualizar el agente de tenant A:
   ```http
   POST /agents/agent-aaa-0000-0000-0000-000000000001/update
   Authorization: Bearer <token_tenant_b>

   {
     "version": "1.2.0",
     "download_url": "...",
     "checksum_sha256": "..."
   }
   ```

2. Verificar HTTP 403 o 404.

3. Verificar que NO se creo ningun registro en `agent_updates` para `agent-aaa`.

**Expected Result:**
- HTTP 403 o 404
- Sin registros creados en `agent_updates`
- El agente de tenant A no recibe ninguna notificacion de actualizacion

**Cleanup:** No requerido.

---

### TC-UPD-102: Bulk update solo afecta a agentes del tenant del solicitante

**Prioridad:** P0

**Precondiciones:**
- Agentes de tenant A: `agent-001`, `agent-002`
- Agentes de tenant B: `agent-003`, `agent-004`
- Admin de tenant A envia bulk update con IDs que incluyen agentes de tenant B

**Pasos:**

1. Admin de tenant A envia bulk update:
   ```http
   POST /agents/update
   Authorization: Bearer <token_tenant_a>

   {
     "agent_ids": ["agent-001", "agent-002", "agent-003", "agent-004"],
     "version": "1.2.0",
     "download_url": "...",
     "checksum_sha256": "..."
   }
   ```

2. Verificar que solo se crean registros para `agent-001` y `agent-002`.

3. Verificar que `agent-003` y `agent-004` (tenant B) no reciben ninguna actualizacion.

**Expected Result:**
- Solo agentes del tenant solicitante son actualizados
- Agentes de otros tenants son ignorados o devuelven error por cada ID
- Sin cross-tenant leakage

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE agent_id IN ('agent-001', 'agent-002') AND version = '1.2.0';
```

---

## RLS con app.current_tenant_id

### TC-UPD-110: RLS de agent_updates usa app.current_tenant_id correctamente

**Prioridad:** P0

**Precondiciones:**
- Acceso directo a BD de prueba con capacidad de ejecutar SQL
- Registros de `agent_updates` para tenant A y tenant B en la misma tabla
- Politica RLS activa en `agent_updates`

**Datos de prueba:**
```sql
-- Setup
INSERT INTO agent_updates (id, agent_id, tenant_id, version, status, download_url, checksum_sha256)
VALUES
  ('upd-tenant-a', 'agent-aaa', 'aaaaaaaa-0000-0000-0000-000000000001', '1.2.0', 'notified', 'http://...', 'abc123'),
  ('upd-tenant-b', 'agent-bbb', 'bbbbbbbb-0000-0000-0000-000000000002', '1.2.0', 'notified', 'http://...', 'def456');
```

**Pasos:**

1. Establecer `app.current_tenant_id` = tenant A y consultar:
   ```sql
   SET app.current_tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
   SELECT id FROM agent_updates;
   ```
   Verificar que solo devuelve `upd-tenant-a`.

2. Establecer `app.current_tenant_id` = tenant B y consultar:
   ```sql
   SET app.current_tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002';
   SELECT id FROM agent_updates;
   ```
   Verificar que solo devuelve `upd-tenant-b`.

3. Intentar la misma consulta con `rls.tenant_id` (variable incorrecta para esta tabla):
   ```sql
   RESET app.current_tenant_id;
   SET rls.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
   SELECT id FROM agent_updates;
   ```
   Verificar que NO devuelve datos (RLS bloquea cuando `app.current_tenant_id` no esta establecido).

**Expected Result:**
- Con `app.current_tenant_id` correcto: solo registros del tenant correspondiente
- Con `rls.tenant_id` (variable incorrecta): sin resultados o error de acceso
- Confirma que `agent_updates` usa `app.current_tenant_id`, diferente del resto de tablas

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id IN ('upd-tenant-a', 'upd-tenant-b');
```

---

### TC-UPD-111: Middleware establece app.current_tenant_id correctamente para operaciones de agent_updates

**Prioridad:** P0

**Precondiciones:**
- Solicitud autenticada con JWT de tenant A
- Tabla `agent_updates` con RLS activa

**Pasos:**

1. Monitorear las queries SQL ejecutadas durante una llamada a `GET /agents/:id/updates` (via logs de BD o interceptor de test).

2. Verificar que antes de la query principal, el middleware ejecuta:
   ```sql
   SET app.current_tenant_id = '<tenant_id_from_jwt>';
   ```

3. Verificar que la query principal devuelve solo datos del tenant del JWT.

4. Verificar que otras tablas consultadas en el mismo request usan `rls.tenant_id` (no `app.current_tenant_id`).

**Expected Result:**
- `app.current_tenant_id` establecido para queries sobre `agent_updates`
- `rls.tenant_id` establecido para otras tablas
- No hay mezcla de variables RLS

**Cleanup:** No requerido.

---

### TC-UPD-112: Diferencia entre app.current_tenant_id y rls.tenant_id no causa regression en otras tablas

**Prioridad:** P1

**Precondiciones:**
- Request que involucra tanto `agent_updates` (usa `app.current_tenant_id`) como `agents` (usa `rls.tenant_id`) en el mismo flujo

**Pasos:**

1. Ejecutar `POST /agents/:id/update` que crea un registro en `agent_updates` y puede actualizar `agents`.

2. Verificar que ambas tablas son actualizadas correctamente para el tenant correcto.

3. Verificar que ningun cross-tenant leak ocurre en ninguna de las dos tablas.

**Expected Result:**
- Ambas tablas operan correctamente con sus respectivas variables RLS
- Sin regresiones en el aislamiento de otras tablas
- El flujo completo de actualizacion respeta RLS en todas las tablas involucradas

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE agent_id = 'agent-aaa-0000-0000-0000-000000000001' AND version = '1.2.0';
```

---

## Recuperacion tras crash

### TC-UPD-120: Agente se recupera de crash durante la descarga usando update-state.ts

**Prioridad:** P1

**Precondiciones:**
- Actualizacion en progreso, agente reporto `downloading`
- El proceso del agente crashea durante la descarga
- `update-state.ts` guardo estado en disco antes del crash

**Datos de prueba:**
```json
{
  "state_file_path": "~/.it-agents/update-state.json",
  "saved_state": {
    "update_id": "<update_id>",
    "stage": "downloading",
    "bytes_downloaded": 52428800,
    "total_bytes": 104857600
  }
}
```

**Pasos:**

1. El agente inicia y detecta el fichero de estado de recuperacion.

2. `update-state.ts` lee el estado guardado e identifica que habia una descarga en progreso.

3. El agente decide: reintentar la descarga desde el principio (o desde donde quedo si soporta range requests).

4. El agente reporta `downloading` de nuevo (o directamente el estado tras completar la recuperacion).

5. Flujo continua normalmente hasta `success`.

**Expected Result:**
- El agente retoma la actualizacion tras el crash
- No se crea un segundo registro en `agent_updates` para la misma actualizacion
- El estado original `<update_id>` progresa correctamente hasta `success`
- Fichero de estado eliminado tras completar

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

### TC-UPD-121: Agente se recupera de crash durante la aplicacion (stage applying)

**Prioridad:** P1

**Precondiciones:**
- Actualizacion en estado `applying`
- Agente crashea despues del swap de binarios pero antes del health check
- `update-state.ts` guardo estado `post-swap` en `~/.it-agents/backup/<version>/`

**Datos de prueba:**
```json
{
  "saved_state": {
    "update_id": "<update_id>",
    "stage": "post-swap",
    "previous_version": "1.1.0",
    "new_version": "1.2.0"
  }
}
```

**Pasos:**

1. Agente arranca. Detecta fichero de estado con `stage = 'post-swap'`.

2. `update-state.ts` determina que el swap ya ocurrio pero el health check no se ejecuto.

3. El agente ejecuta `health-checker.ts` con el binario actual.

4a. Si el health check pasa: agente reporta `success`.

4b. Si el health check falla: `update-apply-service.ts` ejecuta rollback desde backup, agente reporta `rollback`.

5. Fichero de estado eliminado tras resolver.

**Expected Result:**
- El agente no queda en un estado indefinido tras el crash
- Se toma una decision determinista basada en el health check
- `status` final es `success` o `rollback`, nunca permanece en `applying`

**Cleanup:**
```sql
DELETE FROM agent_updates WHERE id = '<update_id>';
```

---

### TC-UPD-122: Fichero de estado ausente no bloquea el inicio del agente

**Prioridad:** P2

**Precondiciones:**
- No existe fichero de estado en `~/.it-agents/update-state.json`
- El agente inicia normalmente

**Pasos:**

1. Verificar que no existe `~/.it-agents/update-state.json`.

2. Iniciar el agente.

3. Verificar que el agente arranca sin errores relacionados con la ausencia del fichero de estado.

4. Verificar que el agente esta disponible y acepta tareas normalmente.

**Expected Result:**
- Inicio normal sin errores
- El agente no intenta ninguna recuperacion cuando no hay estado guardado
- Disponible inmediatamente para tareas

**Cleanup:** No requerido.

---

## Resumen de casos de prueba

| ID | Nombre | Prioridad | Categoria |
|---|---|---|---|
| TC-UPD-001 | Flujo completo notified -> success | P0 | Flujo principal |
| TC-UPD-002 | Transicion de estado notified -> downloading -> downloaded | P0 | Flujo principal |
| TC-UPD-010 | Fallo de descarga por URL inaccesible | P1 | Fallos descarga |
| TC-UPD-011 | Fallo de descarga por timeout de red | P1 | Fallos descarga |
| TC-UPD-020 | Checksum SHA-256 invalido rechaza la actualizacion | P0 | Checksum |
| TC-UPD-021 | Checksum SHA-256 valido permite continuar | P0 | Checksum |
| TC-UPD-030 | Rollback automatico cuando health check falla | P0 | Rollback |
| TC-UPD-031 | Rollback restaura correctamente el estado de recovery | P1 | Rollback |
| TC-UPD-040 | Fallo fatal irrecuperable durante la aplicacion | P1 | Fallo fatal |
| TC-UPD-041 | Error_message se persiste en estados de fallo | P1 | Fallo fatal |
| TC-UPD-050 | Graceful shutdown espera a operaciones en vuelo | P0 | Graceful shutdown |
| TC-UPD-051 | Timeout de graceful shutdown cuando tareas no terminan | P1 | Graceful shutdown |
| TC-UPD-060 | Bulk update a multiples agentes simultaneamente | P1 | Bulk update |
| TC-UPD-061 | Bulk update respeta el limite de 100 agentes | P1 | Bulk update |
| TC-UPD-062 | Bulk update con agentes parcialmente inexistentes | P2 | Bulk update |
| TC-UPD-070 | Listar historial de actualizaciones de un agente | P1 | Historial |
| TC-UPD-071 | Historial vacio para agente sin actualizaciones | P2 | Historial |
| TC-UPD-080 | Segunda actualizacion rechazada cuando ya hay una activa | P0 | Concurrencia |
| TC-UPD-081 | Nueva actualizacion permitida tras completar la anterior | P1 | Concurrencia |
| TC-UPD-082 | Actualizacion a la misma version (idempotencia) | P1 | Concurrencia |
| TC-UPD-090 | Transicion de estado invalida es rechazada | P0 | Validacion estados |
| TC-UPD-091 | Estado reportado por agente no propietario rechazado | P0 | Validacion estados |
| TC-UPD-092 | Estado final no puede ser sobreescrito | P1 | Validacion estados |
| TC-UPD-100 | Admin de tenant B no puede ver actualizaciones de tenant A | P0 | Cross-tenant |
| TC-UPD-101 | Trigger de actualizacion de agente de otro tenant rechazado | P0 | Cross-tenant |
| TC-UPD-102 | Bulk update solo afecta a agentes del tenant solicitante | P0 | Cross-tenant |
| TC-UPD-110 | RLS de agent_updates usa app.current_tenant_id correctamente | P0 | RLS |
| TC-UPD-111 | Middleware establece app.current_tenant_id correctamente | P0 | RLS |
| TC-UPD-112 | Diferencia RLS no causa regression en otras tablas | P1 | RLS |
| TC-UPD-120 | Recuperacion de crash durante la descarga | P1 | Crash recovery |
| TC-UPD-121 | Recuperacion de crash durante la aplicacion | P1 | Crash recovery |
| TC-UPD-122 | Fichero de estado ausente no bloquea el inicio | P2 | Crash recovery |

**Total casos:** 32
**P0:** 13 | **P1:** 15 | **P2:** 4
