# HIST-038: Audit trail de aprobaciones

> **Estado**: Pendiente de sprint planning
> **Fase**: 6 - Human-in-the-loop
> **Depende de**: [HIST-036](./HIST-036-flujo-aprobacion.md)
> **Tamano**: S
> **Story Points**: 3

## Historia de Usuario

**Como** admin **quiero** un registro inmutable de todas las decisiones de aprobacion **para** cumplir con requisitos de auditoria

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-036 el flujo completo de aprobacion funciona entre agent y cloud. Las decisiones se almacenan en la tabla `approval_requests` (HIST-034), pero esos registros son modificables (el status cambia de pending a approved/rejected/expired). Para auditoria se necesita un registro inmutable separado que capture cada evento del ciclo de vida de una solicitud de aprobacion.

### Objetivo
Crear una tabla `approval_audit_logs` de append-only (solo INSERT, sin UPDATE ni DELETE) que registre cada evento significativo del ciclo de vida de una aprobacion: creacion, decision, expiracion. Cada registro captura: quien tomo la accion (user Entra ID), cuando, la solicitud original completa, y el resultado. Exponer un endpoint API `GET /audit/approvals` con filtros por fecha, usuario, agent, decision. Los registros no deben ser modificables ni eliminables via la aplicacion.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo - Flujo de registro de audit:**
```
Evento ocurre en approval_requests
        |
  ┌─────────────────────────────────────┐
  │ Trigger: INSERT o UPDATE en         │
  │ approval_requests                    │
  │                                     │
  │ Casos:                              │
  │  1. Nueva solicitud creada          │
  │     -> audit: 'request_created'     │
  │                                     │
  │  2. Operador aprueba/rechaza        │
  │     -> audit: 'decision_made'       │
  │     -> who: user Entra ID           │
  │                                     │
  │  3. Job marca como expired          │
  │     -> audit: 'request_expired'     │
  │     -> who: 'system'                │
  └──────────────┬──────────────────────┘
                 |
  INSERT INTO approval_audit_logs
  (event_type, approval_request_id,
   actor_id, actor_email, snapshot, ...)
        |
  Registro inmutable creado
  (no UPDATE, no DELETE permitido)
```

**Esquema de tabla:**
```
approval_audit_logs
├── id: UUID (PK, default gen_random_uuid())
├── tenant_id: UUID NOT NULL (FK -> tenants.id)
├── approval_request_id: UUID NOT NULL (FK -> approval_requests.id)
├── event_type: audit_event_type ENUM NOT NULL
├── actor_id: UUID (NULLABLE - null para 'system')
├── actor_email: VARCHAR(255) (NULLABLE - null para 'system')
├── actor_display_name: VARCHAR(255) (NULLABLE)
├── snapshot: JSONB NOT NULL
├── created_at: TIMESTAMPTZ NOT NULL DEFAULT NOW()
└── (NO updated_at - registros inmutables)
```

**API:**
```
GET /audit/approvals
  ?from=2026-02-01T00:00:00Z
  &to=2026-02-14T23:59:59Z
  &agent_id=uuid
  &actor_id=uuid
  &decision=approved
  &event_type=decision_made
  &page=1
  &limit=50
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── db/
│   └── migrations/
│       └── 009_create_approval_audit_logs.sql   # Tabla + RLS + FORCE + politica no-update/no-delete
├── repositories/
│   └── approval-audit.repository.ts             # Insert-only repo + queries con filtros
├── services/
│   └── approval-audit.service.ts                # Logica de registro de eventos
├── routes/
│   └── audit.routes.ts                          # GET /audit/approvals
└── __tests__/
    ├── db/
    │   └── approval-audit-rls.test.ts           # Tests RLS + inmutabilidad
    ├── repositories/
    │   └── approval-audit.repository.test.ts    # Tests del repo
    ├── services/
    │   └── approval-audit.service.test.ts       # Tests del servicio
    └── routes/
        └── audit.routes.test.ts                 # Tests del endpoint
```

</details>

---

## Fuera de Alcance

- Export de audit logs a sistemas externos (SIEM, Splunk)
- Export a CSV/PDF (fase futura)
- Audit trail de otros eventos del sistema (solo aprobaciones en esta HU)
- Firma criptografica de registros (tamper-proof chain)
- Retencion y archivado de audit logs antiguos
- UI de audit trail en dashboard (se usa el historial de HIST-037 para la vista basica; un admin viewer dedicado es futuro)
- Trigger de BD (usar logica en la capa de aplicacion para mantener portabilidad)

