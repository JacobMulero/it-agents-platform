# HIST-015: Configuracion de Azure Service Bus topics y subscriptions

> **Estado**: Pendiente de sprint planning
> **Fase**: 2 - Cloud API
> **Depende de**: [HIST-004](./HIST-004-configuracion-env.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** cloud **quiero** topics y subscriptions configurados en Service Bus **para** comunicarme con los agents de forma organizada con dead-letter y proteccion contra poison messages

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-004 existira el sistema de configuracion con variables de entorno, incluyendo la connection string de Azure Service Bus. HIST-005 implemento la conexion del agent a Service Bus pero sin definir la topologia de topics/subscriptions. Necesitamos definir y provisionar la estructura de messaging.

### Objetivo
Definir la topologia de topics y subscriptions de Azure Service Bus para la comunicacion agent-cloud, incluyendo dead-letter queues, TTL de mensajes y MaxDeliveryCount. Crear un script o modulo de Infrastructure as Code (IaC) que provisione esta topologia de forma reproducible. El script debe ser idempotente (ejecutable multiples veces sin duplicar recursos).

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Topologia de topics y subscriptions:**
```
Azure Service Bus Namespace
|
+-- Topic: agent-registration
|   +-- Subscription: cloud-registration-handler
|   |   +-- Filter: (ninguno, todos los mensajes)
|   |   +-- MaxDeliveryCount: 5
|   |   +-- Dead-Letter Queue (auto)
|   +-- TTL mensajes: 1 hora
|
+-- Topic: agent-heartbeat
|   +-- Subscription: cloud-heartbeat-handler
|   |   +-- Filter: (ninguno, todos los mensajes)
|   |   +-- MaxDeliveryCount: 3
|   |   +-- Dead-Letter Queue (auto)
|   +-- TTL mensajes: 2 minutos
|
+-- Topic: agent-commands
|   +-- Subscription: agent-{agent_id}-commands (dinamica por agent)
|   |   +-- Filter: agent_id = '{agent_id}' (correlation filter)
|   |   +-- MaxDeliveryCount: 10
|   |   +-- Dead-Letter Queue (auto)
|   +-- TTL mensajes: configurable por comando (default 1 hora)
|
+-- Topic: agent-metrics
|   +-- Subscription: cloud-metrics-handler
|   |   +-- Filter: (ninguno, todos los mensajes)
|   |   +-- MaxDeliveryCount: 3
|   |   +-- Dead-Letter Queue (auto)
|   +-- TTL mensajes: 5 minutos
|
+-- Topic: agent-responses
|   +-- Subscription: cloud-response-handler
|   |   +-- Filter: (ninguno, todos los mensajes)
|   |   +-- MaxDeliveryCount: 5
|   |   +-- Dead-Letter Queue (auto)
|   +-- TTL mensajes: 1 hora
```

**Flujo de mensajes por caso de uso:**
```
REGISTRO:
  Agent --> [agent-registration] --> cloud-registration-handler --> Cloud
  Cloud --> [agent-responses] --> cloud-response-handler --> (relay to Agent)

HEARTBEAT:
  Agent --> [agent-heartbeat] --> cloud-heartbeat-handler --> Cloud

COMANDOS:
  Cloud --> [agent-commands] --> agent-{id}-commands --> Agent
  Agent --> [agent-responses] --> cloud-response-handler --> Cloud

METRICAS:
  Agent --> [agent-metrics] --> cloud-metrics-handler --> Cloud
```

**Dead-letter flow:**
```
Mensaje llega a subscription
      |
  Procesamiento falla?
      |         |
     No        Si
      |         |
   Complete   Abandon (incrementa delivery count)
              |
          delivery_count >= MaxDeliveryCount?
              |         |
             No        Si
              |         |
          Re-entrega   Mueve a Dead-Letter Queue
                       (requiere monitoreo manual en MVP)
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
+-- infra/
|   +-- service-bus/
|   |   +-- index.ts                     # Re-exporta
|   |   +-- topology.ts                  # Definicion de topics/subs como config
|   |   +-- provisioner.ts              # Crea/actualiza topics y subs en Azure
|   |   +-- constants.ts                # Nombres de topics, TTLs, MaxDeliveryCount
+-- scripts/
|   +-- provision-service-bus.ts         # Script CLI para provisionar topologia
+-- __tests__/
    +-- infra/
        +-- service-bus/
            +-- topology.test.ts
            +-- provisioner.test.ts
```

</details>

---

## Fuera de Alcance

- Monitoreo automatizado de dead-letter queues (movido a Fase Futura)
- Subscriptions filtradas por tenant_id (complejidad prematura; filtrar en el handler)
- Partitioning de topics (Azure Service Bus Standard no lo soporta bien)
- Auto-scaling de consumers
- Subscriptions dinamicas por agent para comandos (se implementara cuando se necesite en HIST-016/017)
- Cifrado adicional de mensajes (Service Bus ya usa TLS en transito y encryption at rest)

---

## Acceptance Criteria

- [ ] Topic `agent-registration` creado con TTL de 1 hora
- [ ] Topic `agent-heartbeat` creado con TTL de 2 minutos
- [ ] Topic `agent-commands` creado con TTL de 1 hora (configurable por mensaje)
- [ ] Topic `agent-metrics` creado con TTL de 5 minutos
- [ ] Topic `agent-responses` creado con TTL de 1 hora
- [ ] Subscriptions creadas con dead-letter queue habilitada (es automatico en Azure)
- [ ] MaxDeliveryCount configurado por subscription: registration=5, heartbeat=3, commands=10, metrics=3, responses=5
- [ ] Script/modulo de provisionamiento idempotente (ejecutable multiples veces sin error)
- [ ] Constantes de nombres de topics, TTLs y MaxDeliveryCount centralizadas en un fichero
- [ ] Tests que validan la definicion de la topologia (estructura correcta)
- [ ] Documentacion de la topologia en el propio fichero de configuracion

---

## Notas Tecnicas

- **Azure Service Bus tiers**: El tier Standard comparte throughput con otros namespaces de Azure (noisy neighbor). Para produccion, considerar Premium tier que tiene recursos dedicados. En MVP, Standard es suficiente.
- **MaxDeliveryCount por subscription**: Define cuantas veces un mensaje puede ser re-entregado antes de ir a dead-letter. Valores elegidos:
  - Registration (5): el registro puede fallar por BD temporalmente no disponible, vale la pena reintentar varias veces
  - Heartbeat (3): un heartbeat fallido no es critico, el siguiente llegara en 30s
  - Commands (10): los comandos son valiosos, reintentar mas veces antes de descartar
  - Metrics (3): similar a heartbeats, las siguientes metricas llegaran pronto
  - Responses (5): respuestas del agent son importantes, reintentar moderadamente
- **TTL de mensajes**: Mensajes con TTL expirado se descartan automaticamente. Los heartbeats tienen TTL corto (2 min) porque un heartbeat viejo es inutil. Los comandos tienen TTL mas largo porque deben esperar a que el agent este disponible.
- **Dead-letter queues**: Azure Service Bus crea automaticamente una DLQ por cada subscription. En MVP, los mensajes en DLQ se monitorizan manualmente via Azure Portal. En el futuro (HIST-051, Fase Futura), se automatizara.
- **Poison messages**: Un mensaje que falla repetidamente (bug en el handler, mensaje corrupto) sera movido a DLQ tras MaxDeliveryCount intentos. Sin MaxDeliveryCount, el mensaje ciclaria indefinidamente bloqueando la subscription.
- **Noisy neighbor**: En el tier Standard, un tenant con muchos agents (y por tanto muchos heartbeats/metricas) puede saturar el throughput compartido del namespace. Mitigacion en MVP: rate limiting en el agent (no enviar mas de 1 heartbeat/30s). Para el futuro: namespace separado por tenant grande o Premium tier.
- **SDK para provisioning**: Usar `@azure/arm-servicebus` para crear topics y subscriptions programaticamente, o alternativamente Bicep/ARM templates. Decision en brainstorming.
- **Idempotencia del provisioning**: El script debe usar `createIfNotExists` o equivalente. Si el topic ya existe con la misma configuracion, no hacer nada. Si existe con configuracion diferente, actualizar.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/infra/service-bus/topology.ts` [POR CREAR] | CREAR | Definicion declarativa de topics y subscriptions |
| `packages/cloud-api/src/infra/service-bus/provisioner.ts` [POR CREAR] | CREAR | Crea/actualiza recursos en Azure Service Bus |
| `packages/cloud-api/src/infra/service-bus/constants.ts` [POR CREAR] | CREAR | Nombres de topics, TTLs, MaxDeliveryCount |
| `packages/cloud-api/src/infra/service-bus/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/scripts/provision-service-bus.ts` [POR CREAR] | CREAR | Script CLI para ejecutar provisionamiento |
| `packages/cloud-api/src/__tests__/infra/service-bus/topology.test.ts` [POR CREAR] | CREAR | Tests de definicion de topologia |
| `packages/cloud-api/src/__tests__/infra/service-bus/provisioner.test.ts` [POR CREAR] | CREAR | Tests del provisioner con mocks |
| `packages/cloud-api/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencia @azure/arm-servicebus o similar |

</details>

---

## Tareas

### Tarea 1: Definir topologia de topics y subscriptions

**Bloqueada por**: ninguna (HIST-004 debe estar completada)

#### Branch Strategy
```
feature/HIST-015-service-bus-topics              <- branch de la HU
 └── feature/HIST-015-T1-topology                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `constants.ts` con los nombres de todos los topics, TTLs y MaxDeliveryCount como constantes exportadas. Crear `topology.ts` con la definicion declarativa de la topologia completa (topics, subscriptions, configuracion de cada uno) como un objeto TypeScript tipado. Este fichero es la "fuente de verdad" de la topologia de messaging. No interactua con Azure, solo define la estructura.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `topology.test.ts` - la topologia define exactamente 5 topics: agent-registration, agent-heartbeat, agent-commands, agent-metrics, agent-responses |
| RED 2 | Escribir test: `topology.test.ts` - cada topic tiene al menos 1 subscription con dead-letter habilitada |
| RED 3 | Escribir test: `topology.test.ts` - cada subscription tiene MaxDeliveryCount > 0 |
| RED 4 | Escribir test: `topology.test.ts` - cada topic tiene TTL definido y > 0 |
| RED 5 | Escribir test: `topology.test.ts` - constantes exportan TOPIC_REGISTRATION, TOPIC_HEARTBEAT, etc. con nombres correctos |
| GREEN | Implementar constants.ts y topology.ts |
| REFACTOR | Verificar que los tipos son estrictos (no `any`), documentar cada topic con JSDoc |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de topologia pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- N/A (definicion declarativa, testing automatico es suficiente)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-015-T1-topology` desde `feature/HIST-015-service-bus-topics`
2. **Usar skill `/brainstorming`** -> explorar topologia optima, TTLs, MaxDeliveryCount, Azure Service Bus best practices
3. **Entrar en plan mode** -> disenar estructura de la topologia, tipos TypeScript
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review de la topologia
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-015-service-bus-topics`

---

### Tarea 2: Implementar provisioner y script de provisionamiento

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-015-service-bus-topics                <- branch de la HU
 └── feature/HIST-015-T2-provisioner               <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `provisioner.ts` que toma la topologia definida en T1 y la aplica sobre un namespace de Azure Service Bus. Usar `@azure/arm-servicebus` o `@azure/service-bus` admin API (decision en brainstorming). El provisioner debe ser idempotente: crear recursos que no existen, actualizar los que tienen configuracion diferente, no tocar los que ya estan correctos. Crear `provision-service-bus.ts` como script CLI ejecutable con `npx tsx`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `provisioner.test.ts` - provisionar topologia completa con mock de SDK -> mock recibe llamadas para crear 5 topics y sus subscriptions |
| RED 2 | Escribir test: `provisioner.test.ts` - provisionar cuando topics ya existen -> mock NO recibe llamadas de creacion (idempotente) |
| RED 3 | Escribir test: `provisioner.test.ts` - provisionar cuando topic existe pero con TTL diferente -> mock recibe llamada de update |
| RED 4 | Escribir test: `provisioner.test.ts` - error al crear un topic -> log error, continua con los demas topics (no falla en cascada) |
| GREEN | Implementar provisioner y script CLI |
| REFACTOR | Extraer logica de diff (comparar config actual vs deseada), anadir dry-run mode |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del provisioner pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar `pnpm --filter @it-agents/cloud-api provision:service-bus` contra namespace de desarrollo -> topics y subscriptions creados
- Ejecutar de nuevo -> "All resources up to date" (idempotente)
- Verificar en Azure Portal que la topologia es correcta (nombres, TTLs, MaxDeliveryCount, DLQ)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-015-T2-provisioner` desde `feature/HIST-015-service-bus-topics`
2. **Usar skill `/brainstorming`** -> explorar @azure/arm-servicebus vs admin API, idempotencia, dry-run
3. **Entrar en plan mode** -> disenar API del provisioner, manejo de errores parciales
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-015-service-bus-topics`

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
