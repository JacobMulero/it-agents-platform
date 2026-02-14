# HIST-012: API REST basica con autenticacion

> **Estado**: Pendiente de sprint planning
> **Fase**: 2 - Cloud API
> **Depende de**: [HIST-011](./HIST-011-esquema-bd-postgresql.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** dashboard **quiero** una API REST autenticada **para** consultar y gestionar agents con aislamiento por tenant

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-011 existira el esquema de BD con RLS, rol `app_user` y el helper `tenant-context.ts`. No existe servidor HTTP ni endpoints. El package `cloud-api` tiene estructura base pero sin framework web.

### Objetivo
Crear un servidor HTTP con Express o Fastify (decision en brainstorming) que exponga endpoints REST autenticados con Azure Entra ID (JWT validation). El middleware de autenticacion debe extraer el tenant del token JWT y configurar el contexto RLS para cada request. Incluir endpoints iniciales: `GET /health`, `GET /agents`, `GET /agents/:id`.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo de un request autenticado:**
```
Cliente (Dashboard)
      |
  Authorization: Bearer <JWT de Azure Entra ID>
      |
      v
+-----+------+
| API Server |
| (Express/  |
|  Fastify)  |
+-----+------+
      |
  1. Rate limiting middleware
      |
  2. Auth middleware:
     - Extrae JWT del header Authorization
     - Valida firma con JWKS de Azure Entra ID
     - Extrae claims: oid (user ID), tid (tenant ID), roles
     - Si token invalido/expirado -> 401
      |
  3. Tenant isolation middleware:
     - Busca user en BD por entra_id (oid del JWT)
     - Si user no existe -> 403 "User not registered"
     - Extrae tenant_id del user
     - Inyecta tenant_id en request context
      |
  4. Route handler:
     - Usa withTenantContext(pool, req.tenantId, ...)
     - RLS filtra automaticamente por tenant
     - Retorna datos solo del tenant del usuario
      |
  5. Response: JSON estandar
     { data: [...], meta: { total, page } }
     o
     { error: { code, message } }
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
+-- server.ts                         # Crea y configura la app
+-- app.ts                            # Entry point, arranca servidor
+-- middleware/
|   +-- auth.ts                       # JWT validation con Azure Entra ID
|   +-- tenant-isolation.ts           # Extrae tenant del user, inyecta en context
|   +-- rate-limit.ts                 # Rate limiting basico
|   +-- error-handler.ts              # Error handler global
|   +-- request-id.ts                 # Genera request ID para logging
+-- routes/
|   +-- health.ts                     # GET /health
|   +-- agents.ts                     # GET /agents, GET /agents/:id
|   +-- index.ts                      # Registra todas las rutas
+-- types/
|   +-- express.d.ts                  # Extensiones de Request (tenantId, userId)
+-- __tests__/
    +-- middleware/
    |   +-- auth.test.ts
    |   +-- tenant-isolation.test.ts
    |   +-- rate-limit.test.ts
    +-- routes/
        +-- health.test.ts
        +-- agents.test.ts
```

</details>

---

## Fuera de Alcance

- Endpoints de comandos, tareas cron, metricas (fases posteriores)
- WebSocket para real-time (HIST-029)
- RBAC granular (admin/operator/viewer) - se implementa en HIST-043; aqui todos los usuarios autenticados tienen acceso
- Registration tokens API (HIST-052)
- Autenticacion de agents (API key + fingerprint) - otro flujo separado
- Swagger/OpenAPI documentation
- CORS configuracion para produccion

---

## Acceptance Criteria

- [ ] Servidor Express o Fastify con TypeScript funcional en `packages/cloud-api`
- [ ] Endpoint `GET /health` retorna `{ status: "ok" }` sin autenticacion
- [ ] Endpoint `GET /agents` retorna lista de agents del tenant del usuario autenticado
- [ ] Endpoint `GET /agents/:id` retorna detalle de un agent (404 si no existe o no pertenece al tenant)
- [ ] Autenticacion via Azure Entra ID: JWT validation con JWKS endpoint
- [ ] Middleware de tenant isolation: toda query filtrada por tenant del usuario autenticado
- [ ] Rate limiting basico (configurable, default 100 req/min por IP)
- [ ] Respuestas con formato estandar: `{ data, meta }` para exito, `{ error: { code, message } }` para errores
- [ ] Request sin header `Authorization` -> 401
- [ ] Token JWT expirado -> 401
- [ ] Token valido pero usuario sin tenant asignado en BD -> 403
- [ ] Logging estructurado con request ID en cada log

---

## Notas Tecnicas

- **Azure Entra ID JWT validation**: Usar libreria `jwks-rsa` para obtener las claves publicas del endpoint JWKS de Azure (`https://login.microsoftonline.com/{tenant}/.well-known/openid-configuration`). Validar: issuer, audience, expiration, signature. Claims relevantes: `oid` (object ID del usuario), `tid` (tenant ID de Entra), `preferred_username` (email).
- **IMPORTANTE**: El `tid` del JWT de Entra ID es el tenant de Azure AD, NO el tenant de la plataforma. El mapeo entre el `oid` del usuario de Entra y el `tenant_id` de la plataforma se hace via la tabla `users` (buscar por `entra_id = oid`).
- **Token expirado mid-request**: El middleware de auth valida el token al inicio del request. Si el token expira durante un request largo, no se interrumpe (la validacion es al inicio, no continua).
- **Rate limiting**: Usar `express-rate-limit` o equivalente en Fastify. Configurar por IP y opcionalmente por usuario. En desarrollo, el rate limit puede ser mas permisivo.
- **Formato de respuesta estandar**: Inspirado en JSON:API pero simplificado:
  ```json
  { "data": [...], "meta": { "total": 42, "page": 1, "pageSize": 20 } }
  { "error": { "code": "UNAUTHORIZED", "message": "Token expired" } }
  ```
- **Express vs Fastify**: Decision a tomar en brainstorming. Fastify tiene mejor performance y schema validation nativa. Express tiene mayor ecosistema. Ambos soportan TypeScript bien.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/server.ts` [POR CREAR] | CREAR | Configuracion del servidor HTTP |
| `packages/cloud-api/src/app.ts` [POR CREAR] | CREAR | Entry point, arranca servidor |
| `packages/cloud-api/src/middleware/auth.ts` [POR CREAR] | CREAR | JWT validation con Azure Entra ID JWKS |
| `packages/cloud-api/src/middleware/tenant-isolation.ts` [POR CREAR] | CREAR | Extrae tenant del user y lo inyecta en context |
| `packages/cloud-api/src/middleware/rate-limit.ts` [POR CREAR] | CREAR | Rate limiting basico por IP |
| `packages/cloud-api/src/middleware/error-handler.ts` [POR CREAR] | CREAR | Error handler global con formato estandar |
| `packages/cloud-api/src/middleware/request-id.ts` [POR CREAR] | CREAR | Genera UUID como request ID |
| `packages/cloud-api/src/routes/health.ts` [POR CREAR] | CREAR | GET /health endpoint |
| `packages/cloud-api/src/routes/agents.ts` [POR CREAR] | CREAR | GET /agents, GET /agents/:id |
| `packages/cloud-api/src/routes/index.ts` [POR CREAR] | CREAR | Registro de todas las rutas |
| `packages/cloud-api/src/types/express.d.ts` [POR CREAR] | CREAR | Extensiones de tipos para Request |
| `packages/cloud-api/src/__tests__/middleware/auth.test.ts` [POR CREAR] | CREAR | Tests de auth middleware |
| `packages/cloud-api/src/__tests__/middleware/tenant-isolation.test.ts` [POR CREAR] | CREAR | Tests de tenant isolation |
| `packages/cloud-api/src/__tests__/middleware/rate-limit.test.ts` [POR CREAR] | CREAR | Tests de rate limiting |
| `packages/cloud-api/src/__tests__/routes/health.test.ts` [POR CREAR] | CREAR | Tests de health endpoint |
| `packages/cloud-api/src/__tests__/routes/agents.test.ts` [POR CREAR] | CREAR | Tests de agents endpoints |
| `packages/cloud-api/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencias: express/fastify, jwks-rsa, jsonwebtoken, express-rate-limit, pino |

</details>

---

## Tareas

### Tarea 1: Crear servidor HTTP con middlewares de auth y tenant isolation

**Bloqueada por**: ninguna (HIST-011 debe estar completada)

#### Branch Strategy
```
feature/HIST-012-api-rest                      <- branch de la HU
 └── feature/HIST-012-T1-server-auth           <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear el servidor HTTP en `packages/cloud-api/src/server.ts` con el framework elegido (Express/Fastify). Implementar los middlewares: `request-id.ts` (genera UUID por request), `auth.ts` (valida JWT de Azure Entra ID usando JWKS), `tenant-isolation.ts` (busca user por `entra_id`, extrae `tenant_id`, inyecta en request context), `rate-limit.ts` (limita 100 req/min por IP), `error-handler.ts` (formato estandar de errores). Crear `GET /health` como endpoint sin auth.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `auth.test.ts` - request sin header Authorization -> middleware responde 401 con `{ error: { code: "UNAUTHORIZED", message: "Missing authorization header" } }` |
| RED 2 | Escribir test: `auth.test.ts` - request con JWT expirado (mock de jwks-rsa) -> middleware responde 401 con `{ error: { code: "UNAUTHORIZED", message: "Token expired" } }` |
| RED 3 | Escribir test: `auth.test.ts` - request con JWT valido -> middleware inyecta `req.auth = { oid, tid, email }` y llama next() |
| RED 4 | Escribir test: `tenant-isolation.test.ts` - user con entra_id existente en BD -> inyecta `req.tenantId` y `req.userId` |
| RED 5 | Escribir test: `tenant-isolation.test.ts` - user con entra_id NO existente en BD -> responde 403 |
| RED 6 | Escribir test: `health.test.ts` - GET /health sin auth -> retorna 200 `{ status: "ok" }` |
| GREEN | Implementar server.ts, middlewares, health route |
| REFACTOR | Extraer tipos de auth claims, verificar que error handler cubre todos los casos (validation, auth, not found, server error) |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de middlewares y health pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar servidor en local -> `curl http://localhost:3000/health` retorna 200
- `curl http://localhost:3000/agents` sin token -> retorna 401
- `curl http://localhost:3000/agents -H "Authorization: Bearer <token-valido>"` -> retorna 200 con lista de agents

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-012-T1-server-auth` desde `feature/HIST-012-api-rest`
2. **Usar skill `/brainstorming`** -> explorar Express vs Fastify, patron de middleware, JWKS caching
3. **Entrar en plan mode** -> disenar API del servidor, middleware chain, manejo de errores
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-012-api-rest`

---

### Tarea 2: Implementar endpoints de agents con tenant isolation

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-012-api-rest                        <- branch de la HU
 └── feature/HIST-012-T2-agents-endpoints        <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar los endpoints `GET /agents` y `GET /agents/:id` que usan `withTenantContext()` (HIST-011) para filtrar por tenant automaticamente via RLS. `GET /agents` soporta paginacion (`?page=1&pageSize=20`) y retorna formato estandar con meta. `GET /agents/:id` retorna 404 si el agent no existe o no pertenece al tenant del usuario.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `agents.test.ts` - GET /agents con usuario de tenant-A -> retorna solo agents de tenant-A (mock de BD con datos de dos tenants) |
| RED 2 | Escribir test: `agents.test.ts` - GET /agents con paginacion `?page=2&pageSize=5` -> retorna pagina correcta con meta `{ total, page, pageSize }` |
| RED 3 | Escribir test: `agents.test.ts` - GET /agents/:id con id de agent de otro tenant -> retorna 404 (no 403, para no revelar existencia) |
| RED 4 | Escribir test: `agents.test.ts` - GET /agents/:id con id valido del tenant -> retorna agent con todos los campos |
| RED 5 | Escribir test: `agents.test.ts` - GET /agents/:id con id que no existe -> retorna 404 |
| GREEN | Implementar routes/agents.ts con queries usando withTenantContext |
| REFACTOR | Extraer query builder o repository pattern, verificar que no hay SQL injection (usar parametrized queries) |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de agents endpoints pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Con token de usuario de tenant-A, GET /agents -> solo ve agents de tenant-A
- GET /agents/:id con id de agent de tenant-B -> 404
- GET /agents?page=1&pageSize=2 -> paginacion correcta

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-012-T2-agents-endpoints` desde `feature/HIST-012-api-rest`
2. **Usar skill `/brainstorming`** -> explorar repository pattern, paginacion, query safety
3. **Entrar en plan mode** -> disenar API de los endpoints, response shapes
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-012-api-rest`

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
