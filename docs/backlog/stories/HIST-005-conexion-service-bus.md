# HIST-005: Conexion del agent a Azure Service Bus

> **Estado**: Pendiente de sprint planning
> **Fase**: 1 - Agent Core
> **Depende de**: [HIST-002](./HIST-002-tipos-compartidos-shared.md), [HIST-004](./HIST-004-configuracion-env.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** agent **quiero** conectarme a Azure Service Bus **para** comunicarme con el cloud de forma bidireccional

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-001/002/004 existiran el monorepo, tipos compartidos y sistema de configuracion. El agent necesita un modulo de comunicacion con Azure Service Bus para enviar y recibir mensajes.

### Objetivo
Modulo de conexion a Azure Service Bus en el package `agent` que permita:
- Conectarse usando connection string de la configuracion
- Enviar mensajes a un topic
- Recibir mensajes de una subscription
- Reconexion automatica con exponential backoff
- Logging de eventos de conexion

### Integracion con OpenCode

El agent se ejecuta como un proceso que usa **OpenCode** como runtime. OpenCode soporta:
- **MCP servers** para integraciones externas - Azure Service Bus podria exponerse como MCP server local
- **SDK TypeScript** (`@opencode-ai/sdk`) para interaccion programatica
- **Server mode** (`opencode serve`) para API REST headless
- **`opencode run`** para ejecucion no-interactiva de comandos

**Decision tecnica**: La conexion a Azure Service Bus se implementa como codigo TypeScript nativo en el package `agent`, no como MCP server. Razon: el MCP protocol esta disenado para tools del LLM, no para comunicacion de infraestructura de largo plazo. El modulo de Service Bus sera un servicio persistente que corre junto a OpenCode, no una tool invocada por el modelo.

Sin embargo, se expondra un **MCP server local** que permita a OpenCode (el LLM) enviar mensajes al cloud cuando lo necesite (ej: solicitar aprobacion, reportar resultados). Este MCP server sera un wrapper fino sobre el modulo de Service Bus.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent arranca
      |
  Lee config: AZURE_SERVICE_BUS_CONNECTION_STRING
      |
  Crea ServiceBusClient
      |
  Crea Sender (para topic de envio)
  Crea Receiver (para subscription de recepcion)
      |
  ┌──────────────────────────────┐
  │ Escucha mensajes entrantes   │──> Procesa segun tipo
  │ Envia mensajes salientes     │<── Heartbeat, resultados, etc.
  └──────────────────────────────┘
      |
  Si desconexion:
      |
  Exponential backoff: 1s, 2s, 4s... max 60s
      |
  Reintento de conexion
      |
  Log de cada evento
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   ├── service-bus/
│   │   ├── index.ts                  # Re-exporta
│   │   ├── service-bus-client.ts     # Wrapper de @azure/service-bus
│   │   ├── sender.ts                 # Envio de mensajes tipados
│   │   ├── receiver.ts              # Recepcion de mensajes
│   │   └── reconnect.ts             # Logica de reconexion con backoff
│   └── index.ts
├── config/
│   └── index.ts                      # (de HIST-004) anadir SB vars
└── __tests__/
    └── services/
        └── service-bus/
            ├── service-bus-client.test.ts
            ├── sender.test.ts
            ├── receiver.test.ts
            └── reconnect.test.ts
```

</details>

---

## Fuera de Alcance

- Definicion de topics/subscriptions en Azure (HIST-015)
- Procesamiento de mensajes especificos (heartbeat, registro, comandos) - otras HUs
- MCP server para OpenCode (se hara cuando se necesite en HUs posteriores)
- Autenticacion del agent con el cloud (HIST-007)
- Reconnection con re-autenticacion (HIST-009)
- Cifrado adicional de mensajes (Service Bus ya usa TLS)

---

## Acceptance Criteria

- [ ] Agent se conecta a Service Bus usando connection string de la configuracion validada (HIST-004)
- [ ] Agent puede enviar mensajes tipados (`@it-agents/shared` types) a un topic
- [ ] Agent puede recibir mensajes de una subscription con handler tipado
- [ ] Reconexion automatica con exponential backoff (1s, 2s, 4s... max 60s)
- [ ] Logs de conexion, desconexion y reconexion con nivel INFO
- [ ] Logs de errores con nivel ERROR y detalle del error
- [ ] El modulo es testeable con mocks (interfaz abstraida, no acoplada a `@azure/service-bus` directamente)
- [ ] Graceful shutdown: cierra conexiones limpiamente al recibir SIGTERM/SIGINT

---

## Notas Tecnicas

- Usar `@azure/service-bus` SDK oficial de Microsoft
- Connection string via variable `AZURE_SERVICE_BUS_CONNECTION_STRING`
- Riesgo: la libreria `@azure/service-bus` puede tener memory leaks en reconexiones rapidas (mitigar con dispose/close del client anterior antes de crear uno nuevo)
- El sender y receiver deben ser tipados con genericos de `@it-agents/shared`
- Usar patron de inyeccion de dependencias para facilitar testing (interfaz `IServiceBusClient`)
- Logger: usar una libreria ligera como `pino` o `winston` - decision a tomar en brainstorming
- Para testing: mockear `@azure/service-bus` completamente, no depender de Azure real

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/service-bus/service-bus-client.ts` [POR CREAR] | CREAR | Wrapper del client de Service Bus |
| `packages/agent/src/services/service-bus/sender.ts` [POR CREAR] | CREAR | Envio de mensajes tipados |
| `packages/agent/src/services/service-bus/receiver.ts` [POR CREAR] | CREAR | Recepcion de mensajes con handler |
| `packages/agent/src/services/service-bus/reconnect.ts` [POR CREAR] | CREAR | Logica de exponential backoff |
| `packages/agent/src/services/service-bus/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/service-bus/service-bus-client.test.ts` [POR CREAR] | CREAR | Tests del client |
| `packages/agent/src/__tests__/services/service-bus/sender.test.ts` [POR CREAR] | CREAR | Tests del sender |
| `packages/agent/src/__tests__/services/service-bus/receiver.test.ts` [POR CREAR] | CREAR | Tests del receiver |
| `packages/agent/src/__tests__/services/service-bus/reconnect.test.ts` [POR CREAR] | CREAR | Tests de reconexion |
| `packages/agent/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencia @azure/service-bus |

</details>

---

## Tareas

### Tarea 1: Implementar cliente de Service Bus con exponential backoff

**Bloqueada por**: ninguna (HIST-002 y HIST-004 deben estar completadas)

#### Branch Strategy
```
feature/HIST-005-service-bus               <- branch de la HU
 └── feature/HIST-005-T1-sb-client         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear el wrapper `ServiceBusClient` en `packages/agent/src/services/service-bus/`. Debe abstraer `@azure/service-bus` detras de una interfaz `IServiceBusClient` para facilitar testing. Incluir la logica de reconexion con exponential backoff (1s, 2s, 4s, 8s, 16s, 32s, cap 60s). Implementar graceful shutdown.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `service-bus-client.test.ts` - crear client con connection string invalido -> debe lanzar error de configuracion |
| RED 2 | Escribir test: `reconnect.test.ts` - simular desconexion, verificar que los delays siguen exponential backoff (1s, 2s, 4s, 8s...) con cap en 60s |
| RED 3 | Escribir test: `service-bus-client.test.ts` - llamar `shutdown()` -> debe cerrar sender y receiver sin errores |
| GREEN | Implementar ServiceBusClient, interfaz IServiceBusClient, logica de reconnect |
| REFACTOR | Extraer constantes (MAX_BACKOFF, INITIAL_DELAY), verificar que no hay memory leaks en reconnect |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del service bus client pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar agent con connection string valida -> log de conexion exitosa
- Desconectar red -> log de desconexion y reconexion con backoff visible

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-005-T1-sb-client` desde `feature/HIST-005-service-bus`
2. **Usar skill `/brainstorming`** -> explorar patron de abstraccion, logger library, backoff strategy
3. **Entrar en plan mode** -> disenar interfaz IServiceBusClient, revisar @azure/service-bus API
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-005-service-bus`

---

### Tarea 2: Implementar sender y receiver tipados

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-005-service-bus                    <- branch de la HU
 └── feature/HIST-005-T2-sender-receiver        <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `MessageSender<T>` y `MessageReceiver<T>` genericos que usen los tipos de `@it-agents/shared` para serializar/deserializar mensajes de Service Bus. El sender debe serializar a JSON y enviar al topic. El receiver debe deserializar y llamar al handler con el tipo correcto.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `sender.test.ts` - enviar HeartbeatPayload al topic -> verificar que el mock de ServiceBusSender.sendMessages recibe el JSON correcto |
| RED 2 | Escribir test: `receiver.test.ts` - simular mensaje entrante con CommandPayload -> verificar que el handler recibe el objeto tipado correcto |
| RED 3 | Escribir test: `receiver.test.ts` - mensaje con JSON invalido -> debe logear error y no crashear (dead-letter o skip) |
| GREEN | Implementar sender y receiver genericos |
| REFACTOR | Verificar que los tipos de shared se usan correctamente, eliminar any |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests de sender y receiver pasan
- `pnpm typecheck` -> sin errores (no hay `any` en sender/receiver)

#### Tests Manuales
- Enviar mensaje desde agent -> verificar en Azure Portal que el mensaje llega al topic
- Enviar mensaje al topic desde Azure Portal -> verificar que el agent lo recibe y logea

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-005-T2-sender-receiver` desde `feature/HIST-005-service-bus`
2. **Usar skill `/brainstorming`** -> explorar patron generico para sender/receiver
3. **Entrar en plan mode** -> disenar API de sender y receiver
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-005-service-bus`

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
