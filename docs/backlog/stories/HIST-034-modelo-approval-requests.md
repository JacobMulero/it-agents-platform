# HIST-034: Modelo de datos para approval requests

> **Estado**: Pendiente de sprint planning
> **Fase**: 6 - Human-in-the-loop
> **Depende de**: [HIST-011](./HIST-011-esquema-bd-postgresql.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** cloud **quiero** persistir solicitudes de aprobacion **para** gestionar el flujo de human-in-the-loop

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-011 existiran las tablas base (`tenants`, `agents`, `users`, `agent_configurations`) con RLS habilitado y FORCE ROW LEVEL SECURITY en todas las tablas multi-tenant. No existe modelo de datos para el sistema de aprobaciones. La BD objetivo es Azure Database for PostgreSQL Flexible Server (PostgreSQL 15+).

### Objetivo
Crear la tabla `approval_requests` con Row-Level Security, un enum type para los estados del ciclo de vida (`pending`, `approved`, `rejected`, `expired`), un enum para niveles de riesgo (`low`, `medium`, `high`, `critical`), indices optimizados para queries frecuentes, y un job periodico que marca como `expired` las solicitudes cuyo `timeout_at` ha vencido. Todo en el package `cloud-api`.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo - Ciclo de vida de una approval_request:**
```
Agent solicita aprobacion
        |
  Cloud crea registro en approval_requests
  status = 'pending', timeout_at = NOW() + timeout
        |
  ┌─────────────────────────────────────┐
  │ Espera decision del operador        │
  │   o                                 │
  │ Expiration job marca como 'expired' │
  └──────────────┬──────────────────────┘
                 |
     ┌───────────┼───────────┐
     |           |           |
  approved    rejected    expired
     |           |           |
  decided_by  decided_by  (automatico)
  decided_at  decided_at  decided_at = timeout_at
  comment     comment
```

**Esquema de tabla:**
```
approval_requests
├── id: UUID (PK, default gen_random_uuid())
├── agent_id: UUID NOT NULL (FK -> agents.id)
├── tenant_id: UUID NOT NULL (FK -> tenants.id)
├── action: TEXT NOT NULL
├── context: JSONB NOT NULL DEFAULT '{}'
├── risk_level: approval_risk_level ENUM NOT NULL DEFAULT 'medium'
├── status: approval_status ENUM NOT NULL DEFAULT 'pending'
├── timeout_at: TIMESTAMPTZ NOT NULL
├── decided_by: UUID (FK -> users.id, NULLABLE)
├── decided_at: TIMESTAMPTZ (NULLABLE)
├── decision_comment: TEXT (NULLABLE)
├── created_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()
└── updated_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()
```

**Indices:**
```
idx_approval_requests_tenant_status  -> (tenant_id, status)  -- queries de pendientes
idx_approval_requests_agent          -> (agent_id)            -- historial por agent
idx_approval_requests_timeout        -> (timeout_at)          -- WHERE status = 'pending' (partial)
```

**Expiration job:**
```
Cada 15 segundos:
  UPDATE approval_requests
  SET status = 'expired',
      decided_at = NOW(),
      updated_at = NOW()
  WHERE status = 'pending'
    AND timeout_at <= NOW();
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── db/
│   └── migrations/
│       ├── 007_create_approval_enums.sql        # Enum types: approval_status, approval_risk_level
│       └── 008_create_approval_requests.sql     # Tabla + RLS + FORCE + indices
├── jobs/
│   ├── index.ts                                 # Re-exporta jobs
│   └── expire-approvals.ts                      # Job de expiracion
├── repositories/
│   ├── index.ts                                 # Re-exporta repos
│   └── approval-request.repository.ts           # CRUD + queries frecuentes
└── __tests__/
    ├── db/
    │   └── approval-requests-rls.test.ts        # Tests RLS
    ├── jobs/
    │   └── expire-approvals.test.ts             # Tests del job
    └── repositories/
        └── approval-request.repository.test.ts  # Tests del repo
```

</details>

---

## Fuera de Alcance

- Logica de evaluacion de politicas de aprobacion (HIST-035)
- Flujo de comunicacion agent <-> cloud para aprobaciones (HIST-036)
- Pagina de aprobaciones en dashboard (HIST-037)
- Audit trail inmutable (HIST-038)
- Notificaciones WebSocket al crear approval_request (HIST-036)
- Integraciones externas (email, Slack, Teams) para notificacion de aprobaciones pendientes
- Escalado automatico de aprobaciones no atendidas

---

## Acceptance Criteria

- [ ] Tabla `approval_requests` creada con todas las columnas: id, agent_id, tenant_id, action, context, risk_level, status, timeout_at, decided_by, decided_at, decision_comment, created_at, updated_at
- [ ] Enum type `approval_status` creado con valores: `pending`, `approved`, `rejected`, `expired`
- [ ] Enum type `approval_risk_level` creado con valores: `low`, `medium`, `high`, `critical`
- [ ] Row-Level Security habilitado con `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`
- [ ] Politica RLS con `USING (tenant_id = current_setting('rls.tenant_id')::uuid)` y `WITH CHECK` identico
- [ ] Foreign keys: agent_id -> agents(id), tenant_id -> tenants(id), decided_by -> users(id)
- [ ] Indice compuesto en `(tenant_id, status)` para queries rapidas de pendientes por tenant
- [ ] Indice en `agent_id` para queries de historial por agent
- [ ] Indice parcial en `timeout_at` para registros con `status = 'pending'`
- [ ] Job de expiracion que marca como `expired` las solicitudes con `timeout_at <= NOW()` y `status = 'pending'`
- [ ] Job ejecuta cada 15 segundos (configurable)
- [ ] Repository con metodos: create, findById, findPendingByTenant, updateDecision, findByAgent
- [ ] Tests de RLS que verifican aislamiento multi-tenant con rol `app_user`
- [ ] Tests que validan que un tenant no puede aprobar/ver solicitudes de otro tenant
- [ ] Tests del job de expiracion con solicitudes vencidas y no vencidas
- [ ] Race condition: si dos operadores deciden simultaneamente, solo la primera decision se aplica (WHERE status = 'pending' en el UPDATE)

---

## Notas Tecnicas

- **Numeracion de migraciones**: Continuar la secuencia establecida en HIST-011. Los numeros 007 y 008 son indicativos; usar el siguiente numero disponible en el momento de la implementacion.

- **Race condition en decisiones simultaneas**: Dos operadores podrian aprobar/rechazar la misma solicitud al mismo tiempo. Mitigar con `UPDATE ... WHERE status = 'pending' RETURNING *`. Si el RETURNING no devuelve fila, significa que otro operador ya decidio. No usar locking pesimista (SELECT FOR UPDATE) porque es innecesario aqui.

- **Patron del UPDATE atomico:**
  ```sql
  UPDATE approval_requests
  SET status = $1, decided_by = $2, decided_at = NOW(),
      decision_comment = $3, updated_at = NOW()
  WHERE id = $4 AND status = 'pending'
  RETURNING *;
  ```
  Si retorna 0 filas -> la solicitud ya fue decidida o expiro.

- **Job de expiracion**: Implementar como un `setInterval` simple en el proceso del cloud-api. No usar un scheduler externo para MVP. El intervalo de 15 segundos es un compromiso entre precision y carga de BD. El job debe adquirir un advisory lock para evitar ejecucion duplicada en despliegues multi-instancia:
  ```sql
  SELECT pg_try_advisory_lock(hashtext('expire-approvals'));
  ```

- **Indice parcial para timeout**: `CREATE INDEX idx_approval_requests_pending_timeout ON approval_requests (timeout_at) WHERE status = 'pending'`. Solo indexa registros pendientes, mucho mas eficiente que un indice completo.

- **Columna context (JSONB)**: Almacena informacion estructurada sobre la accion: what (comando exacto), why (trigger: cron/diagnostic/alert), where (hostname, IP, OS del agent), related_data (metricas, logs relevantes). No definir schema estricto en BD, validar en aplicacion.

- **Alineacion con shared types**: Los enums `approval_status` y `approval_risk_level` deben alinearse con los tipos definidos en `@it-agents/shared`. Crear los tipos TypeScript correspondientes si no existen.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/db/migrations/007_create_approval_enums.sql` [POR CREAR] | CREAR | Enum types: approval_status, approval_risk_level |
| `packages/cloud-api/src/db/migrations/008_create_approval_requests.sql` [POR CREAR] | CREAR | Tabla approval_requests + RLS + FORCE + indices |
| `packages/cloud-api/src/repositories/approval-request.repository.ts` [POR CREAR] | CREAR | CRUD y queries del repositorio |
| `packages/cloud-api/src/repositories/index.ts` [POR CREAR] | CREAR | Re-exporta repositorios |
| `packages/cloud-api/src/jobs/expire-approvals.ts` [POR CREAR] | CREAR | Job periodico de expiracion |
| `packages/cloud-api/src/jobs/index.ts` [POR CREAR] | CREAR | Re-exporta jobs |
| `packages/cloud-api/src/__tests__/db/approval-requests-rls.test.ts` [POR CREAR] | CREAR | Tests de RLS para approval_requests |
| `packages/cloud-api/src/__tests__/repositories/approval-request.repository.test.ts` [POR CREAR] | CREAR | Tests del repositorio |
| `packages/cloud-api/src/__tests__/jobs/expire-approvals.test.ts` [POR CREAR] | CREAR | Tests del job de expiracion |
| `packages/shared/src/types/approval.ts` [POR CREAR] | CREAR | Tipos TypeScript para approvals |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de approval |

</details>

---

## Tareas

### Tarea 1: Crear migraciones SQL para approval_requests con RLS

**Bloqueada por**: ninguna (HIST-011 debe estar completada)

#### Branch Strategy
```
feature/HIST-034-approval-model              <- branch de la HU
 └── feature/HIST-034-T1-migrations          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear los ficheros SQL de migraciones: enum types (`approval_status` con valores pending/approved/rejected/expired, `approval_risk_level` con valores low/medium/high/critical) y tabla `approval_requests` con todas las columnas, foreign keys, RLS habilitado con FORCE, politicas RLS con USING y WITH CHECK, e indices optimizados (compuesto en tenant_id+status, en agent_id, parcial en timeout_at para pendientes). Crear tambien los tipos TypeScript correspondientes en `@it-agents/shared`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `approval-requests-rls.test.ts` - como `app_user` con SET LOCAL tenant_id = 'tenant-A', insertar approval_request, luego con tenant_id = 'tenant-B' hacer SELECT -> debe retornar 0 filas |
| RED 2 | Escribir test: `approval-requests-rls.test.ts` - como `app_user` con tenant_id = 'tenant-B', intentar INSERT approval_request con tenant_id = 'tenant-A' -> debe fallar por WITH CHECK violation |
| RED 3 | Escribir test: `approval-requests-rls.test.ts` - verificar que FORCE ROW LEVEL SECURITY esta habilitado consultando `pg_class.relforcerowsecurity` para la tabla approval_requests |
| RED 4 | Escribir test: `approval-requests-rls.test.ts` - verificar que el indice `idx_approval_requests_tenant_status` existe y es un indice compuesto |
| GREEN | Crear ficheros SQL de migraciones 007 y 008, crear tipos en shared |
| REFACTOR | Verificar indices con EXPLAIN en queries frecuentes, optimizar si hay table scans |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "approval-requests-rls"` -> pasan
- `pnpm typecheck` -> sin errores (tipos de shared alineados con enums de BD)

#### Tests Manuales
- Ejecutar migraciones contra BD local -> tablas y enums creados
- Conectarse con psql como `app_user` -> `\dt approval_requests` visible
- `\di approval_requests*` -> indices visibles
- `\dT+ approval_status` -> enum values correctos

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-034-T1-migrations` desde `feature/HIST-034-approval-model`
2. **Usar skill `/brainstorming`** -> explorar schema, indices optimos, partial index strategy
3. **Entrar en plan mode** -> disenar migraciones SQL, revisar footguns RLS de HIST-011
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review de migraciones SQL
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-034-approval-model`

---

### Tarea 2: Implementar repository de approval_requests

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-034-approval-model                   <- branch de la HU
 └── feature/HIST-034-T2-repository               <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `approval-request.repository.ts` con metodos: `create(data)`, `findById(id)`, `findPendingByTenant(tenantId, options?)`, `updateDecision(id, decision)`, `findByAgent(agentId, options?)`. Todos los metodos deben usar el patron `withTenantContext` de HIST-011 para RLS. El metodo `updateDecision` debe usar el patron de UPDATE atomico con `WHERE status = 'pending' RETURNING *` para prevenir race conditions en decisiones simultaneas.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `approval-request.repository.test.ts` - `create()` con datos validos -> retorna approval_request con id, status 'pending' y timestamps |
| RED 2 | Escribir test: `findPendingByTenant()` -> retorna solo las approval_requests con status 'pending' del tenant, ordenadas por risk_level DESC y created_at ASC |
| RED 3 | Escribir test: `updateDecision()` con id valido y status 'pending' -> retorna approval_request actualizada con decided_by, decided_at, decision_comment |
| RED 4 | Escribir test: `updateDecision()` con id de solicitud ya 'approved' -> retorna null (no modifica, race condition protegida) |
| RED 5 | Escribir test: `findByAgent()` -> retorna historial de approval_requests del agent con paginacion |
| GREEN | Implementar repository con queries SQL parametrizadas |
| REFACTOR | Extraer queries a constantes, verificar que no hay SQL injection, tipos correctos |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "approval-request.repository"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear approval_request via repository -> verificar en BD con psql
- Aprobar solicitud pendiente -> verificar que status cambia a 'approved'
- Intentar aprobar solicitud ya aprobada -> verificar que retorna null

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-034-T2-repository` desde `feature/HIST-034-approval-model`
2. **Usar skill `/brainstorming`** -> explorar patron de repository, paginacion, race condition handling
3. **Entrar en plan mode** -> disenar API del repository, queries SQL
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-034-approval-model`

---

### Tarea 3: Implementar job de expiracion de approval requests

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-034-approval-model                      <- branch de la HU
 └── feature/HIST-034-T3-expiration-job              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `expire-approvals.ts` con un job periodico (setInterval, 15s configurable) que ejecuta `UPDATE approval_requests SET status = 'expired', decided_at = NOW() WHERE status = 'pending' AND timeout_at <= NOW()`. El job debe adquirir un advisory lock (`pg_try_advisory_lock`) para evitar ejecucion duplicada en despliegues multi-instancia. Debe loguear el numero de solicitudes expiradas en cada ejecucion.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `expire-approvals.test.ts` - crear 2 approval_requests con timeout_at en el pasado y 1 con timeout_at en el futuro -> ejecutar job -> solo las 2 del pasado cambian a 'expired' |
| RED 2 | Escribir test: ejecutar job cuando no hay pendientes expiradas -> no modifica nada, log "0 approvals expired" |
| RED 3 | Escribir test: ejecutar job sin poder adquirir advisory lock (simulando otra instancia) -> no ejecuta el UPDATE, log de skip |
| RED 4 | Escribir test: `startExpirationJob()` y `stopExpirationJob()` -> inicia y para el setInterval correctamente |
| GREEN | Implementar job con advisory lock, setInterval, logging |
| REFACTOR | Extraer constantes (intervalo, lock key), verificar cleanup del interval en shutdown |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "expire-approvals"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear approval_request con timeout_at = NOW() - 1 minute -> ejecutar job -> verificar status = 'expired'
- Arrancar dos instancias del cloud-api -> verificar que solo una ejecuta el job (logs)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-034-T3-expiration-job` desde `feature/HIST-034-approval-model`
2. **Usar skill `/brainstorming`** -> explorar advisory lock, intervalo optimo, multi-instancia
3. **Entrar en plan mode** -> disenar job lifecycle (start/stop), lock strategy
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-034-approval-model`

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
