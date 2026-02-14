# HIST-047: Tenant onboarding y limites

> **Estado**: Pendiente de sprint planning
> **Fase**: 8 - Polish y produccion
> **Depende de**: [HIST-011](./HIST-011-esquema-bd-postgresql.md), [HIST-015](./HIST-015-service-bus-topics.md)
> **Tamano**: M
> **Story Points**: 8

## Historia de Usuario

**Como** admin de plataforma **quiero** crear tenants con limites configurables **para** gestionar el SaaS de forma controlada y evitar abusos de recursos

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-011 existe el esquema de BD con la tabla `tenants` (id, name, max_agents, settings, timestamps) y RLS habilitado. Tras HIST-015 la topologia de Service Bus esta configurada con topics y subscriptions. Sin embargo, no existe un flujo formal de onboarding de tenants: la creacion de tenants se hace directamente en BD y los limites no se aplican en ningun punto del sistema.

### Objetivo
Implementar el flujo completo de tenant onboarding:
1. **API CRUD /tenants** restringida a admins de plataforma (super-admin, rol especial separado del admin de tenant)
2. **Limites configurables por tenant**: max agents, retencion de metricas, timeout de comandos, quota IA (llamadas/mes), storage maximo
3. **Provisioning automatico**: Al crear un tenant, el sistema configura automaticamente el registro en BD con settings por defecto y la subscripcion de Service Bus filtrada por tenant
4. **Enforcement de limites**: Los limites se verifican en los puntos criticos (registro de agent, ejecucion de diagnostico IA, retencion de metricas)

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo de creacion de tenant:**
```
Super-admin (admin de plataforma) via API
      |
  POST /tenants
  {
    name: "Acme Corp",
    limits: {
      max_agents: 50,
      retention_days: 30,
      command_timeout_ms: 300000,
      ai_quota_monthly: 100,
      storage_mb: 5120
    }
  }
      |
  Cloud-API (TenantService):
    1. Valida datos de entrada (nombre unico, limites dentro de rangos validos)
    2. Crea registro en tabla tenants con limites en campo settings JSONB
    3. Provisioning automatico:
       a. Crear subscription de Service Bus filtrada por tenant_id
          (para topics: agent-registration, agent-heartbeat, agent-commands, agent-metrics)
       b. Configurar settings por defecto del tenant:
          - approval_policy: 'always-ask'
          - alert_defaults: { cpu_threshold: 90, memory_threshold: 90 }
    4. Retorna tenant creado con id
      |
  Tenant listo para recibir usuarios (HIST-043) y agents
```

**Enforcement de limites en puntos criticos:**
```
Registro de agent (HIST-013):
  ANTES de crear agent ->
    SELECT COUNT(*) FROM agents WHERE tenant_id = ?
    Si count >= tenant.max_agents -> rechazar con 409 "Agent limit reached"

Diagnostico IA (HIST-039):
  ANTES de llamar a Azure OpenAI ->
    SELECT COUNT(*) FROM diagnostics
    WHERE tenant_id = ? AND created_at >= date_trunc('month', NOW())
    Si count >= tenant.ai_quota_monthly -> rechazar con 429 "AI quota exceeded"

Retencion de metricas (HIST-024 job periodico):
  DELETE FROM metrics
  WHERE tenant_id = ? AND created_at < NOW() - interval '? days'
  (usando tenant.retention_days)
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── routes/
│   └── tenants.ts                       # CRUD /tenants (super-admin only)
├── services/
│   └── tenants/
│       ├── tenant-service.ts            # Logica: crear, actualizar, eliminar tenant
│       ├── tenant-provisioner.ts        # Provisioning: BD + Service Bus
│       ├── limits-enforcer.ts           # Verificacion de limites en puntos criticos
│       └── index.ts
├── middleware/
│   └── super-admin.ts                   # Middleware: solo super-admins
├── db/
│   └── migrations/
│       └── 0XX_extend_tenants_limits.sql  # Columnas adicionales o reestructura de settings
├── __tests__/
│   └── services/
│       └── tenants/
│           ├── tenant-service.test.ts
│           ├── tenant-provisioner.test.ts
│           └── limits-enforcer.test.ts
│
packages/shared/src/
├── types/
│   └── tenant.ts                        # Tipos: TenantLimits, TenantSettings, Tenant
```

</details>

---

## Fuera de Alcance

- Dashboard de gestion de tenants (se gestiona solo via API en MVP)
- Billing y facturacion por tenant
- Migracion de datos entre tenants
- Deprovisioning automatico de Service Bus al eliminar tenant (en MVP se deshabilita pero no se elimina)
- Limites dinamicos basados en uso (los limites son fijos, configurados por el super-admin)
- Multi-region: tenants en diferentes regiones de Azure
- Self-service tenant creation (solo super-admin puede crear tenants)

---

## Acceptance Criteria

