# HIST-004: Configurar variables de entorno y secretos

> **Estado**: Pendiente de sprint planning
> **Fase**: 0 - Fundacion
> **Depende de**: [HIST-001](./HIST-001-inicializar-monorepo.md)
> **Tamano**: S
> **Story Points**: 2

## Historia de Usuario

**Como** desarrollador **quiero** un sistema de configuracion por entorno **para** manejar secretos y settings sin hardcodear valores

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-001 existira el monorepo pero sin gestion de configuracion. Los servicios (agent, cloud-api) necesitaran credenciales de Azure Service Bus, PostgreSQL, Entra ID, etc.

### Objetivo
Sistema de configuracion basado en variables de entorno con:
- Fichero `.env.example` documentando todas las variables
- Validacion fail-fast al arrancar cada servicio
- Tipos TypeScript para las configuraciones
- `.env` excluido de git

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Actual:** No existe gestion de configuracion.

**Objetivo:**
```
Servicio arranca
      |
  Lee variables de .env (dotenv)
      |
  Valida contra schema (zod o similar)
      |
  ┌────────────────┐     ┌─────────────────┐
  │ Variables OK   │     │ Variables faltan │
  │ -> continua    │     │ -> throw + log   │
  │    arranque    │     │    que falta     │
  └────────────────┘     └─────────────────┘
```

**Estructura de ficheros:**
```
it-agents-platform/
├── .env.example                           # Template con todas las variables
├── .env                                   # Local (gitignored)
├── packages/
│   ├── shared/
│   │   └── src/
│   │       └── config/
│   │           ├── index.ts               # Utilidades de config compartidas
│   │           └── env-validator.ts       # Validador generico
│   ├── agent/
│   │   └── src/
│   │       └── config/
│   │           └── index.ts               # Config especifica del agent
│   ├── cloud-api/
│   │   └── src/
│   │       └── config/
│   │           └── index.ts               # Config especifica del cloud-api
│   └── dashboard/
│       └── src/
│           └── config/
│               └── index.ts               # Config especifica del dashboard (VITE_*)
```

</details>

---

## Fuera de Alcance

- Gestion de secretos en produccion (Azure Key Vault, etc.)
- Variables de CI/CD (HIST-003 gestiona el pipeline)
- Configuracion de Docker/contenedores
- Hot-reload de configuracion en runtime
- Gestion de multiples entornos (staging, production) - por ahora solo desarrollo local

---

## Acceptance Criteria

- [ ] Fichero `.env.example` en la raiz con todas las variables necesarias documentadas con comentarios
- [ ] Validacion de variables de entorno al arrancar cada servicio (fail-fast con mensaje claro si faltan)
- [ ] Tipos TypeScript para la configuracion de cada package (inferidos del schema de validacion)
- [ ] `.env` en `.gitignore`
- [ ] Variables con valores vacios tratadas como no definidas (no pasar validacion silenciosamente)
- [ ] Cada variable en `.env.example` tiene comentario explicando su proposito y formato esperado
- [ ] El package `shared` exporta utilidades de validacion reutilizables por agent y cloud-api

---

## Notas Tecnicas

- Usar `dotenv` para cargar `.env` en desarrollo (solo agent y cloud-api, dashboard usa `import.meta.env` de Vite)
- Validacion con `zod` para schemas tipados (infiere tipos TypeScript automaticamente)
- Variables del dashboard deben tener prefijo `VITE_` para que Vite las exponga al client-side
- Variables sensibles (API keys, connection strings) NUNCA deben tener prefijo `VITE_`
- Edge cases: variables con `=` en el valor, espacios, comillas
- Para el agent: `AZURE_SERVICE_BUS_CONNECTION_STRING`, `AGENT_NAME`, `REGISTRATION_TOKEN`
- Para cloud-api: `DATABASE_URL`, `AZURE_SERVICE_BUS_CONNECTION_STRING`, `AZURE_ENTRA_CLIENT_ID`, `AZURE_ENTRA_TENANT_ID`
- Para dashboard: `VITE_API_URL`, `VITE_AZURE_CLIENT_ID`, `VITE_AZURE_TENANT_ID`

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `.env.example` [POR CREAR] | CREAR | Template con todas las variables documentadas |
| `.gitignore` [MODIFICAR] | MODIFICAR | Anadir `.env` y `.env.local` |
| `packages/shared/src/config/env-validator.ts` [POR CREAR] | CREAR | Utilidad generica de validacion con zod |
| `packages/shared/src/config/index.ts` [POR CREAR] | CREAR | Re-exporta utilidades de config |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar config/ |
| `packages/agent/src/config/index.ts` [POR CREAR] | CREAR | Schema y tipos de config del agent |
| `packages/cloud-api/src/config/index.ts` [POR CREAR] | CREAR | Schema y tipos de config del cloud-api |
| `packages/dashboard/src/config/index.ts` [POR CREAR] | CREAR | Schema y tipos de config del dashboard |

