# HIST-016: Cola de comandos por agent

> **Estado**: Pendiente de sprint planning
> **Fase**: 3 - Ejecucion de comandos y tareas
> **Depende de**: [HIST-011](./HIST-011-esquema-bd.md), [HIST-015](./HIST-015-service-bus-topics.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** cloud **quiero** encolar comandos para cada agent **para** que los ejecute cuando este disponible

---

## Descripcion Tecnica

### Contexto Actual
Tras la Fase 2 existen el esquema de BD con tablas base (HIST-011), la API REST autenticada (HIST-012), y los topics/subscriptions de Service Bus configurados (HIST-015). No existe aun un mecanismo para que el cloud encole comandos dirigidos a agents individuales.

### Objetivo
Sistema de cola de comandos en el cloud-api que permita:
- Persistir comandos en BD con estado, TTL e idempotency key
- Cola FIFO por agent (los comandos se procesan en orden de creacion)
- Expiracion automatica de comandos con TTL vencido
- Publicacion de comandos al topic de Service Bus para que el agent los reciba
- Consulta de comandos pendientes de un agent
- Prevencion de ejecucion duplicada via idempotency key

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Comando recibido (API o sistema interno)
      |
  Validar payload: command, timeout, ttl, idempotency_key
      |
  Comprobar idempotency_key -> ya existe?
      |            |
     Si           No
      |            |
  Retornar       Insertar en BD:
  comando          status = 'pending'
  existente        created_at = now()
                   expires_at = now() + ttl
      |
  Publicar mensaje a Service Bus
  topic: agent-commands
  con filtro agent_id
      |
  Agent online?
      |          |
     Si         No
      |          |
  Agent lo      Comando queda en cola
  recibe        hasta reconexion o expiracion
      |
  Job periodico: TTL expiry checker
      |
  Cada 60s: UPDATE commands SET status='expired'
  WHERE status='pending' AND expires_at < now()
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── models/
│   └── command.ts                    # Modelo/entity Command
├── repositories/
│   └── command-repository.ts         # Acceso a BD para commands
├── services/
│   └── command-queue-service.ts      # Logica de encolado
├── jobs/
│   └── command-expiry-job.ts         # Job periodico TTL
└── __tests__/
    ├── repositories/
    │   └── command-repository.test.ts
    ├── services/
    │   └── command-queue-service.test.ts
    └── jobs/
        └── command-expiry-job.test.ts

packages/shared/src/
├── types/
│   └── command.ts                    # Tipos compartidos de Command
└── constants/
    └── command-status.ts             # Enum de estados
```

</details>

---

## Fuera de Alcance

- API REST para enviar comandos desde el dashboard (HIST-019)
- Ejecucion de comandos en el agent (HIST-017)
- Recepcion de resultados de ejecucion (HIST-018)
- Plantillas de comandos (HIST-022)
- Sistema de aprobacion antes de ejecucion (Fase 6)
- Streaming de output en tiempo real (futuro)
- Prioridad de comandos (FIFO simple es suficiente para MVP)

---

## Acceptance Criteria

- [ ] Tabla `commands` creada con: id (UUID), agent_id, tenant_id, command (text), status (enum), idempotency_key (unique por tenant), timeout_seconds, ttl_seconds, expires_at, created_at, updated_at
- [ ] Status enum: `pending`, `sent`, `running`, `success`, `failure`, `timeout`, `expired`, `cancelled`
- [ ] Comandos en cola FIFO por agent (ordenados por created_at)
- [ ] Idempotency key previene insercion duplicada dentro del mismo tenant (constraint UNIQUE en tenant_id + idempotency_key)
- [ ] Al encolar un comando, se publica mensaje al topic `agent-commands` de Service Bus con filtro por agent_id
- [ ] Job periodico (cada 60s) marca como `expired` los comandos con `status='pending'` y `expires_at < now()`
- [ ] RLS habilitado en tabla `commands` filtrando por tenant_id
- [ ] Indices en: commands(agent_id, status), commands(tenant_id, idempotency_key), commands(expires_at) WHERE status='pending'
- [ ] Servicio de consulta: obtener comandos pendientes de un agent ordenados FIFO
- [ ] Tests unitarios y de integracion pasan

---

## Notas Tecnicas

- Usar la migracion existente de HIST-011 como base; crear nueva migracion para tabla `commands`
- El idempotency_key es proporcionado por el caller (API o sistema interno); si no se proporciona, generar UUID automaticamente
- El TTL por defecto es 3600 segundos (1 hora) si no se especifica
- El timeout por defecto es 300 segundos (5 minutos) si no se especifica
- El job de expiracion debe ser idempotente (puede ejecutarse en multiples instancias del cloud sin conflicto usando `UPDATE ... WHERE status='pending'`)
- Riesgo: race condition entre el job de expiracion y el agent que recibe el comando justo antes de expirar. Mitigar con optimistic locking (version column o `UPDATE WHERE status='pending'` atomico)
- El mensaje de Service Bus debe incluir: command_id, agent_id, tenant_id, command, timeout_seconds, idempotency_key
- Considerar indice parcial en `expires_at` para el job de expiracion: `CREATE INDEX idx_commands_expiry ON commands(expires_at) WHERE status='pending'`

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/shared/src/types/command.ts` [POR CREAR] | CREAR | Tipos compartidos: CommandStatus, CommandPayload, CommandResult |
| `packages/shared/src/constants/command-status.ts` [POR CREAR] | CREAR | Enum CommandStatus |
| `packages/cloud-api/src/models/command.ts` [POR CREAR] | CREAR | Modelo/entity Command para BD |
| `packages/cloud-api/src/repositories/command-repository.ts` [POR CREAR] | CREAR | Repository con queries CRUD |
| `packages/cloud-api/src/services/command-queue-service.ts` [POR CREAR] | CREAR | Logica de negocio: encolar, consultar, expirar |
| `packages/cloud-api/src/jobs/command-expiry-job.ts` [POR CREAR] | CREAR | Job periodico de expiracion |
| `packages/cloud-api/src/migrations/XXX-create-commands-table.ts` [POR CREAR] | CREAR | Migracion de BD |
| `packages/cloud-api/src/__tests__/repositories/command-repository.test.ts` [POR CREAR] | CREAR | Tests del repository |
| `packages/cloud-api/src/__tests__/services/command-queue-service.test.ts` [POR CREAR] | CREAR | Tests del servicio |
| `packages/cloud-api/src/__tests__/jobs/command-expiry-job.test.ts` [POR CREAR] | CREAR | Tests del job de expiracion |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de command |

</details>

---

## Tareas

### Tarea 1: Crear migracion y modelo de la tabla commands

**Bloqueada por**: ninguna (HIST-011 y HIST-015 deben estar completadas)

#### Branch Strategy
```
feature/HIST-016-cola-comandos              <- branch de la HU
 └── feature/HIST-016-T1-commands-table     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la migracion de BD para la tabla `commands` con todos los campos necesarios, indices, RLS policy y constraint de idempotency. Crear el modelo/entity TypeScript y los tipos compartidos en `@it-agents/shared`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-repository.test.ts` - insertar un comando y recuperarlo por id -> debe devolver el comando con todos los campos |
| RED 2 | Escribir test: `command-repository.test.ts` - insertar dos comandos con el mismo idempotency_key y tenant_id -> debe lanzar error de constraint violation |
| RED 3 | Escribir test: `command-repository.test.ts` - insertar comandos para distintos agents y consultar por agent_id -> debe devolver solo los del agent solicitado, ordenados por created_at ASC |
| GREEN | Crear migracion, modelo, repository con las queries basicas |
| REFACTOR | Verificar indices, RLS policy, tipos compartidos en shared |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del repository pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar migracion contra BD local -> tabla creada con indices y RLS
- Insertar comando via psql -> verificar que RLS filtra por tenant

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-016-T1-commands-table` desde `feature/HIST-016-cola-comandos`
2. **Usar skill `/brainstorming`** -> explorar diseno de tabla, indices, constraint idempotency
3. **Entrar en plan mode** -> disenar migracion, modelo, tipos compartidos
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-016-cola-comandos`

---

### Tarea 2: Implementar servicio de encolado y publicacion a Service Bus

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-016-cola-comandos                    <- branch de la HU
 └── feature/HIST-016-T2-queue-service            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `CommandQueueService` con logica de negocio: encolar comando (validar, persistir, publicar a Service Bus), consultar comandos pendientes de un agent, y manejar idempotency. El servicio debe publicar el comando al topic `agent-commands` de Service Bus despues de persistirlo en BD.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-queue-service.test.ts` - encolar comando -> debe persistir en BD con status 'pending' y publicar mensaje a Service Bus (mock) |
| RED 2 | Escribir test: `command-queue-service.test.ts` - encolar comando con idempotency_key existente -> debe retornar el comando existente sin crear duplicado ni publicar a SB |
| RED 3 | Escribir test: `command-queue-service.test.ts` - consultar pendientes de un agent -> debe devolver comandos FIFO (ordenados por created_at ASC) con status 'pending' |
| RED 4 | Escribir test: `command-queue-service.test.ts` - encolar comando sin idempotency_key -> debe autogenerar UUID |
| GREEN | Implementar CommandQueueService con inyeccion de repository y Service Bus sender |
| REFACTOR | Extraer validaciones, verificar manejo de errores de Service Bus |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del servicio pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Encolar comando via servicio -> verificar registro en BD y mensaje en Service Bus (Azure Portal)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-016-T2-queue-service` desde `feature/HIST-016-cola-comandos`
2. **Usar skill `/brainstorming`** -> explorar patron de servicio, transaccionalidad BD+SB
3. **Entrar en plan mode** -> disenar interfaz del servicio, manejo de errores
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-016-cola-comandos`

---

### Tarea 3: Implementar job de expiracion de comandos

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-016-cola-comandos                    <- branch de la HU
 └── feature/HIST-016-T3-expiry-job               <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar job periodico que cada 60 segundos busca comandos con `status='pending'` y `expires_at < now()`, y los marca como `expired`. El job debe ser idempotente y seguro para ejecutarse en multiples instancias del cloud simultaneamente.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-expiry-job.test.ts` - crear comando con expires_at en el pasado -> job debe marcarlo como 'expired' |
| RED 2 | Escribir test: `command-expiry-job.test.ts` - crear comando con expires_at en el futuro -> job no debe modificarlo |
| RED 3 | Escribir test: `command-expiry-job.test.ts` - crear comando con status 'running' y expires_at en el pasado -> job no debe modificarlo (solo expira 'pending') |
| GREEN | Implementar job con query atomica UPDATE |
| REFACTOR | Verificar indices usados por la query, logging de comandos expirados |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del job pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Insertar comando expirado en BD -> ejecutar job -> verificar status cambia a 'expired'

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-016-T3-expiry-job` desde `feature/HIST-016-cola-comandos`
2. **Usar skill `/brainstorming`** -> explorar patron de job periodico, idempotencia
3. **Entrar en plan mode** -> disenar query atomica, intervalo, logging
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-016-cola-comandos`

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
