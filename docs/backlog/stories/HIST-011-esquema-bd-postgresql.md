# HIST-011: Esquema de base de datos PostgreSQL inicial

> **Estado**: Pendiente de sprint planning
> **Fase**: 2 - Cloud API
> **Depende de**: [HIST-002](./HIST-002-tipos-compartidos-shared.md), [HIST-004](./HIST-004-configuracion-env.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** desarrollador **quiero** el esquema inicial de BD **para** persistir agents, tenants y configuracion con aislamiento multi-tenant seguro

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-001/002/004 existiran el monorepo, tipos compartidos y sistema de configuracion. No existe base de datos ni esquema. La BD objetivo es Azure Database for PostgreSQL Flexible Server (PostgreSQL 15+).

### Objetivo
Crear el esquema inicial de base de datos con migraciones gestionadas, Row-Level Security (RLS) habilitado con FORCE en todas las tablas multi-tenant, y un rol de aplicacion sin privilegios de superusuario. Las tablas iniciales son: `tenants`, `agents`, `users` y `agent_configurations`. Todo debe estar en el package `cloud-api`.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo - Topologia de RLS:**
```
                    +-----------------------+
                    |  PostgreSQL 15+       |
                    |  (Azure Flexible)     |
                    +-----------------------+
                              |
              +---------------+---------------+
              |                               |
     +--------+--------+           +---------+---------+
     | Rol: app_user   |           | Rol: migrations   |
     | BYPASSRLS: NO   |           | Owner de tablas    |
     | SET rls.tenant_id|           | Ejecuta DDL       |
     +--------+--------+           +-------------------+
              |
              v
     +--------+--------+
     | current_setting  |
     | ('rls.tenant_id')|
     +--------+--------+
              |
              v
     +--------+--------+
     | RLS Policy       |
     | USING (tenant_id |
     |  = current_setting|
     |  ('rls.tenant_id'))|
     | WITH CHECK (same)|
     +--------+--------+
              |
     +--------+--------+
     | FORCE ROW LEVEL  |
     | SECURITY en tabla|
     | (aplica al owner)|
     +-----------------+
```

**Esquema de tablas:**
```
tenants
+-- id: UUID (PK, default gen_random_uuid())
+-- name: VARCHAR(255) NOT NULL
+-- max_agents: INTEGER NOT NULL DEFAULT 10
+-- settings: JSONB DEFAULT '{}'
+-- created_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()
+-- updated_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()

agents
+-- id: UUID (PK, default gen_random_uuid())
+-- tenant_id: UUID NOT NULL (FK -> tenants.id)
+-- name: VARCHAR(255) NOT NULL
+-- hostname: VARCHAR(255)
+-- fingerprint: VARCHAR(512) NOT NULL
+-- os_info: JSONB
+-- version: VARCHAR(50)
+-- status: agent_status ENUM NOT NULL DEFAULT 'pending'
+-- api_key_hash: VARCHAR(255)
+-- last_heartbeat_at: TIMESTAMPTZ
+-- ip_address: INET
+-- created_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()
+-- updated_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()

users
+-- id: UUID (PK, default gen_random_uuid())
+-- tenant_id: UUID NOT NULL (FK -> tenants.id)
+-- entra_id: VARCHAR(255) NOT NULL UNIQUE
+-- email: VARCHAR(255) NOT NULL
+-- display_name: VARCHAR(255)
+-- role: user_role ENUM NOT NULL DEFAULT 'viewer'
+-- created_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()
+-- updated_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()

agent_configurations
+-- id: UUID (PK, default gen_random_uuid())
+-- tenant_id: UUID NOT NULL (FK -> tenants.id)
+-- agent_id: UUID NOT NULL (FK -> agents.id, UNIQUE)
+-- heartbeat_interval_ms: INTEGER NOT NULL DEFAULT 30000
+-- enabled_collectors: JSONB DEFAULT '["cpu","memory","disk","network"]'
+-- custom_settings: JSONB DEFAULT '{}'
+-- created_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()
+-- updated_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
+-- db/
|   +-- index.ts                          # Exporta pool/client configurado
|   +-- connection.ts                     # Pool de conexiones con config
|   +-- migrate.ts                        # Script de ejecucion de migraciones
|   +-- tenant-context.ts                 # Helper para SET LOCAL rls.tenant_id
|   +-- migrations/
|       +-- 001_create_roles.sql          # Rol app_user sin BYPASSRLS
|       +-- 002_create_enums.sql          # Enum types
|       +-- 003_create_tenants.sql        # Tabla tenants
|       +-- 004_create_agents.sql         # Tabla agents + RLS + indices
|       +-- 005_create_users.sql          # Tabla users + RLS + indices
|       +-- 006_create_agent_configs.sql  # Tabla agent_configurations + RLS
+-- __tests__/
    +-- db/
        +-- migrations.test.ts            # Tests de migraciones
        +-- rls.test.ts                   # Tests de RLS con rol app_user
        +-- tenant-context.test.ts        # Tests del helper tenant context
```

</details>

---

## Fuera de Alcance

- Tablas de comandos, tareas programadas, metricas (fases posteriores)
- Tabla de approval_requests (HIST-034)
- Tabla de registration_tokens (HIST-052)
- Connection pooling avanzado con PgBouncer (se usa el pool nativo de pg en MVP)
- Retencion de datos y limpieza automatica
- Seeds de datos de ejemplo
- ORM completo (Prisma/Drizzle) - se usa SQL directo con migraciones manuales

---

## Acceptance Criteria

- [ ] Tablas creadas: `tenants`, `agents`, `users`, `agent_configurations`
- [ ] Columna `tenant_id` en todas las tablas multi-tenant (`agents`, `users`, `agent_configurations`)
- [ ] Row-Level Security (RLS) habilitado con `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` en todas las tablas multi-tenant
- [ ] `FORCE ROW LEVEL SECURITY` habilitado en todas las tablas multi-tenant (aplica RLS incluso al table owner)
- [ ] Rol de aplicacion `app_user` creado sin `BYPASSRLS` ni `SUPERUSER`
- [ ] Politicas RLS con `USING (tenant_id = current_setting('rls.tenant_id')::uuid)` y `WITH CHECK` identico
- [ ] Migraciones gestionadas con ficheros SQL versionados y script de ejecucion
- [ ] Indices creados en: `agents(tenant_id)`, `agents(status)`, `agents(fingerprint)`, `users(tenant_id)`, `users(entra_id)`
- [ ] Tests que validan que RLS filtra correctamente por tenant usando el rol `app_user` (NO superuser)
- [ ] Tests que validan que un tenant no puede leer ni escribir datos de otro tenant
- [ ] Vistas (si se crean) con `security_invoker = true` (PostgreSQL 15+)
- [ ] Enum types creados: `agent_status` (pending, online, offline, busy, error, maintenance), `user_role` (admin, operator, viewer)

---

## Notas Tecnicas

- **RLS Footguns - LEER ANTES DE IMPLEMENTAR:**
  1. **Superuser bypasa RLS siempre**: Nunca usar un rol superuser para queries de la aplicacion. Crear un rol dedicado `app_user` con `NOINHERIT NOSUPERUSER NOBYPASSRLS`.
  2. **Table owner bypasa RLS por defecto**: Usar `ALTER TABLE ... FORCE ROW LEVEL SECURITY` en cada tabla para que incluso el owner sea afectado por las politicas. Sin `FORCE`, el owner de la tabla puede SELECT/INSERT/UPDATE/DELETE sin restricciones.
  3. **Views SECURITY DEFINER bypasan RLS**: Si se crean views, SIEMPRE usar `CREATE VIEW ... WITH (security_invoker = true)` (PostgreSQL 15+). Una view sin esto ejecuta como el owner de la view, no como el usuario que la consulta, lo cual bypasa completamente RLS.
  4. **Materialized views NO estan protegidas por RLS**: Nunca crear materialized views sobre tablas con RLS sin filtrar explicitamente por tenant. Las materialized views almacenan datos fisicamente y no re-evaluan RLS al consultarlas.
  5. **USING vs WITH CHECK confusion**: `USING` filtra filas en SELECT/UPDATE/DELETE. `WITH CHECK` valida filas en INSERT/UPDATE. Si solo defines `USING` sin `WITH CHECK`, un usuario podria INSERT filas con `tenant_id` de otro tenant. SIEMPRE definir ambos en la politica.
  6. **Queries raw sin SET tenant_id**: Toda query debe ir precedida de `SET LOCAL rls.tenant_id = '<uuid>'` dentro de la transaccion. Sin esto, `current_setting('rls.tenant_id')` devuelve vacio y la politica RLS no retorna ninguna fila.
  7. **Funciones PL/pgSQL con SECURITY DEFINER**: Si se crean funciones en BD, usar `SECURITY INVOKER` (por defecto en PostgreSQL 15+). Una funcion `SECURITY DEFINER` ejecuta como su owner, bypasando RLS.
  8. **current_setting sin valor por defecto**: Si `rls.tenant_id` no esta seteado y se usa `current_setting('rls.tenant_id')` sin segundo parametro, PostgreSQL lanza un error. Usar `current_setting('rls.tenant_id', true)` para que retorne NULL en vez de error, y la politica simplemente filtre todo.

- **PgBouncer en Azure Flexible Server**: Azure PostgreSQL Flexible Server ofrece PgBouncer integrado. Configurar `pool_mode=transaction` (no `session`) para maximizar conexiones. En `transaction` mode, `SET LOCAL` aplica solo dentro de la transaccion, no de la sesion. Esto es correcto para RLS porque asegura aislamiento por transaccion. Monitorizar `pgbouncer_stats` y connection limits.

- **Patron de uso de RLS en la aplicacion:**
  ```sql
  BEGIN;
  SET LOCAL rls.tenant_id = '<tenant-uuid>';
  -- queries aqui, RLS filtra automaticamente
  COMMIT;
  ```
  Usar `SET LOCAL` (no `SET`) para que la variable solo aplique dentro de la transaccion.

- **Herramienta de migraciones**: SQL files versionados con un runner simple en TypeScript. Tabla `_migrations` para tracking de migraciones aplicadas. No usar ORM complejo en esta fase.

- **ENUM types**: Crear como tipos PostgreSQL (`CREATE TYPE agent_status AS ENUM (...)`) para type safety en BD. Alinear con los tipos de `@it-agents/shared`.

- **Edge case - Migraciones concurrentes**: En despliegue multi-instancia, dos instancias pueden intentar ejecutar migraciones simultaneamente. Usar `SELECT pg_advisory_lock(1)` al inicio del migration runner para serializar ejecucion.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/db/connection.ts` [POR CREAR] | CREAR | Pool de conexiones PostgreSQL con config |
| `packages/cloud-api/src/db/index.ts` [POR CREAR] | CREAR | Re-exporta modulo de BD |
| `packages/cloud-api/src/db/migrate.ts` [POR CREAR] | CREAR | Script runner de migraciones SQL |
| `packages/cloud-api/src/db/tenant-context.ts` [POR CREAR] | CREAR | Helper para SET LOCAL rls.tenant_id en transacciones |
| `packages/cloud-api/src/db/migrations/001_create_roles.sql` [POR CREAR] | CREAR | Rol app_user sin BYPASSRLS |
| `packages/cloud-api/src/db/migrations/002_create_enums.sql` [POR CREAR] | CREAR | Enum types: agent_status, user_role |
| `packages/cloud-api/src/db/migrations/003_create_tenants.sql` [POR CREAR] | CREAR | Tabla tenants (sin RLS, tabla raiz) |
| `packages/cloud-api/src/db/migrations/004_create_agents.sql` [POR CREAR] | CREAR | Tabla agents + RLS + FORCE + indices |
| `packages/cloud-api/src/db/migrations/005_create_users.sql` [POR CREAR] | CREAR | Tabla users + RLS + FORCE + indices |
| `packages/cloud-api/src/db/migrations/006_create_agent_configurations.sql` [POR CREAR] | CREAR | Tabla agent_configurations + RLS + FORCE |
| `packages/cloud-api/src/__tests__/db/migrations.test.ts` [POR CREAR] | CREAR | Tests de migraciones aplicadas correctamente |
| `packages/cloud-api/src/__tests__/db/rls.test.ts` [POR CREAR] | CREAR | Tests de RLS con rol app_user |
| `packages/cloud-api/src/__tests__/db/tenant-context.test.ts` [POR CREAR] | CREAR | Tests del helper de tenant context |
| `packages/cloud-api/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencia pg, @types/pg |

</details>

---

## Tareas

### Tarea 1: Crear infraestructura de migraciones y conexion a BD

**Bloqueada por**: ninguna (HIST-002 y HIST-004 deben estar completadas)

#### Branch Strategy
```
feature/HIST-011-esquema-bd               <- branch de la HU
 └── feature/HIST-011-T1-db-infra         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear el modulo de conexion a PostgreSQL (`connection.ts`) usando `pg.Pool` con configuracion desde variables de entorno (HIST-004). Implementar el runner de migraciones (`migrate.ts`) que lee ficheros SQL de la carpeta `migrations/`, los ejecuta en orden, usa `pg_advisory_lock` para evitar ejecucion concurrente y trackea en una tabla `_migrations`. Crear el helper `tenant-context.ts` que encapsula el patron `BEGIN; SET LOCAL rls.tenant_id = ...; <callback>; COMMIT;`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `tenant-context.test.ts` - `withTenantContext(pool, tenantId, callback)` debe ejecutar callback dentro de transaccion con `SET LOCAL rls.tenant_id` -> mock de pool debe recibir las queries correctas en orden (BEGIN, SET LOCAL, callback queries, COMMIT) |
| RED 2 | Escribir test: `tenant-context.test.ts` - si callback lanza error, debe hacer ROLLBACK y propagar el error |
| RED 3 | Escribir test: `migrations.test.ts` - ejecutar migrate con directorio de migraciones fake -> debe aplicar migraciones en orden numerico y registrarlas en `_migrations` |
| RED 4 | Escribir test: `migrations.test.ts` - ejecutar migrate dos veces -> segunda vez no re-aplica migraciones ya aplicadas |
| GREEN | Implementar connection.ts, migrate.ts, tenant-context.ts |
| REFACTOR | Extraer constantes, verificar manejo de errores en migraciones (rollback si una falla), advisory lock |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de migraciones y tenant-context pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar `pnpm --filter @it-agents/cloud-api migrate` contra BD local -> migraciones aplicadas
- Ejecutar de nuevo -> "No pending migrations"
- Verificar tabla `_migrations` contiene registros

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-011-T1-db-infra` desde `feature/HIST-011-esquema-bd`
2. **Usar skill `/brainstorming`** -> explorar migration runner (custom vs libreria), patron de tenant context, advisory locks
3. **Entrar en plan mode** -> disenar API del pool, migration runner y tenant context helper
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-011-esquema-bd`

---

### Tarea 2: Crear migraciones SQL con RLS y tablas iniciales

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-011-esquema-bd                    <- branch de la HU
 └── feature/HIST-011-T2-migrations            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear los ficheros SQL de migraciones: rol `app_user`, enum types (`agent_status`, `user_role`), tabla `tenants`, tabla `agents` con RLS+FORCE+indices, tabla `users` con RLS+FORCE+indices, tabla `agent_configurations` con RLS+FORCE. Cada migracion debe ser idempotente (usar `IF NOT EXISTS` donde sea posible). Las politicas RLS deben usar `USING` y `WITH CHECK` con `current_setting('rls.tenant_id', true)::uuid`. Revisar los 8 footguns documentados en Notas Tecnicas antes de escribir las migraciones.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `rls.test.ts` - como `app_user`, insertar agent con tenant_id = 'tenant-A', luego con `SET LOCAL rls.tenant_id = 'tenant-B'` intentar SELECT -> debe retornar 0 filas |
| RED 2 | Escribir test: `rls.test.ts` - como `app_user`, con `SET LOCAL rls.tenant_id = 'tenant-B'`, intentar INSERT agent con tenant_id = 'tenant-A' -> debe fallar por WITH CHECK violation |
| RED 3 | Escribir test: `rls.test.ts` - como `app_user`, sin SET LOCAL tenant_id, hacer SELECT en agents -> debe retornar 0 filas (current_setting devuelve NULL) |
| RED 4 | Escribir test: `rls.test.ts` - verificar que FORCE ROW LEVEL SECURITY esta habilitado consultando `pg_class.relforcerowsecurity = true` para cada tabla multi-tenant |
| RED 5 | Escribir test: `rls.test.ts` - repetir tests RED 1 y RED 2 para tablas `users` y `agent_configurations` |
| GREEN | Crear ficheros SQL de migraciones, ejecutar contra BD de test |
| REFACTOR | Verificar indices con EXPLAIN ANALYZE, optimizar si hay table scans innecesarios |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de RLS pasan (requiere BD PostgreSQL de test accesible)
- `pnpm typecheck` -> sin errores
- Tests ejecutados con rol `app_user`, NO con superuser

#### Tests Manuales
- Conectarse a BD con psql como `app_user` -> verificar que solo ve datos del tenant configurado
- Ejecutar `\dt` -> todas las tablas visibles
- Ejecutar `\dp agents` -> politicas RLS visibles
- Verificar indices: `\di agents*`
- Verificar FORCE: `SELECT relname, relforcerowsecurity FROM pg_class WHERE relname IN ('agents', 'users', 'agent_configurations');`

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-011-T2-migrations` desde `feature/HIST-011-esquema-bd`
2. **Usar skill `/brainstorming`** -> explorar footguns RLS (repasar los 8 documentados), patron de politicas, indices optimos
3. **Entrar en plan mode** -> disenar migraciones SQL, revisar footguns documentados en notas tecnicas
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review de migraciones SQL y RLS
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-011-esquema-bd`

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
