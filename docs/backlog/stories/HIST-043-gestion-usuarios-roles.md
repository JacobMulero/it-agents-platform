# HIST-043: Gestion de usuarios y roles

> **Estado**: Pendiente de sprint planning
> **Fase**: 8 - Polish y produccion
> **Depende de**: [HIST-027](./HIST-027-setup-react-auth.md), [HIST-012](./HIST-012-api-rest-autenticacion.md)
> **Tamano**: M
> **Story Points**: 8

## Historia de Usuario

**Como** admin **quiero** gestionar usuarios y sus roles **para** controlar el acceso al sistema con permisos granulares

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras las fases 1-7 el sistema funciona con un unico rol admin implicito: cualquier usuario autenticado via Azure Entra ID tiene acceso completo. HIST-012 proporciona la API REST con autenticacion JWT de Entra ID, y HIST-027 el dashboard React con MSAL.js integrado. La tabla `users` ya existe (HIST-011) con columna `role` de tipo `user_role` (admin, operator, viewer), pero no se aplica RBAC en ningun endpoint.

### Objetivo
Implementar gestion completa de usuarios con RBAC:
1. **Invitacion de usuarios** por email via Entra ID (el usuario invitado debe tener cuenta Entra ID en el tenant de Azure AD)
2. **Asignacion de roles**: admin (gestion completa), operator (operaciones diarias), viewer (solo lectura)
3. **RBAC middleware** en cloud-api que valida el rol del usuario autenticado en cada endpoint
4. **CRUD de usuarios** en la API: GET/POST/PUT/DELETE /users
5. **Pagina de gestion de usuarios** en el dashboard dentro de Settings

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo de invitacion de usuario:**
```
Admin abre Settings > Users en dashboard
      |
  Click "Invite User"
      |
  Formulario: email, rol (admin/operator/viewer)
      |
  POST /users { email, role }
      |
  Cloud-API:
    1. Verifica que el email corresponde a un usuario de Entra ID
       (via Microsoft Graph API: GET /users?$filter=mail eq 'email')
    2. Si existe: crea registro en tabla users con entra_id, email, display_name, role, tenant_id
    3. Si no existe en Entra ID: retorna 422 con error claro
      |
  Dashboard muestra usuario en lista
      |
  Cuando el usuario invitado hace login con Entra ID:
    - MSAL.js autentica
    - Cloud-API busca en tabla users por entra_id
    - Si existe: devuelve datos + rol
    - El token JWT incluye claims del usuario
    - RBAC middleware aplica permisos segun rol
```

**RBAC Matrix:**
```
Endpoint                  | Admin | Operator | Viewer
--------------------------|-------|----------|-------
GET /agents               |  OK   |    OK    |   OK
POST /agents/:id/commands |  OK   |    OK    |  403
PUT /tenant/settings      |  OK   |   403    |  403
GET/POST/PUT/DELETE /users|  OK   |   403    |  403
POST /agents/:id/update   |  OK   |   403    |  403
GET /alerts               |  OK   |    OK    |   OK
POST /alert-rules         |  OK   |    OK    |  403
approve/reject approvals  |  OK   |    OK    |  403
DELETE /agents/:id        |  OK   |   403    |  403
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── middleware/
│   ├── rbac.ts                         # Middleware RBAC generico
│   └── rbac.test.ts                    # Tests del middleware
├── routes/
│   └── users.ts                        # CRUD /users
├── services/
│   └── users/
│       ├── user-service.ts             # Logica de negocio
│       ├── entra-id-client.ts          # Cliente Microsoft Graph API
│       └── index.ts
├── __tests__/
│   └── services/
│       └── users/
│           ├── user-service.test.ts
│           └── entra-id-client.test.ts
│
packages/dashboard/src/
├── pages/
│   └── settings/
│       └── UsersPage.tsx               # Pagina de gestion de usuarios
├── components/
│   └── users/
│       ├── UsersList.tsx               # Tabla de usuarios
│       ├── InviteUserDialog.tsx        # Modal de invitacion
│       └── EditUserRoleDialog.tsx      # Modal de edicion de rol
├── hooks/
│   └── useUsers.ts                     # Hook para CRUD de usuarios
│
packages/shared/src/
├── types/
│   └── user.ts                         # Tipos: UserRole, User, InviteUserRequest
```

</details>

---

## Fuera de Alcance