- [ ] API: POST /tenants crea un tenant con nombre y limites configurables
- [ ] API: GET /tenants lista todos los tenants (solo super-admin)
- [ ] API: GET /tenants/:id devuelve detalle del tenant con limites y uso actual
- [ ] API: PUT /tenants/:id actualiza nombre y/o limites del tenant
- [ ] API: DELETE /tenants/:id deshabilita el tenant (soft delete, no borra datos)
- [ ] Todos los endpoints de /tenants restringidos a super-admin (middleware dedicado)
- [ ] Limites configurables: max_agents, retention_days, command_timeout_ms, ai_quota_monthly, storage_mb
- [ ] Valores por defecto si no se especifican: max_agents=10, retention_days=7, command_timeout_ms=300000, ai_quota_monthly=50, storage_mb=1024
- [ ] Provisioning automatico al crear tenant: subscriptions de Service Bus creadas para los 4 topics
- [ ] Settings por defecto al crear tenant: approval_policy='always-ask', alert_defaults configurados
- [ ] Enforcement de max_agents: registro de agent rechazado con 409 si tenant ha alcanzado el limite
- [ ] Enforcement de ai_quota_monthly: diagnostico IA rechazado con 429 si tenant ha excedido la quota mensual
- [ ] Al actualizar limites: si el nuevo max_agents es menor que el numero actual de agents, se permite el cambio pero se loguea warning (no se eliminan agents existentes)
- [ ] Nombre de tenant unico (constraint UNIQUE en BD)
- [ ] Validacion de rangos de limites: max_agents >= 1, retention_days >= 1 y <= 365, command_timeout_ms >= 5000 y <= 600000, ai_quota_monthly >= 0, storage_mb >= 100

---

## Notas Tecnicas

- **Super-admin**: Rol especial que NO pertenece a ningun tenant. Se identifica por un claim especial en el token JWT de Entra ID (ej: grupo de seguridad de Azure AD "IT-Agents-Platform-Admins") o por un flag en la tabla users con tenant_id NULL. Decision: usar un grupo de seguridad de Entra ID para evitar modificaciones en el esquema de BD.

- **Middleware super-admin**: Separado del middleware RBAC de HIST-043. El RBAC verifica roles dentro de un tenant, el super-admin verifica pertenencia al grupo de plataforma.

- **Provisioning de Service Bus**: Usar el SDK `@azure/arm-servicebus` (Management API) para crear subscriptions programaticamente. Cada subscription tiene un `SqlFilter` con `tenant_id = '<uuid>'`. Topics existentes: `agent-registration`, `agent-heartbeat`, `agent-commands`, `agent-metrics`.

- **Limites en JSONB**: Los limites se almacenan en la columna `settings` de tipo JSONB de la tabla `tenants`. Estructura:
  ```json
  {
    "limits": {
      "max_agents": 50,
      "retention_days": 30,
      "command_timeout_ms": 300000,
      "ai_quota_monthly": 100,
      "storage_mb": 5120
    },
    "approval_policy": "always-ask",
    "alert_defaults": {
      "cpu_threshold": 90,
      "memory_threshold": 90,
      "disk_threshold": 85
    }
  }
  ```

- **LimitsEnforcer**: Servicio singleton que se inyecta en los puntos criticos. Cachea los limites del tenant en memoria (TTL 5 min) para evitar queries a BD en cada verificacion. Invalida cache cuando se actualiza el tenant.

- **Soft delete**: Al eliminar un tenant, se marca con un campo `disabled_at` en vez de borrar. Los agents del tenant dejan de poder autenticarse. Los datos se mantienen para auditoria.

