# HIST-033: Gestion de tareas programadas en dashboard

> **Estado**: Pendiente de sprint planning
> **Fase**: 5 - Dashboard MVP
> **Depende de**: [HIST-021](./HIST-021-api-crud-tareas-programadas.md), [HIST-027](./HIST-027-setup-react-auth.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** gestionar tareas cron desde el dashboard **para** programar automatizaciones sin usar la API directamente

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-021 existira la API CRUD para tareas programadas y tras HIST-027 el dashboard React con autenticacion.

### Objetivo
Pagina de gestion de tareas programadas con lista, formularios CRUD, preview cron, historial y pause/resume.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Estructura de ficheros:**
```
packages/dashboard/src/
├── pages/ScheduledTasks/
│   ├── index.tsx                    [POR CREAR]
│   ├── ScheduledTasksList.tsx       [POR CREAR]
│   ├── ScheduledTaskDetail.tsx      [POR CREAR]
│   ├── ScheduledTaskForm.tsx        [POR CREAR]
│   ├── CronPreview.tsx             [POR CREAR]
│   └── ExecutionHistory.tsx        [POR CREAR]
├── hooks/useScheduledTasks.ts       [POR CREAR]
└── components/CronExpressionInput.tsx [POR CREAR]
```

</details>

---

## Fuera de Alcance

- API CRUD de tareas (HIST-021)
- Ejecucion de tareas en el agent (HIST-020)
- Notificaciones push cuando una tarea falla
- Calendario visual de ejecuciones
- Bulk operations

---

## Acceptance Criteria

- [ ] Lista de tareas con columnas: nombre, agent, schedule, ultimo resultado, estado
- [ ] Crear tarea con formulario: nombre, descripcion, agent, tipo schedule (at/every/cron), comando, timeout
- [ ] Editar tarea existente con formulario pre-rellenado
- [ ] Eliminar tarea con confirmacion
- [ ] Validacion visual de cron expressions con preview de proximas 5 ejecuciones
- [ ] Historial de ejecucion por tarea con resultado, duracion y output resumido
- [ ] Pause/resume desde UI con boton toggle
- [ ] Filtrado por agent y estado (activa/pausada/error)
- [ ] Indicador visual de ultimo resultado (color por estado)

---

## Notas de Interface Design

> Referencia: `.interface-design/system.md`

### Jerarquia de Informacion
- **Primario**: Nombre de la tarea y su estado (activa, pausada, error)
- **Secundario**: Schedule legible, agent asignado, ultimo resultado
- **Terciario**: Timestamps, IDs, duracion

### Estados de UI
- **Vacio**: Mensaje con CTA "Crear tarea"
- **Cargando**: Skeleton en tabla
- **Error**: Banner con reintentar
- **Saturado**: Paginacion si > 50 tareas

### Componentes Clave
- **ScheduledTasksList**: Tabla con sorting, filtros por estado y agent
- **CronPreview**: Proximas 5 ejecuciones en formato legible
- **CronExpressionInput**: Input con validacion en tiempo real
- **ExecutionHistory**: Tabla expandible con output

### Interacciones
- **Crear**: Modal/drawer con formulario, validacion inline, preview cron
- **Editar**: Mismo formulario pre-rellenado
- **Pause/Resume**: Toggle instantaneo con feedback visual
- **Eliminar**: Confirmacion con nombre visible

---

## Notas Tecnicas

- Usar `cronstrue` para traducir cron a texto legible
- Usar `cron-parser` para calcular proximas ejecuciones
- Formulario schedule dinamico segun tipo (at: datetime, every: intervalo, cron: input+preview)
- Edge cases: cron expression invalida, tarea de agent eliminado

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/src/pages/ScheduledTasks/index.tsx` [POR CREAR] | CREAR | Pagina principal |
| `packages/dashboard/src/pages/ScheduledTasks/ScheduledTasksList.tsx` [POR CREAR] | CREAR | Tabla de tareas |
| `packages/dashboard/src/pages/ScheduledTasks/ScheduledTaskDetail.tsx` [POR CREAR] | CREAR | Detalle con historial |
| `packages/dashboard/src/pages/ScheduledTasks/ScheduledTaskForm.tsx` [POR CREAR] | CREAR | Formulario CRUD |
| `packages/dashboard/src/pages/ScheduledTasks/CronPreview.tsx` [POR CREAR] | CREAR | Preview ejecuciones |
| `packages/dashboard/src/pages/ScheduledTasks/ExecutionHistory.tsx` [POR CREAR] | CREAR | Historial |
| `packages/dashboard/src/hooks/useScheduledTasks.ts` [POR CREAR] | CREAR | Hook API |
| `packages/dashboard/src/components/CronExpressionInput.tsx` [POR CREAR] | CREAR | Input cron |

</details>

---

## Tareas

### Tarea 1: Implementar lista de tareas programadas con filtros

**Bloqueada por**: ninguna (HIST-021 y HIST-027 deben estar completadas)

#### Branch Strategy
```
feature/HIST-033-cron-dashboard                    <- branch de la HU
 └── feature/HIST-033-T1-tasks-list                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear pagina principal con tabla de tareas, filtros por agent/estado, hook useScheduledTasks.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ScheduledTasksList.test.tsx` - renderiza tabla con datos mock |
| RED 2 | Escribir test: estado vacio muestra CTA "Crear tarea" |
| RED 3 | Escribir test: filtro por estado "pausada" filtra correctamente |
| GREEN | Implementar ScheduledTasksList, useScheduledTasks, pagina index |
| REFACTOR | Verificar accesibilidad, estados carga |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "ScheduledTasksList"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a /tasks -> lista visible
- Filtrar por estado -> filtrado correcto

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-033-T1-tasks-list` desde `feature/HIST-033-cron-dashboard`
2. **Usar skill `/brainstorming`** -> explorar diseno
3. **Leer `.interface-design/system.md`** -> aplicar direccion de diseno
4. **Entrar en plan mode** -> disenar componentes
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini`
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** -> verificar craft
8. **Verificar** -> `/verification-before-completion`
9. **Code review** -> `/code-review`
10. **PR a branch de la HU**

---

### Tarea 2: Implementar formulario con validacion cron y preview

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-033-cron-dashboard                      <- branch de la HU
 └── feature/HIST-033-T2-task-form                   <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear formulario CRUD con CronExpressionInput y CronPreview. Schedule dinamico segun tipo.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ScheduledTaskForm.test.tsx` - renderiza todos los campos |
| RED 2 | Escribir test: `CronExpressionInput.test.tsx` - cron valido muestra preview |
| RED 3 | Escribir test: cron invalido muestra error |
| RED 4 | Escribir test: submit completo llama API con payload correcto |
| GREEN | Implementar formulario, CronExpressionInput, CronPreview |
| REFACTOR | Verificar UX, estados validacion |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "ScheduledTaskForm"` -> pasan
- `pnpm --filter @it-agents/dashboard test -- --grep "CronExpressionInput"` -> pasan

#### Tests Manuales
- Crear tarea con cron -> preview muestra proximas ejecuciones
- Editar tarea existente -> datos pre-rellenados

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-033-T2-task-form` desde `feature/HIST-033-cron-dashboard`
2. **Usar skill `/brainstorming`**
3. **Leer `.interface-design/system.md`**
4. **Entrar en plan mode**
5. **Contrastar con Gemini**
6. **TDD** (RED -> GREEN -> REFACTOR)
7. **`/interface-design:critique`**
8. **`/verification-before-completion`**
9. **`/code-review`**
10. **PR a branch de la HU**

---

### Tarea 3: Implementar detalle con historial y acciones

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-033-cron-dashboard                        <- branch de la HU
 └── feature/HIST-033-T3-task-detail                   <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Vista detalle con info completa, historial paginado, acciones pause/resume/delete.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ScheduledTaskDetail.test.tsx` - renderiza info de tarea |
| RED 2 | Escribir test: `ExecutionHistory.test.tsx` - tabla con ejecuciones |
| RED 3 | Escribir test: click Pausar llama API y actualiza UI |
| RED 4 | Escribir test: click Eliminar muestra confirmacion |
| GREEN | Implementar ScheduledTaskDetail, ExecutionHistory |
| REFACTOR | Verificar estados vacio/carga/error en historial |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "ScheduledTaskDetail"` -> pasan
- `pnpm --filter @it-agents/dashboard test -- --grep "ExecutionHistory"` -> pasan

#### Tests Manuales
- Click tarea -> detalle con historial
- Pausar -> estado cambia visualmente
- Eliminar -> confirmacion y desaparece

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-033-T3-task-detail` desde `feature/HIST-033-cron-dashboard`
2. **Usar skill `/brainstorming`**
3. **Leer `.interface-design/system.md`**
4. **Entrar en plan mode**
5. **Contrastar con Gemini**
6. **TDD** (RED -> GREEN -> REFACTOR)
7. **`/interface-design:critique`**
8. **`/verification-before-completion`**
9. **`/code-review`**
10. **PR a branch de la HU**

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent y diseno |
| Antes de implementar UI | Leer `.interface-design/system.md` | Aplicar direccion de diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Tras completar UI | `/interface-design:critique` | Verificar craft |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
