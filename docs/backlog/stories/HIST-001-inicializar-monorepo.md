# HIST-001: Inicializar monorepo con pnpm workspaces

> **Estado**: Pendiente de sprint planning
> **Fase**: 0 - Fundacion
> **Depende de**: -
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** desarrollador **quiero** un monorepo con pnpm workspaces **para** compartir codigo y tipos entre agent, cloud-api, dashboard y shared

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. No existe estructura de directorios ni configuracion alguna.

### Objetivo
Tener un monorepo funcional con pnpm workspaces que contenga 4 packages (agent, cloud-api, dashboard, shared) con TypeScript strict mode, ESLint y Prettier configurados de forma compartida. El package `shared` debe ser importable desde los otros tres.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Actual:** No existe proyecto.

**Objetivo:**
```
it-agents-platform/
├── package.json                  # root: workspaces, scripts globales
├── pnpm-workspace.yaml           # define packages/*
├── pnpm-lock.yaml
├── tsconfig.json                 # base config, strict mode
├── tsconfig.build.json           # config para build (excluye tests)
├── .eslintrc.cjs                 # config ESLint compartida
├── .prettierrc                   # config Prettier compartida
├── .gitignore
├── .nvmrc                        # version de Node.js
├── .npmrc                        # config pnpm (inject-workspace-packages)
├── packages/
│   ├── shared/
│   │   ├── package.json
│   │   ├── tsconfig.json         # extends root
│   │   └── src/
│   │       └── index.ts
│   ├── agent/
│   │   ├── package.json
│   │   ├── tsconfig.json         # extends root, refs shared
│   │   └── src/
│   │       └── index.ts
│   ├── cloud-api/
│   │   ├── package.json
│   │   ├── tsconfig.json         # extends root, refs shared
│   │   └── src/
│   │       └── index.ts
│   └── dashboard/
│       ├── package.json
│       ├── tsconfig.json         # extends root, refs shared
│       └── src/
│           └── index.ts
```

</details>

---

## Fuera de Alcance

- Configuracion de CI/CD (HIST-003)
- Variables de entorno y secretos (HIST-004)
- Tipos compartidos del dominio (HIST-002)
- Dockerfile o configuracion de despliegue
- Configuracion de testing framework (se hara como parte de cada package cuando se necesite)
- Configuracion de Husky/lint-staged (se puede anadir despues)

---

## Acceptance Criteria

- [ ] `pnpm install` desde la raiz instala todas las dependencias sin errores
- [ ] Existen los packages: `agent`, `cloud-api`, `dashboard`, `shared` en `packages/`
- [ ] `shared` es importable desde los otros tres packages (`import { ... } from '@it-agents/shared'`)
- [ ] TypeScript strict mode habilitado en tsconfig base
- [ ] `pnpm typecheck` (o `tsc --noEmit`) ejecuta sin errores en todos los packages
- [ ] ESLint configurado con reglas compartidas y `pnpm lint` ejecuta sin errores
- [ ] Prettier configurado y `pnpm format:check` ejecuta sin errores
- [ ] `.npmrc` contiene `inject-workspace-packages=true` para compatibilidad con pnpm v10+ en deploy
- [ ] Cada package tiene su `package.json` con nombre scoped (`@it-agents/nombre`)

---

## Notas Tecnicas