- Integracion con proveedores de identidad distintos a Azure Entra ID
- Roles custom o permisos granulares por endpoint (solo los 3 roles fijos)
- Gestion de grupos de usuarios
- Audit trail de cambios de rol (se registra en logs pero no en tabla dedicada)
- Flujo de auto-registro de usuarios (solo invitacion por admin)
- Sincronizacion bidireccional con Entra ID (solo lectura para validar email)
- MFA o politicas de seguridad avanzadas (delegado a Entra ID)

---

## Acceptance Criteria

- [ ] Admin puede invitar usuarios por email desde el dashboard (Settings > Users)
- [ ] La invitacion valida que el email existe en Azure Entra ID via Microsoft Graph API
- [ ] Si el email no existe en Entra ID: error 422 con mensaje claro ("User not found in Azure Entra ID")
- [ ] Roles asignables: `admin`, `operator`, `viewer`
- [ ] RBAC middleware enforced en todos los endpoints de la API segun la matriz de permisos
- [ ] Viewer recibe 403 al intentar operaciones de escritura (comandos, updates, settings)
- [ ] Operator recibe 403 al intentar operaciones de admin (gestion usuarios, tenant settings, delete agents)
- [ ] API CRUD completo: GET /users (lista), POST /users (invitar), PUT /users/:id (cambiar rol), DELETE /users/:id (eliminar)
- [ ] Endpoint GET /users/me devuelve datos del usuario autenticado con su rol
- [ ] El ultimo admin de un tenant NO puede cambiar su propio rol ni ser eliminado (proteccion contra lockout)
- [ ] Pagina de Settings > Users en dashboard con lista de usuarios, invitacion y cambio de rol
- [ ] Cuando un usuario con sesion activa cambia de rol, los permisos se aplican en la siguiente request (sin necesidad de re-login)
- [ ] Tests unitarios para RBAC middleware con cobertura de los 3 roles
- [ ] Tests de integracion para flujo de invitacion completo

---

## Notas de Interface Design

### Jerarquia de Informacion
1. **Titulo de seccion**: "Team Members" con contador de usuarios activos
2. **Boton primario**: "Invite User" prominente en la esquina superior derecha
3. **Tabla de usuarios**: email, nombre, rol, fecha de invitacion, estado (active/pending)
4. **Acciones por fila**: cambiar rol (dropdown), eliminar (con confirmacion)

### Estados de UI
- **Empty state**: Cuando solo existe el admin actual -> "Invite your team to get started"
- **Loading**: Skeleton de tabla mientras carga la lista
- **Error**: Banner de error si la invitacion falla (email no encontrado en Entra ID)
- **Success**: Toast de confirmacion tras invitar o cambiar rol
- **Confirm delete**: Dialog de confirmacion "Remove [name] from this tenant?"
- **Last admin warning**: Deshabilitar dropdown de rol y boton delete si es el ultimo admin

### Componentes Clave
- `UsersList`: Tabla con columnas [Avatar/Iniciales, Email, Name, Role badge, Joined, Actions]
- `InviteUserDialog`: Modal con campo email (autocomplete desactivado), selector de rol, boton "Send Invite"
- `EditUserRoleDialog`: Modal simple con selector de rol y nota de impacto
- `RoleBadge`: Chip coloreado (admin=rojo, operator=azul, viewer=gris)

### Interacciones
- Invitar usuario: click "Invite" -> modal -> rellenar email + rol -> submit -> toast success/error -> modal cierra -> tabla actualiza
- Cambiar rol: click dropdown en fila -> seleccionar nuevo rol -> confirmacion inline -> toast success
- Eliminar usuario: click icono delete -> dialog confirmacion con nombre -> confirmar -> toast success -> fila desaparece
- Buscar: campo de busqueda filtra la tabla por email o nombre (filtrado client-side dado el bajo volumen)

---

## Notas Tecnicas

- **Microsoft Graph API** para validar usuarios de Entra ID: necesita Application permission `User.Read.All` o Delegated permission `User.ReadBasic.All`. Usar el SDK `@microsoft/microsoft-graph-client` con credenciales de la app.
- **RBAC middleware**: decorador/middleware que recibe roles permitidos y valida contra el rol del usuario en BD. No confiar en claims del token JWT para el rol (el rol esta en nuestra BD, no en Entra ID).
- **Patron de RBAC**:
  ```typescript
  // Uso en routes:
  router.post('/users', rbac(['admin']), usersController.invite);
  router.get('/agents', rbac(['admin', 'operator', 'viewer']), agentsController.list);
  ```