- **Edge case - reducir limites**: Si un tenant tiene 20 agents y el super-admin reduce max_agents a 10, los 20 agents existentes siguen funcionando pero no se pueden registrar nuevos. Se loguea un warning "Tenant X has 20 agents but limit is 10".

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/db/migrations/0XX_extend_tenants_limits.sql` [POR CREAR] | CREAR | Anadir columna disabled_at, constraint UNIQUE en name |
| `packages/cloud-api/src/routes/tenants.ts` [POR CREAR] | CREAR | Endpoints CRUD /tenants (super-admin) |
| `packages/cloud-api/src/services/tenants/tenant-service.ts` [POR CREAR] | CREAR | Logica de negocio: CRUD de tenants |
| `packages/cloud-api/src/services/tenants/tenant-provisioner.ts` [POR CREAR] | CREAR | Provisioning automatico: Service Bus subscriptions |
| `packages/cloud-api/src/services/tenants/limits-enforcer.ts` [POR CREAR] | CREAR | Verificacion de limites con cache |
| `packages/cloud-api/src/services/tenants/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/middleware/super-admin.ts` [POR CREAR] | CREAR | Middleware de autorizacion super-admin |
| `packages/cloud-api/src/__tests__/services/tenants/tenant-service.test.ts` [POR CREAR] | CREAR | Tests de logica de negocio |
| `packages/cloud-api/src/__tests__/services/tenants/tenant-provisioner.test.ts` [POR CREAR] | CREAR | Tests de provisioning |
| `packages/cloud-api/src/__tests__/services/tenants/limits-enforcer.test.ts` [POR CREAR] | CREAR | Tests de enforcement de limites |
| `packages/cloud-api/src/__tests__/middleware/super-admin.test.ts` [POR CREAR] | CREAR | Tests del middleware super-admin |
| `packages/shared/src/types/tenant.ts` [POR CREAR] | CREAR | Tipos: TenantLimits, TenantSettings |
| `packages/cloud-api/src/services/registration/*.ts` [MODIFICAR] | MODIFICAR | Integrar LimitsEnforcer en registro de agents |

</details>

---

## Tareas

### Tarea 1: Implementar CRUD de tenants con middleware super-admin

**Bloqueada por**: ninguna (HIST-011 y HIST-015 deben estar completadas)

#### Branch Strategy
```
feature/HIST-047-tenant-onboarding                <- branch de la HU
 └── feature/HIST-047-T1-tenant-crud              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear el middleware `super-admin.ts` que verifica pertenencia al grupo de seguridad de Entra ID. Crear `tenant-service.ts` con la logica de CRUD de tenants: validacion de datos, unicidad de nombre, limites con valores por defecto, soft delete. Crear la migracion SQL para extender la tabla tenants. Crear endpoints CRUD en `routes/tenants.ts`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `super-admin.test.ts` - usuario con grupo de plataforma en token -> next() |
| RED 2 | Escribir test: usuario sin grupo de plataforma -> 403 |
| RED 3 | Escribir test: `tenant-service.test.ts` - `create({ name, limits })` -> crea registro en BD con settings JSONB |
| RED 4 | Escribir test: `create` con nombre duplicado -> lanza TenantNameExistsError |
| RED 5 | Escribir test: `create` sin limites -> usa valores por defecto |
| RED 6 | Escribir test: `update` con limites fuera de rango -> lanza ValidationError |
| RED 7 | Escribir test: `delete` -> marca disabled_at, no borra datos |
| RED 8 | Escribir test: `getById` incluye uso actual (count de agents, quota IA usada) |
| GREEN | Implementar migracion, super-admin middleware, tenant-service, routes |
| REFACTOR | Extraer validaciones, unificar formato de respuesta |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "tenant"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- POST /tenants como super-admin -> 201 con tenant creado
- POST /tenants como admin de tenant -> 403
- GET /tenants/:id -> incluye limites y uso actual

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-047-T1-tenant-crud` desde `feature/HIST-047-tenant-onboarding`
2. **Usar skill `/brainstorming`** -> explorar patron super-admin, estructura de settings JSONB
3. **Entrar en plan mode** -> disenar API, validaciones, formato de respuesta
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-047-tenant-onboarding`

---

### Tarea 2: Implementar provisioning automatico y enforcement de limites

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-047-tenant-onboarding                  <- branch de la HU
 └── feature/HIST-047-T2-provisioning               <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `tenant-provisioner.ts` que, al crear un tenant, configura automaticamente las subscriptions de Service Bus filtradas por tenant_id. Crear `limits-enforcer.ts` con cache en memoria que verifica limites en puntos criticos: registro de agents (max_agents) y diagnostico IA (ai_quota_monthly). Integrar limits-enforcer en el servicio de registro de agents existente.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `tenant-provisioner.test.ts` - `provision(tenantId)` -> crea 4 subscriptions de Service Bus con filtro tenant_id (mock SDK) |
| RED 2 | Escribir test: provisioning falla parcialmente (1 subscription falla) -> rollback de las creadas, lanza ProvisioningError |
| RED 3 | Escribir test: `limits-enforcer.test.ts` - `checkAgentLimit(tenantId)` con tenant bajo limite -> OK |
| RED 4 | Escribir test: `checkAgentLimit` con tenant en limite -> lanza AgentLimitReachedError |
| RED 5 | Escribir test: `checkAiQuota(tenantId)` con quota agotada -> lanza AiQuotaExceededError |
| RED 6 | Escribir test: cache de limites -> segunda llamada en < 5 min no hace query a BD |
| RED 7 | Escribir test: actualizar tenant invalida cache -> siguiente llamada lee de BD |
| GREEN | Implementar tenant-provisioner, limits-enforcer, integrar en registro de agents |
| REFACTOR | Verificar rollback de provisioning, TTL de cache configurable |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "provisioner"` -> pasan
- `pnpm --filter @it-agents/cloud-api test -- --grep "limits-enforcer"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear tenant -> verificar en Azure Portal que las subscriptions de Service Bus existen
- Registrar agents hasta el limite -> siguiente registro rechazado con 409
- Actualizar max_agents de un tenant -> nuevo limite efectivo inmediatamente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-047-T2-provisioning` desde `feature/HIST-047-tenant-onboarding`
2. **Usar skill `/brainstorming`** -> explorar provisioning transaccional, cache strategy
3. **Entrar en plan mode** -> disenar rollback de provisioning, patron de cache con invalidacion
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-047-tenant-onboarding`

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
