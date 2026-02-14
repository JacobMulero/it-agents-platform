# HIST-021: API CRUD para tareas programadas

> **Estado**: Pendiente de sprint planning
> **Fase**: 3 - Ejecucion de comandos y tareas
> **Depende de**: [HIST-012](./HIST-012-api-rest-basica.md), [HIST-020](./HIST-020-tareas-cron-agent.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** crear, leer, actualizar y borrar tareas programadas **para** gestionar la automatizacion de los agents

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-012 existe la API REST autenticada. Tras HIST-020 el agent tiene un scheduler local que ejecuta tareas y se sincroniza con el cloud. Falta la API REST en el cloud que permita al operador gestionar tareas programadas: crearlas, listarlas, modificarlas, borrarlas, pausarlas y consultar su historial de ejecucion. Los cambios deben propagarse a los agents via Service Bus.

### Objetivo
API CRUD completa en el cloud-api para tareas programadas que:
- Permita CRUD de tareas asociadas a un agent
- Valide cron expressions y otros formatos de schedule
- Propague cambios a agents via Service Bus en tiempo real
- Permita pausar/reanudar tareas
- Exponga historial de ejecucion por tarea
- Soporte paginacion y filtros

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Operador hace POST /agents/:id/tasks
      |
  Auth + Tenant + RBAC (operator o admin)
      |
  Validar body:
    - name: string, 1-100 chars
    - command: string, no vacio, max 4096 chars
    - schedule: { type: 'at'|'every'|'cron', value: string }
    - timeout_seconds: number, 1-3600 (default 300)
    - retry_policy: { max_retries: 0-10, backoff_base: 10-3600, backoff_cap: 60-86400 }
    - enabled: boolean (default true)
      |
  Validar schedule segun tipo:
    - cron: cron expression valida (5 campos)
    - every: intervalo >= 10 seconds
    - at: ISO 8601, debe ser futuro
      |
  Verificar agent pertenece al tenant
      |
  Verificar limite de tareas por agent (max 50)
      |
  Persistir en BD: tabla scheduled_tasks
      |
  Publicar cambio a Service Bus:
    topic: agent-commands (message type: TASK_SYNC)
    payload: { action: 'create', task: {...} }
      |
  Retornar 201 Created con task_id

---

PUT /agents/:id/tasks/:task_id
      |
  Mismas validaciones + verificar que tarea existe
      |
  Actualizar en BD
      |
  Publicar cambio a Service Bus
      |
  Retornar 200 OK

---

DELETE /agents/:id/tasks/:task_id
      |
  Verificar que tarea existe y no esta en ejecucion
      |
  Soft delete o hard delete (marcar deleted_at)
      |
  Publicar cambio a Service Bus
      |
  Retornar 204 No Content
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── models/
│   └── scheduled-task.ts                # Modelo/entity ScheduledTask
├── repositories/
│   └── scheduled-task-repository.ts     # Acceso a BD
├── services/
│   └── scheduled-task-service.ts        # Logica de negocio
├── routes/
│   └── task-routes.ts                   # Definicion de rutas
├── controllers/
│   └── task-controller.ts               # Handlers de las rutas
├── validators/
│   └── task-validators.ts               # Validacion de request body
├── migrations/
│   └── XXX-create-scheduled-tasks.ts    # Migracion BD
└── __tests__/
    ├── repositories/
    │   └── scheduled-task-repository.test.ts
    ├── services/
    │   └── scheduled-task-service.test.ts
    ├── routes/
    │   └── task-routes.test.ts
    ├── controllers/
    │   └── task-controller.test.ts
    └── validators/
        └── task-validators.test.ts
```

</details>

---

## Fuera de Alcance

- Scheduler local en el agent (HIST-020 - ya implementado)
- Pagina de gestion en el dashboard (HIST-033)
- Dependencias entre tareas (DAG)
- Templates de tareas (se puede usar command templates de HIST-022)
- Ejecucion manual de una tarea (el operador puede enviar comando ad-hoc via HIST-019)
- Historial de ejecuciones con output completo (solo metadatos para MVP)
- Gestion de timezones por tarea (UTC para MVP)

---

## Acceptance Criteria

- [ ] `POST /agents/:id/tasks` - crear tarea programada; retorna 201 con task_id
- [ ] `GET /agents/:id/tasks` - listar tareas de un agent con filtros (enabled, schedule_type) y paginacion
- [ ] `GET /agents/:id/tasks/:task_id` - obtener detalle de una tarea
- [ ] `PUT /agents/:id/tasks/:task_id` - actualizar tarea; retorna 200
- [ ] `DELETE /agents/:id/tasks/:task_id` - eliminar tarea; retorna 204
- [ ] `POST /agents/:id/tasks/:task_id/pause` - pausar tarea (enabled=false); retorna 200
- [ ] `POST /agents/:id/tasks/:task_id/resume` - reanudar tarea (enabled=true); retorna 200
- [ ] `GET /tasks/:task_id/executions` - historial de ejecucion de una tarea con paginacion: run_at, status, exit_code, duration_ms
- [ ] Validacion de cron expressions: rechazo de expresiones invalidas con mensaje descriptivo
- [ ] Validacion de schedule `every`: intervalo minimo 10 seconds
- [ ] Validacion de schedule `at`: debe ser una fecha futura
- [ ] Limite de max 50 tareas activas por agent (configurable); retornar 429 si se excede
- [ ] Cambios (create/update/delete/pause/resume) propagados al agent via Service Bus
- [ ] RLS en tabla `scheduled_tasks` filtrando por tenant_id
- [ ] Solo usuarios con rol `operator` o `admin` pueden gestionar tareas (403 si viewer)
- [ ] Tests unitarios e integracion pasan

---

## Notas Tecnicas

- Tabla `scheduled_tasks`:
  ```sql
  CREATE TABLE scheduled_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agents(id),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    name VARCHAR(100) NOT NULL,
    command TEXT NOT NULL,
    schedule_type VARCHAR(10) NOT NULL CHECK (schedule_type IN ('at', 'every', 'cron')),
    schedule_value TEXT NOT NULL,
    timeout_seconds INTEGER NOT NULL DEFAULT 300,
    max_retries INTEGER NOT NULL DEFAULT 3,
    backoff_base_seconds INTEGER NOT NULL DEFAULT 60,
    backoff_cap_seconds INTEGER NOT NULL DEFAULT 3600,
    enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
  );
  ```
- Tabla `task_executions` para historial:
  ```sql
  CREATE TABLE task_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES scheduled_tasks(id),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    status VARCHAR(20) NOT NULL, -- success, failure, timeout, skipped
    exit_code INTEGER,
    duration_ms INTEGER,
    output_preview TEXT, -- primeros 500 chars del output
    run_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  ```
- Validacion de cron con `cron-parser` o `node-cron` validate. Tambien mostrar en respuesta las proximas 5 ejecuciones previstas para feedback
- Propagacion a agent: publicar mensaje al topic `agent-commands` con message type `TASK_SYNC` y accion `create`/`update`/`delete`/`pause`/`resume`. El agent (HIST-020) procesa estos mensajes y actualiza su schedule local
- Riesgo: modificar tarea mientras se esta ejecutando. Mitigar: los cambios se aplican despues de la ejecucion en curso (el agent mantiene la tarea anterior hasta que termine)
- Riesgo: borrar tarea con ejecuciones pendientes en historial. Soft delete con `deleted_at` para mantener historial; las queries de listado filtran `WHERE deleted_at IS NULL`
- Indices: `scheduled_tasks(agent_id)`, `scheduled_tasks(tenant_id)`, `task_executions(task_id, run_at DESC)`

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/migrations/XXX-create-scheduled-tasks.ts` [POR CREAR] | CREAR | Migracion: tablas scheduled_tasks y task_executions |
| `packages/cloud-api/src/models/scheduled-task.ts` [POR CREAR] | CREAR | Modelo/entity ScheduledTask |
| `packages/cloud-api/src/repositories/scheduled-task-repository.ts` [POR CREAR] | CREAR | Repository con queries CRUD |
| `packages/cloud-api/src/services/scheduled-task-service.ts` [POR CREAR] | CREAR | Logica de negocio |
| `packages/cloud-api/src/routes/task-routes.ts` [POR CREAR] | CREAR | Definicion de rutas |
| `packages/cloud-api/src/controllers/task-controller.ts` [POR CREAR] | CREAR | Handlers de endpoints |
| `packages/cloud-api/src/validators/task-validators.ts` [POR CREAR] | CREAR | Schemas de validacion |
| `packages/cloud-api/src/__tests__/repositories/scheduled-task-repository.test.ts` [POR CREAR] | CREAR | Tests del repository |
| `packages/cloud-api/src/__tests__/services/scheduled-task-service.test.ts` [POR CREAR] | CREAR | Tests del servicio |
| `packages/cloud-api/src/__tests__/routes/task-routes.test.ts` [POR CREAR] | CREAR | Tests de integracion de rutas |
| `packages/cloud-api/src/__tests__/validators/task-validators.test.ts` [POR CREAR] | CREAR | Tests de validacion |
| `packages/cloud-api/src/routes/index.ts` [MODIFICAR] | MODIFICAR | Registrar rutas de tareas |
| `packages/shared/src/types/task.ts` [MODIFICAR] | MODIFICAR | Anadir tipos si faltan |

