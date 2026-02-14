# HIST-052: Generacion de registration tokens para agents

> **Estado**: Pendiente de sprint planning
> **Fase**: 2 - Cloud API
> **Depende de**: [HIST-012](./HIST-012-api-rest-autenticacion.md)
> **Tamano**: S
> **Story Points**: 3

## Historia de Usuario

**Como** admin **quiero** generar tokens de registro **para** que los agents se vinculen a mi tenant de forma segura al instalarse

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-012 existira la API REST con autenticacion Azure Entra ID, middleware de tenant isolation y endpoints basicos. Tras HIST-011 existira el esquema de BD con RLS. El flujo de registro de agents (HIST-013) requiere que el agent envie un `registration_token` para vincularse a un tenant. Este token debe ser generado por un admin del tenant desde la API.

### Objetivo
Implementar la API de gestion de registration tokens que permite a un admin:
- Generar tokens con TTL configurable (default 24 horas)
- Elegir si el token es one-use (un solo agent) o multi-use (despliegues masivos)
- Listar tokens activos de su tenant
- Revocar tokens
El token generado se incluye en la configuracion del agent al instalarlo (variable de entorno o fichero de config).

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo completo del token:**
```
Admin (Dashboard)
      |
  POST /registration-tokens
  {
    type: "one-use" | "multi-use",
    max_uses: 50,              // solo para multi-use
    expires_in_hours: 24,      // default 24h
    label: "Servidores prod batch 2"  // opcional, para identificar
  }
      |
      v
Cloud API (este endpoint)
      |
  1. Auth middleware: valida JWT, extrae tenant_id
      |
  2. Genera token:
     - Token value: crypto.randomBytes(32).toString('base64url')
     - Token ID: UUID
     - expires_at: NOW() + expires_in_hours
     - type: one-use | multi-use
     - max_uses: null (one-use) | N (multi-use)
     - use_count: 0
      |
  3. Inserta en BD (tabla registration_tokens):
     - id, tenant_id, token_hash, type, max_uses, use_count,
       expires_at, label, revoked, created_by, created_at
     - Almacena hash del token (no el token en claro)
      |
  4. Retorna token en claro (unica vez):
     {
       id: "uuid",
       token: "base64url-token-value",  // Solo en la respuesta de creacion
       type: "multi-use",
       max_uses: 50,
       use_count: 0,
       expires_at: "2026-02-15T12:00:00Z",
       label: "Servidores prod batch 2"
     }
      |
      v
Admin copia el token y lo incluye en la config del agent:
  REGISTRATION_TOKEN=base64url-token-value
      |
      v
Agent al arrancar (HIST-013):
  - Lee REGISTRATION_TOKEN de su config
  - Lo envia en el mensaje de registro
  - Cloud valida el hash contra BD
```

**Flujo de listado:**
```
GET /registration-tokens
      |
  Retorna tokens del tenant (sin el token en claro):
  [
    {
      id: "uuid",
      type: "multi-use",
      max_uses: 50,
      use_count: 12,
      expires_at: "2026-02-15T12:00:00Z",
      label: "Servidores prod batch 2",
      is_active: true,    // computed: no revocado, no expirado, no agotado
      created_at: "2026-02-14T12:00:00Z"
    }
  ]
```

**Flujo de revocacion:**
```
DELETE /registration-tokens/:id
      |
  1. Verifica que el token pertenece al tenant del usuario
  2. Marca como revocado: SET revoked = true, revoked_at = NOW()
  3. No lo borra fisicamente (audit trail)
  4. Retorna 204 No Content
      |
  Si un agent intenta registrarse con un token revocado -> HIST-013 lo rechaza
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
+-- db/
|   +-- migrations/
|       +-- 007_create_registration_tokens.sql  # Tabla + RLS
+-- routes/
|   +-- registration-tokens.ts             # Endpoints CRUD
+-- repositories/
|   +-- registration-token-repository.ts   # (ya existe de HIST-013, se extiende)
+-- services/
|   +-- registration/
|       +-- token-generator.ts             # Genera tokens seguros
+-- __tests__/
    +-- routes/
    |   +-- registration-tokens.test.ts
    +-- services/
        +-- registration/
            +-- token-generator.test.ts
```

</details>

---

## Fuera de Alcance

- Procesamiento del token durante registro del agent (HIST-013)
- UI de dashboard para gestionar tokens (HU futura de dashboard)
- Tokens por grupo de agents (no hay grupos en MVP)
- Notificaciones de token proximo a expirar
- Rate limiting especifico para creacion de tokens (el rate limit global de HIST-012 aplica)

