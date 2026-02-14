# HIST-003: Configurar CI basico con GitHub Actions

> **Estado**: Pendiente de sprint planning
> **Fase**: 0 - Fundacion
> **Depende de**: [HIST-001](./HIST-001-inicializar-monorepo.md)
> **Tamano**: S
> **Story Points**: 2

## Historia de Usuario

**Como** desarrollador **quiero** CI que ejecute lint, typecheck y tests en cada PR **para** mantener la calidad del codigo

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-001 existira el monorepo con pnpm workspaces y tras HIST-002 los tipos compartidos. No hay pipeline de CI configurado.

### Objetivo
Pipeline de GitHub Actions que ejecute install, lint, typecheck y test en cada push/PR. Con cache de pnpm store para eficiencia. El pipeline debe fallar si cualquier paso falla, proporcionando feedback rapido.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Actual:** Sin CI. Los pushes no tienen validacion automatica.

**Objetivo:**
```
Push/PR a cualquier branch
      |
  GitHub Actions trigger
      |
  Setup Node.js + pnpm (con cache)
      |
  pnpm install (cached)
      |
  ┌──────────────────────────────────┐
  │  pnpm lint (todos los packages)  │
  │  pnpm typecheck (tsc --noEmit)   │
  │  pnpm test (todos los packages)  │
  └──────────────────────────────────┘
      |
  Pass/Fail -> Status check en PR
```

**Fichero:**
```
.github/
└── workflows/
    └── ci.yml
```

</details>

---

## Fuera de Alcance

- Despliegue automatico (CD)
- Ejecucion de tests e2e
- Build de Docker images
- Release/version management
- Notificaciones (Slack, email)
- Coverage reports
- Matrix testing (multiples versiones de Node)

---

## Acceptance Criteria

- [ ] Pipeline ejecuta en push a `main` y en pull requests a `main`
- [ ] Pipeline ejecuta: `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test` para los 4 packages
- [ ] Pipeline falla si alguno de los pasos falla (exit code != 0)
- [ ] Cache de pnpm store entre ejecuciones (usando `actions/cache` o `pnpm/action-setup` con cache)
- [ ] Tiempo de ejecucion < 3 minutos para pipeline con proyecto vacio (sin tests reales)
- [ ] El workflow file es valido y se puede validar con `actionlint` (si disponible)
- [ ] Usa version pinneada de Node.js (lectura de `.nvmrc`)

---

## Notas Tecnicas

- Usar `pnpm/action-setup` para instalar pnpm con version pinneada
- Usar `actions/setup-node` con `cache: 'pnpm'` para cache automatico del store
- Leer version de Node.js de `.nvmrc` para consistencia con desarrollo local
- El step de build de `shared` debe ejecutarse antes de typecheck de otros packages (por project references)
- Considerar `--frozen-lockfile` en CI para evitar cambios inesperados en lockfile
- Edge case: cache invalidation cuando cambian lockfiles (actions/setup-node lo maneja automaticamente)

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `.github/workflows/ci.yml` [POR CREAR] | CREAR | Pipeline de CI |

</details>

---

## Tareas

### Tarea 1: Crear workflow de CI con GitHub Actions

**Bloqueada por**: ninguna (HIST-001 debe estar completada)

#### Branch Strategy
```
feature/HIST-003-ci                   <- branch de la HU
 └── feature/HIST-003-T1-workflow     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `.github/workflows/ci.yml` con los steps: checkout, setup pnpm, setup node (con cache), install (frozen-lockfile), lint, typecheck, test. El workflow debe ejecutarse en push a main y en PRs. Usar la version de Node de `.nvmrc`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Verificar que no existe `.github/workflows/ci.yml` -> debe no existir |
| RED 2 | Verificar que `actionlint` (si instalado) o revision manual del YAML es valida |
| GREEN | Crear el fichero de workflow con todos los steps |
| REFACTOR | Optimizar: verificar que cache funciona, que steps estan en orden correcto |

#### Tests Automaticos
- Validar YAML syntax: `node -e "require('yaml').parse(require('fs').readFileSync('.github/workflows/ci.yml','utf8'))"` -> sin errores
- `actionlint .github/workflows/ci.yml` (si disponible) -> sin errores

#### Tests Manuales
- Push a un branch y crear PR -> verificar que el workflow se ejecuta en GitHub
- Introducir un error de lint intencional -> verificar que el pipeline falla
- Segundo push al mismo PR -> verificar que el cache se usa (tiempo reducido)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-003-T1-workflow` desde `feature/HIST-003-ci`
2. **Usar skill `/brainstorming`** -> explorar mejores practicas de CI con pnpm monorepo
3. **Entrar en plan mode** -> revisar ejemplos de workflows para monorepos pnpm
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del workflow
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-003-ci`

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