---

## Acceptance Criteria

- [ ] Tabla `approval_audit_logs` creada con columnas: id, tenant_id, approval_request_id, event_type, actor_id, actor_email, actor_display_name, snapshot, created_at
- [ ] Enum type `audit_event_type` con valores: `request_created`, `decision_made`, `request_expired`
- [ ] La tabla NO tiene columna `updated_at` (registros inmutables)
- [ ] Politica RLS que solo permite INSERT (no UPDATE, no DELETE) para el rol `app_user`
- [ ] Politica RLS de SELECT con filtro por `tenant_id` (aislamiento multi-tenant)
- [ ] `FORCE ROW LEVEL SECURITY` habilitado
- [ ] Al crear una `approval_request`, se registra evento `request_created` con snapshot de la solicitud original
- [ ] Al aprobar/rechazar una `approval_request`, se registra evento `decision_made` con: actor (user Entra ID, email, display_name), decision, comentario, snapshot de la solicitud en el momento de la decision
- [ ] Al expirar una `approval_request` (job), se registra evento `request_expired` con actor = `system`
- [ ] Columna `snapshot` (JSONB) contiene la solicitud original completa en el momento del evento (desnormalizada para que el registro sea autocontenido incluso si se borra la solicitud original)
- [ ] API `GET /audit/approvals` con filtros: from, to, agent_id, actor_id, decision, event_type
- [ ] API devuelve resultados paginados (cursor-based o offset con limit, max 100 por pagina)
- [ ] API accesible por usuarios con rol admin (no operator ni viewer)
- [ ] Registros no modificables: intentar UPDATE o DELETE desde la aplicacion falla
- [ ] Tests de RLS que verifican aislamiento multi-tenant
- [ ] Tests que verifican que UPDATE y DELETE son rechazados por la politica RLS
- [ ] Tests del endpoint con filtros combinados
- [ ] Indice en `(tenant_id, created_at)` para queries con rango de fecha eficientes

---

## Notas Tecnicas

- **Inmutabilidad via RLS**: En lugar de un trigger de BD (que acopla la logica al motor), usar politicas RLS que solo permitan INSERT para el rol `app_user`. No definir politica de UPDATE ni DELETE (o definir politica de UPDATE/DELETE que siempre retorna false):
  ```sql
  -- Solo permite INSERT
  CREATE POLICY audit_insert_policy ON approval_audit_logs
    FOR INSERT TO app_user
    WITH CHECK (tenant_id = current_setting('rls.tenant_id')::uuid);

  -- SELECT filtrado por tenant
  CREATE POLICY audit_select_policy ON approval_audit_logs
    FOR SELECT TO app_user
    USING (tenant_id = current_setting('rls.tenant_id')::uuid);

  -- No crear politicas de UPDATE ni DELETE -> RLS las bloquea por defecto
  -- (con ENABLE ROW LEVEL SECURITY + FORCE, sin politica = denegado)
  ```

- **Snapshot desnormalizado**: La columna `snapshot` almacena una copia completa de la `approval_request` en el momento del evento. Esto hace que el audit log sea autocontenido: si la solicitud original se borra o modifica en el futuro, el audit log sigue teniendo toda la informacion. Estructura del snapshot:
  ```json
  {
    "approval_request": {
      "id": "uuid",
      "agent_id": "uuid",
      "action": "disk-cleanup /tmp",
      "context": { "trigger": "cron" },
      "risk_level": "medium",
      "status": "approved",
      "timeout_at": "2026-02-14T15:00:00Z",
      "decided_by": "uuid",
      "decided_at": "2026-02-14T14:30:00Z",
      "decision_comment": "Go ahead"
    },
    "agent": {
      "name": "srv-prod-01",
      "hostname": "srv-prod-01.acme.com"
    }
  }
  ```

- **Integracion con el flujo existente (HIST-036)**: El servicio `approval-audit.service.ts` debe integrarse con:
  1. `approval-flow.service.ts` -> al crear approval_request, llamar `auditService.logCreated(request)`
  2. `approval-flow.service.ts` -> al decidir, llamar `auditService.logDecision(request, user, decision)`
  3. `expire-approvals.ts` (job) -> al expirar, llamar `auditService.logExpired(request)`

  Esto se hace en la capa de aplicacion (no con triggers de BD) para mantener portabilidad y testeabilidad.

