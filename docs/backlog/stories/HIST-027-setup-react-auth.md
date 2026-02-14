# HIST-027: Setup del proyecto React con autenticacion Entra ID

> **Estado**: Pendiente de sprint planning
> **Fase**: 5 - Dashboard MVP
> **Depende de**: [HIST-012](./HIST-012-api-rest-autenticacion.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** desarrollador **quiero** el proyecto React con auth configurada **para** empezar a construir el dashboard con autenticacion Azure Entra ID

---

## Descripcion Tecnica

### Contexto Actual
El monorepo tiene el package `packages/dashboard/` con un `package.json` y un `src/index.ts` placeholder (HIST-001). La API REST con autenticacion JWT via Azure Entra ID ya esta operativa (HIST-012). No existe aun aplicacion React ni configuracion de Vite ni integracion con MSAL.js.

### Objetivo
Crear la aplicacion React + TypeScript + Vite dentro de `packages/dashboard/`, integrar MSAL.js (@azure/msal-browser + @azure/msal-react) para autenticacion con Azure Entra ID, configurar React Router con rutas protegidas, y establecer un HttpClient que adjunte automaticamente el token JWT en los headers de cada peticion a la API. Esta es la primera HU del dashboard y establece toda la base sobre la que se construiran las demas paginas.

### Integracion con MSAL.js

MSAL.js utiliza un flujo de autenticacion basado en redirect o popup. La estrategia elegida es **redirect** como metodo primario con **fallback a popup** si el redirect falla (por ejemplo, en iframes embebidos). El `acquireTokenSilent` usa un iframe oculto para renovar tokens; si falla (X-Frame-Options, third-party cookies bloqueadas), se dispara `acquireTokenRedirect` como fallback.

**Decision tecnica**: Se usara `@azure/msal-react` con `MsalProvider` en el root de la app. Las rutas protegidas usaran el hook `useMsalAuthentication` con `InteractionType.Redirect`. La configuracion de MSAL (clientId, authority, redirectUri, scopes) vendra de variables de entorno via Vite (`import.meta.env`).

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Actual:** Package dashboard con placeholder sin codigo funcional.

**Objetivo:**
```
Usuario accede a /dashboard
      |
  MsalProvider wraps App
      |
  Esta autenticado? (useIsAuthenticated)
      |
  +------+      +------------------------------------+
  |  SI  |      | NO -> Redirect a Entra ID login    |
  |      |      |   1. MSAL redirect a login.microsoft|
  | App  |      |   2. Usuario introduce credenciales |
  | carga|      |   3. Redirect back con auth code    |
  | rutas|      |   4. MSAL procesa code, obtiene     |
  | prot.|      |      access_token + id_token        |
  |      |      |   5. Token almacenado en sessionStorage|
  +--+---+      +------------------+------------------+
     |                             |
     +----------+------------------+
                |
     App renderiza con token disponible
                |
     HttpClient adjunta Authorization: Bearer <token>
     en cada request a cloud-api
```

**Estructura de ficheros:**
```
packages/dashboard/
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts
├── src/
│   ├── main.tsx                         # Entry point: MsalProvider + RouterProvider
│   ├── App.tsx                          # Layout principal con Outlet
│   ├── vite-env.d.ts                    # Tipos para import.meta.env
│   ├── auth/
│   │   ├── msal-config.ts              # Configuracion MSAL (clientId, scopes, etc.)
│   │   ├── AuthGuard.tsx               # Componente que protege rutas
│   │   └── useAuthToken.ts            # Hook para obtener token para API calls
│   ├── api/
│   │   ├── http-client.ts             # Axios/fetch wrapper con token automatico
│   │   └── api-client.ts             # Metodos tipados para la API
│   ├── router/
│   │   └── index.tsx                  # Definicion de rutas con React Router
│   ├── pages/
│   │   ├── LoginPage.tsx              # Pagina de login (pre-auth)
│   │   ├── LogoutPage.tsx             # Pagina de logout
│   │   └── DashboardPage.tsx          # Placeholder pagina principal
│   ├── components/
│   │   ├── Layout.tsx                 # Shell con header y sidebar
│   │   └── LoadingSpinner.tsx         # Spinner para estados de carga
│   └── styles/
│       └── globals.css                # Estilos base y reset
└── __tests__/
    ├── auth/
    │   ├── AuthGuard.test.tsx
    │   └── useAuthToken.test.ts
    └── api/
        └── http-client.test.ts
```

</details>

---

## Fuera de Alcance

- Paginas funcionales del dashboard (HIST-028 a HIST-033)
- Conexion WebSocket (HIST-029)
- Gestion de usuarios y roles (HIST-043)
- Tema oscuro / claro (se decidira mas adelante)
- Configuracion de Tailwind u otro framework CSS (se evaluara en la primera pagina con UI real)
- Internacionalizacion (i18n)
- Service Worker / PWA

---

## Acceptance Criteria

- [ ] Proyecto React con TypeScript bootstrapped con Vite en `packages/dashboard/`
- [ ] `pnpm --filter @it-agents/dashboard dev` arranca el dev server sin errores
- [ ] MSAL.js (`@azure/msal-browser` + `@azure/msal-react`) integrado con `MsalProvider`
- [ ] Configuracion de MSAL via variables de entorno de Vite (`VITE_AZURE_CLIENT_ID`, `VITE_AZURE_AUTHORITY`, `VITE_AZURE_REDIRECT_URI`, `VITE_API_SCOPE`)
- [ ] Rutas protegidas: acceder sin autenticar redirige a login de Azure Entra ID
- [ ] Login exitoso muestra pagina placeholder del dashboard con nombre del usuario
- [ ] Boton de logout cierra sesion y redirige a login
- [ ] HttpClient (fetch wrapper o Axios) adjunta `Authorization: Bearer <token>` automaticamente en cada request
- [ ] Token refresh silencioso funciona via `acquireTokenSilent`
- [ ] Si `acquireTokenSilent` falla (iframe bloqueado): fallback a `acquireTokenRedirect`
- [ ] React Router no interfiere con el redirect de MSAL (`NavigationClient` custom o `handleRedirectPromise` antes de renderizar rutas)
- [ ] `pnpm build --filter @it-agents/dashboard` genera build de produccion sin errores
- [ ] Tests unitarios para AuthGuard y HttpClient pasan

---

## Notas de Interface Design

> **IMPORTANTE**: Esta es la primera HU del dashboard. ANTES de implementar cualquier componente visual, se debe invocar `/interface-design:init` para establecer la direccion de diseno (genera `.interface-design/system.md`).

### Jerarquia de Informacion

| Nivel | Elemento | Descripcion |
|-------|----------|-------------|
| Primario | Nombre del usuario y estado de auth | El usuario debe saber inmediatamente que esta autenticado |
| Secundario | Navegacion principal (sidebar/header) | Acceso a las secciones del dashboard |
| Terciario | Informacion del tenant | Contexto de a que organizacion pertenece |

### Estados de UI

| Estado | Comportamiento |
|--------|---------------|
| **Vacio** | No aplica directamente (no hay datos de negocio aun) |
| **Cargando** | Spinner centrado mientras MSAL procesa el token / redirect. Mensaje: "Autenticando..." |
| **Error** | Pagina de error cuando MSAL falla: mensaje amigable + boton "Reintentar" + enlace "Cerrar sesion" |
| **Saturado** | No aplica en esta HU |
| **Auth redirect** | Pantalla blanca con spinner minimo durante el redirect a/desde Entra ID |
| **Token expirado** | Banner no intrusivo "Sesion renovada" si el refresh fue silencioso; redirect si requiere interaccion |

### Componentes Clave

| Componente | Responsabilidad |
|------------|----------------|
| `MsalProvider` | Wrapper de React context para MSAL (de `@azure/msal-react`) |
| `AuthGuard` | Componente wrapper que verifica autenticacion antes de renderizar children |
| `Layout` | Shell de la app: header con usuario + logout, sidebar de navegacion, area de contenido |
| `LoadingSpinner` | Indicador de carga reutilizable |
| `LoginPage` | Pagina pre-auth con boton de login y branding minimo |

### Interacciones

| Interaccion | Comportamiento |
|-------------|---------------|
| Click "Iniciar sesion" | Redirect a Entra ID login page |
| Login exitoso (redirect back) | MSAL procesa auth code -> muestra dashboard placeholder |
| Click "Cerrar sesion" | MSAL logout -> redirige a LoginPage |
| Token expira | `acquireTokenSilent` intenta renovar; si falla, redirect a login |
| Navegacion entre rutas | React Router maneja sin interferir con MSAL redirects |

---

## Notas Tecnicas

- **MSAL + React Router**: MSAL usa `window.location` para redirects. Se necesita un `CustomNavigationClient` que extienda `NavigationClient` de MSAL y use `router.navigate()` de React Router en vez de `window.location.assign()`, o bien procesar `handleRedirectPromise()` antes de montar las rutas
- **Token cache**: Usar `sessionStorage` como cache de tokens (por defecto en MSAL). No usar `localStorage` por razones de seguridad (XSS puede leer tokens)
- **Scopes**: El scope para la API sera algo como `api://<client-id>/access_as_user`. Configurable via `VITE_API_SCOPE`
- **CORS**: La API (HIST-012) debe permitir requests desde el dominio del dashboard. Verificar configuracion CORS en cloud-api
- **Vite proxy**: En desarrollo, configurar proxy en `vite.config.ts` para evitar CORS con la API local
- **React 18+**: Usar `createRoot` (no `ReactDOM.render`), `createBrowserRouter` de React Router v6
- **Tipos de shared**: Importar tipos de `@it-agents/shared` para requests/responses de la API

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/index.html` [POR CREAR] | CREAR | HTML entry point para Vite |
| `packages/dashboard/vite.config.ts` [POR CREAR] | CREAR | Configuracion de Vite con proxy para API |
| `packages/dashboard/tsconfig.json` | MODIFICAR | Adaptar para React (jsx: react-jsx) |
| `packages/dashboard/tsconfig.node.json` [POR CREAR] | CREAR | Config para vite.config.ts |
| `packages/dashboard/package.json` | MODIFICAR | Anadir dependencias React, Vite, MSAL, scripts |
| `packages/dashboard/src/main.tsx` [POR CREAR] | CREAR | Entry point con MsalProvider y RouterProvider |
| `packages/dashboard/src/App.tsx` [POR CREAR] | CREAR | Layout principal |
| `packages/dashboard/src/vite-env.d.ts` [POR CREAR] | CREAR | Tipos de import.meta.env |
| `packages/dashboard/src/auth/msal-config.ts` [POR CREAR] | CREAR | Configuracion MSAL desde env vars |
| `packages/dashboard/src/auth/AuthGuard.tsx` [POR CREAR] | CREAR | Wrapper de autenticacion para rutas |
| `packages/dashboard/src/auth/useAuthToken.ts` [POR CREAR] | CREAR | Hook para obtener access token |
| `packages/dashboard/src/api/http-client.ts` [POR CREAR] | CREAR | Wrapper de fetch/axios con auth header |
| `packages/dashboard/src/api/api-client.ts` [POR CREAR] | CREAR | Cliente tipado para la API REST |
| `packages/dashboard/src/router/index.tsx` [POR CREAR] | CREAR | Definicion de rutas protegidas |
| `packages/dashboard/src/pages/LoginPage.tsx` [POR CREAR] | CREAR | Pagina de login |
| `packages/dashboard/src/pages/LogoutPage.tsx` [POR CREAR] | CREAR | Pagina de logout |
| `packages/dashboard/src/pages/DashboardPage.tsx` [POR CREAR] | CREAR | Placeholder pagina principal |
| `packages/dashboard/src/components/Layout.tsx` [POR CREAR] | CREAR | Shell de la aplicacion |
| `packages/dashboard/src/components/LoadingSpinner.tsx` [POR CREAR] | CREAR | Componente de carga |
| `packages/dashboard/src/styles/globals.css` [POR CREAR] | CREAR | Reset CSS y estilos base |
| `packages/dashboard/__tests__/auth/AuthGuard.test.tsx` [POR CREAR] | CREAR | Tests de AuthGuard |
| `packages/dashboard/__tests__/auth/useAuthToken.test.ts` [POR CREAR] | CREAR | Tests del hook de token |
| `packages/dashboard/__tests__/api/http-client.test.ts` [POR CREAR] | CREAR | Tests del HttpClient |

</details>

---

## Tareas

### Tarea 1: Scaffolding React + Vite y configuracion base

**Bloqueada por**: ninguna (HIST-012 debe estar completada)

#### Branch Strategy
```
feature/HIST-027-react-auth               <- branch de la HU
 └── feature/HIST-027-T1-scaffolding      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la estructura del proyecto React + TypeScript + Vite dentro de `packages/dashboard/`. Configurar Vite con proxy para la API, crear `index.html`, `main.tsx`, `App.tsx` placeholder, y verificar que `pnpm --filter @it-agents/dashboard dev` arranca el dev server correctamente. Configurar tsconfig para React (jsx: react-jsx).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `App.test.tsx` - renderiza App y verifica que muestra texto placeholder "IT Agents Dashboard" |
| GREEN | Instalar React, Vite, crear ficheros de configuracion, implementar App.tsx |
| REFACTOR | Verificar que el build de produccion genera sin errores, limpiar configuracion |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard dev` -> arranca sin errores
- `pnpm --filter @it-agents/dashboard build` -> build sin errores
- `pnpm --filter @it-agents/dashboard test` -> tests pasan
- `pnpm typecheck` -> sin errores en todo el monorepo

#### Tests Manuales
- Abrir `http://localhost:5173` -> se ve la app placeholder
- Hot reload funciona al modificar un componente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-027-T1-scaffolding` desde `feature/HIST-027-react-auth`
2. **Invocar `/interface-design:init`** -> establecer la direccion de diseno, genera `.interface-design/system.md`
3. **Usar skill `/brainstorming`** -> explorar configuracion Vite para monorepo con pnpm
4. **Entrar en plan mode** -> disenar estructura de carpetas y configuracion
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-027-react-auth`

---

### Tarea 2: Integracion MSAL.js con MsalProvider y AuthGuard

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-027-react-auth                  <- branch de la HU
 └── feature/HIST-027-T2-msal-auth          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Integrar `@azure/msal-browser` y `@azure/msal-react` en la aplicacion. Crear `msal-config.ts` con configuracion desde variables de entorno de Vite. Crear `AuthGuard.tsx` que wrappea las rutas protegidas y redirige a login si el usuario no esta autenticado. Crear `useAuthToken.ts` hook para obtener el access token. Implementar paginas de Login y Logout. Asegurar que React Router no interfiere con los redirects de MSAL.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `AuthGuard.test.tsx` - renderiza children cuando usuario esta autenticado (mock MSAL) |
| RED 2 | Escribir test: `AuthGuard.test.tsx` - redirige a login cuando usuario NO esta autenticado |
| RED 3 | Escribir test: `AuthGuard.test.tsx` - muestra spinner mientras autenticacion esta en progreso |
| RED 4 | Escribir test: `useAuthToken.test.ts` - devuelve token cuando usuario autenticado |
| RED 5 | Escribir test: `useAuthToken.test.ts` - llama acquireTokenSilent y retorna access_token |
| GREEN | Implementar msal-config, AuthGuard, useAuthToken, LoginPage, LogoutPage |
| REFACTOR | Verificar fallback de acquireTokenSilent a acquireTokenRedirect, limpiar error handling |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "AuthGuard"` -> pasan
- `pnpm --filter @it-agents/dashboard test -- --grep "useAuthToken"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Acceder a ruta protegida sin auth -> redirige a Entra ID login
- Login exitoso -> vuelve a la app con nombre de usuario visible
- Click logout -> sesion cerrada, redirige a login
- Cerrar y abrir navegador -> sesion restaurada (sessionStorage)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-027-T2-msal-auth` desde `feature/HIST-027-react-auth`
2. **Leer `.interface-design/system.md`** antes de implementar componentes visuales
3. **Usar skill `/brainstorming`** -> explorar configuracion MSAL.js con React, edge cases de redirect
4. **Entrar en plan mode** -> disenar flujo de autenticacion y fallbacks
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar LoginPage y AuthGuard
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-027-react-auth`

---

### Tarea 3: HttpClient con token automatico y Layout base

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-027-react-auth                      <- branch de la HU
 └── feature/HIST-027-T3-httpclient-layout      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `http-client.ts` que wrappea `fetch` (o Axios) e inyecta automaticamente el token JWT en el header `Authorization: Bearer <token>`. Crear `api-client.ts` con metodos tipados para los endpoints existentes (GET /health, GET /agents). Crear `Layout.tsx` con header (nombre usuario, logout) y sidebar de navegacion placeholder. Crear `DashboardPage.tsx` placeholder que muestra info del usuario y resultado de GET /health.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `http-client.test.ts` - `get('/health')` adjunta header Authorization con el token |
| RED 2 | Escribir test: `http-client.test.ts` - si `acquireTokenSilent` falla, lanza error de autenticacion |
| RED 3 | Escribir test: `http-client.test.ts` - request con error 401 intenta refresh de token y reintenta |
| GREEN | Implementar http-client, api-client, Layout, DashboardPage |
| REFACTOR | Unificar manejo de errores HTTP, tipar respuestas con shared types |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "http-client"` -> pasan
- `pnpm --filter @it-agents/dashboard build` -> sin errores
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Dashboard placeholder carga y muestra nombre del usuario
- Sidebar muestra enlaces placeholder a futuras secciones
- API GET /health se ejecuta con token correcto (verificar en network tab)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-027-T3-httpclient-layout` desde `feature/HIST-027-react-auth`
2. **Leer `.interface-design/system.md`** antes de implementar Layout
3. **Usar skill `/brainstorming`** -> explorar patrones de HttpClient con auth token
4. **Entrar en plan mode** -> disenar API del HttpClient y estructura del Layout
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar Layout
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-027-react-auth`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de Tarea 1 | `/interface-design:init` | Establecer direccion de diseno del dashboard |
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Al terminar componente visual | `/interface-design:critique` | Evaluar calidad visual del componente |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