</details>

---

## Tareas

### Tarea 1: Crear migracion, modelos y repository de tareas programadas

**Bloqueada por**: ninguna (HIST-012 y HIST-020 deben estar completadas)

#### Branch Strategy
```
feature/HIST-021-api-tareas                        <- branch de la HU
 └── feature/HIST-021-T1-tasks-model               <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear migracion para tablas `scheduled_tasks` y `task_executions` con RLS, indices y constraints. Crear modelo TypeScript y repository con operaciones CRUD basicas.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `scheduled-task-repository.test.ts` - crear tarea y recuperarla por id -> debe devolver tarea con todos los campos |
| RED 2 | Escribir test: `scheduled-task-repository.test.ts` - listar tareas de un agent -> debe devolver solo las del agent, sin deleted |
| RED 3 | Escribir test: `scheduled-task-repository.test.ts` - soft delete y verificar que no aparece en listado |
| RED 4 | Escribir test: `scheduled-task-repository.test.ts` - insertar ejecucion y consultar historial -> debe retornar ordenado por run_at DESC |
| GREEN | Crear migracion, modelos, repository |
| REFACTOR | Verificar RLS, indices, soft delete |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del repository pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar migracion -> tablas creadas con indices y RLS

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-021-T1-tasks-model` desde `feature/HIST-021-api-tareas`
2. **Usar skill `/brainstorming`** -> explorar diseno de tablas, soft delete pattern
3. **Entrar en plan mode** -> disenar migracion, modelo, repository
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-021-api-tareas`

---

### Tarea 2: Implementar servicio de negocio y validadores

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-021-api-tareas                        <- branch de la HU
 └── feature/HIST-021-T2-service-validators        <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `ScheduledTaskService` con logica de negocio: validar schedule, verificar limites, crear/actualizar/borrar tareas, propagar cambios a Service Bus. Implementar validadores con schemas zod/joi para request body.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `task-validators.test.ts` - body con cron expression invalida -> debe rechazar |
| RED 2 | Escribir test: `task-validators.test.ts` - body con schedule every "1 second" -> debe rechazar (min 10s) |
| RED 3 | Escribir test: `task-validators.test.ts` - body con schedule at en el pasado -> debe rechazar |
| RED 4 | Escribir test: `scheduled-task-service.test.ts` - crear tarea -> debe persistir en BD y publicar mensaje a SB |
| RED 5 | Escribir test: `scheduled-task-service.test.ts` - crear tarea cuando agent ya tiene 50 -> debe retornar error de limite |
| RED 6 | Escribir test: `scheduled-task-service.test.ts` - pausar tarea -> debe actualizar enabled=false y publicar a SB |
| RED 7 | Escribir test: `scheduled-task-service.test.ts` - borrar tarea -> debe soft delete y publicar a SB |
| GREEN | Implementar servicio y validadores |
| REFACTOR | Extraer constantes, verificar propagacion a SB |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del servicio y validadores pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear tarea via servicio -> verificar en BD y mensaje en SB

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-021-T2-service-validators` desde `feature/HIST-021-api-tareas`
2. **Usar skill `/brainstorming`** -> explorar validacion de schedules, propagacion
3. **Entrar en plan mode** -> disenar interfaz del servicio, schemas
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-021-api-tareas`

---

### Tarea 3: Implementar controller, rutas y endpoints REST

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-021-api-tareas                        <- branch de la HU
 └── feature/HIST-021-T3-routes-controller         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar controller con handlers para todos los endpoints, rutas con middleware auth/tenant/RBAC, y tests de integracion end-to-end de la API.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `task-routes.test.ts` - POST /agents/:id/tasks con body valido -> debe retornar 201 |
| RED 2 | Escribir test: `task-routes.test.ts` - GET /agents/:id/tasks -> debe retornar lista paginada |
| RED 3 | Escribir test: `task-routes.test.ts` - PUT /agents/:id/tasks/:id con schedule modificado -> debe retornar 200 |
| RED 4 | Escribir test: `task-routes.test.ts` - DELETE /agents/:id/tasks/:id -> debe retornar 204 |
| RED 5 | Escribir test: `task-routes.test.ts` - POST /agents/:id/tasks/:id/pause -> debe retornar 200 |
| RED 6 | Escribir test: `task-routes.test.ts` - GET /tasks/:id/executions -> debe retornar historial paginado |
| RED 7 | Escribir test: `task-routes.test.ts` - viewer intenta crear tarea -> debe retornar 403 |
| GREEN | Implementar controller, rutas, integrar middleware |
| REFACTOR | Verificar formato de respuesta, paginacion, manejo de errores |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de integracion pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- CRUD completo de tarea via curl/httpie -> verificar respuestas
- Consultar ejecuciones de tarea con historial -> verificar paginacion

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-021-T3-routes-controller` desde `feature/HIST-021-api-tareas`
2. **Usar skill `/brainstorming`** -> explorar diseno de endpoints, respuestas
3. **Entrar en plan mode** -> disenar controller, integrar middleware
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-021-api-tareas`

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