---

## Acceptance Criteria

- [ ] Tabla `registration_tokens` creada con migracion: id, tenant_id, token_hash, type (one-use/multi-use), max_uses, use_count, expires_at, label, revoked, revoked_at, created_by, created_at
- [ ] RLS habilitado con FORCE en tabla `registration_tokens`
- [ ] `POST /registration-tokens` genera token con TTL configurable (default 24h)
- [ ] El token generado se retorna en claro SOLO en la respuesta de creacion (despues solo se almacena el hash)
- [ ] Token puede ser `one-use` (max_uses=1) o `multi-use` (max_uses=N, configurable)
- [ ] `GET /registration-tokens` lista tokens del tenant del usuario (sin el token en claro), con campo computado `is_active`
- [ ] `DELETE /registration-tokens/:id` revoca el token (soft delete, marca `revoked=true`)
- [ ] Token de otro tenant -> 404 (no revela existencia)
- [ ] Solo usuarios autenticados pueden gestionar tokens (middleware de auth de HIST-012)
- [ ] Token generado es criptograficamente seguro (crypto.randomBytes, min 32 bytes)

---

## Notas Tecnicas

- **Token storage**: El token en claro NUNCA se almacena en BD. Se almacena su hash SHA-256 (`token_hash`). Cuando el agent envia el token durante registro (HIST-013), el cloud hashea el valor recibido y lo compara con `token_hash`. Patron identico al de API keys.
- **Token format**: `crypto.randomBytes(32).toString('base64url')` genera un token de 43 caracteres URL-safe (sin padding). Alternativa: `crypto.randomUUID()` es mas legible pero menos entropico (128 bits vs 256 bits). Usar base64url para maximizar entropia.
- **One-use vs multi-use**:
  - `one-use`: `max_uses = 1`. Tras un registro exitoso, `use_count` pasa a 1 y el token queda inactivo. Mas seguro: si el token se filtra, solo puede usarse una vez.
  - `multi-use`: `max_uses = N` (configurable, ej: 50). Para despliegues masivos donde un admin instala agents en muchas maquinas con el mismo token. `use_count` se incrementa en cada registro. Cuando `use_count >= max_uses`, el token queda inactivo.
- **Campo `is_active` (computado)**: Un token esta activo si: `revoked = false` AND `expires_at > NOW()` AND (`type = 'multi-use' AND use_count < max_uses` OR `type = 'one-use' AND use_count = 0`). Este campo se calcula en la query, no se almacena.
- **Race condition con multi-use token**: Si muchos agents se registran simultaneamente con el mismo multi-use token, podrian superar `max_uses` si se verifica `use_count < max_uses` antes de incrementar. Mitigacion: usar `UPDATE registration_tokens SET use_count = use_count + 1 WHERE id = X AND use_count < max_uses RETURNING *`. Si RETURNING no devuelve filas, el token esta agotado.
- **Token generado pero nunca usado**: Tokens expirados se quedan en BD. No borrar - sirven como audit trail. El listado GET filtra por defecto los activos, pero puede incluir parametro `?include_expired=true`.
- **Revocar token mientras agent se registra**: Si un admin revoca un token y simultaneamente un agent intenta registrarse con el, la validacion en HIST-013 verificara `revoked = false` dentro de la transaccion. El que gane la race condition determina el resultado.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/db/migrations/007_create_registration_tokens.sql` [POR CREAR] | CREAR | Tabla registration_tokens + RLS + FORCE + indices |
| `packages/cloud-api/src/routes/registration-tokens.ts` [POR CREAR] | CREAR | POST/GET/DELETE /registration-tokens |
| `packages/cloud-api/src/services/registration/token-generator.ts` [POR CREAR] | CREAR | Genera tokens seguros con crypto.randomBytes |
| `packages/cloud-api/src/repositories/registration-token-repository.ts` [MODIFICAR] | MODIFICAR | Anadir metodos: create, findByTenantId, revoke |
| `packages/cloud-api/src/routes/index.ts` [MODIFICAR] | MODIFICAR | Registrar ruta /registration-tokens |
| `packages/cloud-api/src/__tests__/routes/registration-tokens.test.ts` [POR CREAR] | CREAR | Tests de endpoints de tokens |
| `packages/cloud-api/src/__tests__/services/registration/token-generator.test.ts` [POR CREAR] | CREAR | Tests del generador de tokens |
| `packages/cloud-api/src/__tests__/db/rls-registration-tokens.test.ts` [POR CREAR] | CREAR | Tests RLS de tabla registration_tokens |

</details>

---

## Tareas

### Tarea 1: Crear migracion y modelo de registration tokens

**Bloqueada por**: ninguna (HIST-012 debe estar completada)

#### Branch Strategy
```
feature/HIST-052-registration-tokens                <- branch de la HU
 └── feature/HIST-052-T1-model                      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la migracion SQL `007_create_registration_tokens.sql` con la tabla `registration_tokens`, RLS con FORCE, indices en `(tenant_id)` y `(token_hash)`. Implementar `token-generator.ts` que genera tokens seguros y retorna `{ plain, hash }`. Extender `registration-token-repository.ts` con metodos CRUD.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `token-generator.test.ts` - `generateToken()` retorna `{ plain, hash }` donde plain tiene 43 caracteres (base64url de 32 bytes) y hash es SHA-256 hex de plain |
