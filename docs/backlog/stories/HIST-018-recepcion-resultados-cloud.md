# HIST-018: Cloud: recepcion de resultados de comandos

> **Estado**: Pendiente de sprint planning
> **Fase**: 3 - Ejecucion de comandos y tareas
> **Depende de**: [HIST-016](./HIST-016-cola-comandos.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** cloud **quiero** recibir los resultados de ejecucion de comandos **para** mostrarlos en el dashboard

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-016 existen los comandos persistidos en BD con estados. El agent (HIST-017) ejecuta comandos y envia resultados al topic `agent-results` de Service Bus. Falta que el cloud procese esos resultados: actualice el estado del comando en BD, almacene el output y emita eventos para notificacion en tiempo real.

### Objetivo
Procesador de resultados de comandos en el cloud-api que:
- Escuche el topic `agent-results` de Service Bus
- Actualice el estado del comando en BD (success/failure/timeout)
- Almacene el output (stdout/stderr) en BD (truncado si > limite)
- Si el output completo excede el limite de BD, almacene en Azure Blob Storage
- Emita evento para notificacion en tiempo real al dashboard (WebSocket-ready)
- Maneje resultados duplicados y resultados de comandos ya expirados

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Cloud recibe mensaje de topic agent-results
      |
  Deserializar: CommandResult (@it-agents/shared)
      |
  Buscar comando en BD por command_id
      |               |
  No encontrado     Encontrado
      |               |
  Log warning       Verificar estado actual del comando
  ACK mensaje            |
                    ┌────────────────────────┐
                    |                        |
              status='pending'         status='expired'
              o 'sent' o 'running'     o 'cancelled'
                    |                        |
              Actualizar:               Log warning:
              - status = result.status  "resultado de comando
              - exit_code              ya expirado/cancelado"
              - duration_ms            ACK mensaje
              - completed_at
                    |
              Output <= MAX_DB_OUTPUT?
                    |          |
                   Si         No
                    |          |
              Almacenar     Almacenar truncado en BD
              en BD         + completo en Blob Storage
                    |          |
                    └──────────┘
                         |
              Emitir evento: command_completed
              (para WebSocket -> dashboard)
                         |
              ACK mensaje
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── services/
│   └── command-result-service.ts        # Logica de procesamiento
├── handlers/
│   └── command-result-handler.ts        # Handler del mensaje SB
├── storage/
│   └── blob-storage.ts                  # Wrapper Azure Blob Storage
├── events/
│   └── event-emitter.ts                 # Emisor de eventos internos
└── __tests__/
    ├── services/
    │   └── command-result-service.test.ts
    ├── handlers/
    │   └── command-result-handler.test.ts
    └── storage/
        └── blob-storage.test.ts
```

</details>

---

## Fuera de Alcance

- Streaming de output en tiempo real durante ejecucion (futuro)
- WebSocket endpoint para el dashboard (HIST-029)
- Notificaciones push al usuario (Fase 5+)
- Retry de comandos fallidos (el operador puede re-enviar manualmente)
- Compresion del output almacenado en Blob Storage
- Limpieza automatica de outputs antiguos en Blob Storage (futuro)

---

## Acceptance Criteria

- [ ] Cloud recibe resultados de comandos del topic `agent-results` de Service Bus
- [ ] Actualiza estado del comando en BD: `success`, `failure`, o `timeout` segun el resultado
- [ ] Almacena exit_code, duration_ms y completed_at en el registro del comando
- [ ] Output (stdout + stderr) almacenado en BD si tamano total <= MAX_DB_OUTPUT (default 64KB)
- [ ] Si output > MAX_DB_OUTPUT: truncado almacenado en BD con referencia a Blob Storage, output completo en Azure Blob Storage
- [ ] Maneja resultado duplicado: si el comando ya tiene status terminal (success/failure/timeout), log warning y ACK sin modificar
- [ ] Maneja resultado de comando expirado o cancelado: log warning, ACK, no actualiza status
- [ ] Emite evento interno `command_completed` con command_id, agent_id, status para consumo por WebSocket (HIST-029)
- [ ] Maneja caracteres no-UTF8 en output: sanitiza o reemplaza con placeholder antes de almacenar
- [ ] RLS respetado: la actualizacion verifica tenant_id del comando
- [ ] Tests unitarios y de integracion pasan

---

## Notas Tecnicas

- MAX_DB_OUTPUT default: 64KB. Suficiente para la mayoria de comandos cortos. Configurable por tenant en el futuro
- Azure Blob Storage: usar `@azure/storage-blob` SDK. Container por tenant: `tenant-{id}/command-outputs/{command-id}`
- Para MVP, si Blob Storage no esta configurado, truncar a MAX_DB_OUTPUT y anadir nota `[FULL OUTPUT NOT STORED - blob storage not configured]`
- El evento `command_completed` se emite via un EventEmitter interno (Node.js EventEmitter o similar). En HIST-029 se conectara al WebSocket
- Caracteres no-UTF8: usar `Buffer.toString('utf8')` con replacement character. Binarios no soportados en output para MVP
- Riesgo: rafaga de resultados tras reconexion de muchos agents. Mitigar con procesamiento secuencial del receiver de Service Bus (no paralelizar) y rate limiting si necesario
- El handler debe ser idempotente: procesar el mismo resultado dos veces no debe causar errores ni datos inconsistentes

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/handlers/command-result-handler.ts` [POR CREAR] | CREAR | Handler que recibe mensaje de SB y delega al servicio |
| `packages/cloud-api/src/services/command-result-service.ts` [POR CREAR] | CREAR | Logica de negocio: actualizar BD, almacenar output, emitir evento |
| `packages/cloud-api/src/storage/blob-storage.ts` [POR CREAR] | CREAR | Wrapper para Azure Blob Storage |
| `packages/cloud-api/src/events/event-emitter.ts` [POR CREAR] | CREAR | EventEmitter tipado para eventos internos |
| `packages/cloud-api/src/__tests__/handlers/command-result-handler.test.ts` [POR CREAR] | CREAR | Tests del handler |
| `packages/cloud-api/src/__tests__/services/command-result-service.test.ts` [POR CREAR] | CREAR | Tests del servicio |
| `packages/cloud-api/src/__tests__/storage/blob-storage.test.ts` [POR CREAR] | CREAR | Tests del blob storage |
| `packages/cloud-api/src/repositories/command-repository.ts` [MODIFICAR] | MODIFICAR | Anadir metodos updateResult, getById |
| `packages/cloud-api/src/models/command.ts` [MODIFICAR] | MODIFICAR | Anadir campos: exit_code, stdout, stderr, duration_ms, completed_at, blob_ref |
| `packages/cloud-api/src/migrations/XXX-add-command-result-fields.ts` [POR CREAR] | CREAR | Migracion para anadir campos de resultado |
| `packages/cloud-api/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencia @azure/storage-blob |

</details>

---

## Tareas

### Tarea 1: Migracion de campos de resultado y servicio de procesamiento

**Bloqueada por**: ninguna (HIST-016 debe estar completada)

#### Branch Strategy
```
feature/HIST-018-recepcion-resultados             <- branch de la HU
 └── feature/HIST-018-T1-result-service           <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear migracion para anadir campos de resultado a la tabla `commands` (exit_code, stdout, stderr, duration_ms, completed_at, blob_ref). Implementar `CommandResultService` con logica de negocio: recibir resultado, actualizar BD, manejar duplicados, manejar comandos expirados, sanitizar output no-UTF8.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-result-service.test.ts` - procesar resultado exitoso -> debe actualizar comando en BD con status 'success', exit_code 0, stdout, duration_ms |
| RED 2 | Escribir test: `command-result-service.test.ts` - procesar resultado de comando ya con status 'success' -> debe retornar sin error (idempotente) |
| RED 3 | Escribir test: `command-result-service.test.ts` - procesar resultado de comando con status 'expired' -> debe retornar sin actualizar status |
| RED 4 | Escribir test: `command-result-service.test.ts` - procesar resultado con output conteniendo bytes no-UTF8 -> debe sanitizar sin error |
| RED 5 | Escribir test: `command-result-service.test.ts` - procesar resultado con output <= MAX_DB_OUTPUT -> debe almacenar en BD sin blob_ref |
| GREEN | Crear migracion, implementar CommandResultService |
| REFACTOR | Verificar que todos los paths estan cubiertos, logging |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del servicio pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar migracion -> campos anadidos a tabla commands
- Insertar resultado via servicio -> verificar datos en BD

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-018-T1-result-service` desde `feature/HIST-018-recepcion-resultados`
2. **Usar skill `/brainstorming`** -> explorar diseno del servicio, manejo de idempotencia
3. **Entrar en plan mode** -> disenar migracion, interfaz del servicio
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-018-recepcion-resultados`

---

### Tarea 2: Handler de Service Bus, Blob Storage y eventos

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-018-recepcion-resultados             <- branch de la HU
 └── feature/HIST-018-T2-handler-blob-events      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar:
1. `CommandResultHandler`: recibe mensajes del topic `agent-results` de Service Bus, deserializa y delega al servicio
2. `BlobStorage`: wrapper para Azure Blob Storage que almacena outputs grandes con path por tenant/command
3. `EventEmitter` tipado: emite evento `command_completed` para consumo futuro por WebSocket
4. Integrar BlobStorage con el servicio para outputs que exceden MAX_DB_OUTPUT

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-result-handler.test.ts` - recibir mensaje valido de SB -> debe llamar al servicio con CommandResult deserializado y ACK el mensaje |
| RED 2 | Escribir test: `command-result-handler.test.ts` - recibir mensaje con JSON invalido -> debe log error, no crashear, ACK (dead-letter o skip) |
| RED 3 | Escribir test: `blob-storage.test.ts` - almacenar output grande -> debe guardar en path correcto y retornar referencia |
| RED 4 | Escribir test: `command-result-service.test.ts` - output > MAX_DB_OUTPUT -> debe almacenar truncado en BD + completo en blob + guardar blob_ref |
| RED 5 | Escribir test: `command-result-service.test.ts` - al procesar resultado exitoso -> debe emitir evento 'command_completed' con datos correctos |
| GREEN | Implementar handler, blob storage, event emitter, integrar con servicio |
| REFACTOR | Verificar cleanup de conexiones blob, manejo de errores de SB |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del handler, blob y eventos pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar resultado al topic agent-results -> cloud lo procesa y actualiza BD
- Enviar resultado con output > 64KB -> verificar que blob se crea

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-018-T2-handler-blob-events` desde `feature/HIST-018-recepcion-resultados`
2. **Usar skill `/brainstorming`** -> explorar patron handler-servicio, blob naming convention
3. **Entrar en plan mode** -> disenar interfaz del handler, blob storage wrapper
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-018-recepcion-resultados`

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