- **Usuario eliminado en audit trail**: Si un usuario se elimina del sistema, el audit trail sigue mostrando su informacion porque `actor_email` y `actor_display_name` estan desnormalizados en el registro de audit (no son foreign keys). Esto es intencional.

- **Volumen de datos**: Para MVP, no preocuparse por retencion. A largo plazo, considerar particionado por fecha o archivado a cold storage.

- **Numeracion de migraciones**: Usar el siguiente numero disponible en el momento de la implementacion. El 009 es indicativo.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/db/migrations/009_create_approval_audit_logs.sql` [POR CREAR] | CREAR | Tabla + RLS (insert-only) + FORCE + indices |
| `packages/cloud-api/src/repositories/approval-audit.repository.ts` [POR CREAR] | CREAR | Repository insert-only + queries con filtros |
| `packages/cloud-api/src/services/approval-audit.service.ts` [POR CREAR] | CREAR | Servicio de registro de eventos de audit |
| `packages/cloud-api/src/routes/audit.routes.ts` [POR CREAR] | CREAR | GET /audit/approvals con filtros |
| `packages/cloud-api/src/__tests__/db/approval-audit-rls.test.ts` [POR CREAR] | CREAR | Tests RLS + inmutabilidad |
| `packages/cloud-api/src/__tests__/repositories/approval-audit.repository.test.ts` [POR CREAR] | CREAR | Tests del repository |
| `packages/cloud-api/src/__tests__/services/approval-audit.service.test.ts` [POR CREAR] | CREAR | Tests del servicio |
| `packages/cloud-api/src/__tests__/routes/audit.routes.test.ts` [POR CREAR] | CREAR | Tests del endpoint |
| `packages/cloud-api/src/services/approval-flow.service.ts` [MODIFICAR] | MODIFICAR | Integrar llamadas al audit service |
| `packages/cloud-api/src/jobs/expire-approvals.ts` [MODIFICAR] | MODIFICAR | Integrar registro de audit al expirar |
| `packages/shared/src/types/audit.ts` [POR CREAR] | CREAR | Tipos TypeScript para audit events |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de audit |

</details>

---

## Tareas

### Tarea 1: Crear migracion SQL para approval_audit_logs con RLS insert-only

**Bloqueada por**: ninguna (HIST-036 debe estar completada)

#### Branch Strategy
```
feature/HIST-038-audit-trail                        <- branch de la HU
 └── feature/HIST-038-T1-migration                  <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la migracion SQL para la tabla `approval_audit_logs` con: enum type `audit_event_type`, todas las columnas (sin `updated_at`), RLS habilitado con FORCE, politica INSERT-only con WITH CHECK por tenant_id, politica SELECT-only con USING por tenant_id, sin politicas de UPDATE ni DELETE (denegadas por defecto con FORCE RLS). Crear indice en `(tenant_id, created_at)` y en `(approval_request_id)`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `approval-audit-rls.test.ts` - como `app_user`, INSERT audit log con tenant_id del SET LOCAL -> insert exitoso |
| RED 2 | Escribir test: como `app_user`, INSERT audit log con tenant_id diferente al SET LOCAL -> falla por WITH CHECK |
| RED 3 | Escribir test: como `app_user`, intentar UPDATE de un audit log existente -> falla (no hay politica UPDATE) |
| RED 4 | Escribir test: como `app_user`, intentar DELETE de un audit log existente -> falla (no hay politica DELETE) |
| RED 5 | Escribir test: como `app_user`, SELECT solo retorna logs del tenant del SET LOCAL |
| RED 6 | Escribir test: verificar que FORCE ROW LEVEL SECURITY esta habilitado en la tabla |
| GREEN | Crear migracion SQL con tabla, enums, RLS, indices |
| REFACTOR | Verificar indices con EXPLAIN, verificar que la tabla no tiene updated_at |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "approval-audit-rls"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar migracion contra BD local -> tabla creada
- Intentar UPDATE desde psql como `app_user` -> error de permiso
- Intentar DELETE desde psql como `app_user` -> error de permiso

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-038-T1-migration` desde `feature/HIST-038-audit-trail`
2. **Usar skill `/brainstorming`** -> explorar inmutabilidad via RLS, schema de audit
3. **Entrar en plan mode** -> disenar migracion SQL, politicas RLS insert-only
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-038-audit-trail`