| RED 2 | Escribir test: `token-generator.test.ts` - dos llamadas a `generateToken()` retornan tokens diferentes (no determinista) |
| RED 3 | Escribir test: `rls-registration-tokens.test.ts` - como `app_user` con tenant-A, no puede ver tokens de tenant-B |
| RED 4 | Escribir test: `rls-registration-tokens.test.ts` - como `app_user` con tenant-A, no puede insertar token con tenant_id de tenant-B |
| GREEN | Crear migracion SQL, implementar token-generator y extender repository |
| REFACTOR | Verificar que el hash se calcula de forma consistente, documentar formato del token |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de token generator y RLS pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar migracion contra BD local -> tabla creada con RLS
- Verificar en psql: `\dp registration_tokens` -> politicas RLS visibles

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-052-T1-model` desde `feature/HIST-052-registration-tokens`
2. **Usar skill `/brainstorming`** -> explorar formato de token, hashing, indices optimos
3. **Entrar en plan mode** -> disenar migracion SQL y generator
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-052-registration-tokens`

---

### Tarea 2: Implementar endpoints CRUD de registration tokens

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-052-registration-tokens                    <- branch de la HU
 └── feature/HIST-052-T2-endpoints                      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar los endpoints `POST /registration-tokens`, `GET /registration-tokens` y `DELETE /registration-tokens/:id`. POST genera el token, lo almacena hasheado y retorna el plain token una unica vez. GET lista tokens del tenant con campo computado `is_active`. DELETE hace soft-delete (marca revoked). Todos los endpoints usan el middleware de auth y tenant isolation de HIST-012.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `registration-tokens.test.ts` - POST con `{ type: "one-use" }` -> retorna 201 con token plain, id, type, expires_at |
| RED 2 | Escribir test: `registration-tokens.test.ts` - POST con `{ type: "multi-use", max_uses: 50 }` -> retorna 201 con max_uses=50, use_count=0 |
| RED 3 | Escribir test: `registration-tokens.test.ts` - POST con TTL custom `{ expires_in_hours: 48 }` -> expires_at = NOW() + 48h |
| RED 4 | Escribir test: `registration-tokens.test.ts` - GET retorna lista de tokens del tenant SIN campo `token` (nunca exponer el plain en listado) |
| RED 5 | Escribir test: `registration-tokens.test.ts` - GET retorna campo `is_active: true` para token no expirado, no revocado, no agotado |
| RED 6 | Escribir test: `registration-tokens.test.ts` - GET retorna campo `is_active: false` para token revocado |
| RED 7 | Escribir test: `registration-tokens.test.ts` - DELETE /registration-tokens/:id -> 204, token pasa a revoked=true, is_active=false |
| RED 8 | Escribir test: `registration-tokens.test.ts` - DELETE /registration-tokens/:id con id de otro tenant -> 404 |
| GREEN | Implementar routes/registration-tokens.ts, registrar en routes/index.ts |
| REFACTOR | Validar inputs (type debe ser one-use o multi-use, max_uses > 0, expires_in_hours > 0), errores descriptivos |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de endpoints pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- POST /registration-tokens con curl autenticado -> recibir token en respuesta
- GET /registration-tokens -> ver token creado en lista sin campo `token`
- DELETE /registration-tokens/:id -> 204, GET ya no muestra como activo
- Intentar usar el token revocado para registrar un agent (HIST-013) -> rechazado

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-052-T2-endpoints` desde `feature/HIST-052-registration-tokens`
2. **Usar skill `/brainstorming`** -> explorar respuesta de creacion (one-time token reveal), validaciones de input
3. **Entrar en plan mode** -> disenar API contracts, response shapes
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-052-registration-tokens`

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