</details>

---

## Tareas

### Tarea 1: Crear sistema de validacion de entorno en shared

**Bloqueada por**: ninguna (HIST-001 debe estar completada)

#### Branch Strategy
```
feature/HIST-004-env-config                  <- branch de la HU
 └── feature/HIST-004-T1-env-validator       <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear en `packages/shared/src/config/` una utilidad de validacion de variables de entorno basada en `zod`. La utilidad debe: recibir un schema zod, validar `process.env` contra el schema, lanzar un error descriptivo si faltan variables o tienen formato invalido, y devolver un objeto tipado con la configuracion validada.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `packages/shared/src/__tests__/env-validator.test.ts` - llama a `validateEnv` con schema que requiere `DB_HOST` pero `process.env.DB_HOST` no existe -> debe lanzar error con nombre de variable faltante |
| RED 2 | Escribir test: llama a `validateEnv` con `process.env.DB_PORT = ''` y schema que requiere string no vacio -> debe lanzar error (vacio = no definido) |
| RED 3 | Escribir test: llama a `validateEnv` con todas las variables correctas -> devuelve objeto tipado sin errores |
| GREEN | Implementar `validateEnv` con zod, instalar dependencia zod |
| REFACTOR | Extraer mensajes de error claros, verificar que tipos se infieren correctamente |

#### Tests Automaticos
- `pnpm --filter @it-agents/shared test` -> tests de validacion pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Borrar una variable del `.env` local -> el servicio no arranca y muestra que variable falta

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-004-T1-env-validator` desde `feature/HIST-004-env-config`
2. **Usar skill `/brainstorming`** -> explorar opciones: zod vs joi vs env-var vs manual
3. **Entrar en plan mode** -> disenar API de la utilidad
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-004-env-config`

---

### Tarea 2: Crear schemas de config por package y .env.example

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-004-env-config                    <- branch de la HU
 └── feature/HIST-004-T2-package-configs       <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear schemas zod especificos para agent, cloud-api y dashboard en sus respectivos `src/config/index.ts`. Crear `.env.example` en la raiz con todas las variables documentadas. Asegurar que `.env` esta en `.gitignore`. Cada schema usa `validateEnv` de `@it-agents/shared`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `packages/agent/src/__tests__/config.test.ts` - importa config del agent sin variables seteadas -> debe lanzar error listando las variables faltantes |
| RED 2 | Escribir test: `packages/cloud-api/src/__tests__/config.test.ts` - setea variables parciales -> debe lanzar error solo por las faltantes |
| RED 3 | Escribir test: setea todas las variables requeridas -> devuelve config tipada con valores correctos |
| GREEN | Implementar schemas por package, crear .env.example, actualizar .gitignore |
| REFACTOR | Verificar coherencia de nombres de variables entre packages, eliminar duplicaciones |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests de config pasan
- `pnpm --filter @it-agents/cloud-api test` -> tests de config pasan
- `pnpm typecheck` -> sin errores
- Verificar que `.env` no esta trackeado: `git check-ignore .env` -> match

#### Tests Manuales
- Copiar `.env.example` a `.env`, rellenar valores -> servicios arrancan sin error de config
- Verificar que `.env.example` tiene comentarios explicativos para cada variable

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-004-T2-package-configs` desde `feature/HIST-004-env-config`
2. **Usar skill `/brainstorming`** -> explorar que variables necesita cada package
3. **Entrar en plan mode** -> revisar diseno funcional para extraer todas las variables necesarias
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-004-env-config`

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