- Scope de packages: `@it-agents/*` (ej: `@it-agents/shared`, `@it-agents/agent`)
- pnpm v10+ requiere `inject-workspace-packages=true` en `.npmrc` para deploy correcto
- Node.js: usar LTS actual (v22.x)
- TypeScript: ultima version estable (5.x)
- ESLint: v9+ con flat config (nuevo sistema de configuracion)
- `shared` debe buildear ANTES que los dependientes - usar TypeScript project references o build script ordenado
- Para desarrollo local, `shared` puede usarse sin build previo via `tsconfig` paths + ts-node/tsx

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `package.json` [POR CREAR] | CREAR | Root package.json con workspaces y scripts |
| `pnpm-workspace.yaml` [POR CREAR] | CREAR | Define packages/* como workspaces |
| `.npmrc` [POR CREAR] | CREAR | Config pnpm con inject-workspace-packages |
| `.nvmrc` [POR CREAR] | CREAR | Version de Node.js |
| `tsconfig.json` [POR CREAR] | CREAR | Base TypeScript config, strict mode |
| `tsconfig.build.json` [POR CREAR] | CREAR | Config build sin tests |
| `.eslintrc.cjs` o `eslint.config.mjs` [POR CREAR] | CREAR | ESLint flat config compartida |
| `.prettierrc` [POR CREAR] | CREAR | Prettier config |
| `.gitignore` | MODIFICAR | Anadir node_modules, dist, .env, etc. |
| `packages/shared/package.json` [POR CREAR] | CREAR | Package shared |
| `packages/shared/tsconfig.json` [POR CREAR] | CREAR | Extends root tsconfig |
| `packages/shared/src/index.ts` [POR CREAR] | CREAR | Entry point con export placeholder |
| `packages/agent/package.json` [POR CREAR] | CREAR | Package agent |
| `packages/agent/tsconfig.json` [POR CREAR] | CREAR | Extends root, referencia shared |
| `packages/agent/src/index.ts` [POR CREAR] | CREAR | Entry point con import de shared |
| `packages/cloud-api/package.json` [POR CREAR] | CREAR | Package cloud-api |
| `packages/cloud-api/tsconfig.json` [POR CREAR] | CREAR | Extends root, referencia shared |
| `packages/cloud-api/src/index.ts` [POR CREAR] | CREAR | Entry point con import de shared |
| `packages/dashboard/package.json` [POR CREAR] | CREAR | Package dashboard |
| `packages/dashboard/tsconfig.json` [POR CREAR] | CREAR | Extends root, referencia shared |
| `packages/dashboard/src/index.ts` [POR CREAR] | CREAR | Entry point con import de shared |

</details>

---

## Tareas

### Tarea 1: Crear estructura de monorepo con pnpm workspaces

**Bloqueada por**: ninguna

#### Branch Strategy
```
feature/HIST-001-monorepo              <- branch de la HU
 └── feature/HIST-001-T1-workspace     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear el root del proyecto con `package.json`, `pnpm-workspace.yaml`, `.npmrc`, `.nvmrc` y `.gitignore`. Crear los 4 packages (`shared`, `agent`, `cloud-api`, `dashboard`) con sus `package.json` respectivos. El package `shared` debe ser referenciable como `@it-agents/shared` desde los otros tres usando `workspace:*`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `packages/shared/src/__tests__/index.test.ts` - test que importa `@it-agents/shared` y verifica que exporta al menos un valor |
| RED 2 | Escribir test: `packages/agent/src/__tests__/shared-import.test.ts` - test que importa desde `@it-agents/shared` y verifica accesibilidad |
| GREEN | Crear estructura de packages, configurar workspace protocol, instalar dependencias |
| REFACTOR | Verificar que todos los packages importan shared correctamente, limpiar package.json innecesarios |

#### Tests Automaticos
- `pnpm install` -> sin errores, crea pnpm-lock.yaml
- `pnpm -r exec -- node -e "console.log(require('./package.json').name)"` -> lista los 4 packages
- `pnpm --filter @it-agents/agent exec -- node -e "require('@it-agents/shared')"` -> sin errores

#### Tests Manuales
- Ejecutar `pnpm install` en un directorio limpio -> instala correctamente
- Verificar que `node_modules/@it-agents/shared` existe en los packages dependientes

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-001-T1-workspace` desde `feature/HIST-001-monorepo`
2. **Usar skill `/brainstorming`** -> explorar enfoques posibles para estructura de monorepo
3. **Entrar en plan mode** -> explorar ejemplos de monorepos pnpm, disenar approach
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-001-monorepo`

---

### Tarea 2: Configurar TypeScript strict mode con project references

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-001-monorepo                    <- branch de la HU
 └── feature/HIST-001-T2-typescript          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `tsconfig.json` base con strict mode habilitado y `tsconfig.build.json` para builds. Crear `tsconfig.json` en cada package que extienda la config base. Configurar TypeScript project references para que `shared` sea referenciado por los otros packages. Verificar que el build de `shared` se ejecuta antes que los dependientes.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir `packages/shared/src/index.ts` con un tipo exportado y `packages/agent/src/index.ts` que lo importe -> `tsc --noEmit` debe fallar porque no hay tsconfig |
| RED 2 | Verificar que `tsc --build` desde la raiz falla sin project references |
| GREEN | Crear tsconfigs base y por package, configurar project references, paths aliases |
| REFACTOR | Verificar strict mode: intentar asignar `any` en un .ts -> debe dar error de compilacion |

#### Tests Automaticos
- `pnpm typecheck` (alias de `tsc --noEmit -p tsconfig.json` por package) -> sin errores
- `tsc --build tsconfig.build.json` -> compila shared antes que agent/cloud-api/dashboard
- Verificar strict mode: un fichero con `let x: any = 5; x.foo()` -> debe dar error

#### Tests Manuales
- Modificar un tipo en shared y ejecutar typecheck en agent -> debe detectar incompatibilidad

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-001-T2-typescript` desde `feature/HIST-001-monorepo`
2. **Usar skill `/brainstorming`** -> explorar configuracion optima de TypeScript para monorepo
3. **Entrar en plan mode** -> explorar tsconfig options, project references vs paths
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-001-monorepo`

---

### Tarea 3: Configurar ESLint y Prettier compartidos

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-001-monorepo                      <- branch de la HU
 └── feature/HIST-001-T3-linting               <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Configurar ESLint v9+ con flat config (`eslint.config.mjs`) en la raiz del monorepo. Configurar Prettier con `.prettierrc`. Anadir scripts `lint`, `lint:fix`, `format`, `format:check` al root `package.json`. Las reglas deben ser compartidas por todos los packages. ESLint debe usar `@typescript-eslint/parser` y `@typescript-eslint/eslint-plugin` para reglas TypeScript.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Crear un fichero `.ts` con un error de lint intencional (ej: `var` en vez de `const`, `console.log` sin desactivar regla) -> `pnpm lint` debe reportar errores |
| RED 2 | Crear un fichero `.ts` mal formateado (indentacion inconsistente) -> `pnpm format:check` debe fallar |
| GREEN | Instalar y configurar ESLint + Prettier, crear configs, anadir scripts |
| REFACTOR | Ejecutar `pnpm lint:fix` y `pnpm format` -> todo limpio, verificar que no quedan warnings |

#### Tests Automaticos
- `pnpm lint` -> sin errores ni warnings en ficheros existentes
- `pnpm format:check` -> sin errores en ficheros existentes
- `pnpm typecheck` -> sigue pasando (no roto por ESLint)

#### Tests Manuales
- Anadir `var x = 1;` en un fichero .ts -> `pnpm lint` reporta error
- Desordenar indentacion -> `pnpm format:check` falla

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-001-T3-linting` desde `feature/HIST-001-monorepo`
2. **Usar skill `/brainstorming`** -> explorar configuracion ESLint v9 flat config para monorepo
3. **Entrar en plan mode** -> explorar plugins ESLint necesarios, reglas recomendadas
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-001-monorepo`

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
