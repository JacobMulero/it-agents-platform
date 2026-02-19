# Plan de Tests E2E - Infraestructura (00-infrastructure)

**Proyecto:** IT Agents Platform
**Componente:** Cloud-API + PostgreSQL + Azure Service Bus + Azure OpenAI
**Version:** 1.0.0
**Fecha:** 2026-02-19
**Autor:** Documentation Specialist

---

## Tabla de Contenidos

1. [Prerequisitos de Entorno](#1-prerequisitos-de-entorno)
2. [Convencion de IDs de Test](#2-convencion-de-ids-de-test)
3. [Tests de PostgreSQL](#3-tests-de-postgresql)
   - [3.1 Conectividad](#31-conectividad)
   - [3.2 Migraciones](#32-migraciones)
   - [3.3 Roles y Permisos](#33-roles-y-permisos)
   - [3.4 Tablas Particionadas (agent_metrics)](#34-tablas-particionadas-agent_metrics)
4. [Tests de Row Level Security (RLS)](#4-tests-de-row-level-security-rls)
   - [4.1 Aislamiento en tabla agents](#41-aislamiento-en-tabla-agents)
   - [4.2 Aislamiento en tabla commands](#42-aislamiento-en-tabla-commands)
   - [4.3 Aislamiento en tabla agent_metrics](#43-aislamiento-en-tabla-agent_metrics)
   - [4.4 Aislamiento en tabla alerts](#44-aislamiento-en-tabla-alerts)
   - [4.5 Aislamiento en tabla approval_requests](#45-aislamiento-en-tabla-approval_requests)
   - [4.6 Aislamiento en tabla diagnostics](#46-aislamiento-en-tabla-diagnostics)
   - [4.7 Comportamiento sin contexto de tenant](#47-comportamiento-sin-contexto-de-tenant)
5. [Tests de Azure Service Bus](#5-tests-de-azure-service-bus)
   - [5.1 Existencia de Topics y Subscriptions](#51-existencia-de-topics-y-subscriptions)
   - [5.2 Envio y Recepcion de Mensajes](#52-envio-y-recepcion-de-mensajes)
   - [5.3 Dead-Letter Queues](#53-dead-letter-queues)
   - [5.4 Resiliencia de Conexion](#54-resiliencia-de-conexion)
6. [Tests de Health Check Endpoints](#6-tests-de-health-check-endpoints)
   - [6.1 Estado saludable](#61-estado-saludable)
   - [6.2 Degradado con DB caida](#62-degradado-con-db-caida)
   - [6.3 Degradado con Service Bus caido](#63-degradado-con-service-bus-caido)
   - [6.4 Degradado con Azure OpenAI caido](#64-degradado-con-azure-openai-caido)
7. [Tests de Azure OpenAI Connectivity](#7-tests-de-azure-openai-connectivity)
8. [Tests de Docker Compose](#8-tests-de-docker-compose)
9. [Matriz de Prioridad](#9-matriz-de-prioridad)

---

## 1. Prerequisitos de Entorno

Antes de ejecutar cualquier test de este plan es obligatorio verificar que el entorno cumple los siguientes requisitos.

### Variables de Entorno Requeridas

| Variable | Descripcion | Valor de ejemplo (desarrollo) |
|---|---|---|
| `DATABASE_URL` | Connection string completo de PostgreSQL | `postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents` |
| `POSTGRES_HOST` | Host de PostgreSQL | `localhost` |
| `POSTGRES_PORT` | Puerto de PostgreSQL | `5432` |
| `POSTGRES_DB` | Nombre de base de datos | `it_agents` |
| `POSTGRES_USER` | Usuario superuser para migraciones | `it_agents` |
| `POSTGRES_PASSWORD` | Password del superuser | `it_agents_dev_2026` |
| `AZURE_SERVICEBUS_CONNECTION_STRING` | Connection string del namespace de Service Bus | `Endpoint=sb://...` |
| `AZURE_OPENAI_ENDPOINT` | URL del recurso Azure OpenAI | `https://<resource>.openai.azure.com/` |
| `AZURE_OPENAI_API_KEY` | API key de Azure OpenAI | `<32-char hex key>` |
| `AZURE_OPENAI_DEPLOYMENT` | Nombre del deployment activo | `gpt-4o` |

### Servicios Necesarios

- PostgreSQL 16 corriendo en `localhost:5432` (o via Docker Compose)
- Azure Service Bus namespace con SKU Standard o Premium
- Azure OpenAI resource con al menos un deployment activo
- Cloud-API corriendo en `http://localhost:3001` (para tests de health check)

### Topologia de Service Bus Esperada

| Topic | Subscription | TTL | Max Delivery Count |
|---|---|---|---|
| `agent-registration` | `cloud-registration-handler` | 1 hora | 5 |
| `agent-heartbeat` | `cloud-heartbeat-handler` | 2 minutos | 3 |
| `agent-commands` | `agent-commands-handler` | 1 hora | 10 |
| `agent-metrics` | `cloud-metrics-handler` | 5 minutos | 3 |
| `agent-responses` | `cloud-response-handler` | 1 hora | 5 |
| `agent-responses` | `agent-response-handler` | 1 hora | 5 |

---

## 2. Convencion de IDs de Test

```
TC-INFRA-NNN
|        |
|        +-- Numero secuencial de 3 digitos
+----------- Prefijo fijo para tests de infraestructura
```

**Prioridades:**
- **P0** - Bloqueante: sin este test pasando, el sistema no puede arrancar
- **P1** - Critico: afecta funcionalidad core del sistema
- **P2** - Importante: afecta funcionalidades secundarias o de observabilidad

**UUIDs de Tenant usados en tests:**
```
TENANT_A = 00000000-0000-0000-0000-00000000000a
TENANT_B = 00000000-0000-0000-0000-00000000000b
```

---

## 3. Tests de PostgreSQL

### 3.1 Conectividad

---

### TC-INFRA-001: Conexion basica a PostgreSQL con superuser

**Prioridad:** P0
**Precondiciones:**
- PostgreSQL 16 corriendo en `localhost:5432`
- Base de datos `it_agents` existente
- Usuario `it_agents` creado con password `it_agents_dev_2026`

**Datos de prueba:**
```
DATABASE_URL = postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents
```

**Pasos:**
1. Conectar al pool con `new pg.Pool({ connectionString: DATABASE_URL })`
2. Ejecutar `SELECT 1 AS ping`
3. Ejecutar `SELECT version()` para verificar version de PostgreSQL
4. Ejecutar `SELECT current_database()` para verificar nombre de BD
5. Cerrar la conexion correctamente

**Expected Result:**
- `SELECT 1` retorna `[{ ping: 1 }]`
- `version()` contiene la cadena `PostgreSQL 16`
- `current_database()` retorna `it_agents`
- No hay errores de autenticacion ni de red

**Cleanup:** Liberar client al pool con `client.release()`

---

### TC-INFRA-002: Conexion con DATABASE_URL invalida

**Prioridad:** P1
**Precondiciones:** Ninguna

**Datos de prueba:**
```
DATABASE_URL = postgresql://invalid_user:wrong_pass@localhost:5432/nonexistent_db
```

**Pasos:**
1. Crear `new pg.Pool({ connectionString: DATABASE_URL, connectionTimeoutMillis: 3000 })`
2. Intentar `pool.connect()`
3. Capturar el error

**Expected Result:**
- La operacion lanza una excepcion de tipo `Error`
- El mensaje de error contiene `password authentication failed` o `ECONNREFUSED` o `database "nonexistent_db" does not exist`
- El proceso no se cuelga indefinidamente (timeout en <= 3 segundos)

**Cleanup:** Llamar `pool.end()` aunque haya error

---

### TC-INFRA-003: Pool de conexiones maneja multiples conexiones concurrentes

**Prioridad:** P1
**Precondiciones:**
- PostgreSQL disponible con `DATABASE_URL` valido

**Datos de prueba:**
```
Numero de conexiones concurrentes: 10
pool max: 10
```

**Pasos:**
1. Crear `new pg.Pool({ connectionString: DATABASE_URL, max: 10 })`
2. Lanzar 10 promesas concurrentes, cada una ejecutando `SELECT pg_sleep(0.1), $1::int AS id` con valores 1..10
3. Esperar `Promise.all` con timeout de 5 segundos
4. Verificar que todas las consultas retornaron

**Expected Result:**
- Las 10 promesas resuelven sin error
- Cada resultado contiene el `id` correspondiente (1 a 10)
- El tiempo total no supera 2 segundos (ejecucion paralela)

**Cleanup:** `pool.end()`

---

### 3.2 Migraciones

---

### TC-INFRA-004: Migraciones aplicadas por primera vez (clean DB)

**Prioridad:** P0
**Precondiciones:**
- Base de datos limpia o sin tabla `_migrations`
- Directorio de migraciones: `packages/cloud-api/src/db/migrations/`
- 20 ficheros SQL presentes: `001_create_roles.sql` ... `020_extend_tenants_limits.sql`

**Datos de prueba:**
```
migrationsDir = <repo>/packages/cloud-api/src/db/migrations
migrationsTable = _migrations
```

**Pasos:**
1. Llamar `runMigrations(pool, { migrationsDir, migrationsTable: '_migrations' })`
2. Verificar el array de `newlyApplied` retornado
3. Consultar `SELECT name FROM _migrations ORDER BY name` en BD
4. Verificar que las tablas principales existen: `tenants`, `agents`, `users`, `commands`, `agent_metrics`, `alerts`, `approval_requests`, `diagnostics`

**Expected Result:**
- `newlyApplied` contiene exactamente 20 elementos
- `SELECT COUNT(*) FROM _migrations` retorna `20`
- Los 20 nombres en `_migrations` son `001_create_roles.sql` hasta `020_extend_tenants_limits.sql`
- Las 8 tablas principales existen segun `SELECT tablename FROM pg_tables WHERE schemaname='public'`

**Cleanup:** No destruir la BD; es necesaria para tests posteriores

---

### TC-INFRA-005: Idempotencia - ejecutar migraciones dos veces no genera errores

**Prioridad:** P0
**Precondiciones:**
- Migraciones ya aplicadas (resultado de TC-INFRA-004)

**Datos de prueba:**
```
migrationsDir = <repo>/packages/cloud-api/src/db/migrations
```

**Pasos:**
1. Llamar `runMigrations(pool, { migrationsDir })` por segunda vez
2. Verificar el array de `newlyApplied` retornado
3. Consultar `SELECT COUNT(*) FROM _migrations`

**Expected Result:**
- La llamada retorna sin lanzar excepcion
- `newlyApplied` es un array vacio `[]`
- `SELECT COUNT(*) FROM _migrations` sigue retornando `20`
- Ningun statement `CREATE TABLE` falla porque usa `IF NOT EXISTS`

**Cleanup:** Ninguno

---

### TC-INFRA-006: Advisory lock previene migraciones concurrentes

**Prioridad:** P1
**Precondiciones:**
- Base de datos disponible con migraciones ya aplicadas
- Al menos 1 nueva migracion de prueba disponible o simulada

**Datos de prueba:**
```
Advisory lock key: 728379 (constante en migrate.ts)
```

**Pasos:**
1. Desde conexion externa, ejecutar `SELECT pg_advisory_lock(728379)` para simular una migracion en curso
2. En una segunda conexion, intentar ejecutar `runMigrations(pool, { migrationsDir })` con timeout de 2 segundos
3. Liberar el lock desde la primera conexion: `SELECT pg_advisory_unlock(728379)`
4. Verificar que la segunda llamada espera o falla gracefully al timeout

**Expected Result:**
- La segunda llamada bloquea hasta que el lock es liberado, o falla con timeout explicito
- Una vez liberado el lock, la segunda migracion puede completarse sin corrupcion
- No se ejecutan migraciones duplicadas

**Cleanup:** `SELECT pg_advisory_unlock(728379)` en la conexion de bloqueo

---

### TC-INFRA-007: Rollback automatico si una migracion falla

**Prioridad:** P1
**Precondiciones:**
- Base de datos disponible
- Tabla `_migrations` existente

**Datos de prueba:**
```sql
-- Migracion de prueba con SQL invalido (simular fallo):
-- Fichero: 999_invalid_test.sql
CREATE TABLE this_will_fail (id UUID PRIMARY KEY);
INVALID SQL STATEMENT HERE;
```

**Pasos:**
1. Crear temporalmente el fichero `999_invalid_test.sql` en el directorio de migraciones con SQL invalido
2. Llamar `runMigrations(pool, { migrationsDir })`
3. Capturar el error lanzado
4. Verificar que `this_will_fail` NO existe en `pg_tables`
5. Verificar que `999_invalid_test.sql` NO aparece en `_migrations`

**Expected Result:**
- `runMigrations` lanza `Error` con mensaje que contiene `Migration 999_invalid_test.sql failed`
- La tabla `this_will_fail` no existe (ROLLBACK aplicado)
- La entrada no aparece en `_migrations` (transaccion completa revertida)
- El resto de migraciones previas permanecen intactas

**Cleanup:** Eliminar el fichero temporal `999_invalid_test.sql`

---

### 3.3 Roles y Permisos

---

### TC-INFRA-008: El rol app_user existe con los atributos correctos

**Prioridad:** P0
**Precondiciones:**
- Migracion `001_create_roles.sql` aplicada

**Datos de prueba:**
```sql
SELECT rolname, rolsuper, rolinherit, rolbypassrls, rolcreatedb, rolcreaterole, rolcanlogin
FROM pg_catalog.pg_roles
WHERE rolname = 'app_user'
```

**Pasos:**
1. Conectar con superuser
2. Ejecutar la query anterior
3. Verificar cada atributo del rol

**Expected Result:**
- `rolname = 'app_user'`
- `rolsuper = false` (no es superuser)
- `rolinherit = false` (NOINHERIT)
- `rolbypassrls = false` (NOBYPASSRLS - critico para enforcement de RLS)
- `rolcreatedb = false`
- `rolcreaterole = false`
- `rolcanlogin = true` (LOGIN)

**Cleanup:** Ninguno

---

### TC-INFRA-009: app_user tiene permisos CRUD en tablas principales

**Prioridad:** P0
**Precondiciones:**
- Migraciones aplicadas hasta al menos `004_create_agents.sql`
- Tenant de prueba existente

**Datos de prueba:**
```
Tenant de prueba: { id: '00000000-0000-0000-0000-00000000000a', name: 'Test Tenant TC009' }
```

**Pasos:**
1. Crear el tenant de prueba como superuser: `INSERT INTO tenants (id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING`
2. Conectar como `app_user` (usando `SET LOCAL ROLE app_user` en transaccion)
3. Establecer contexto: `SET LOCAL rls.tenant_id = '00000000-0000-0000-0000-00000000000a'`
4. Verificar SELECT: `SELECT * FROM agents WHERE tenant_id = '00000000-0000-0000-0000-00000000000a'`
5. Verificar INSERT: insertar un agente con `tenant_id` correcto
6. Verificar UPDATE: actualizar el campo `status` del agente recien insertado
7. Verificar DELETE: eliminar el agente

**Expected Result:**
- SELECT retorna resultados sin error de permisos
- INSERT retorna la fila insertada sin error
- UPDATE afecta 1 fila sin error
- DELETE afecta 1 fila sin error
- Ningun paso lanza `ERROR: permission denied for table agents`

**Cleanup:** `DELETE FROM tenants WHERE id = '00000000-0000-0000-0000-00000000000a'` como superuser

---

### TC-INFRA-010: app_user no tiene acceso a tabla interna _migrations

**Prioridad:** P1
**Precondiciones:**
- Tabla `_migrations` existente

**Datos de prueba:** Ninguno

**Pasos:**
1. Iniciar transaccion con superuser
2. Ejecutar `SET LOCAL ROLE app_user`
3. Intentar `SELECT * FROM _migrations`

**Expected Result:**
- La query lanza `ERROR: permission denied for table _migrations`
- El rol `app_user` no puede leer ni escribir la tabla de control de migraciones

**Cleanup:** `ROLLBACK` de la transaccion

---

### 3.4 Tablas Particionadas (agent_metrics)

---

### TC-INFRA-011: Tabla agent_metrics es particionada por rango de fecha

**Prioridad:** P1
**Precondiciones:**
- Migracion `011_create_agent_metrics.sql` aplicada

**Datos de prueba:**
```sql
SELECT c.relname, c.relkind
FROM pg_class c
WHERE c.relname = 'agent_metrics'
```

**Pasos:**
1. Consultar `pg_class` para verificar que `agent_metrics` tiene `relkind = 'p'` (partitioned)
2. Consultar `SELECT COUNT(*) FROM pg_class WHERE relname LIKE 'agent_metrics_%'` para contar particiones
3. Verificar que existen particiones para la semana actual

**Expected Result:**
- `relkind = 'p'` para `agent_metrics`
- Al menos 9 particiones existen: 4 semanas atras, semana actual, 4 semanas adelante (formato `agent_metrics_YYYY_MM_DD`)
- La particion de la semana actual existe y acepta inserciones

**Cleanup:** Ninguno

---

### TC-INFRA-012: Insercion en agent_metrics va a la particion correcta

**Prioridad:** P1
**Precondiciones:**
- Migracion `011_create_agent_metrics.sql` aplicada
- Tenant `TENANT_A` y agent de prueba existentes

**Datos de prueba:**
```sql
tenant_id   = 00000000-0000-0000-0000-00000000000a
agent_id    = 10000000-0000-0000-0000-000000000001
metric_name = 'cpu_usage'
metric_value = 75.5
metric_unit = 'percent'
collected_at = NOW()
```

**Pasos:**
1. Como superuser, insertar una metrica con `collected_at = NOW()`
2. Verificar que la fila aparece en `SELECT * FROM agent_metrics WHERE tenant_id = $1`
3. Ejecutar `SELECT tableoid::regclass AS partition_name FROM agent_metrics WHERE tenant_id = $1` para obtener la particion real
4. Verificar que el nombre de particion corresponde a la semana en curso

**Expected Result:**
- La insercion tiene exito sin error `no partition of relation "agent_metrics" found`
- La fila es visible desde la tabla padre `agent_metrics`
- El nombre de particion tiene formato `agent_metrics_YYYY_MM_DD` donde la fecha es el lunes de la semana actual

**Cleanup:** `DELETE FROM agent_metrics WHERE tenant_id = '00000000-0000-0000-0000-00000000000a'`

---

### TC-INFRA-013: Funcion create_metric_partition es idempotente

**Prioridad:** P2
**Precondiciones:**
- Migracion `011_create_agent_metrics.sql` aplicada

**Datos de prueba:**
```sql
week_start = DATE_TRUNC('week', CURRENT_DATE)::DATE
```

**Pasos:**
1. Llamar `SELECT create_metric_partition(DATE_TRUNC('week', CURRENT_DATE)::DATE)`
2. Llamar la misma funcion una segunda vez con la misma fecha
3. Contar las particiones: `SELECT COUNT(*) FROM pg_class WHERE relname LIKE 'agent_metrics_%'`

**Expected Result:**
- La primera llamada retorna sin error
- La segunda llamada retorna sin error (no intenta `CREATE TABLE` que ya existe)
- El numero de particiones es el mismo antes y despues de la segunda llamada

**Cleanup:** Ninguno

---

### TC-INFRA-014: Recuperacion automatica del pool de conexiones tras micro-corte de red

**Prioridad:** P1
**Precondiciones:**
- PostgreSQL 16 corriendo en `localhost:5432`
- Cloud-API corriendo en `http://localhost:3001` con pool de conexiones activo
- Herramienta para simular corte de red (iptables, Docker network disconnect, o `tc netem`)

**Datos de prueba:**
```
DATABASE_URL = postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents
Pool config: { max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 }
Duracion del corte simulado: 5 segundos
```

**Pasos:**
1. Crear `new pg.Pool({ connectionString: DATABASE_URL, max: 10 })` y verificar conectividad inicial con `SELECT 1 AS ping`
2. Simular micro-corte de red hacia PostgreSQL:
   - Docker: `docker network disconnect <network> <postgres-container>`
   - O iptables: `iptables -A OUTPUT -p tcp --dport 5432 -j DROP`
3. Intentar ejecutar `SELECT 1` durante el corte; capturar el error esperado
4. Esperar 5 segundos
5. Restaurar conectividad:
   - Docker: `docker network connect <network> <postgres-container>`
   - O iptables: `iptables -D OUTPUT -p tcp --dport 5432 -j DROP`
6. Esperar 3 segundos para permitir la reconexion del pool
7. Ejecutar `SELECT 1 AS ping` nuevamente a traves del mismo pool (sin reiniciar la API)
8. Ejecutar 5 queries concurrentes para verificar que el pool funciona con multiples conexiones

**Expected Result:**
- Paso 3: la query falla con error de red (`ECONNRESET`, `ECONNREFUSED`, o `connection terminated unexpectedly`)
- Paso 7: la query retorna `[{ ping: 1 }]` exitosamente sin reiniciar el proceso de la API
- Paso 8: las 5 queries concurrentes se completan sin error
- El pool de `pg` reemplaza automaticamente las conexiones muertas con nuevas conexiones al detectar actividad
- No se requiere intervencion manual ni reinicio del servicio

**Cleanup:** Restaurar configuracion de red si no se hizo en paso 5; `pool.end()`

---

## 4. Tests de Row Level Security (RLS)

> **Patron de ejecucion:** Todos los tests de RLS siguen el patron de produccion:
> ```sql
> BEGIN;
> SET LOCAL ROLE app_user;
> SET LOCAL rls.tenant_id = '<uuid>';
> -- query de prueba
> COMMIT;
> ```

### Setup comun para tests de RLS

Antes de ejecutar los tests de esta seccion, insertar como superuser los siguientes datos de prueba (idempotentes con `ON CONFLICT DO NOTHING`):

```sql
-- Tenants
INSERT INTO tenants (id, name) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'Tenant A RLS Test'),
  ('00000000-0000-0000-0000-00000000000b', 'Tenant B RLS Test')
ON CONFLICT (id) DO NOTHING;

-- Agents
INSERT INTO agents (id, tenant_id, name, fingerprint, status) VALUES
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Agent A1', 'fp-rls-a1', 'online'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'Agent B1', 'fp-rls-b1', 'online')
ON CONFLICT (id) DO NOTHING;
```

### Teardown comun para tests de RLS

```sql
DELETE FROM diagnostics WHERE tenant_id IN ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
DELETE FROM approval_requests WHERE tenant_id IN ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
DELETE FROM alerts WHERE tenant_id IN ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
DELETE FROM agent_metrics WHERE tenant_id IN ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
DELETE FROM commands WHERE tenant_id IN ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
DELETE FROM agents WHERE id IN ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
DELETE FROM tenants WHERE id IN ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
```

---

### 4.1 Aislamiento en tabla agents

### TC-INFRA-020: Tenant A solo ve sus propios agents

**Prioridad:** P0
**Precondiciones:** Setup comun de RLS aplicado

**Datos de prueba:**
```
TENANT_A = 00000000-0000-0000-0000-00000000000a
Agent A1 = id: 10000000-0000-0000-0000-000000000001
Agent B1 = id: 10000000-0000-0000-0000-000000000002 (pertenece a TENANT_B)
```

**Pasos:**
1. `BEGIN`
2. `SET LOCAL ROLE app_user`
3. `SET LOCAL rls.tenant_id = '00000000-0000-0000-0000-00000000000a'`
4. `SELECT id, name, tenant_id FROM agents ORDER BY name`
5. `COMMIT`

**Expected Result:**
- Exactamente 1 fila retornada: `Agent A1`
- `Agent B1` no aparece en el resultado
- `tenant_id` de la fila retornada es `00000000-0000-0000-0000-00000000000a`

**Cleanup:** Ver teardown comun de RLS

---

### TC-INFRA-021: INSERT con tenant_id de otro tenant es bloqueado por RLS

**Prioridad:** P0
**Precondiciones:** Setup comun de RLS aplicado

**Datos de prueba:**
```
Session tenant: TENANT_A = 00000000-0000-0000-0000-00000000000a
tenant_id del INSERT: TENANT_B = 00000000-0000-0000-0000-00000000000b (cross-tenant attack)
```

**Pasos:**
1. `BEGIN`
2. `SET LOCAL ROLE app_user`
3. `SET LOCAL rls.tenant_id = '00000000-0000-0000-0000-00000000000a'`
4. Intentar:
   ```sql
   INSERT INTO agents (tenant_id, name, fingerprint, status)
   VALUES ('00000000-0000-0000-0000-00000000000b', 'Rogue Agent', 'fp-rogue', 'online')
   ```
5. `ROLLBACK`

**Expected Result:**
- La operacion lanza error con codigo `42501` (`insufficient_privilege`) o viola la politica RLS (`ERROR: new row violates row-level security policy`)
- Ninguna fila insertada en la BD

**Cleanup:** `ROLLBACK`

---

### TC-INFRA-022: FORCE ROW LEVEL SECURITY activo en todas las tablas multi-tenant

**Prioridad:** P0
**Precondiciones:** Todas las migraciones aplicadas

**Datos de prueba:**
```sql
Tablas a verificar: agents, commands, agent_metrics, alert_rules, alerts,
                    approval_requests, diagnostics, diagnostic_actions,
                    agent_configurations, registration_tokens, scheduled_tasks,
                    prompt_templates, agent_updates
```

**Pasos:**
1. Conectar como superuser
2. Ejecutar:
   ```sql
   SELECT relname, relrowsecurity, relforcerowsecurity
   FROM pg_class
   WHERE relname IN (
     'agents', 'commands', 'agent_metrics', 'alert_rules', 'alerts',
     'approval_requests', 'diagnostics', 'diagnostic_actions',
     'agent_configurations', 'registration_tokens', 'scheduled_tasks',
     'prompt_templates', 'agent_updates'
   )
   ORDER BY relname
   ```

**Expected Result:**
- Para cada tabla listada: `relrowsecurity = true` Y `relforcerowsecurity = true`
- La tabla `tenants` NO tiene RLS (es una tabla de sistema sin `tenant_id`)
- La tabla `_migrations` NO tiene RLS (es una tabla de control interna)
- Ninguna tabla multi-tenant tiene `relforcerowsecurity = false`

**Cleanup:** Ninguno

---

### 4.2 Aislamiento en tabla commands

### TC-INFRA-023: Tenant A no puede ver commands de Tenant B

**Prioridad:** P0
**Precondiciones:**
- Setup comun de RLS aplicado
- Insertar como superuser:
  ```sql
  INSERT INTO commands (id, agent_id, tenant_id, command, status)
  VALUES
    ('c0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
     '00000000-0000-0000-0000-00000000000a', 'echo tenant_a', 'pending'),
    ('c0000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002',
     '00000000-0000-0000-0000-00000000000b', 'echo tenant_b', 'pending')
  ON CONFLICT DO NOTHING
  ```

**Datos de prueba:**
```
TENANT_A session context
Comando A: id c0000000-0000-0000-0000-000000000001
Comando B: id c0000000-0000-0000-0000-000000000002 (debe ser invisible)
```

**Pasos:**
1. `BEGIN`
2. `SET LOCAL ROLE app_user`
3. `SET LOCAL rls.tenant_id = '00000000-0000-0000-0000-00000000000a'`
4. `SELECT id, command, tenant_id FROM commands ORDER BY command`
5. `COMMIT`

**Expected Result:**
- Exactamente 1 fila: `{ command: 'echo tenant_a', tenant_id: TENANT_A }`
- El comando `echo tenant_b` no aparece
- No hay error de SQL

**Cleanup:** `DELETE FROM commands WHERE id IN ('c0000000-...001', 'c0000000-...002')` como superuser

---

### TC-INFRA-024: Idempotency key es unica por tenant (no cross-tenant)

**Prioridad:** P1
**Precondiciones:**
- Setup comun de RLS aplicado
- Insertar un command con `idempotency_key = 'idem-key-001'` para `TENANT_A`

**Datos de prueba:**
```
TENANT_A: idempotency_key = 'idem-key-001' (ya existe)
TENANT_B: idempotency_key = 'idem-key-001' (debe permitirse - diferente tenant)
```

**Pasos:**
1. Como superuser, insertar command con `idempotency_key = 'idem-key-001'` para `TENANT_A`
2. Intentar insertar otro command con la misma `idempotency_key = 'idem-key-001'` para `TENANT_A` - debe fallar
3. Intentar insertar un command con `idempotency_key = 'idem-key-001'` para `TENANT_B` - debe tener exito

**Expected Result:**
- Paso 1: exito
- Paso 2: falla con `ERROR: duplicate key value violates unique constraint "uq_commands_tenant_idempotency"`
- Paso 3: exito (la restriccion es `(tenant_id, idempotency_key)`, no solo `idempotency_key`)

**Cleanup:** `DELETE FROM commands WHERE idempotency_key = 'idem-key-001'`

---

### 4.3 Aislamiento en tabla agent_metrics

### TC-INFRA-025: Metricas de Tenant A son invisibles para Tenant B

**Prioridad:** P0
**Precondiciones:**
- Setup comun de RLS aplicado
- Insertar como superuser metricas para ambos tenants:
  ```sql
  INSERT INTO agent_metrics (tenant_id, agent_id, metric_name, metric_value, metric_unit, collected_at)
  VALUES
    ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001',
     'cpu_usage', 80.0, 'percent', NOW()),
    ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000002',
     'cpu_usage', 45.0, 'percent', NOW())
  ```

**Datos de prueba:**
```
Session: TENANT_B
Metrica esperada: cpu_usage = 45.0 (propia de TENANT_B)
Metrica ajena: cpu_usage = 80.0 (debe ser invisible)
```

**Pasos:**
1. `BEGIN`
2. `SET LOCAL ROLE app_user`
3. `SET LOCAL rls.tenant_id = '00000000-0000-0000-0000-00000000000b'`
4. `SELECT metric_name, metric_value, tenant_id FROM agent_metrics ORDER BY metric_value`
5. `COMMIT`

**Expected Result:**
- Exactamente 1 fila: `{ metric_name: 'cpu_usage', metric_value: 45.0, tenant_id: TENANT_B }`
- La metrica con `metric_value = 80.0` de TENANT_A no aparece

**Cleanup:** `DELETE FROM agent_metrics WHERE tenant_id IN (TENANT_A, TENANT_B)` como superuser

---

### 4.4 Aislamiento en tabla alerts

### TC-INFRA-026: Alertas de Tenant A no son visibles para Tenant B

**Prioridad:** P0
**Precondiciones:**
- Setup comun de RLS aplicado
- Insertar como superuser una `alert_rule` y una `alert` para cada tenant

**Datos de prueba:**
```sql
-- Prerequisito: insertar alert_rules para cada tenant primero
INSERT INTO alert_rules (id, tenant_id, agent_id, name, metric_name, operator, threshold_value, severity)
VALUES
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   '10000000-0000-0000-0000-000000000001', 'CPU High A', 'cpu_usage', '>', 90.0, 'critical'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b',
   '10000000-0000-0000-0000-000000000002', 'CPU High B', 'cpu_usage', '>', 90.0, 'critical')
ON CONFLICT DO NOTHING;

-- Insertar alerts para cada tenant
INSERT INTO alerts (id, tenant_id, agent_id, rule_id, metric_name, metric_value, message)
VALUES
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   '10000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001',
   'cpu_usage', 95.0, 'CPU critico en Tenant A'),
  ('b0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b',
   '10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002',
   'cpu_usage', 92.0, 'CPU critico en Tenant B')
ON CONFLICT DO NOTHING;
```

**Pasos:**
1. `BEGIN`
2. `SET LOCAL ROLE app_user`
3. `SET LOCAL rls.tenant_id = '00000000-0000-0000-0000-00000000000a'`
4. `SELECT id, message, tenant_id FROM alerts ORDER BY message`
5. `COMMIT`

**Expected Result:**
- Exactamente 1 fila con `message = 'CPU critico en Tenant A'`
- La alerta de Tenant B no aparece

**Cleanup:** `DELETE FROM alerts WHERE tenant_id IN (TENANT_A, TENANT_B)` y `DELETE FROM alert_rules WHERE tenant_id IN (TENANT_A, TENANT_B)` como superuser

---

### 4.5 Aislamiento en tabla approval_requests

### TC-INFRA-027: Solicitudes de aprobacion son aisladas por tenant

**Prioridad:** P0
**Precondiciones:**
- Setup comun de RLS aplicado
- Insertar como superuser:
  ```sql
  INSERT INTO approval_requests (id, agent_id, tenant_id, action, risk_level, timeout_at)
  VALUES
    ('d0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
     '00000000-0000-0000-0000-00000000000a', 'restart service nginx', 'medium', NOW() + INTERVAL '1 hour'),
    ('d0000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002',
     '00000000-0000-0000-0000-00000000000b', 'delete temp files', 'low', NOW() + INTERVAL '1 hour')
  ON CONFLICT DO NOTHING
  ```

**Datos de prueba:**
```
Session: TENANT_A
approval_request esperado: 'restart service nginx' (propio de TENANT_A)
approval_request ajeno: 'delete temp files' (debe ser invisible)
```

**Pasos:**
1. `BEGIN`
2. `SET LOCAL ROLE app_user`
3. `SET LOCAL rls.tenant_id = '00000000-0000-0000-0000-00000000000a'`
4. `SELECT id, action, tenant_id FROM approval_requests ORDER BY action`
5. `COMMIT`

**Expected Result:**
- Exactamente 1 fila con `action = 'restart service nginx'` y `tenant_id = TENANT_A`
- La solicitud `delete temp files` de Tenant B no aparece

**Cleanup:** `DELETE FROM approval_requests WHERE id IN ('d0000000-...001', 'd0000000-...002')` como superuser

---

### 4.6 Aislamiento en tabla diagnostics

### TC-INFRA-028: Diagnosticos de un tenant son invisibles para otro

**Prioridad:** P0
**Precondiciones:**
- Setup comun de RLS aplicado
- Insertar como superuser:
  ```sql
  INSERT INTO diagnostics (id, tenant_id, agent_id, trigger, status)
  VALUES
    ('e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
     '10000000-0000-0000-0000-000000000001', 'manual', 'completed'),
    ('e0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b',
     '10000000-0000-0000-0000-000000000002', 'alert', 'pending')
  ON CONFLICT DO NOTHING
  ```

**Datos de prueba:**
```
Session: TENANT_B
diagnostico esperado: trigger='alert', status='pending' (propio de TENANT_B)
diagnostico ajeno: trigger='manual', status='completed' (debe ser invisible)
```

**Pasos:**
1. `BEGIN`
2. `SET LOCAL ROLE app_user`
3. `SET LOCAL rls.tenant_id = '00000000-0000-0000-0000-00000000000b'`
4. `SELECT id, trigger, status, tenant_id FROM diagnostics ORDER BY trigger`
5. `COMMIT`

**Expected Result:**
- Exactamente 1 fila con `trigger = 'alert'` y `tenant_id = TENANT_B`
- El diagnostico de Tenant A con `trigger = 'manual'` no aparece

**Cleanup:** `DELETE FROM diagnostics WHERE tenant_id IN (TENANT_A, TENANT_B)` como superuser

---

### 4.7 Comportamiento sin contexto de tenant

### TC-INFRA-029: Sin SET LOCAL rls.tenant_id, app_user no ve ningun registro

**Prioridad:** P0
**Precondiciones:**
- Datos de prueba en tabla `agents` para TENANT_A y TENANT_B

**Datos de prueba:** Ninguno adicional

**Pasos:**
1. Conectar como superuser
2. `BEGIN`
3. `SET LOCAL ROLE app_user`
4. **No ejecutar** `SET LOCAL rls.tenant_id`
5. `SELECT * FROM agents`
6. `COMMIT`

**Expected Result:**
- La query retorna 0 filas
- El motivo: `NULLIF(current_setting('rls.tenant_id', true), '')::uuid` retorna NULL, que nunca iguala ningun `tenant_id` real
- No hay error de SQL, solo resultado vacio

**Cleanup:** `ROLLBACK`

---

### TC-INFRA-030: rls.tenant_id con UUID invalido lanza error

**Prioridad:** P1
**Precondiciones:** Datos de prueba en tabla `agents`

**Datos de prueba:**
```
rls.tenant_id invalido: 'not-a-valid-uuid'
```

**Pasos:**
1. `BEGIN`
2. `SET LOCAL ROLE app_user`
3. `SET LOCAL rls.tenant_id = 'not-a-valid-uuid'`
4. Intentar `SELECT * FROM agents`
5. `ROLLBACK`

**Expected Result:**
- La query en el paso 4 lanza `ERROR: invalid input syntax for type uuid: "not-a-valid-uuid"`
- La aplicacion debe validar el formato UUID antes de establecer el contexto RLS

**Cleanup:** `ROLLBACK`

---

## 5. Tests de Azure Service Bus

### 5.1 Existencia de Topics y Subscriptions

---

### TC-INFRA-040: Todos los topics esperados existen en el namespace

**Prioridad:** P0
**Precondiciones:**
- `AZURE_SERVICEBUS_CONNECTION_STRING` configurado y accesible
- Namespace de Service Bus con SKU Standard o Premium

**Datos de prueba:**
```
Topics esperados:
  - agent-registration
  - agent-heartbeat
  - agent-commands
  - agent-metrics
  - agent-responses
```

**Pasos:**
1. Crear `ServiceBusAdministrationClient` con la connection string
2. Para cada topic en la lista, llamar `adminClient.getTopic('<topic-name>')`
3. Verificar que ninguna llamada lanza `RestError` con codigo `404`

**Expected Result:**
- Los 5 topics existen y `getTopic()` retorna un objeto `TopicProperties` para cada uno
- Ninguna llamada retorna error 404 (`MessagingEntityNotFoundError`)

**Cleanup:** Ninguno (operaciones de lectura)

---

### TC-INFRA-041: Todas las subscriptions esperadas existen

**Prioridad:** P0
**Precondiciones:**
- Topics existentes (TC-INFRA-040 pasado)

**Datos de prueba:**
```
Subscriptions esperadas:
  agent-registration    -> cloud-registration-handler (maxDeliveryCount: 5)
  agent-heartbeat       -> cloud-heartbeat-handler    (maxDeliveryCount: 3)
  agent-commands        -> agent-commands-handler     (maxDeliveryCount: 10)
  agent-metrics         -> cloud-metrics-handler      (maxDeliveryCount: 3)
  agent-responses       -> cloud-response-handler     (maxDeliveryCount: 5)
  agent-responses       -> agent-response-handler     (maxDeliveryCount: 5)
```

**Pasos:**
1. Crear `ServiceBusAdministrationClient`
2. Para cada par (topic, subscription), llamar `adminClient.getSubscription(topicName, subscriptionName)`
3. Verificar las propiedades de cada subscription: `maxDeliveryCount` y `deadLetteringOnMessageExpiration`

**Expected Result:**
- Las 6 subscriptions existen
- `maxDeliveryCount` coincide con los valores definidos en `topology.ts`
- Ningun `getSubscription` lanza `RestError 404`

**Cleanup:** Ninguno

---

### TC-INFRA-042: Provisioner crea topologia idempotentemente

**Prioridad:** P1
**Precondiciones:**
- `AZURE_SERVICEBUS_CONNECTION_STRING` configurado

**Datos de prueba:**
```typescript
import { TOPOLOGY } from '../infra/service-bus/topology.js';
// Provisioner usa TOPOLOGY para crear todos los recursos
```

**Pasos:**
1. Ejecutar el provisioner por primera vez: todos los topics y subscriptions se crean
2. Ejecutar el provisioner por segunda vez sin modificar la topologia
3. Verificar que no se lanzan errores en ninguna de las dos ejecuciones

**Expected Result:**
- Primera ejecucion: recursos creados exitosamente
- Segunda ejecucion: no lanza `MessagingEntityAlreadyExistsError`; el provisioner detecta que ya existen y los omite
- El estado final del namespace es identico al esperado segun `TOPOLOGY`

**Cleanup:** Ninguno (los topics/subscriptions son infraestructura compartida del entorno de tests)

---

### 5.2 Envio y Recepcion de Mensajes

---

### TC-INFRA-043: Enviar y recibir mensaje en topic agent-registration

**Prioridad:** P0
**Precondiciones:**
- Topic `agent-registration` y subscription `cloud-registration-handler` existentes

**Datos de prueba:**
```json
{
  "body": {
    "type": "agent-registration",
    "tenantId": "00000000-0000-0000-0000-00000000000a",
    "fingerprint": "fp-test-infra-043",
    "hostname": "test-host-infra",
    "version": "1.0.0-test"
  },
  "contentType": "application/json",
  "messageId": "test-infra-043-<timestamp>"
}
```

**Pasos:**
1. Crear `ServiceBusClient` con la connection string
2. Crear sender para topic `agent-registration`
3. Enviar el mensaje con `sender.sendMessages(message)`
4. Crear receiver para subscription `cloud-registration-handler` con `receiveMode: 'peekLock'`
5. Llamar `receiver.receiveMessages(1, { maxWaitTimeInMs: 10000 })`
6. Completar el mensaje con `receiver.completeMessage(message)`
7. Cerrar sender y receiver

**Expected Result:**
- El mensaje se envia sin error
- El receiver retorna exactamente 1 mensaje dentro de 10 segundos
- El cuerpo del mensaje recibido contiene `fingerprint: 'fp-test-infra-043'`
- El `messageId` coincide con el enviado
- `completeMessage` no lanza error

**Cleanup:** Completar el mensaje recibido (ya hecho en paso 6)

---

### TC-INFRA-044: Enviar y recibir mensaje en topic agent-heartbeat

**Prioridad:** P0
**Precondiciones:**
- Topic `agent-heartbeat` y subscription `cloud-heartbeat-handler` existentes

**Datos de prueba:**
```json
{
  "body": {
    "type": "heartbeat",
    "agentId": "10000000-0000-0000-0000-000000000001",
    "tenantId": "00000000-0000-0000-0000-00000000000a",
    "timestamp": "<ISO 8601>",
    "status": "online"
  },
  "contentType": "application/json",
  "messageId": "test-infra-044-<timestamp>"
}
```

**Pasos:**
1. Crear sender para `agent-heartbeat`
2. Enviar el mensaje
3. Crear receiver para `cloud-heartbeat-handler` con `receiveMode: 'peekLock'`
4. Recibir con timeout de 10 segundos
5. Verificar cuerpo
6. Completar mensaje

**Expected Result:**
- Mensaje recibido en <= 10 segundos
- `body.type === 'heartbeat'`
- `body.agentId === '10000000-0000-0000-0000-000000000001'`

**Cleanup:** Completar mensaje (paso 6)

---

### TC-INFRA-045: TTL de mensajes es respetado (mensaje expira)

**Prioridad:** P2
**Precondiciones:**
- Topic `agent-heartbeat` disponible (TTL configurado en 2 minutos, pero el test usa TTL custom corto)

**Datos de prueba:**
```json
{
  "body": { "type": "test-ttl-expiry" },
  "timeToLive": 3000,
  "messageId": "test-infra-045-<timestamp>"
}
```

**Pasos:**
1. Crear sender para `agent-heartbeat`
2. Enviar mensaje con `timeToLive: 3000` (3 segundos)
3. Esperar 5 segundos: `await new Promise(r => setTimeout(r, 5000))`
4. Intentar recibir el mensaje con timeout de 2 segundos: `receiver.receiveMessages(1, { maxWaitTimeInMs: 2000 })`

**Expected Result:**
- El receiver retorna 0 mensajes (el mensaje ha expirado)
- Si `deadLetteringOnMessageExpiration` esta habilitado, el mensaje aparece en la dead-letter queue
- No hay error de conexion

**Cleanup:** Purgar dead-letter queue si el mensaje aparecio alli

---

### 5.3 Dead-Letter Queues

---

### TC-INFRA-046: Mensaje va a dead-letter tras superar maxDeliveryCount

**Prioridad:** P1
**Precondiciones:**
- Topic `agent-metrics` con subscription `cloud-metrics-handler` (maxDeliveryCount: 3)

**Datos de prueba:**
```json
{
  "body": { "type": "test-dlq", "value": "will-fail-processing" },
  "messageId": "test-infra-046-<timestamp>"
}
```

**Pasos:**
1. Enviar el mensaje al topic `agent-metrics`
2. En un bucle de 3 iteraciones:
   a. Recibir el mensaje en modo `peekLock`
   b. Llamar `receiver.abandonMessage(message)` para forzar re-delivery
3. Intentar recibir una 4a vez de la subscription normal: `receiver.receiveMessages(1, { maxWaitTimeInMs: 3000 })`
4. Crear receiver apuntando a `agent-metrics/$DeadLetterQueue`
5. Recibir mensaje de dead-letter
6. Verificar que el mensaje es el mismo enviado en el paso 1

**Expected Result:**
- Paso 3: 0 mensajes en subscription normal (ya paso a DLQ)
- Paso 5: 1 mensaje en dead-letter queue
- El `messageId` del mensaje en DLQ coincide con el del paso 1
- `deadLetterReason` contiene `MaxDeliveryCountExceeded`

**Cleanup:** Completar el mensaje de la dead-letter queue

---

### TC-INFRA-047: Dead-letter queue es accesible y legible

**Prioridad:** P1
**Precondiciones:**
- Topic `agent-commands` con subscription `agent-commands-handler` disponible

**Datos de prueba:**
```
DLQ path: agent-commands/Subscriptions/agent-commands-handler/$DeadLetterQueue
```

**Pasos:**
1. Crear `ServiceBusClient`
2. Crear receiver para la dead-letter sub-queue:
   ```typescript
   client.createReceiver('agent-commands', 'agent-commands-handler', {
     subQueueType: 'deadLetter',
     receiveMode: 'peekLock'
   })
   ```
3. Llamar `receiver.peekMessages(10)` (no-destructive peek)
4. Registrar cuantos mensajes hay actualmente en la DLQ

**Expected Result:**
- La operacion de peek no lanza error
- Retorna un array (posiblemente vacio si la DLQ esta limpia)
- El receiver se crea y cierra sin error de autenticacion

**Cleanup:** `receiver.close()`

---

### 5.4 Resiliencia de Conexion

---

### TC-INFRA-048: Connection string invalido produce error inmediato

**Prioridad:** P1
**Precondiciones:** Ninguna

**Datos de prueba:**
```
INVALID_CONNECTION_STRING = 'Endpoint=sb://nonexistent-namespace.servicebus.windows.net/;SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=invalid=='
```

**Pasos:**
1. Crear `ServiceBusClient` con la connection string invalida
2. Crear sender para `agent-registration`
3. Intentar `sender.sendMessages({ body: { test: true } })`
4. Capturar el error

**Expected Result:**
- La operacion lanza un error dentro de 30 segundos
- El error es de tipo `ServiceBusError` o `RestError` con codigo relacionado a autenticacion o namespace no encontrado
- El mensaje de error es descriptivo (no un timeout silencioso)

**Cleanup:** `sender.close()`, `client.close()`

---

### TC-INFRA-049: Reconexion automatica tras interrupcion de red

**Prioridad:** P2
**Precondiciones:**
- `AZURE_SERVICEBUS_CONNECTION_STRING` valido
- Acceso de red al namespace de Service Bus

**Datos de prueba:**
```
Duracion de interrupcion simulada: 5 segundos
Topic de prueba: agent-heartbeat
```

**Pasos:**
1. Crear `ServiceBusClient` y establecer una conexion activa
2. Enviar un mensaje de prueba para confirmar conectividad inicial
3. Simular interrupcion (bloquear temporalmente con firewall o deshabilitar interfaz de red brevemente, segun entorno)
4. Esperar 5 segundos
5. Restaurar conectividad
6. Intentar enviar otro mensaje
7. Medir tiempo de recuperacion

**Expected Result:**
- El SDK de Azure Service Bus reintenta la conexion automaticamente
- El segundo mensaje se envia exitosamente en <= 60 segundos tras restaurar la red
- No se pierde el primer mensaje (ya fue entregado antes de la interrupcion)

**Cleanup:** Completar mensajes de prueba

> **Nota:** Este test puede requerir permisos de red en el entorno CI/CD. Puede ejecutarse como test manual en entornos de staging.

---

### TC-INFRA-050: Backpressure - envio masivo de 10,000 metricas en 1 segundo

**Prioridad:** P2
**Precondiciones:**
- Topic `agent-metrics` y subscription `cloud-metrics-handler` existentes
- `AZURE_SERVICEBUS_CONNECTION_STRING` configurado con namespace de SKU Standard o Premium
- Tenant y agente de prueba existentes en la BD

**Datos de prueba:**
```
Topic: agent-metrics
Subscription: cloud-metrics-handler
Numero de mensajes: 10,000
Ventana de envio: 1 segundo
Tamano promedio por mensaje: ~200 bytes

Mensaje tipo:
{
  "body": {
    "type": "metric",
    "tenantId": "00000000-0000-0000-0000-00000000000a",
    "agentId": "10000000-0000-0000-0000-000000000001",
    "metricName": "cpu_usage",
    "metricValue": <random 0-100>,
    "metricUnit": "percent",
    "collectedAt": "<ISO 8601>"
  },
  "contentType": "application/json",
  "messageId": "test-infra-050-<index>-<timestamp>"
}
```

**Pasos:**
1. Crear `ServiceBusClient` con la connection string
2. Crear sender para topic `agent-metrics`
3. Preparar un batch de 10,000 mensajes con `sender.createMessageBatch()`, particionando en sub-batches si un solo batch excede el limite de tamano
4. Registrar timestamp de inicio: `const start = Date.now()`
5. Enviar todos los batches concurrentemente con `Promise.all([sender.sendMessages(batch1), sender.sendMessages(batch2), ...])`
6. Registrar timestamp de fin: `const elapsed = Date.now() - start`
7. Crear receiver para subscription `cloud-metrics-handler` con `receiveMode: 'peekLock'`
8. Consumir mensajes en bucle con `receiver.receiveMessages(100, { maxWaitTimeInMs: 5000 })` hasta que no queden mas mensajes (timeout de 60 segundos total)
9. Contar el total de mensajes recibidos
10. Verificar el estado de la subscription tras consumo: `adminClient.getSubscriptionRuntimeProperties('agent-metrics', 'cloud-metrics-handler')`

**Expected Result:**
- Paso 5: todos los batches se envian sin error `ServiceBusError` de tipo `QuotaExceeded` o `ServiceBusy`
- Paso 6: el envio total se completa en menos de 10 segundos (envio por batches paralelizados)
- Paso 9: el total de mensajes recibidos es exactamente 10,000 (cero perdida de mensajes)
- Paso 10: `activeMessageCount = 0` y `deadLetterMessageCount = 0` tras consumo completo
- El namespace de Service Bus no reporta throttling excesivo en las metricas de Azure Monitor
- La API Cloud no muestra degradacion en sus health checks durante la prueba

**Cleanup:** Completar todos los mensajes recibidos; purgar dead-letter queue si algun mensaje llego alli

> **Nota:** Si el namespace es SKU Basic/Standard, puede haber throttling a partir de cierto volumen. Para resultados optimos, usar SKU Premium con Messaging Units >= 1. En entorno CI/CD, considerar reducir a 1,000 mensajes si el namespace es compartido.

---

## 6. Tests de Health Check Endpoints

> **Base URL:** `http://localhost:3001`
> Todos los tests asumen que Cloud-API esta corriendo antes de ejecutarse.

---

### 6.1 Estado saludable

### TC-INFRA-060: GET /health retorna 200 con estado ok

**Prioridad:** P0
**Precondiciones:**
- Cloud-API corriendo en `http://localhost:3001`
- PostgreSQL disponible y con migraciones aplicadas
- Azure Service Bus accesible

**Datos de prueba:**
```http
GET http://localhost:3001/health
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" http://localhost:3001/health
   ```
2. Extraer el HTTP status code
3. Parsear el cuerpo JSON

**Expected Result:**
- HTTP status: `200 OK`
- Content-Type: `application/json`
- Body:
  ```json
  { "status": "ok" }
  ```
- Tiempo de respuesta: < 2 segundos

**Cleanup:** Ninguno

---

### TC-INFRA-061: GET /health/live retorna 200 (liveness probe)

**Prioridad:** P0
**Precondiciones:**
- Cloud-API corriendo
- No requiere dependencias externas (liveness solo verifica que el proceso esta vivo)

**Datos de prueba:**
```http
GET http://localhost:3001/health/live
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" http://localhost:3001/health/live
   ```
2. Extraer status code y body

**Expected Result:**
- HTTP status: `200 OK`
- Body contiene `"status": "alive"` o equivalente indicando proceso activo
- Tiempo de respuesta: < 500ms (probe de Kubernetes debe ser rapido)

**Cleanup:** Ninguno

---

### TC-INFRA-062: GET /health/ready retorna 200 cuando todas las dependencias estan OK

**Prioridad:** P0
**Precondiciones:**
- Cloud-API corriendo
- PostgreSQL disponible y respondiendiendo
- Azure Service Bus namespace accesible
- Azure OpenAI endpoint accesible

**Datos de prueba:**
```http
GET http://localhost:3001/health/ready
```

**Pasos:**
1. Verificar que todas las dependencias estan activas
2. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" http://localhost:3001/health/ready
   ```
3. Parsear la respuesta completa

**Expected Result:**
- HTTP status: `200 OK`
- Body contiene los checks de cada dependencia con estado `ok` o `healthy`:
  ```json
  {
    "status": "ready",
    "checks": {
      "database": "ok",
      "serviceBus": "ok",
      "openai": "ok"
    }
  }
  ```
- Cada check individual reporta el estado de la dependencia

**Cleanup:** Ninguno

---

### 6.2 Degradado con DB caida

### TC-INFRA-063: GET /health/ready retorna 503 cuando PostgreSQL esta caido

**Prioridad:** P0
**Precondiciones:**
- Cloud-API corriendo con configuracion valida
- PostgreSQL **no disponible** (simular deteniendo el contenedor: `docker stop it-agents-postgres` o apuntando a host invalido)

**Datos de prueba:**
```
Configuracion: DATABASE_URL apunta a host que no responde
Timeout de conexion configurado en pool: 3000ms
```

**Pasos:**
1. Detener PostgreSQL o reiniciar Cloud-API con `DATABASE_URL` invalida
2. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" http://localhost:3001/health/ready
   ```
3. Verificar status code y detalle del error

**Expected Result:**
- HTTP status: `503 Service Unavailable`
- Body contiene indicacion de que la BD esta degradada:
  ```json
  {
    "status": "degraded",
    "checks": {
      "database": "error",
      "error": "Connection refused"
    }
  }
  ```
- El endpoint `/health/live` **sigue retornando 200** (el proceso esta vivo, solo la DB falla)

**Cleanup:** Restaurar PostgreSQL y reiniciar Cloud-API

---

### TC-INFRA-064: GET /health retorna degraded cuando la conexion a BD supera el timeout

**Prioridad:** P1
**Precondiciones:**
- Cloud-API corriendo
- PostgreSQL respondiendo pero con alta latencia (> 5 segundos) o paquetes descartados

**Datos de prueba:**
```
Latencia simulada: > 5000ms (usando tc netem o similar en entorno controlado)
```

**Pasos:**
1. Simular latencia alta en la conexion a PostgreSQL
2. Ejecutar:
   ```bash
   curl -s --max-time 30 http://localhost:3001/health
   ```
3. Medir tiempo de respuesta del health check

**Expected Result:**
- El health check responde dentro de un timeout razonable (< 10 segundos)
- Retorna status `degraded` en vez de colgar indefinidamente
- HTTP status: `503` o `200` con `status: degraded`

**Cleanup:** Restaurar configuracion de red

---

### 6.3 Degradado con Service Bus caido

### TC-INFRA-065: GET /health/ready indica degradado cuando Service Bus no es accesible

**Prioridad:** P0
**Precondiciones:**
- Cloud-API corriendo
- PostgreSQL disponible
- `AZURE_SERVICEBUS_CONNECTION_STRING` invalida o namespace no accesible

**Datos de prueba:**
```bash
# Arrancar Cloud-API con SB invalido:
AZURE_SERVICEBUS_CONNECTION_STRING="Endpoint=sb://nonexistent.servicebus.windows.net/;SharedAccessKeyName=test;SharedAccessKey=invalid==" \
  node dist/main.js
```

**Pasos:**
1. Iniciar Cloud-API con `AZURE_SERVICEBUS_CONNECTION_STRING` invalida
2. Esperar que el proceso intente conectar (timeout inicial)
3. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" http://localhost:3001/health/ready
   ```

**Expected Result:**
- HTTP status: `503`
- Body indica que el check de `serviceBus` fallo:
  ```json
  {
    "status": "degraded",
    "checks": {
      "database": "ok",
      "serviceBus": "error"
    }
  }
  ```
- El check de `database` sigue reportando `ok`

**Cleanup:** Reiniciar Cloud-API con configuracion valida

---

### 6.4 Degradado con Azure OpenAI caido

### TC-INFRA-066: GET /health/ready indica degradado cuando Azure OpenAI no es accesible

**Prioridad:** P1
**Precondiciones:**
- Cloud-API corriendo
- PostgreSQL y Service Bus disponibles
- `AZURE_OPENAI_ENDPOINT` apuntando a URL invalida o no accesible

**Datos de prueba:**
```bash
AZURE_OPENAI_ENDPOINT="https://nonexistent-openai.openai.azure.com/" \
AZURE_OPENAI_API_KEY="invalid-key-0000000000000000" \
AZURE_OPENAI_DEPLOYMENT="gpt-4o"
```

**Pasos:**
1. Iniciar Cloud-API con endpoint de OpenAI invalido
2. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" http://localhost:3001/health/ready
   ```

**Expected Result:**
- HTTP status: `503` (o `200` con `status: degraded` segun la politica de degradacion del servicio)
- Body indica fallo en el check de OpenAI:
  ```json
  {
    "status": "degraded",
    "checks": {
      "database": "ok",
      "serviceBus": "ok",
      "openai": "error"
    }
  }
  ```
- Los checks de `database` y `serviceBus` siguen reportando `ok`

**Cleanup:** Reiniciar Cloud-API con configuracion valida de OpenAI

---

### TC-INFRA-067: Health checks incluyen tiempo de respuesta de cada dependencia

**Prioridad:** P2
**Precondiciones:**
- Cloud-API corriendo en estado completamente saludable

**Datos de prueba:**
```http
GET http://localhost:3001/health/ready
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s http://localhost:3001/health/ready | jq .
   ```
2. Verificar que el body contiene tiempos de respuesta por dependencia

**Expected Result:**
- El body incluye `latencyMs` o `responseTimeMs` para cada check:
  ```json
  {
    "status": "ready",
    "checks": {
      "database": { "status": "ok", "latencyMs": 5 },
      "serviceBus": { "status": "ok", "latencyMs": 120 },
      "openai": { "status": "ok", "latencyMs": 350 }
    },
    "uptimeSeconds": 3600
  }
  ```
- `latencyMs` de base de datos es tipicamente < 50ms en entorno local
- `latencyMs` de Service Bus y OpenAI varia segun red (Azure)

**Cleanup:** Ninguno

---

## 7. Tests de Azure OpenAI Connectivity

---

### TC-INFRA-070: Validacion del endpoint de Azure OpenAI

**Prioridad:** P1
**Precondiciones:**
- `AZURE_OPENAI_ENDPOINT` configurado con URL valida
- `AZURE_OPENAI_API_KEY` configurado con clave valida

**Datos de prueba:**
```
AZURE_OPENAI_ENDPOINT = https://<resource>.openai.azure.com/
AZURE_OPENAI_API_KEY = <api-key>
Endpoint de prueba: GET <AZURE_OPENAI_ENDPOINT>/openai/deployments?api-version=2024-02-01
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" \
     -H "api-key: $AZURE_OPENAI_API_KEY" \
     "${AZURE_OPENAI_ENDPOINT}/openai/deployments?api-version=2024-02-01"
   ```
2. Parsear la respuesta JSON
3. Verificar que el endpoint responde

**Expected Result:**
- HTTP status: `200 OK`
- Body es un JSON con lista de deployments: `{ "data": [...] }`
- No se retorna status `401 Unauthorized` ni `403 Forbidden`

**Cleanup:** Ninguno

---

### TC-INFRA-071: Deployment configurado esta disponible y accesible

**Prioridad:** P1
**Precondiciones:**
- `AZURE_OPENAI_ENDPOINT` y `AZURE_OPENAI_API_KEY` validos
- `AZURE_OPENAI_DEPLOYMENT` configurado con nombre de deployment existente

**Datos de prueba:**
```bash
ENDPOINT="${AZURE_OPENAI_ENDPOINT}/openai/deployments/${AZURE_OPENAI_DEPLOYMENT}/chat/completions?api-version=2024-02-01"
PAYLOAD='{"messages": [{"role": "user", "content": "Say OK"}], "max_tokens": 5}'
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" \
     -X POST \
     -H "Content-Type: application/json" \
     -H "api-key: $AZURE_OPENAI_API_KEY" \
     -d "$PAYLOAD" \
     "$ENDPOINT"
   ```
2. Verificar status code
3. Parsear el body de respuesta
4. Extraer el contenido del primer choice

**Expected Result:**
- HTTP status: `200 OK`
- Body contiene estructura de chat completion:
  ```json
  {
    "id": "chatcmpl-...",
    "object": "chat.completion",
    "choices": [
      {
        "message": { "role": "assistant", "content": "..." },
        "finish_reason": "stop"
      }
    ],
    "usage": { "prompt_tokens": ..., "completion_tokens": ..., "total_tokens": ... }
  }
  ```
- `finish_reason` es `stop` o `length`

**Cleanup:** Ninguno

---

### TC-INFRA-072: API key invalida retorna 401

**Prioridad:** P1
**Precondiciones:**
- `AZURE_OPENAI_ENDPOINT` valido y accesible

**Datos de prueba:**
```
api-key invalida: 'invalid-key-00000000000000000000000000000000'
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" \
     -H "api-key: invalid-key-00000000000000000000000000000000" \
     "${AZURE_OPENAI_ENDPOINT}/openai/deployments?api-version=2024-02-01"
   ```

**Expected Result:**
- HTTP status: `401 Unauthorized`
- Body contiene error descriptivo:
  ```json
  {
    "error": {
      "code": "401",
      "message": "Access denied due to invalid subscription key..."
    }
  }
  ```

**Cleanup:** Ninguno

---

### TC-INFRA-073: Deployment inexistente retorna 404

**Prioridad:** P2
**Precondiciones:**
- `AZURE_OPENAI_ENDPOINT` y `AZURE_OPENAI_API_KEY` validos

**Datos de prueba:**
```
deployment_name: 'nonexistent-deployment-xyz'
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -w "\n%{http_code}" \
     -X POST \
     -H "Content-Type: application/json" \
     -H "api-key: $AZURE_OPENAI_API_KEY" \
     -d '{"messages": [{"role": "user", "content": "test"}], "max_tokens": 5}' \
     "${AZURE_OPENAI_ENDPOINT}/openai/deployments/nonexistent-deployment-xyz/chat/completions?api-version=2024-02-01"
   ```

**Expected Result:**
- HTTP status: `404 Not Found`
- Body contiene error indicando que el deployment no existe

**Cleanup:** Ninguno

---

## 8. Tests de Docker Compose

---

### TC-INFRA-080: Contenedor de PostgreSQL arranca correctamente con Docker Compose

**Prioridad:** P0
**Precondiciones:**
- Docker y Docker Compose instalados
- Fichero `docker-compose.yml` en la raiz del proyecto con servicio `postgres`
- Puerto 5432 no ocupado

**Datos de prueba:**
```bash
# Comando de arranque:
docker compose up -d postgres

# Verificacion:
docker compose ps postgres
```

**Pasos:**
1. Ejecutar `docker compose up -d postgres`
2. Esperar hasta 30 segundos que el health check interno del contenedor pase
3. Verificar estado: `docker compose ps postgres`
4. Intentar conectar desde el host:
   ```bash
   psql postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents -c "SELECT 1"
   ```

**Expected Result:**
- `docker compose ps` muestra `postgres` en estado `healthy` o `running`
- La conexion `psql` retorna `1` sin error
- Los logs del contenedor no muestran errores fatales: `docker compose logs postgres`

**Cleanup:** `docker compose stop postgres` (no destruir el volumen si hay datos de test)

---

### TC-INFRA-081: Persistencia de datos tras reinicio del contenedor

**Prioridad:** P1
**Precondiciones:**
- Contenedor de PostgreSQL corriendo
- Migraciones aplicadas

**Datos de prueba:**
```sql
-- Dato de prueba a insertar antes del reinicio:
INSERT INTO tenants (id, name)
VALUES ('ffffffff-ffff-ffff-ffff-ffffffffffff', 'Persistence Test Tenant')
ON CONFLICT DO NOTHING;
```

**Pasos:**
1. Insertar el tenant de prueba
2. Detener el contenedor: `docker compose stop postgres`
3. Reiniciar el contenedor: `docker compose start postgres`
4. Esperar 10 segundos que el contenedor este listo
5. Consultar: `SELECT name FROM tenants WHERE id = 'ffffffff-ffff-ffff-ffff-ffffffffffff'`

**Expected Result:**
- El tenant `Persistence Test Tenant` sigue existiendo tras el reinicio
- El volumen de Docker esta montado correctamente (sin `--rm` o `tmpfs`)
- Las tablas y todos sus datos persisten

**Cleanup:** `DELETE FROM tenants WHERE id = 'ffffffff-ffff-ffff-ffff-ffffffffffff'`

---

### TC-INFRA-082: Variables de entorno de PostgreSQL se cargan correctamente desde .env

**Prioridad:** P1
**Precondiciones:**
- Fichero `.env` con variables de configuracion de PostgreSQL

**Datos de prueba:**
```bash
# Contenido esperado de .env o docker-compose.yml:
POSTGRES_USER=it_agents
POSTGRES_PASSWORD=it_agents_dev_2026
POSTGRES_DB=it_agents
```

**Pasos:**
1. Verificar que el contenedor fue creado con las variables correctas:
   ```bash
   docker compose exec postgres env | grep POSTGRES
   ```
2. Intentar conectar con las credenciales del `.env`:
   ```bash
   psql postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents -c "SELECT current_user, current_database()"
   ```

**Expected Result:**
- `env | grep POSTGRES` muestra: `POSTGRES_USER=it_agents`, `POSTGRES_DB=it_agents`
- La conexion `psql` retorna: `current_user = it_agents`, `current_database = it_agents`
- No hay errores de autenticacion

**Cleanup:** Ninguno

---

## 9. Matriz de Prioridad

### Resumen de test cases por seccion y prioridad

| Seccion | Total | P0 | P1 | P2 |
|---|---|---|---|---|
| 3. PostgreSQL | 14 | 5 | 7 | 2 |
| 4. RLS | 11 | 7 | 4 | 0 |
| 5. Service Bus | 11 | 4 | 4 | 3 |
| 6. Health Checks | 8 | 5 | 2 | 1 |
| 7. Azure OpenAI | 4 | 0 | 3 | 1 |
| 8. Docker Compose | 3 | 1 | 2 | 0 |
| **Total** | **51** | **22** | **22** | **7** |

### Tests criticos de bloqueo (P0) - Deben pasar en CI

| ID | Nombre | Justificacion |
|---|---|---|
| TC-INFRA-001 | Conexion basica PostgreSQL | Sin BD no hay sistema |
| TC-INFRA-004 | Migraciones primera ejecucion | Schema debe existir |
| TC-INFRA-005 | Idempotencia de migraciones | Deploy repetible |
| TC-INFRA-008 | Rol app_user correcto | Seguridad base del sistema |
| TC-INFRA-009 | Permisos CRUD de app_user | API no puede operar sin permisos |
| TC-INFRA-020 | RLS agents aislamiento lectura | Multi-tenancy critico |
| TC-INFRA-021 | RLS agents bloqueo cross-tenant INSERT | Seguridad critica |
| TC-INFRA-022 | FORCE RLS en todas las tablas | Multi-tenancy no bypasseable |
| TC-INFRA-023 | RLS commands aislamiento | Comandos son criticos de seguridad |
| TC-INFRA-025 | RLS agent_metrics aislamiento | Metricas de otros tenants es fuga de datos |
| TC-INFRA-026 | RLS alerts aislamiento | Alertas son datos sensibles |
| TC-INFRA-027 | RLS approval_requests aislamiento | Aprobaciones son datos de negocio criticos |
| TC-INFRA-028 | RLS diagnostics aislamiento | Diagnosticos pueden contener info sensible |
| TC-INFRA-029 | Sin rls.tenant_id = 0 filas | Fail-safe por defecto |
| TC-INFRA-040 | Topics existen en Service Bus | Sin topics no hay comunicacion agente-cloud |
| TC-INFRA-041 | Subscriptions existen | Sin subscriptions los mensajes no se procesan |
| TC-INFRA-043 | Send/receive agent-registration | Flujo de registro de agentes |
| TC-INFRA-044 | Send/receive agent-heartbeat | Monitorizacion de agentes |
| TC-INFRA-060 | GET /health 200 | Health check basico para load balancer |
| TC-INFRA-061 | GET /health/live 200 | Kubernetes liveness probe |
| TC-INFRA-062 | GET /health/ready 200 | Kubernetes readiness probe |
| TC-INFRA-063 | /health/ready degraded sin DB | Detectar fallo de BD |
| TC-INFRA-080 | Docker Compose PostgreSQL arranca | Entorno de desarrollo |

### Orden de ejecucion recomendado

```
1. TC-INFRA-001 a 003  -- Conectividad base
2. TC-INFRA-004 a 007  -- Migraciones (prerequisito para todo lo demas)
3. TC-INFRA-008 a 010  -- Roles y permisos
4. TC-INFRA-011 a 014  -- Particionamiento y resiliencia de pool
5. TC-INFRA-020 a 030  -- RLS (requiere migraciones y roles)
6. TC-INFRA-040 a 050  -- Service Bus (independiente de PostgreSQL)
7. TC-INFRA-060 a 067  -- Health Checks (requiere servidor corriendo)
8. TC-INFRA-070 a 073  -- Azure OpenAI (requiere credenciales de Azure)
9. TC-INFRA-080 a 082  -- Docker Compose (entorno local)
```

---

*Documento generado el 2026-02-19. Actualizar con cada cambio en migraciones, topologia de Service Bus o endpoints de health check.*
