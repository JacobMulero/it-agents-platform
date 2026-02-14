# HIST-035: Configuracion de approval policies por tenant

> **Estado**: Pendiente de sprint planning
> **Fase**: 6 - Human-in-the-loop
> **Depende de**: [HIST-034](./HIST-034-modelo-approval-requests.md), [HIST-012](./HIST-012-api-rest-autenticacion.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** admin **quiero** configurar la politica de aprobacion de mi tenant **para** definir que acciones requieren aprobacion humana

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-034 existira la tabla `approval_requests` con RLS. Tras HIST-012 existira la API REST autenticada con Azure Entra ID y middleware de tenant isolation. La tabla `tenants` (HIST-011) tiene una columna `settings JSONB` donde se almacena configuracion del tenant. No existe configuracion de politicas de aprobacion.

### Objetivo
Implementar 4 politicas de aprobacion configurables por tenant (`always-ask`, `allowlist`, `critical-only`, `autonomous`), una API REST para consultar y modificar la politica activa, y un mecanismo de propagacion de cambios a los agents via Azure Service Bus. Para la politica `allowlist`, se necesita un CRUD de acciones permitidas sin aprobacion.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo - Configuracion de politicas:**
```
Admin accede a Settings
        |
  GET /tenant/settings/approval-policy
        |
  Muestra politica actual + allowlist (si aplica)
        |
  Admin cambia politica
        |
  PUT /tenant/settings/approval-policy
        |
  Valida nueva politica y datos
        |
  Guarda en tenants.settings.approval_policy
        |
  Publica mensaje en Service Bus: policy_changed
        |
  Agents reciben nueva politica y la aplican localmente
```

**Politicas soportadas:**
```
┌─────────────────────────────────────────────────────────────────┐
│ always-ask     │ Toda accion requiere aprobacion               │
│ allowlist      │ Acciones en la lista se ejecutan sin aprobar   │
│ critical-only  │ Solo acciones con risk_level >= high requieren │
│ autonomous     │ Ninguna accion requiere aprobacion             │
└─────────────────────────────────────────────────────────────────┘
```

**Allowlist - estructura en settings JSONB:**
```json
{
  "approval_policy": {
    "mode": "allowlist",
    "allowlist": [
      { "action": "disk-cleanup", "description": "Limpieza de disco temporal" },
      { "action": "service-restart:nginx", "description": "Restart de nginx" },
      { "action": "check-*", "description": "Cualquier check (wildcard)" }
    ],
    "default_timeout_minutes": 60
  }
}
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── routes/
│   └── tenant-settings.routes.ts            # GET/PUT /tenant/settings/approval-policy
├── services/
│   └── approval-policy.service.ts           # Logica de negocio de politicas
├── validators/
│   └── approval-policy.validator.ts         # Validacion de politicas y allowlist
└── __tests__/
    ├── routes/
    │   └── tenant-settings.routes.test.ts   # Tests de endpoints
    ├── services/
    │   └── approval-policy.service.test.ts  # Tests de logica de negocio
    └── validators/
        └── approval-policy.validator.test.ts # Tests de validacion

packages/shared/src/
├── types/
│   └── approval-policy.ts                   # Tipos de politicas
└── utils/
    └── wildcard-match.ts                    # Matcher de wildcards para allowlist
```

</details>

---

## Fuera de Alcance

- Evaluacion de politicas en el agent al ejecutar (HIST-036)
- UI de configuracion de politicas en dashboard (HIST-048)
- Politicas por grupo de agents (futuro)
- Politicas por usuario/rol (futuro)
- Aprobacion en cadena (multiples aprobadores) (futuro)
- Schedules de politicas (ej: "autonomous" de noche, "critical-only" de dia)
- Webhooks o notificaciones al cambiar politica

---

## Acceptance Criteria

- [ ] 4 politicas soportadas: `always-ask`, `allowlist`, `critical-only`, `autonomous`
- [ ] API `GET /tenant/settings/approval-policy` retorna la politica actual del tenant autenticado
- [ ] API `PUT /tenant/settings/approval-policy` actualiza la politica del tenant autenticado
- [ ] Solo usuarios con rol admin pueden modificar la politica (el middleware de auth valida rol)
- [ ] Para politica `allowlist`: CRUD de acciones permitidas dentro del mismo endpoint PUT
- [ ] Allowlist soporta wildcards simples (ej: `check-*` matchea `check-disk`, `check-memory`)
- [ ] Validacion: `mode` debe ser uno de los 4 valores validos
- [ ] Validacion: si `mode = allowlist`, debe incluir array `allowlist` con al menos 1 entrada
- [ ] Validacion: `default_timeout_minutes` debe ser entre 1 y 1440 (24h)
- [ ] Al cambiar politica, se publica mensaje `policy_changed` en Service Bus con la nueva politica
- [ ] El mensaje de Service Bus incluye: tenant_id, nueva politica completa, timestamp
- [ ] Si la BD falla al guardar, no se publica el mensaje en Service Bus (consistencia)
- [ ] Si Service Bus falla al publicar, la politica se guarda en BD igualmente (best-effort propagation) y se loguea warning
- [ ] Tests de integracion para cada endpoint con autenticacion mockeada
- [ ] Tests de validacion para cada politica y edge cases

---

## Notas Tecnicas

- **Almacenamiento en JSONB**: La politica se almacena en `tenants.settings.approval_policy`. No crear tabla nueva. Usar `jsonb_set` para actualizar solo la parte de approval_policy sin sobreescribir otros settings:
  ```sql
  UPDATE tenants
  SET settings = jsonb_set(settings, '{approval_policy}', $1::jsonb),
      updated_at = NOW()
  WHERE id = current_setting('rls.tenant_id')::uuid
  RETURNING settings->'approval_policy';
  ```

- **Wildcards en allowlist**: Implementar un matcher simple en `@it-agents/shared` que convierta `*` a regex `.*`. Solo soportar `*` como wildcard (no `?`, no `**`). El matcher debe estar en shared porque el agent tambien lo necesitara (HIST-036). Ejemplo: `check-*` -> `/^check-.*$/`.

- **Propagacion via Service Bus**: Publicar en el topic `agent-commands` con tipo de mensaje `policy_changed`. Los agents suscritos a este topic recibiran la nueva politica. La propagacion es best-effort: si Service Bus no esta disponible, los agents seguiran con la politica anterior hasta que reconecten y sincronicen.

- **Politica por defecto**: Si un tenant no tiene politica configurada, asumir `critical-only` como default seguro. NUNCA asumir `autonomous` como default.

- **Validacion estricta**: Rechazar cualquier campo extra no reconocido en el body del PUT. Usar un validator que sea whitelist-only (solo campos conocidos).

- **Consistencia BD/Service Bus**: No usar transacciones distribuidas. Patron: guardar en BD primero, luego publicar en Service Bus. Si la publicacion falla, la politica esta guardada pero los agents no se enteran hasta que sincronicen. Loguear el error como WARNING y continuar. Considerar un job de reconciliacion como mejora futura.

- **Cambio de politica con solicitudes pendientes**: Si se cambia de `always-ask` a `autonomous` mientras hay solicitudes pendientes, las solicitudes pendientes siguen su ciclo normal (no se auto-aprueban). La nueva politica solo aplica a acciones futuras.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/routes/tenant-settings.routes.ts` [POR CREAR] | CREAR | Endpoints GET/PUT /tenant/settings/approval-policy |
| `packages/cloud-api/src/services/approval-policy.service.ts` [POR CREAR] | CREAR | Logica de negocio: leer, actualizar, propagar |
| `packages/cloud-api/src/validators/approval-policy.validator.ts` [POR CREAR] | CREAR | Validacion de politicas, allowlist, timeout |
| `packages/cloud-api/src/__tests__/routes/tenant-settings.routes.test.ts` [POR CREAR] | CREAR | Tests de integracion de endpoints |
| `packages/cloud-api/src/__tests__/services/approval-policy.service.test.ts` [POR CREAR] | CREAR | Tests de logica de negocio |
| `packages/cloud-api/src/__tests__/validators/approval-policy.validator.test.ts` [POR CREAR] | CREAR | Tests de validacion |
| `packages/shared/src/types/approval-policy.ts` [POR CREAR] | CREAR | Tipos TypeScript para politicas |
| `packages/shared/src/utils/wildcard-match.ts` [POR CREAR] | CREAR | Matcher de wildcards simple |
| `packages/shared/src/__tests__/utils/wildcard-match.test.ts` [POR CREAR] | CREAR | Tests del matcher |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos y utils de politicas |

</details>

---

## Tareas

### Tarea 1: Implementar tipos y wildcard matcher en shared

**Bloqueada por**: ninguna (HIST-034 T1 debe estar completada para los tipos de approval)

#### Branch Strategy
```
feature/HIST-035-approval-policies             <- branch de la HU
 └── feature/HIST-035-T1-shared-types          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear en `@it-agents/shared` los tipos TypeScript para las politicas de aprobacion (`ApprovalPolicyMode`, `ApprovalPolicy`, `AllowlistEntry`) y el wildcard matcher (`wildcardMatch(pattern, value): boolean`). El matcher convierte `*` a regex `.*` y evalua el match completo (anchored). Los tipos y el matcher seran usados tanto por cloud-api como por agent.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `wildcard-match.test.ts` - `wildcardMatch('check-*', 'check-disk')` -> true |
| RED 2 | Escribir test: `wildcardMatch('check-*', 'restart-nginx')` -> false |
| RED 3 | Escribir test: `wildcardMatch('*', 'anything')` -> true (wildcard total) |
| RED 4 | Escribir test: `wildcardMatch('exact-match', 'exact-match')` -> true (sin wildcard) |
| RED 5 | Escribir test: `wildcardMatch('service-restart:*', 'service-restart:nginx')` -> true (wildcard al final con caracter especial) |
| GREEN | Implementar tipos y wildcardMatch |
| REFACTOR | Verificar edge cases: string vacio, pattern vacio, caracteres regex especiales escapados |

#### Tests Automaticos
- `pnpm --filter @it-agents/shared test -- --grep "wildcard"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Importar tipos desde `@it-agents/cloud-api` -> sin errores de TypeScript

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-035-T1-shared-types` desde `feature/HIST-035-approval-policies`
2. **Usar skill `/brainstorming`** -> explorar wildcard matching strategy, regex escaping
3. **Entrar en plan mode** -> disenar tipos y API del matcher
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-035-approval-policies`

---

### Tarea 2: Implementar servicio y validador de approval policies

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-035-approval-policies                  <- branch de la HU
 └── feature/HIST-035-T2-service                    <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `approval-policy.service.ts` con metodos `getPolicy(tenantId)` y `updatePolicy(tenantId, policy)`. El servicio lee/escribe en `tenants.settings.approval_policy` via JSONB. Al actualizar, primero guarda en BD y luego publica `policy_changed` en Service Bus (best-effort). Crear `approval-policy.validator.ts` que valida el body del PUT: mode valido, allowlist presente si mode=allowlist, timeout dentro de rango, sin campos extra.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `approval-policy.validator.test.ts` - validar politica con mode='always-ask' -> valid |
| RED 2 | Escribir test: validar politica con mode='allowlist' sin allowlist array -> invalid con error descriptivo |
| RED 3 | Escribir test: validar politica con mode='invalid-mode' -> invalid |
| RED 4 | Escribir test: validar politica con default_timeout_minutes=0 -> invalid (fuera de rango) |
| RED 5 | Escribir test: `approval-policy.service.test.ts` - `getPolicy()` de tenant sin politica configurada -> retorna default 'critical-only' |
| RED 6 | Escribir test: `updatePolicy()` con politica valida -> actualiza BD y publica en Service Bus |
| RED 7 | Escribir test: `updatePolicy()` con Service Bus no disponible -> actualiza BD, loguea warning, no lanza error |
| GREEN | Implementar servicio, validador y queries SQL |
| REFACTOR | Extraer constantes, verificar que jsonb_set no sobreescribe otros settings |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "approval-policy"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Llamar getPolicy con tenant sin politica -> retorna default
- Llamar updatePolicy -> verificar en BD que settings.approval_policy cambio

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-035-T2-service` desde `feature/HIST-035-approval-policies`
2. **Usar skill `/brainstorming`** -> explorar validacion strategy, jsonb_set, consistencia BD/SB
3. **Entrar en plan mode** -> disenar API del servicio, queries SQL, manejo de errores
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-035-approval-policies`

---

### Tarea 3: Implementar endpoints REST de approval policy

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-035-approval-policies                  <- branch de la HU
 └── feature/HIST-035-T3-routes                     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `tenant-settings.routes.ts` con dos endpoints: `GET /tenant/settings/approval-policy` (retorna politica actual) y `PUT /tenant/settings/approval-policy` (actualiza politica). El GET es accesible por cualquier usuario autenticado del tenant. El PUT solo por admins. Integrar con el servicio y validador de las tareas anteriores. Respuestas en formato JSON estandar del proyecto.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `tenant-settings.routes.test.ts` - GET /tenant/settings/approval-policy con auth valida -> 200 con politica del tenant |
| RED 2 | Escribir test: GET sin auth -> 401 |
| RED 3 | Escribir test: PUT con rol admin y body valido -> 200 con politica actualizada |
| RED 4 | Escribir test: PUT con rol operator (no admin) -> 403 |
| RED 5 | Escribir test: PUT con body invalido (mode desconocido) -> 400 con error descriptivo |
| RED 6 | Escribir test: PUT con mode='allowlist' y allowlist valida -> 200 |
| GREEN | Implementar routes, middleware de rol, integracion con servicio |
| REFACTOR | Verificar formato de respuesta consistente, error handling |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "tenant-settings"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- curl GET /tenant/settings/approval-policy con JWT valido -> respuesta correcta
- curl PUT con body valido y rol admin -> politica actualizada

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-035-T3-routes` desde `feature/HIST-035-approval-policies`
2. **Usar skill `/brainstorming`** -> explorar estructura de routes, middleware de roles
3. **Entrar en plan mode** -> disenar endpoints, formato de respuesta, error codes
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-035-approval-policies`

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