---

### Tarea 2: Implementar servicio de audit y repository

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-038-audit-trail                           <- branch de la HU
 └── feature/HIST-038-T2-service-repo                  <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `approval-audit.repository.ts` con metodos: `insert(event)` (solo INSERT, no exponer update/delete), `findByTenant(tenantId, filters)` con filtros por fecha, agent, actor, decision, event_type, y paginacion. Crear `approval-audit.service.ts` con metodos: `logCreated(request)`, `logDecision(request, user, decision)`, `logExpired(request)`. Cada metodo construye el snapshot desnormalizado y llama al repository. Integrar con `approval-flow.service.ts` y `expire-approvals.ts`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `approval-audit.service.test.ts` - `logCreated(request)` -> inserta registro con event_type 'request_created', actor null, snapshot con datos de la solicitud |
| RED 2 | Escribir test: `logDecision(request, user, 'approved')` -> inserta registro con event_type 'decision_made', actor con datos del user, snapshot con solicitud actualizada |
| RED 3 | Escribir test: `logExpired(request)` -> inserta registro con event_type 'request_expired', actor_email = null (system) |
| RED 4 | Escribir test: `approval-audit.repository.test.ts` - `findByTenant` con filtro por fecha -> retorna solo logs en rango |
| RED 5 | Escribir test: `findByTenant` con filtro por decision -> retorna solo logs con decision matcheada en snapshot |
| RED 6 | Escribir test: `findByTenant` con paginacion -> retorna pagina correcta con total count |
| GREEN | Implementar repository, servicio, integracion con flujo existente |
| REFACTOR | Verificar que snapshots son completos, manejo de errores (audit no debe bloquear flujo principal) |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "approval-audit"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Aprobar una solicitud -> verificar que audit log se crea en BD
- Ejecutar job de expiracion -> verificar que audit log se crea para solicitudes expiradas

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-038-T2-service-repo` desde `feature/HIST-038-audit-trail`
2. **Usar skill `/brainstorming`** -> explorar patron de audit service, snapshot strategy, error handling
3. **Entrar en plan mode** -> disenar API del servicio, estructura de snapshots, integracion
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-038-audit-trail`

---

### Tarea 3: Implementar endpoint GET /audit/approvals

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-038-audit-trail                        <- branch de la HU
 └── feature/HIST-038-T3-api                        <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `audit.routes.ts` con endpoint `GET /audit/approvals` que acepta query parameters: from, to (rango de fecha ISO 8601), agent_id, actor_id, decision (approved/rejected/expired), event_type (request_created/decision_made/request_expired), page, limit (max 100). Solo accesible por usuarios con rol admin. Integrar con el repository para ejecutar la query filtrada.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `audit.routes.test.ts` - GET /audit/approvals con auth admin -> 200 con lista de audit logs |
| RED 2 | Escribir test: GET /audit/approvals con auth operator -> 403 (solo admin) |
| RED 3 | Escribir test: GET /audit/approvals sin auth -> 401 |
| RED 4 | Escribir test: GET /audit/approvals?from=...&to=... -> retorna solo logs en rango |
| RED 5 | Escribir test: GET /audit/approvals?agent_id=uuid -> retorna solo logs de ese agent |
| RED 6 | Escribir test: GET /audit/approvals?limit=200 -> clamp a max 100 |
| RED 7 | Escribir test: GET /audit/approvals con filtros combinados -> retorna interseccion correcta |
| GREEN | Implementar ruta con validacion de query params, integracion con repository |
| REFACTOR | Verificar formato de respuesta consistente, paginacion metadata (total, hasMore) |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "audit.routes"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- curl GET /audit/approvals con JWT de admin -> respuesta con lista paginada
- curl con filtros combinados -> respuesta filtrada correctamente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-038-T3-api` desde `feature/HIST-038-audit-trail`
2. **Usar skill `/brainstorming`** -> explorar diseño de query params, paginacion, validacion
3. **Entrar en plan mode** -> disenar endpoint, formato de respuesta, validacion
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-038-audit-trail`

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
