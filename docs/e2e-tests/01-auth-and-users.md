# Plan de Pruebas E2E: Autenticacion y Gestion de Usuarios

**Modulo:** Autenticacion (Azure Entra ID / MSAL) y User Management
**Version:** 1.0.0
**Fecha:** 2026-02-19
**Autor:** Documentation Specialist
**Estado:** Draft

---

## Indice

1. [Alcance y Objetivos](#1-alcance-y-objetivos)
2. [Arquitectura de Autenticacion](#2-arquitectura-de-autenticacion)
3. [Entorno y Prerequisitos](#3-entorno-y-prerequisitos)
4. [Datos de Prueba Globales](#4-datos-de-prueba-globales)
5. [Suite A: MSAL Login Flow (Dashboard)](#5-suite-a-msal-login-flow-dashboard)
6. [Suite B: JWT Validation (API Middleware)](#6-suite-b-jwt-validation-api-middleware)
7. [Suite C: RBAC - Control de Acceso por Rol](#7-suite-c-rbac---control-de-acceso-por-rol)
8. [Suite D: User CRUD Endpoints](#8-suite-d-user-crud-endpoints)
9. [Suite E: Proteccion del Ultimo Admin](#9-suite-e-proteccion-del-ultimo-admin)
10. [Suite F: WebSocket Authentication](#10-suite-f-websocket-authentication)
11. [Suite G: Aislamiento Cross-Tenant](#11-suite-g-aislamiento-cross-tenant)
12. [Matriz de Cobertura](#12-matriz-de-cobertura)

---

## 1. Alcance y Objetivos

Este documento cubre todos los casos de prueba end-to-end para:

- Flujo de login MSAL con OAuth2 PKCE en el dashboard (React + `@azure/msal-browser`)
- Validacion de JWT Bearer tokens en el middleware de la cloud-api (`createAuthMiddleware`)
- Aplicacion de RBAC para roles `admin`, `operator` y `viewer`
- Endpoints de gestion de usuarios: `GET /users/me`, `GET /users`, `POST /users`, `PUT /users/:id`, `DELETE /users/:id`
- Autenticacion WebSocket via query param `?token=` (`ws-auth.ts`)
- Aislamiento multi-tenant via RLS (Row-Level Security) en la tabla `users`

**Fuera de alcance:** Autenticacion de agentes via API key + fingerprint (ver `02-agent-auth.md`).

---

## 2. Arquitectura de Autenticacion

```
Dashboard (React)
  |
  | MSAL PKCE flow
  v
Azure Entra ID (https://login.microsoftonline.com/<AZURE_TENANT_ID>)
  |
  | access_token (JWT)
  v
cloud-api (Express)
  |
  | createAuthMiddleware()
  | verifyToken() via jwks-rsa -> Azure AD JWKS endpoint
  | Claims: oid, tid, preferred_username
  v
Protected Routes / WebSocket
  |
  | withTenantContext(pool, tid) -> SET LOCAL rls.tenant_id
  v
PostgreSQL (Azure) con RLS en tabla users
```

**Variables de entorno requeridas:**

| Variable                 | Uso                                      | Ejemplo                                          |
|--------------------------|------------------------------------------|--------------------------------------------------|
| `VITE_AZURE_CLIENT_ID`   | App Registration en Entra ID (dashboard) | `aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee`           |
| `VITE_AZURE_AUTHORITY`   | Endpoint OAuth2 del tenant               | `https://login.microsoftonline.com/<tenant-id>`  |
| `VITE_AZURE_REDIRECT_URI`| URI de redireccion post-login            | `http://localhost:5173/auth/callback`            |
| `VITE_API_SCOPE`         | Scope del access token para la API       | `api://aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/access_as_user` |
| `AZURE_TENANT_ID`        | Tenant ID para validacion server-side    | `ffffffff-0000-1111-2222-333333333333`           |
| `AZURE_CLIENT_ID`        | Client ID para validacion JWKS           | `aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee`           |

---

## 3. Entorno y Prerequisitos

### 3.1 Infraestructura

- Cloud API corriendo en `http://localhost:3000` (o entorno staging)
- Dashboard corriendo en `http://localhost:5173`
- Base de datos PostgreSQL con migraciones aplicadas y RLS habilitada
- App Registration en Azure Entra ID con permisos de prueba configurados
- Certificado JWKS accesible desde el servidor de pruebas

### 3.2 Cuentas de prueba en Azure Entra ID

| Alias         | Email                           | Role en plataforma | Tenant       |
|---------------|---------------------------------|--------------------|--------------|
| `user-admin`  | `admin@test-tenant-a.onmicrosoft.com`    | `admin`   | `tenant-a`   |
| `user-oper`   | `operator@test-tenant-a.onmicrosoft.com` | `operator`| `tenant-a`   |
| `user-viewer` | `viewer@test-tenant-a.onmicrosoft.com`   | `viewer`  | `tenant-a`   |
| `user-b`      | `admin@test-tenant-b.onmicrosoft.com`    | `admin`   | `tenant-b`   |
| `user-noprov` | `noprov@test-tenant-a.onmicrosoft.com`   | (sin row en users) | `tenant-a` |

### 3.3 Herramientas

- Playwright >= 1.40 para pruebas de browser (MSAL flow)
- `supertest` / `curl` para pruebas de HTTP API
- `wscat` o cliente WebSocket programatico para pruebas WS
- `jose` / `jsonwebtoken` para generar JWTs de prueba firmados localmente

---

## 4. Datos de Prueba Globales

### 4.1 JWT valido de referencia

```
Header:
{
  "alg": "RS256",
  "typ": "JWT",
  "kid": "test-key-id-001"
}

Payload:
{
  "oid": "11111111-0000-0000-0000-000000000001",
  "tid": "ffffffff-0000-1111-2222-333333333333",
  "preferred_username": "admin@test-tenant-a.onmicrosoft.com",
  "name": "Admin User",
  "iss": "https://login.microsoftonline.com/ffffffff-0000-1111-2222-333333333333/v2.0",
  "aud": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  "exp": <now + 3600>,
  "iat": <now>,
  "nbf": <now>
}
```

### 4.2 Constantes de tenant

```
TENANT_A_ID = "ffffffff-0000-1111-2222-333333333333"
TENANT_B_ID = "ffffffff-0000-1111-2222-444444444444"

USER_ADMIN_OID   = "11111111-0000-0000-0000-000000000001"
USER_OPER_OID    = "22222222-0000-0000-0000-000000000002"
USER_VIEWER_OID  = "33333333-0000-0000-0000-000000000003"
USER_B_OID       = "44444444-0000-0000-0000-000000000004"
USER_NOPROV_OID  = "55555555-0000-0000-0000-000000000005"
```

### 4.3 Estado inicial de la tabla users (Tenant A)

```sql
INSERT INTO users (id, tenant_id, entra_id, email, display_name, role)
VALUES
  ('u-admin-001', 'TENANT_A_ID', 'USER_ADMIN_OID',  'admin@test-tenant-a.onmicrosoft.com',    'Admin User',    'admin'),
  ('u-oper-002',  'TENANT_A_ID', 'USER_OPER_OID',   'operator@test-tenant-a.onmicrosoft.com', 'Operator User', 'operator'),
  ('u-viewer-003','TENANT_A_ID', 'USER_VIEWER_OID',  'viewer@test-tenant-a.onmicrosoft.com',   'Viewer User',   'viewer');
```

---

## 5. Suite A: MSAL Login Flow (Dashboard)

### TC-AUTH-001: Login exitoso via MSAL PKCE

**Prioridad:** P0
**Precondiciones:**
- Dashboard corriendo en `http://localhost:5173`
- `VITE_AZURE_CLIENT_ID`, `VITE_AZURE_AUTHORITY`, `VITE_AZURE_REDIRECT_URI`, `VITE_API_SCOPE` configurados correctamente
- Cuenta `admin@test-tenant-a.onmicrosoft.com` activa en Entra ID

**Datos de prueba:**
- Usuario: `admin@test-tenant-a.onmicrosoft.com`
- Password: `<credencial de prueba>`
- Scope solicitado: `api://aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/access_as_user openid profile`

**Pasos:**
1. Navegar a `http://localhost:5173`
2. Verificar que la pagina redirecciona a la pantalla de login (o muestra boton "Sign in")
3. Hacer click en "Sign in" / "Login"
4. Verificar redireccion a `https://login.microsoftonline.com/<AZURE_TENANT_ID>/oauth2/v2.0/authorize?...`
5. Comprobar que la URL contiene `response_type=code`, `code_challenge` y `code_challenge_method=S256` (PKCE)
6. Completar autenticacion con credenciales del usuario `admin@...`
7. Verificar redireccion de vuelta a `VITE_AZURE_REDIRECT_URI`
8. Confirmar que MSAL completa el intercambio de codigo por token (`acquireTokenSilent` exitoso)
9. Verificar que el token se almacena en `sessionStorage` con key `msal.<clientId>.access_token`
10. Comprobar que el dashboard muestra el nombre del usuario y el tenant

**Expected Result:**
- Codigo HTTP de la llamada a `/token` de Azure AD: `200 OK`
- `sessionStorage` contiene un JWT valido con claims `oid`, `tid`, `preferred_username`
- Dashboard redirige a `/dashboard` o pagina principal autenticada
- No aparece ningun error en consola del browser

**Cleanup:**
- Cerrar sesion via boton "Sign out" del dashboard
- Limpiar `sessionStorage` del browser

---

### TC-AUTH-002: Token renovado silenciosamente (acquireTokenSilent)

**Prioridad:** P1
**Precondiciones:**
- Usuario autenticado en el dashboard (TC-AUTH-001 completado)
- Access token actual con menos de 5 minutos de vida (o expirado)

**Datos de prueba:**
- Token con `exp = now - 60` (expirado hace 1 minuto)
- Refresh token valido en `sessionStorage`

**Pasos:**
1. Manipular `sessionStorage` para forzar expiracion del access token (`exp = Date.now()/1000 - 60`)
2. Realizar una accion en el dashboard que dispare una llamada a la API (ej: navegar a lista de agentes)
3. Interceptar la llamada a la API y verificar que el header es `Authorization: Bearer <nuevo_token>`
4. Confirmar que `useAuthToken.getToken()` llamo a `instance.acquireTokenSilent()` primero

**Expected Result:**
- MSAL llama a `POST https://login.microsoftonline.com/<tid>/oauth2/v2.0/token` con `grant_type=refresh_token`
- La llamada a la API recibe el nuevo access token (diferente al expirado)
- El dashboard no redirige al login ni muestra error al usuario
- El nuevo token tiene `exp > now`

**Cleanup:**
- Restaurar `sessionStorage` al estado normal

---

### TC-AUTH-003: Redireccion al login cuando no hay cuenta activa

**Prioridad:** P1
**Precondiciones:**
- `sessionStorage` vacio (sin cuenta MSAL)
- Dashboard accedido en ruta protegida `/agents`

**Datos de prueba:**
- `sessionStorage` limpio
- URL destino: `http://localhost:5173/agents`

**Pasos:**
1. Limpiar completamente `sessionStorage` del browser
2. Navegar directamente a `http://localhost:5173/agents`
3. Observar comportamiento del dashboard

**Expected Result:**
- `instance.acquireTokenSilent()` lanza excepcion `InteractionRequiredAuthError`
- `useAuthToken.getToken()` captura el error y llama a `instance.acquireTokenRedirect(loginRequest)`
- El browser es redirigido a `https://login.microsoftonline.com/<tid>/oauth2/v2.0/authorize`
- No se realiza ninguna llamada a la API con token invalido

**Cleanup:** N/A

---

### TC-AUTH-004: Logout limpia el estado MSAL

**Prioridad:** P1
**Precondiciones:**
- Usuario autenticado (TC-AUTH-001 completado)
- `sessionStorage` contiene cuenta MSAL activa

**Datos de prueba:**
- Usuario autenticado: `admin@test-tenant-a.onmicrosoft.com`

**Pasos:**
1. Hacer click en el boton "Sign out" / "Cerrar sesion" del dashboard
2. Confirmar logout en Entra ID si se solicita
3. Verificar estado del browser tras completar el flujo

**Expected Result:**
- MSAL llama a `instance.logoutRedirect()` o `instance.logoutPopup()`
- `sessionStorage` queda vacio (sin entradas `msal.*`)
- El browser redirige a `VITE_AZURE_REDIRECT_URI` o pagina de login
- Intentar navegar a ruta protegida redirige nuevamente al login de Azure

**Cleanup:** N/A

---

### TC-AUTH-005: MFA/Conditional Access Error Handling en Dashboard

**Prioridad:** P2
**Precondiciones:**
- Dashboard corriendo en `http://localhost:5173`
- `VITE_AZURE_CLIENT_ID`, `VITE_AZURE_AUTHORITY`, `VITE_AZURE_REDIRECT_URI`, `VITE_API_SCOPE` configurados correctamente
- Azure Entra ID configurado con Conditional Access Policy que requiere MFA para la cuenta de prueba

**Datos de prueba:**
- Usuario: `mfa-user@test-tenant-a.onmicrosoft.com` (cuenta con MFA requerido por Conditional Access Policy)
- Alternativa: simular el error de MSAL interceptando la respuesta de Azure con Playwright:
  ```json
  {
    "error": "interaction_required",
    "error_description": "AADSTS50076: Due to a configuration change made by your administrator, or because you moved to a new location, you must use multi-factor authentication to access...",
    "error_codes": [50076],
    "suberror": "basic_action"
  }
  ```

**Pasos:**
1. Navegar a `http://localhost:5173`
2. Iniciar flujo de login haciendo click en "Sign in"
3. Completar primer factor de autenticacion (usuario + password)
4. Azure responde con error `interaction_required` / `AADSTS50076` indicando que se requiere MFA
5. Verificar el comportamiento del Dashboard ante el error
6. Si MFA esta configurado: completar el segundo factor y verificar que el login se completa
7. Si MFA no esta disponible (error simulado): verificar que el Dashboard muestra un mensaje descriptivo

**Expected Result:**
- MSAL captura el error `InteractionRequiredAuthError` con suberror `basic_action`
- El Dashboard muestra un mensaje claro al usuario: "Multi-factor authentication required" o equivalente, NO un error tecnico generico
- No se muestra el stack trace ni detalles internos del error de Azure al usuario
- El Dashboard no queda en estado de pantalla en blanco ni de carga infinita
- Si MFA esta disponible y se completa: el login finaliza exitosamente con token valido
- Si MFA no esta disponible: se ofrece un boton para "Reintentar" o se redirige a la pantalla de login
- La consola del browser no muestra errores no capturados (uncaught exceptions)

**Cleanup:**
- Cerrar sesion si el login fue exitoso
- Limpiar `sessionStorage` del browser

---

## 6. Suite B: JWT Validation (API Middleware)

### TC-AUTH-010: Token valido - acceso concedido y claims inyectados

**Prioridad:** P0
**Precondiciones:**
- cloud-api corriendo en `http://localhost:3000`
- JWKS endpoint de Azure AD accesible
- Token JWT valido firmado con clave RS256 del tenant de prueba

**Datos de prueba:**
```
JWT Payload:
{
  "oid": "11111111-0000-0000-0000-000000000001",
  "tid": "ffffffff-0000-1111-2222-333333333333",
  "preferred_username": "admin@test-tenant-a.onmicrosoft.com",
  "exp": <now + 3600>
}
```

**Pasos:**
1. Obtener un access token valido para el tenant de prueba
2. Ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer <VALID_JWT_TOKEN>"
   ```
3. Verificar respuesta

**Expected Result:**
- Status: `200 OK`
- Body contiene los claims del token:
  ```json
  {
    "data": {
      "id": "u-admin-001",
      "email": "admin@test-tenant-a.onmicrosoft.com",
      "role": "admin",
      "tenant_id": "ffffffff-0000-1111-2222-333333333333"
    }
  }
  ```
- El middleware inyecta `req.auth = { oid, tid, email }` correctamente

**Cleanup:** N/A

---

### TC-AUTH-011: Header Authorization ausente - 401 Unauthorized

**Prioridad:** P0
**Precondiciones:**
- cloud-api corriendo en `http://localhost:3000`

**Datos de prueba:** Ninguno (peticion sin header)

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users/me
   ```
2. Verificar respuesta

**Expected Result:**
- Status: `401 Unauthorized`
- Body:
  ```json
  {
    "error": {
      "code": "UNAUTHORIZED",
      "message": "Missing authorization header"
    }
  }
  ```
- No se procesa ninguna logica de negocio

**Cleanup:** N/A

---

### TC-AUTH-012: Header Authorization con formato incorrecto (sin Bearer)

**Prioridad:** P1
**Precondiciones:**
- cloud-api corriendo en `http://localhost:3000`

**Datos de prueba:**
```
Authorization: Basic dXNlcjpwYXNz
Authorization: Token abc123
Authorization: Bearer
```

**Pasos:**
1. Ejecutar para cada variante:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Basic dXNlcjpwYXNz"

   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Token abc123"

   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer"
   ```
2. Verificar respuestas

**Expected Result:**
- Status: `401 Unauthorized` en todos los casos
- Body contiene `"code": "UNAUTHORIZED"` con mensaje indicando error en el header
- El middleware rechaza cualquier esquema que no sea `Bearer <token>`

**Cleanup:** N/A

---

### TC-AUTH-013: Token JWT expirado - 401 Unauthorized

**Prioridad:** P0
**Precondiciones:**
- cloud-api corriendo en `http://localhost:3000`
- Token JWT firmado correctamente pero con `exp` en el pasado

**Datos de prueba:**
```
JWT Payload:
{
  "oid": "11111111-0000-0000-0000-000000000001",
  "tid": "ffffffff-0000-1111-2222-333333333333",
  "preferred_username": "admin@test-tenant-a.onmicrosoft.com",
  "exp": 1700000000  (timestamp en el pasado, ej. 2023-11-14)
}
```

**Pasos:**
1. Generar JWT expirado con la misma clave de firma que el JWKS de prueba
2. Ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer <EXPIRED_JWT_TOKEN>"
   ```
3. Verificar respuesta

**Expected Result:**
- Status: `401 Unauthorized`
- Body:
  ```json
  {
    "error": {
      "code": "UNAUTHORIZED",
      "message": "Invalid or expired token"
    }
  }
  ```
- `verifyToken()` lanza excepcion por `TokenExpiredError`

**Cleanup:** N/A

---

### TC-AUTH-014: Token JWT con firma invalida - 401 Unauthorized

**Prioridad:** P0
**Precondiciones:**
- cloud-api corriendo en `http://localhost:3000`

**Datos de prueba:**
```
JWT firmado con una clave RSA diferente a la registrada en el JWKS del tenant:
eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJvaWQiOiIxMTExMTExMSIsInRpZCI6ImZmZmZmZmZmIn0.<FIRMA_INVALIDA>
```

**Pasos:**
1. Generar JWT firmado con una clave RSA arbitraria (no registrada en el JWKS de Azure AD del tenant de prueba)
2. Ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJvaWQiOiIxMTExMTExMSIsInRpZCI6ImZmZmZmZmZmIn0.FIRMA_FALSA"
   ```
3. Verificar respuesta

**Expected Result:**
- Status: `401 Unauthorized`
- Body: `{ "error": { "code": "UNAUTHORIZED", "message": "Invalid or expired token" } }`
- `jwks-rsa` rechaza el token porque el `kid` no existe o la firma no verifica con ninguna clave del JWKS

**Cleanup:** N/A

---

### TC-AUTH-015: Token JWT con estructura malformada - 401 Unauthorized

**Prioridad:** P1
**Precondiciones:**
- cloud-api corriendo en `http://localhost:3000`

**Datos de prueba:**
```
Casos a probar:
1. String aleatorio: "not-a-jwt-at-all"
2. Base64 valido pero no JWT: "aGVsbG8gd29ybGQ="
3. JWT con solo 2 partes: "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0"
4. JWT con payload corrupto: "eyJhbGciOiJSUzI1NiJ9.XXXXXX.signature"
```

**Pasos:**
1. Para cada caso, ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer not-a-jwt-at-all"

   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0"
   ```
2. Verificar respuestas

**Expected Result:**
- Status: `401 Unauthorized` en todos los casos
- Body: `{ "error": { "code": "UNAUTHORIZED", "message": "Invalid or expired token" } }`
- El middleware no expone detalles internos del error de parseo

**Cleanup:** N/A

---

### TC-AUTH-016: Token JWT de tenant diferente - 401 Unauthorized

**Prioridad:** P1
**Precondiciones:**
- cloud-api corriendo en `http://localhost:3000`
- Token valido pero emitido para `TENANT_B_ID` en vez de `TENANT_A_ID`

**Datos de prueba:**
```
JWT Payload:
{
  "oid": "44444444-0000-0000-0000-000000000004",
  "tid": "ffffffff-0000-1111-2222-444444444444",   <- TENANT_B_ID
  "preferred_username": "admin@test-tenant-b.onmicrosoft.com",
  "exp": <now + 3600>
}
```

**Pasos:**
1. Obtener token valido para `TENANT_B`
2. Llamar a un endpoint de `TENANT_A` usando ese token:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer <TENANT_B_TOKEN>"
   ```
3. Verificar que el RLS no devuelve datos de TENANT_A

**Expected Result:**
- Status: `200 OK` (el token es valido; el claim `tid` de TENANT_B se extrae correctamente)
- Body: `{ "data": [] }` (lista vacia porque la RLS filtra por el `tid` del token, que corresponde a TENANT_B, sin usuarios de ese tenant en esta peticion)
- NO se devuelven datos de TENANT_A bajo ningun concepto

**Cleanup:** N/A

---

### TC-AUTH-017: Token valido pero usuario deshabilitado en Entra ID - rechazo

**Prioridad:** P0
**Precondiciones:**
- cloud-api corriendo en `http://localhost:3000`
- Usuario `disabled-user@test-tenant-a.onmicrosoft.com` existe en tabla `users` con row activo
- El mismo usuario ha sido deshabilitado (o eliminado) en Azure Entra ID pero su JWT sigue siendo tecnicamente valido (no ha expirado)
- JWKS endpoint de Azure AD accesible

**Datos de prueba:**
```
JWT Payload (tecnicamente valido, firma correcta, no expirado):
{
  "oid": "77777777-0000-0000-0000-000000000007",
  "tid": "ffffffff-0000-1111-2222-333333333333",
  "preferred_username": "disabled-user@test-tenant-a.onmicrosoft.com",
  "exp": <now + 3600>
}

Estado en tabla users:
{
  "id": "u-disabled-007",
  "tenant_id": "ffffffff-0000-1111-2222-333333333333",
  "entra_id": "77777777-0000-0000-0000-000000000007",
  "email": "disabled-user@test-tenant-a.onmicrosoft.com",
  "status": "disabled"   -- o eliminado de la tabla
}
```

**Pasos:**
1. Insertar usuario de prueba en la BD con estado `disabled` (o eliminar el row para simular baja):
   ```sql
   INSERT INTO users (id, tenant_id, entra_id, email, display_name, role, status)
   VALUES ('u-disabled-007', 'ffffffff-0000-1111-2222-333333333333',
           '77777777-0000-0000-0000-000000000007',
           'disabled-user@test-tenant-a.onmicrosoft.com',
           'Disabled User', 'operator', 'disabled')
   ON CONFLICT (id) DO UPDATE SET status = 'disabled';
   ```
2. Obtener un JWT valido (firma correcta, no expirado) para este usuario, emitido antes de la deshabilitacion
3. Ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer <VALID_JWT_FOR_DISABLED_USER>"
   ```
4. Intentar acceder a otro endpoint protegido:
   ```bash
   curl -s -X GET http://localhost:3000/agents \
     -H "Authorization: Bearer <VALID_JWT_FOR_DISABLED_USER>"
   ```
5. Probar variante con usuario eliminado de la BD (sin row en tabla `users`):
   ```sql
   DELETE FROM users WHERE id = 'u-disabled-007';
   ```
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer <VALID_JWT_FOR_DISABLED_USER>"
   ```

**Expected Result:**
- Paso 3 (usuario deshabilitado): `401 Unauthorized` o `403 Forbidden`
  ```json
  {
    "error": {
      "code": "USER_DISABLED",
      "message": "User account has been disabled"
    }
  }
  ```
- Paso 4: `401 Unauthorized` o `403 Forbidden` (el middleware valida contra la BD en cada peticion)
- Paso 5 (usuario eliminado): `404 Not Found`
  ```json
  {
    "error": {
      "code": "USER_NOT_FOUND",
      "message": "User not provisioned in this tenant"
    }
  }
  ```
- En ningun caso se permite acceso a recursos protegidos con un JWT cuyo usuario ya no esta activo en el sistema
- El sistema no depende unicamente de la validacion criptografica del JWT; tambien verifica el estado del usuario en la BD

**Cleanup:**
```sql
DELETE FROM users WHERE id = 'u-disabled-007';
```

---

## 7. Suite C: RBAC - Control de Acceso por Rol

### TC-AUTH-020: Rol admin - acceso completo

**Prioridad:** P0
**Precondiciones:**
- Token valido con role `admin` para TENANT_A (`USER_ADMIN_OID`)
- Usuarios `u-oper-002` y `u-viewer-003` existen en la base de datos

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT con oid=USER_ADMIN_OID, tid=TENANT_A_ID>"
```

**Pasos:**
1. Listar usuarios:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```
2. Invitar usuario:
   ```bash
   curl -s -X POST http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"email": "new@test-tenant-a.onmicrosoft.com", "role": "viewer"}'
   ```
3. Cambiar rol:
   ```bash
   curl -s -X PUT http://localhost:3000/users/u-oper-002 \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"role": "viewer"}'
   ```
4. Eliminar usuario:
   ```bash
   curl -s -X DELETE http://localhost:3000/users/u-viewer-003 \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```

**Expected Result:**
- Paso 1: `200 OK`, array con al menos 3 usuarios
- Paso 2: `201 Created`, body con `{ "data": { "id": "...", "email": "new@...", "role": "viewer" } }`
- Paso 3: `200 OK`, body con el usuario actualizado y `"role": "viewer"`
- Paso 4: `204 No Content`

**Cleanup:**
- Restaurar rol de `u-oper-002` a `operator`
- Eliminar el usuario invitado en el paso 2
- Restaurar `u-viewer-003` si fue eliminado

---

### TC-AUTH-021: Rol operator - acceso de lectura y ejecucion, sin gestion de usuarios

**Prioridad:** P0
**Precondiciones:**
- Token valido con role `operator` para TENANT_A (`USER_OPER_OID`)

**Datos de prueba:**
```bash
OPERATOR_TOKEN="<JWT con oid=USER_OPER_OID, tid=TENANT_A_ID>"
```

**Pasos:**
1. Listar usuarios (permitido para operator):
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $OPERATOR_TOKEN"
   ```
2. Intentar invitar usuario (prohibido):
   ```bash
   curl -s -X POST http://localhost:3000/users \
     -H "Authorization: Bearer $OPERATOR_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"email": "new@test-tenant-a.onmicrosoft.com", "role": "viewer"}'
   ```
3. Intentar cambiar rol (prohibido):
   ```bash
   curl -s -X PUT http://localhost:3000/users/u-viewer-003 \
     -H "Authorization: Bearer $OPERATOR_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"role": "admin"}'
   ```
4. Intentar eliminar usuario (prohibido):
   ```bash
   curl -s -X DELETE http://localhost:3000/users/u-viewer-003 \
     -H "Authorization: Bearer $OPERATOR_TOKEN"
   ```

**Expected Result:**
- Paso 1: `200 OK` (lectura permitida)
- Paso 2: `403 Forbidden`, body `{ "error": { "code": "FORBIDDEN", "message": "..." } }`
- Paso 3: `403 Forbidden`
- Paso 4: `403 Forbidden`

**Cleanup:** N/A

---

### TC-AUTH-022: Rol viewer - solo lectura

**Prioridad:** P0
**Precondiciones:**
- Token valido con role `viewer` para TENANT_A (`USER_VIEWER_OID`)

**Datos de prueba:**
```bash
VIEWER_TOKEN="<JWT con oid=USER_VIEWER_OID, tid=TENANT_A_ID>"
```

**Pasos:**
1. Obtener perfil propio (permitido):
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer $VIEWER_TOKEN"
   ```
2. Listar usuarios (permitido):
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $VIEWER_TOKEN"
   ```
3. Intentar invitar usuario (prohibido):
   ```bash
   curl -s -X POST http://localhost:3000/users \
     -H "Authorization: Bearer $VIEWER_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"email": "new@test-tenant-a.onmicrosoft.com", "role": "viewer"}'
   ```
4. Intentar cambiar rol de otro usuario (prohibido):
   ```bash
   curl -s -X PUT http://localhost:3000/users/u-oper-002 \
     -H "Authorization: Bearer $VIEWER_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"role": "viewer"}'
   ```
5. Intentar eliminar usuario (prohibido):
   ```bash
   curl -s -X DELETE http://localhost:3000/users/u-oper-002 \
     -H "Authorization: Bearer $VIEWER_TOKEN"
   ```

**Expected Result:**
- Paso 1: `200 OK` con datos del viewer
- Paso 2: `200 OK` con lista de usuarios
- Paso 3: `403 Forbidden`
- Paso 4: `403 Forbidden`
- Paso 5: `403 Forbidden`

**Cleanup:** N/A

---

### TC-AUTH-023: Super-admin - operaciones cross-tenant

**Prioridad:** P1
**Precondiciones:**
- Token de super-admin con claim especial que activa `superAdminMiddleware`
- Endpoints de administracion cross-tenant montados (ej: `GET /admin/tenants`)

**Datos de prueba:**
```bash
SUPER_ADMIN_TOKEN="<JWT con claim 'roles': ['SuperAdmin'], tid=TENANT_A_ID>"
```

**Pasos:**
1. Listar todos los tenants:
   ```bash
   curl -s -X GET http://localhost:3000/admin/tenants \
     -H "Authorization: Bearer $SUPER_ADMIN_TOKEN"
   ```
2. Intentar el mismo endpoint con token de admin normal:
   ```bash
   curl -s -X GET http://localhost:3000/admin/tenants \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```

**Expected Result:**
- Paso 1: `200 OK`, array con datos de todos los tenants
- Paso 2: `403 Forbidden`, el super-admin middleware rechaza el token de admin normal

**Cleanup:** N/A

---

## 8. Suite D: User CRUD Endpoints

### TC-AUTH-030: GET /users/me - perfil del usuario autenticado

**Prioridad:** P0
**Precondiciones:**
- Usuario `admin@test-tenant-a.onmicrosoft.com` con row en tabla `users`
- Token JWT valido con `oid = USER_ADMIN_OID`, `tid = TENANT_A_ID`

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT valido para admin>"
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```
2. Verificar respuesta

**Expected Result:**
- Status: `200 OK`
- Body:
  ```json
  {
    "data": {
      "id": "u-admin-001",
      "tenant_id": "ffffffff-0000-1111-2222-333333333333",
      "entra_id": "11111111-0000-0000-0000-000000000001",
      "email": "admin@test-tenant-a.onmicrosoft.com",
      "display_name": "Admin User",
      "role": "admin",
      "created_at": "<ISO 8601>",
      "updated_at": "<ISO 8601>"
    }
  }
  ```

**Cleanup:** N/A

---

### TC-AUTH-031: GET /users/me - usuario autenticado sin row en tabla users

**Prioridad:** P1
**Precondiciones:**
- Token JWT valido con `oid = USER_NOPROV_OID` (no existe en tabla `users`)
- `tid = TENANT_A_ID`

**Datos de prueba:**
```bash
NOPROV_TOKEN="<JWT valido para noprov@test-tenant-a.onmicrosoft.com>"
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer $NOPROV_TOKEN"
   ```

**Expected Result:**
- Status: `404 Not Found`
- Body:
  ```json
  {
    "error": {
      "code": "USER_NOT_FOUND",
      "message": "User not provisioned in this tenant"
    }
  }
  ```

**Cleanup:** N/A

---

### TC-AUTH-032: GET /users - lista usuarios del tenant

**Prioridad:** P0
**Precondiciones:**
- 3 usuarios en TENANT_A: admin, operator, viewer
- Token de admin para TENANT_A

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT admin TENANT_A>"
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```
2. Verificar que solo aparecen usuarios de TENANT_A

**Expected Result:**
- Status: `200 OK`
- Body:
  ```json
  {
    "data": [
      { "id": "u-admin-001", "email": "admin@...", "role": "admin" },
      { "id": "u-oper-002",  "email": "operator@...", "role": "operator" },
      { "id": "u-viewer-003","email": "viewer@...", "role": "viewer" }
    ],
    "meta": { "total": 3 }
  }
  ```
- No aparecen usuarios de TENANT_B

**Cleanup:** N/A

---

### TC-AUTH-033: POST /users - invitar nuevo usuario (admin)

**Prioridad:** P0
**Precondiciones:**
- Token de admin para TENANT_A
- Email `new-user@test-tenant-a.onmicrosoft.com` existe en Entra ID del tenant
- El tenant no ha superado su limite de usuarios

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT admin TENANT_A>"
NEW_USER_EMAIL="new-user@test-tenant-a.onmicrosoft.com"
NEW_USER_ENTRA_OID="66666666-0000-0000-0000-000000000006"
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X POST http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{
       "email": "new-user@test-tenant-a.onmicrosoft.com",
       "display_name": "New User",
       "role": "viewer"
     }'
   ```
2. Verificar que el usuario aparece en `GET /users`
3. Verificar el row en la base de datos:
   ```sql
   SELECT * FROM users WHERE email = 'new-user@test-tenant-a.onmicrosoft.com';
   ```

**Expected Result:**
- Status: `201 Created`
- Body:
  ```json
  {
    "data": {
      "id": "<uuid>",
      "tenant_id": "ffffffff-0000-1111-2222-333333333333",
      "entra_id": "66666666-0000-0000-0000-000000000006",
      "email": "new-user@test-tenant-a.onmicrosoft.com",
      "display_name": "New User",
      "role": "viewer",
      "created_at": "<ISO 8601>"
    }
  }
  ```
- Row creado en `users` con `tenant_id = TENANT_A_ID`
- `GET /users` devuelve ahora 4 usuarios para TENANT_A

**Cleanup:**
```bash
curl -s -X DELETE http://localhost:3000/users/<new-user-id> \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

---

### TC-AUTH-034: POST /users - email no existe en Entra ID

**Prioridad:** P1
**Precondiciones:**
- Token de admin para TENANT_A
- Email `ghost@test-tenant-a.onmicrosoft.com` NO existe en Entra ID

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT admin TENANT_A>"
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X POST http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"email": "ghost@test-tenant-a.onmicrosoft.com", "role": "viewer"}'
   ```

**Expected Result:**
- Status: `422 Unprocessable Entity` o `400 Bad Request`
- Body:
  ```json
  {
    "error": {
      "code": "ENTRA_USER_NOT_FOUND",
      "message": "User not found in Azure Entra ID"
    }
  }
  ```
- No se crea ningun row en la tabla `users`

**Cleanup:** N/A

---

### TC-AUTH-035: POST /users - limite de usuarios del tenant alcanzado

**Prioridad:** P1
**Precondiciones:**
- Token de admin para TENANT_A
- El tenant tiene configurado `max_users = 3` y ya tiene 3 usuarios

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT admin TENANT_A>"
# Tenant configurado con max_users = 3
```

**Pasos:**
1. Verificar que el tenant tiene exactamente 3 usuarios en `GET /users`
2. Intentar invitar un cuarto usuario:
   ```bash
   curl -s -X POST http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"email": "fourth@test-tenant-a.onmicrosoft.com", "role": "viewer"}'
   ```

**Expected Result:**
- Status: `409 Conflict` o `422 Unprocessable Entity`
- Body:
  ```json
  {
    "error": {
      "code": "TENANT_USER_LIMIT_EXCEEDED",
      "message": "Tenant has reached its maximum user limit"
    }
  }
  ```
- No se crea ningun row adicional en `users`

**Cleanup:** N/A

---

### TC-AUTH-036: PUT /users/:id - cambio de rol por admin

**Prioridad:** P0
**Precondiciones:**
- Token de admin para TENANT_A
- Usuario `u-viewer-003` existe con role `viewer`

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT admin TENANT_A>"
TARGET_USER_ID="u-viewer-003"
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X PUT http://localhost:3000/users/u-viewer-003 \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"role": "operator"}'
   ```
2. Verificar el cambio:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```

**Expected Result:**
- Status: `200 OK`
- Body:
  ```json
  {
    "data": {
      "id": "u-viewer-003",
      "role": "operator",
      "updated_at": "<ISO 8601 reciente>"
    }
  }
  ```
- `GET /users` confirma que `u-viewer-003` tiene `role: "operator"`
- `updated_at` fue actualizado

**Cleanup:**
```bash
curl -s -X PUT http://localhost:3000/users/u-viewer-003 \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"role": "viewer"}'
```

---

### TC-AUTH-037: PUT /users/:id - rol invalido

**Prioridad:** P1
**Precondiciones:**
- Token de admin para TENANT_A

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT admin TENANT_A>"
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X PUT http://localhost:3000/users/u-viewer-003 \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"role": "superuser"}'
   ```

**Expected Result:**
- Status: `400 Bad Request`
- Body:
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Invalid role. Allowed values: admin, operator, viewer"
    }
  }
  ```
- No se modifica el rol del usuario

**Cleanup:** N/A

---

### TC-AUTH-038: PUT /users/:id - usuario de otro tenant

**Prioridad:** P0
**Precondiciones:**
- Token de admin para TENANT_A
- Usuario `u-b-admin` pertenece a TENANT_B

**Datos de prueba:**
```bash
ADMIN_TOKEN_A="<JWT admin TENANT_A>"
USER_B_ID="u-b-001"  # Usuario de TENANT_B
```

**Pasos:**
1. Ejecutar:
   ```bash
   curl -s -X PUT http://localhost:3000/users/u-b-001 \
     -H "Authorization: Bearer $ADMIN_TOKEN_A" \
     -H "Content-Type: application/json" \
     -d '{"role": "viewer"}'
   ```

**Expected Result:**
- Status: `404 Not Found` (la RLS oculta el usuario de otro tenant)
- Body: `{ "error": { "code": "USER_NOT_FOUND", "message": "..." } }`
- El rol del usuario en TENANT_B no es modificado

**Cleanup:** N/A

---

### TC-AUTH-039: DELETE /users/:id - eliminar usuario normal

**Prioridad:** P0
**Precondiciones:**
- Token de admin para TENANT_A
- Usuario `u-viewer-003` existe y NO es el unico admin

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT admin TENANT_A>"
TARGET_USER_ID="u-viewer-003"
```

**Pasos:**
1. Verificar estado previo:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```
2. Eliminar usuario:
   ```bash
   curl -s -X DELETE http://localhost:3000/users/u-viewer-003 \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```
3. Verificar eliminacion:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```

**Expected Result:**
- Paso 1: `200 OK`, 3 usuarios presentes
- Paso 2: `204 No Content`, sin body
- Paso 3: `200 OK`, 2 usuarios (sin `u-viewer-003`)
- Row eliminado de la base de datos o marcado como `deleted`

**Cleanup:**
- Re-crear usuario si es necesario para otros tests:
  ```bash
  curl -s -X POST http://localhost:3000/users \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"email": "viewer@test-tenant-a.onmicrosoft.com", "role": "viewer"}'
  ```

---

## 9. Suite E: Proteccion del Ultimo Admin

### TC-AUTH-040: DELETE /users/:id - no se puede eliminar el unico admin

**Prioridad:** P0
**Precondiciones:**
- Token de admin para TENANT_A
- `u-admin-001` es el UNICO usuario con role `admin` en TENANT_A
- Los otros usuarios (`u-oper-002`, `u-viewer-003`) no tienen role `admin`

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT con oid=USER_ADMIN_OID, tid=TENANT_A_ID>"
# Verificar en BD: SELECT count(*) FROM users WHERE tenant_id='TENANT_A_ID' AND role='admin' -> 1
```

**Pasos:**
1. Confirmar que solo hay un admin:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN" | jq '[.data[] | select(.role=="admin")] | length'
   ```
   Debe devolver `1`
2. Intentar eliminar el unico admin:
   ```bash
   curl -s -X DELETE http://localhost:3000/users/u-admin-001 \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```
3. Verificar que el usuario sigue existiendo:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```

**Expected Result:**
- Paso 1: `1`
- Paso 2: `409 Conflict`
  ```json
  {
    "error": {
      "code": "LAST_ADMIN_PROTECTED",
      "message": "Cannot remove the last admin user from the tenant"
    }
  }
  ```
- Paso 3: `200 OK`, `u-admin-001` todavia aparece en la lista
- No se modifica ningun row en la base de datos

**Cleanup:** N/A

---

### TC-AUTH-041: PUT /users/:id - no se puede degradar el unico admin

**Prioridad:** P0
**Precondiciones:**
- Token de admin para TENANT_A
- `u-admin-001` es el UNICO admin en TENANT_A

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT con oid=USER_ADMIN_OID, tid=TENANT_A_ID>"
```

**Pasos:**
1. Confirmar que solo hay un admin (igual que TC-AUTH-040, paso 1)
2. Intentar cambiar el rol del unico admin a `operator`:
   ```bash
   curl -s -X PUT http://localhost:3000/users/u-admin-001 \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"role": "operator"}'
   ```
3. Verificar que el rol no cambio:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data[] | select(.id=="u-admin-001") | .role'
   ```

**Expected Result:**
- Paso 2: `409 Conflict`
  ```json
  {
    "error": {
      "code": "LAST_ADMIN_PROTECTED",
      "message": "Cannot downgrade the last admin user of the tenant"
    }
  }
  ```
- Paso 3: devuelve `"admin"` (sin cambios)

**Cleanup:** N/A

---

### TC-AUTH-042: DELETE /users/:id - se puede eliminar admin cuando hay otro admin

**Prioridad:** P1
**Precondiciones:**
- Token de admin para TENANT_A
- Existen DOS usuarios con role `admin`: `u-admin-001` y un segundo admin `u-admin-002`

**Datos de prueba:**
```bash
ADMIN_TOKEN="<JWT con oid=USER_ADMIN_OID, tid=TENANT_A_ID>"
SECOND_ADMIN_ID="u-admin-002"
```

**Pasos:**
1. Crear segundo admin:
   ```bash
   curl -s -X POST http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"email": "admin2@test-tenant-a.onmicrosoft.com", "role": "admin"}'
   ```
2. Eliminar el primer admin:
   ```bash
   curl -s -X DELETE http://localhost:3000/users/u-admin-001 \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```

**Expected Result:**
- Paso 1: `201 Created`
- Paso 2: `204 No Content` (la eliminacion es permitida porque existe otro admin)

**Cleanup:**
- Restaurar `u-admin-001` si fue eliminado
- Eliminar `u-admin-002`

---

## 10. Suite F: WebSocket Authentication

### TC-AUTH-050: Conexion WS con token valido

**Prioridad:** P0
**Precondiciones:**
- cloud-api corriendo con soporte WebSocket en `ws://localhost:3000/ws`
- Token JWT valido con claims `tenant_id` y `sub`

**Datos de prueba:**
```
URL: ws://localhost:3000/ws?token=<VALID_JWT_TOKEN>
JWT Payload:
{
  "tenant_id": "ffffffff-0000-1111-2222-333333333333",
  "sub": "11111111-0000-0000-0000-000000000001",
  "exp": <now + 3600>
}
```

**Pasos:**
1. Conectar con wscat o cliente programatico:
   ```bash
   wscat -c "ws://localhost:3000/ws?token=<VALID_JWT_TOKEN>"
   ```
2. Verificar que la conexion se establece sin error
3. Enviar un mensaje de ping y verificar respuesta del servidor

**Expected Result:**
- WebSocket handshake completado con status `101 Switching Protocols`
- `authenticateWsConnection()` devuelve `{ authenticated: true, tenantId: "...", userId: "..." }`
- La conexion permanece abierta y operativa
- Los eventos del tenant llegan correctamente al cliente

**Cleanup:**
- Cerrar conexion WebSocket con `Ctrl+C` o `ws.close()`

---

### TC-AUTH-051: Conexion WS sin token - rechazo con codigo 4401

**Prioridad:** P0
**Precondiciones:**
- cloud-api corriendo con soporte WebSocket

**Datos de prueba:**
```
URL: ws://localhost:3000/ws  (sin query param ?token=)
```

**Pasos:**
1. Intentar conectar sin token:
   ```bash
   wscat -c "ws://localhost:3000/ws"
   ```
2. Verificar el cierre de conexion

**Expected Result:**
- Conexion rechazada con WebSocket close code `4401`
- Close reason: `"Token required"`
- `authenticateWsConnection('', ...)` devuelve `{ authenticated: false, code: 4401, reason: 'Token required' }`
- No se establece sesion de ninguna clase

**Cleanup:** N/A

---

### TC-AUTH-052: Conexion WS con token expirado - rechazo con codigo 4401

**Prioridad:** P0
**Precondiciones:**
- cloud-api corriendo con soporte WebSocket
- Token JWT expirado (mismo que TC-AUTH-013)

**Datos de prueba:**
```
URL: ws://localhost:3000/ws?token=<EXPIRED_JWT_TOKEN>
```

**Pasos:**
1. Intentar conectar con token expirado:
   ```bash
   wscat -c "ws://localhost:3000/ws?token=<EXPIRED_JWT_TOKEN>"
   ```
2. Verificar el cierre de conexion

**Expected Result:**
- Conexion rechazada con WebSocket close code `4401`
- Close reason: `"Invalid token"`
- `verifyToken()` lanza excepcion, `authenticateWsConnection` captura y devuelve `authenticated: false`

**Cleanup:** N/A

---

### TC-AUTH-053: Conexion WS con token de firma invalida - rechazo con codigo 4401

**Prioridad:** P1
**Precondiciones:**
- cloud-api corriendo con soporte WebSocket

**Datos de prueba:**
```
URL: ws://localhost:3000/ws?token=<TOKEN_INVALID_SIGNATURE>
Token generado con clave RSA no registrada en el JWKS del tenant
```

**Pasos:**
1. Intentar conectar con token de firma invalida:
   ```bash
   wscat -c "ws://localhost:3000/ws?token=eyJhbGciOiJSUzI1NiJ9.eyJ0ZW5hbnRfaWQiOiJ0ZXN0In0.FIRMA_FALSA"
   ```

**Expected Result:**
- Conexion rechazada con WebSocket close code `4401`
- Close reason: `"Invalid token"`
- No se realiza ninguna operacion con tenant context

**Cleanup:** N/A

---

### TC-AUTH-054: Reconexion automatica del cliente WS tras expiracion de token

**Prioridad:** P2
**Precondiciones:**
- Dashboard con `createWsClient` configurado (`ws-client.ts`)
- Conexion WS activa con token valido
- MSAL puede renovar el token silenciosamente

**Datos de prueba:**
- Token con `exp = now + 60` (expira en 1 minuto)
- `retryCount = 0` en el cliente

**Pasos:**
1. Establecer conexion WS exitosa con token proximo a expirar
2. Esperar a que el token expire y el servidor cierre la conexion
3. Verificar que `ws.onclose` se dispara y llama a `scheduleReconnect()`
4. Verificar que en el reintento, `getToken()` obtiene un nuevo token via `acquireTokenSilent`
5. Verificar que la nueva URL de reconexion usa el nuevo token: `ws://...?token=<NEW_TOKEN>`

**Expected Result:**
- Primer reintento ocurre despues de `1000ms` (delay = `1000 * 2^0`)
- El segundo intento usa un JWT diferente (renovado) en el query param
- La conexion se restablece exitosamente
- `retryCount` se resetea a `0` tras reconexion exitosa

**Cleanup:**
- Cerrar conexion WS

---

## 11. Suite G: Aislamiento Cross-Tenant

### TC-AUTH-060: RLS impide ver usuarios de otro tenant en GET /users

**Prioridad:** P0
**Precondiciones:**
- TENANT_A tiene 3 usuarios (admin, operator, viewer)
- TENANT_B tiene 1 usuario (u-b-001)
- Tokens validos para admin de TENANT_A y admin de TENANT_B

**Datos de prueba:**
```bash
ADMIN_TOKEN_A="<JWT con tid=TENANT_A_ID>"
ADMIN_TOKEN_B="<JWT con tid=TENANT_B_ID>"
```

**Pasos:**
1. Listar usuarios como admin de TENANT_A:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN_A" | jq '.data | length'
   ```
2. Listar usuarios como admin de TENANT_B:
   ```bash
   curl -s -X GET http://localhost:3000/users \
     -H "Authorization: Bearer $ADMIN_TOKEN_B" | jq '.data | length'
   ```
3. Verificar directamente en BD como superuser:
   ```sql
   SELECT tenant_id, count(*) FROM users GROUP BY tenant_id;
   ```

**Expected Result:**
- Paso 1: `3` (solo usuarios de TENANT_A)
- Paso 2: `1` (solo usuarios de TENANT_B)
- Paso 3: TENANT_A tiene 3 rows, TENANT_B tiene 1 row en total
- La RLS con `SET LOCAL rls.tenant_id = '<tid>'` funciona correctamente via `withTenantContext()`

**Cleanup:** N/A

---

### TC-AUTH-061: RLS impide acceder a /users/me de otro tenant

**Prioridad:** P0
**Precondiciones:**
- Token de admin de TENANT_B (`USER_B_OID`)
- No existe row en tabla `users` con `entra_id = USER_B_OID` bajo TENANT_A

**Datos de prueba:**
```bash
ADMIN_TOKEN_B="<JWT con oid=USER_B_OID, tid=TENANT_B_ID>"
```

**Pasos:**
1. Llamar a `/users/me` con token de TENANT_B:
   ```bash
   curl -s -X GET http://localhost:3000/users/me \
     -H "Authorization: Bearer $ADMIN_TOKEN_B"
   ```
2. La busqueda se realiza con `rls.tenant_id = TENANT_B_ID`
3. Verificar que se devuelven datos del usuario en TENANT_B (no de TENANT_A)

**Expected Result:**
- Status: `200 OK` si el usuario existe en TENANT_B
- Body contiene datos del usuario de TENANT_B, NO de TENANT_A
- El campo `tenant_id` en la respuesta es `TENANT_B_ID`

**Cleanup:** N/A

---

### TC-AUTH-062: RLS impide modificar usuarios de otro tenant via PUT /users/:id

**Prioridad:** P0
**Precondiciones:**
- Token de admin de TENANT_A
- `u-b-001` pertenece a TENANT_B con UUID conocido

**Datos de prueba:**
```bash
ADMIN_TOKEN_A="<JWT con tid=TENANT_A_ID>"
USER_B_UUID="<uuid del usuario de TENANT_B>"
```

**Pasos:**
1. Intentar cambiar el rol de un usuario de TENANT_B usando el token de TENANT_A:
   ```bash
   curl -s -X PUT http://localhost:3000/users/$USER_B_UUID \
     -H "Authorization: Bearer $ADMIN_TOKEN_A" \
     -H "Content-Type: application/json" \
     -d '{"role": "viewer"}'
   ```
2. Verificar que el usuario de TENANT_B no fue modificado:
   ```bash
   curl -s -X GET http://localhost:3000/users/$USER_B_UUID \
     -H "Authorization: Bearer $ADMIN_TOKEN_B"
   ```

**Expected Result:**
- Paso 1: `404 Not Found` (la RLS oculta el usuario; no se puede distinguir de un ID que no existe)
- Paso 2: `200 OK`, el usuario de TENANT_B conserva su rol original sin cambios

**Cleanup:** N/A

---

### TC-AUTH-063: Conexion WS aislada por tenant - no recibe eventos de otro tenant

**Prioridad:** P1
**Precondiciones:**
- Dos conexiones WS activas: una para TENANT_A, otra para TENANT_B
- Agente activo en TENANT_A que genera eventos

**Datos de prueba:**
```bash
WS_TOKEN_A="<JWT con tenant_id=TENANT_A_ID>"
WS_TOKEN_B="<JWT con tenant_id=TENANT_B_ID>"
```

**Pasos:**
1. Abrir conexion WS para TENANT_A:
   ```bash
   wscat -c "ws://localhost:3000/ws?token=$WS_TOKEN_A" > /tmp/ws-tenant-a.log &
   ```
2. Abrir conexion WS para TENANT_B:
   ```bash
   wscat -c "ws://localhost:3000/ws?token=$WS_TOKEN_B" > /tmp/ws-tenant-b.log &
   ```
3. Disparar un evento en TENANT_A (ej: heartbeat de agente de TENANT_A)
4. Esperar 2 segundos
5. Verificar logs de ambas conexiones

**Expected Result:**
- `/tmp/ws-tenant-a.log` contiene el evento generado por el agente de TENANT_A
- `/tmp/ws-tenant-b.log` NO contiene ningun evento de TENANT_A
- El server-side handler filtra eventos por `tenantId` extraido del JWT

**Cleanup:**
- Cerrar ambas conexiones WS

---

## 12. Matriz de Cobertura

| Suite | Test Cases | Prioridad P0 | Prioridad P1 | Prioridad P2 |
|-------|-----------|-------------|-------------|-------------|
| A: MSAL Login Flow         | TC-AUTH-001..005 | 1 | 3 | 1 |
| B: JWT Validation          | TC-AUTH-010..017 | 4 | 4 | 0 |
| C: RBAC por Rol            | TC-AUTH-020..023 | 3 | 1 | 0 |
| D: User CRUD               | TC-AUTH-030..039 | 4 | 4 | 0 |
| E: Proteccion Ultimo Admin | TC-AUTH-040..042 | 2 | 1 | 0 |
| F: WebSocket Auth          | TC-AUTH-050..054 | 3 | 1 | 1 |
| G: Aislamiento Cross-Tenant| TC-AUTH-060..063 | 3 | 1 | 0 |
| **TOTAL**                  | **29**           | **20** | **15** | **2** |

### Criterios de Aceptacion

- **P0 (Critico):** 100% de tests deben pasar antes de cualquier release a produccion
- **P1 (Alto):** 100% de tests deben pasar antes de release a staging
- **P2 (Medio):** 80% de tests deben pasar; los restantes se pueden tratar como known issues con ticket

### Dependencias entre Suites

```
Suite A (MSAL) -> Suite B (JWT) -> Suite C (RBAC) -> Suite D (CRUD)
                                                   -> Suite E (Last Admin)
Suite B (JWT)  -> Suite F (WebSocket)
Suite B (JWT)  -> Suite G (Cross-Tenant)
```

---

*Documento generado por Documentation Specialist | IT Agents Platform v1.0 | 2026-02-19*