- **Proteccion contra lockout**: Antes de cambiar rol o eliminar un admin, contar admins del tenant. Si es el ultimo, rechazar con 409.
- **Sesion activa y cambio de rol**: El RBAC middleware lee el rol de BD en cada request (no del token cache). Esto permite que cambios de rol sean efectivos inmediatamente sin invalidar la sesion.
- **Edge case - usuario invitado sin login previo**: El registro en `users` se crea inmediatamente con los datos de Graph API. Cuando el usuario haga login por primera vez, el sistema lo reconoce por `entra_id` y le aplica el rol asignado.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/middleware/rbac.ts` [POR CREAR] | CREAR | Middleware RBAC que valida rol del usuario |
| `packages/cloud-api/src/routes/users.ts` [POR CREAR] | CREAR | Endpoints CRUD /users |
| `packages/cloud-api/src/services/users/user-service.ts` [POR CREAR] | CREAR | Logica de negocio: invitar, cambiar rol, eliminar, validar lockout |
| `packages/cloud-api/src/services/users/entra-id-client.ts` [POR CREAR] | CREAR | Cliente Microsoft Graph API para validar emails |
| `packages/cloud-api/src/services/users/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/__tests__/middleware/rbac.test.ts` [POR CREAR] | CREAR | Tests del middleware RBAC |
| `packages/cloud-api/src/__tests__/services/users/user-service.test.ts` [POR CREAR] | CREAR | Tests de logica de negocio |
| `packages/cloud-api/src/__tests__/services/users/entra-id-client.test.ts` [POR CREAR] | CREAR | Tests del cliente Graph API |
| `packages/cloud-api/src/__tests__/routes/users.test.ts` [POR CREAR] | CREAR | Tests de integracion de endpoints |
| `packages/dashboard/src/pages/settings/UsersPage.tsx` [POR CREAR] | CREAR | Pagina de gestion de usuarios |
| `packages/dashboard/src/components/users/UsersList.tsx` [POR CREAR] | CREAR | Tabla de usuarios con acciones |
| `packages/dashboard/src/components/users/InviteUserDialog.tsx` [POR CREAR] | CREAR | Modal de invitacion |
| `packages/dashboard/src/components/users/EditUserRoleDialog.tsx` [POR CREAR] | CREAR | Modal de edicion de rol |
| `packages/dashboard/src/hooks/useUsers.ts` [POR CREAR] | CREAR | Hook para CRUD de usuarios |
| `packages/shared/src/types/user.ts` [POR CREAR] | CREAR | Tipos compartidos de usuario y roles |
| `packages/cloud-api/src/routes/*.ts` [MODIFICAR] | MODIFICAR | Anadir middleware RBAC a todos los endpoints existentes |

</details>

---

## Tareas

### Tarea 1: Implementar middleware RBAC en cloud-api

**Bloqueada por**: ninguna (HIST-027 y HIST-012 deben estar completadas)

#### Branch Strategy
```
feature/HIST-043-users-rbac                   <- branch de la HU
 └── feature/HIST-043-T1-rbac-middleware      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear el middleware `rbac.ts` que recibe un array de roles permitidos y valida que el usuario autenticado (extraido del JWT por el middleware de auth existente de HIST-012) tenga un rol permitido consultando la tabla `users` de BD. Si no tiene permiso, retorna 403. Incluir proteccion especial para endpoints de admin.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `rbac.test.ts` - usuario con rol `admin` accede a endpoint con `rbac(['admin'])` -> next() llamado |
| RED 2 | Escribir test: usuario con rol `viewer` accede a endpoint con `rbac(['admin', 'operator'])` -> res.status(403) |
| RED 3 | Escribir test: usuario sin rol en BD (no existe en tabla users) -> res.status(403) |
| RED 4 | Escribir test: `rbac(['admin', 'operator', 'viewer'])` -> cualquier rol pasa |
| GREEN | Implementar middleware RBAC con query a BD |
| REFACTOR | Cachear rol del usuario en request para evitar queries repetidas en misma request |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "rbac"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Llamar a endpoint protegido con token de usuario viewer -> 403
- Llamar con token de admin -> 200

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-043-T1-rbac-middleware` desde `feature/HIST-043-users-rbac`
2. **Usar skill `/brainstorming`** -> explorar patrones RBAC, middleware vs decorator
3. **Entrar en plan mode** -> disenar API del middleware, patron de cache por request
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-043-users-rbac`

---

### Tarea 2: Implementar CRUD de usuarios y cliente Microsoft Graph API

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-043-users-rbac                    <- branch de la HU
 └── feature/HIST-043-T2-user-service          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `user-service.ts` con logica de negocio para invitar usuarios (validar en Entra ID, crear en BD), cambiar rol (con proteccion de lockout), eliminar usuarios. Crear `entra-id-client.ts` que usa Microsoft Graph API para buscar usuarios por email. Crear endpoints CRUD en `routes/users.ts`. Proteger todos los endpoints existentes con el middleware RBAC.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `entra-id-client.test.ts` - `findByEmail('user@company.com')` con mock de Graph API -> retorna { entraId, email, displayName } |
| RED 2 | Escribir test: `entra-id-client.test.ts` - email no encontrado en Entra ID -> retorna null |
| RED 3 | Escribir test: `user-service.test.ts` - `invite(email, role, tenantId)` con email valido en Entra ID -> crea registro en BD |
| RED 4 | Escribir test: `user-service.test.ts` - invitar email que no existe en Entra ID -> lanza UserNotFoundInEntraError |
| RED 5 | Escribir test: `user-service.test.ts` - invitar email que ya esta en el tenant -> lanza UserAlreadyExistsError |
| RED 6 | Escribir test: `user-service.test.ts` - cambiar rol del ultimo admin -> lanza LastAdminError |
| RED 7 | Escribir test: `user-service.test.ts` - eliminar ultimo admin -> lanza LastAdminError |
| GREEN | Implementar user-service, entra-id-client y routes |
| REFACTOR | Extraer validaciones, unificar errores, aplicar RBAC a endpoints existentes |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "user-service"` -> pasan
- `pnpm --filter @it-agents/cloud-api test -- --grep "users route"` -> pasan (integracion)
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- POST /users con email valido -> 201 con usuario creado
- POST /users con email inexistente en Entra ID -> 422
- PUT /users/:id cambiar rol del ultimo admin -> 409
- GET /users -> lista de usuarios del tenant

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-043-T2-user-service` desde `feature/HIST-043-users-rbac`
2. **Usar skill `/brainstorming`** -> explorar integracion Graph API, patron de validacion
3. **Entrar en plan mode** -> disenar flujo de invitacion, error handling, lockout protection
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-043-users-rbac`

---

### Tarea 3: Implementar pagina de gestion de usuarios en dashboard

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-043-users-rbac                       <- branch de la HU
 └── feature/HIST-043-T3-dashboard-users          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la pagina `UsersPage.tsx` en Settings con la tabla de usuarios, modal de invitacion, edicion de rol y eliminacion. Incluir el hook `useUsers.ts` para comunicacion con la API. La pagina solo es accesible para usuarios con rol `admin`. Aplicar las Notas de Interface Design definidas en esta HU.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `UsersPage.test.tsx` - renderiza tabla con usuarios del tenant (mock API) |
| RED 2 | Escribir test: click "Invite User" -> abre modal con campos email y rol |
| RED 3 | Escribir test: submit invitacion con email valido -> llama POST /users y actualiza tabla |
| RED 4 | Escribir test: submit invitacion con email invalido -> muestra error de Entra ID |
| RED 5 | Escribir test: cambiar rol del ultimo admin -> boton deshabilitado / muestra warning |
| RED 6 | Escribir test: eliminar usuario -> dialog de confirmacion -> confirmar -> desaparece de tabla |
| GREEN | Implementar componentes React segun Interface Design |
| REFACTOR | Verificar accesibilidad, responsive, estados de carga/error |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "UsersPage"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a Settings > Users como admin -> tabla visible
- Invitar usuario con email real de Entra ID -> aparece en tabla
- Intentar acceder a Settings > Users como viewer -> redirect o 403

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-043-T3-dashboard-users` desde `feature/HIST-043-users-rbac`
2. **Leer `.interface-design/system.md`** -> comprender sistema de diseno y componentes disponibles
3. **Usar skill `/brainstorming`** -> explorar layout de pagina, UX de invitacion
4. **Entrar en plan mode** -> disenar componentes, estados, flujos de interaccion
5. **Usar skill `/interface-design:critique`** -> validar diseno de interface antes de implementar
6. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
7. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-043-users-rbac`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Antes de UI (Tarea 3) | Leer `.interface-design/system.md` | Comprender sistema de diseno |
| Antes de UI (Tarea 3) | `/interface-design:critique` | Validar diseno de interface |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
