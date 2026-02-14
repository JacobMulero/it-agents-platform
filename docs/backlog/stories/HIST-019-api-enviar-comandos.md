# HIST-019: API para enviar comandos a agents

> **Estado**: Pendiente de sprint planning
> **Fase**: 3 - Ejecucion de comandos y tareas
> **Depende de**: [HIST-012](./HIST-012-api-rest-basica.md), [HIST-016](./HIST-016-cola-comandos.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** enviar comandos a uno o varios agents desde la API **para** ejecutar tareas remotamente

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-012 existe la API REST autenticada con middleware de tenant isolation. Tras HIST-016 existe el `CommandQueueService` que encola comandos en BD y los publica a Service Bus. Falta exponer endpoints REST que permitan al operador (via dashboard o API directa) enviar comandos a agents individuales o en bulk.

### Objetivo
Endpoints REST en el cloud-api que permitan:
- Enviar un comando a un agent individual
- Enviar un comando a multiples agents (bulk)
- Consultar estado de un comando por ID
- Listar comandos de un agent con filtros y paginacion
- Cancelar un comando pendiente
- Validar permisos (solo operador o admin)

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Operador hace POST /agents/:id/commands
      |
  Auth middleware: validar JWT Entra ID
      |
  Tenant middleware: extraer tenant_id del token
      |
  RBAC middleware: verificar rol >= operator
      |
  Validar request body:
    - command: string, no vacio, max 4096 chars
    - timeout: number, 1-3600s (default 300)
    - ttl: number, 60-86400s (default 3600)
    - idempotency_key: string, opcional (autogenera si no)
      |
  Verificar que agent_id pertenece al tenant
      |
  Verificar que agent existe y no esta eliminado
      |
  Delegar a CommandQueueService.enqueue()
      |
  Retornar 201 Created:
    { command_id, status: 'pending', agent_id }

---

Operador hace POST /commands/bulk
      |
  Auth + Tenant + RBAC
      |
  Validar body:
    - agent_ids: string[], 1-100 agents
    - command, timeout, ttl (mismo para todos)
      |
  Para cada agent_id:
    - Verificar pertenece al tenant
    - Encolar comando con idempotency_key unica
      |
  Retornar 201 Created:
    { commands: [{ command_id, agent_id, status }] }
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── routes/
│   └── command-routes.ts                # Definicion de rutas
├── controllers/
│   └── command-controller.ts            # Handlers de las rutas
├── validators/
│   └── command-validators.ts            # Validacion de request body
├── middleware/
│   └── rbac.ts                          # RBAC middleware (si no existe)
└── __tests__/
    ├── routes/
    │   └── command-routes.test.ts        # Tests de integracion
    ├── controllers/
    │   └── command-controller.test.ts    # Tests del controller
    └── validators/
        └── command-validators.test.ts    # Tests de validacion
```

</details>

---

## Fuera de Alcance

- Ejecucion del comando en el agent (HIST-017)
- Recepcion de resultados (HIST-018)
- Streaming de output en tiempo real (futuro)
- Plantillas de comandos (HIST-022)
- Sistema de aprobacion antes de enviar (Fase 6)
- RBAC granular (Fase 8, HIST-043) - para MVP se verifica que el rol sea 'operator' o 'admin'
- Cancelacion de comando ya en ejecucion (solo pendientes)
- Rate limiting por operador individual

---

## Acceptance Criteria

- [ ] `POST /agents/:id/commands` - envia comando a un agent; retorna 201 con command_id
- [ ] `POST /commands/bulk` - envia comando a multiples agents (max 100); retorna 201 con array de command_ids
- [ ] `GET /commands/:id` - consulta estado y resultado de un comando
- [ ] `GET /agents/:id/commands` - lista comandos de un agent con filtros (status, desde, hasta) y paginacion (limit, offset)
- [ ] `DELETE /commands/:id` - cancela un comando pendiente (solo status 'pending'); retorna 404 si no existe, 409 si ya no es 'pending'
- [ ] Request body validado: command no vacio (max 4096 chars), timeout 1-3600s, ttl 60-86400s
- [ ] Solo usuarios con rol `operator` o `admin` pueden enviar comandos (403 si viewer)
- [ ] Agent verificado: debe existir y pertenecer al tenant del usuario (404 si no encontrado en su tenant)
- [ ] Respuestas con formato estandar JSON con campos: data, error, meta (paginacion)
- [ ] Bulk: si alguno de los agent_ids no es valido, se retorna error parcial indicando cuales fallaron (no falla todo el batch)
- [ ] Tests unitarios e integracion pasan

---

## Notas Tecnicas

- Reutilizar `CommandQueueService` de HIST-016 para la logica de encolado
- Validacion con `zod` o `joi` para request body (coherente con lo que use HIST-012)
- Paginacion: default limit=20, max limit=100, offset-based
- Formato de respuesta estandar (si se definio en HIST-012, reutilizar):
  ```json
  {
    "data": { ... },
    "meta": { "total": 42, "limit": 20, "offset": 0 },
    "error": null
  }
  ```
- Para bulk: no usar transaccion BD unica (un fallo no debe impedir los demas). Procesar secuencialmente y recopilar resultados
- Riesgo: bulk a 100+ agents puede ser lento si se encola secuencialmente. Para MVP es aceptable; en futuro considerar encolado paralelo con Promise.allSettled
- El endpoint DELETE /commands/:id solo cancela si status='pending'. Si el comando ya fue enviado al agent, no se puede cancelar (el agent ya lo recibio)
- Considerar incluir el campo `agent_name` y `agent_hostname` en la respuesta de GET para UX del dashboard

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/routes/command-routes.ts` [POR CREAR] | CREAR | Definicion de rutas de comandos |
| `packages/cloud-api/src/controllers/command-controller.ts` [POR CREAR] | CREAR | Handlers para cada endpoint |
| `packages/cloud-api/src/validators/command-validators.ts` [POR CREAR] | CREAR | Schemas de validacion con zod/joi |
| `packages/cloud-api/src/__tests__/routes/command-routes.test.ts` [POR CREAR] | CREAR | Tests de integracion de rutas |
| `packages/cloud-api/src/__tests__/controllers/command-controller.test.ts` [POR CREAR] | CREAR | Tests unitarios del controller |
| `packages/cloud-api/src/__tests__/validators/command-validators.test.ts` [POR CREAR] | CREAR | Tests de validacion |
| `packages/cloud-api/src/routes/index.ts` [MODIFICAR] | MODIFICAR | Registrar rutas de comandos |
| `packages/cloud-api/src/repositories/command-repository.ts` [MODIFICAR] | MODIFICAR | Anadir metodos list con filtros, cancel |

</details>

---

## Tareas

### Tarea 1: Implementar validadores y controller de comandos individuales

**Bloqueada por**: ninguna (HIST-012 y HIST-016 deben estar completadas)

#### Branch Strategy
```
feature/HIST-019-api-comandos                      <- branch de la HU
 └── feature/HIST-019-T1-single-command-api        <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar validadores de request body para comandos, controller con handlers para `POST /agents/:id/commands`, `GET /commands/:id`, `GET /agents/:id/commands` y `DELETE /commands/:id`. Registrar rutas en el router.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-validators.test.ts` - body con command vacio -> debe rechazar con error de validacion |
| RED 2 | Escribir test: `command-validators.test.ts` - body con timeout > 3600 -> debe rechazar |
| RED 3 | Escribir test: `command-routes.test.ts` - POST /agents/:id/commands con body valido y auth de operator -> debe retornar 201 con command_id |
| RED 4 | Escribir test: `command-routes.test.ts` - POST /agents/:id/commands con auth de viewer -> debe retornar 403 |
| RED 5 | Escribir test: `command-routes.test.ts` - POST /agents/:id/commands con agent_id de otro tenant -> debe retornar 404 |
| RED 6 | Escribir test: `command-routes.test.ts` - GET /agents/:id/commands -> debe retornar lista paginada |
| RED 7 | Escribir test: `command-routes.test.ts` - DELETE /commands/:id con status 'running' -> debe retornar 409 |
| GREEN | Implementar validadores, controller, rutas |
| REFACTOR | Extraer constantes de validacion, verificar formato de respuesta estandar |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de rutas y validadores pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar comando via curl/httpie a la API -> verificar respuesta 201 y comando en BD
- Intentar enviar sin auth -> 401
- Intentar enviar como viewer -> 403

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-019-T1-single-command-api` desde `feature/HIST-019-api-comandos`
2. **Usar skill `/brainstorming`** -> explorar diseno de endpoints, formato de respuesta
3. **Entrar en plan mode** -> disenar schemas de validacion, controller
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-019-api-comandos`

---

### Tarea 2: Implementar endpoint bulk y manejo de errores parciales

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-019-api-comandos                      <- branch de la HU
 └── feature/HIST-019-T2-bulk-command              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `POST /commands/bulk` que envia un mismo comando a multiples agents. Manejo de errores parciales: si algunos agent_ids no son validos, los validos se encolan y los invalidos se reportan en la respuesta.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-routes.test.ts` - POST /commands/bulk con 3 agent_ids validos -> debe retornar 201 con 3 command_ids |
| RED 2 | Escribir test: `command-routes.test.ts` - POST /commands/bulk con agent_ids vacio -> debe retornar 400 |
| RED 3 | Escribir test: `command-routes.test.ts` - POST /commands/bulk con 101 agent_ids -> debe retornar 400 (max 100) |
| RED 4 | Escribir test: `command-routes.test.ts` - POST /commands/bulk con 2 validos y 1 invalido -> debe retornar 207 Multi-Status con resultados parciales |
| GREEN | Implementar handler bulk con procesamiento secuencial y recopilacion de resultados |
| REFACTOR | Verificar manejo de errores parciales, formato de respuesta |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de bulk pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar bulk a 3 agents -> verificar 3 comandos creados
- Enviar bulk con 1 agent invalido -> verificar respuesta parcial

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-019-T2-bulk-command` desde `feature/HIST-019-api-comandos`
2. **Usar skill `/brainstorming`** -> explorar patron de bulk con errores parciales, HTTP 207
3. **Entrar en plan mode** -> disenar respuesta Multi-Status, manejo de errores
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-019-api-comandos`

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
