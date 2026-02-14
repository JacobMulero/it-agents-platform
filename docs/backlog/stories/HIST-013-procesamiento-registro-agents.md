# HIST-013: Cloud: procesamiento de registro de agents

> **Estado**: Pendiente de sprint planning
> **Fase**: 2 - Cloud API
> **Depende de**: [HIST-011](./HIST-011-esquema-bd-postgresql.md), [HIST-005](./HIST-005-conexion-service-bus.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** cloud **quiero** procesar las solicitudes de registro de agents **para** darles de alta en el sistema validando su registration token y vinculandolos al tenant correcto

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. Tras HIST-011 existira el esquema de BD con RLS, tablas `tenants`, `agents`, `users`, `agent_configurations`. Tras HIST-005 existira el modulo de conexion a Azure Service Bus en el agent. El cloud necesita un listener en el topic `agent-registration` que procese solicitudes de registro, valide el `registration_token` y cree el registro del agent en BD.

### Objetivo
Implementar el procesador de mensajes de registro en el cloud que:
- Escucha el topic `agent-registration` de Service Bus
- Valida el `registration_token` enviado por el agent (pertenece al tenant, no expirado, no agotado)
- Verifica que el fingerprint no esta duplicado dentro del tenant
- Verifica que el tenant no ha alcanzado su limite de agents (`max_agents`)
- Crea el registro del agent en BD con estado `pending`
- Genera una API key unica para el agent
- Responde al agent con su configuracion inicial

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo de registro:**
```
Agent (primera vez)
      |
  Genera fingerprint (HIST-006)
  Lee registration_token de config
      |
  Envia mensaje a topic "agent-registration":
  {
    registration_token: "abc123",
    fingerprint: "hw-xxxx-yyyy",
    hostname: "srv-prod-01",
    os_info: { platform, release, arch },
    agent_version: "1.0.0",
    requested_name: "prod-server-01"
  }
      |
      v
Cloud (este procesador)
      |
  1. Recibe mensaje del topic
      |
  2. Valida registration_token:
     - Existe en tabla registration_tokens? -> Si no, REJECT
     - Pertenece a un tenant activo? -> Si no, REJECT
     - Ha expirado (expires_at < NOW())? -> Si, REJECT
     - Es one-use y ya fue usado? -> Si, REJECT
     - Es multi-use y alcanzo max_uses? -> Si, REJECT
      |
  3. Extrae tenant_id del token
      |
  4. Verifica fingerprint unico en tenant:
     - SELECT FROM agents WHERE tenant_id = X AND fingerprint = Y
     - Si existe -> REJECT "Agent already registered"
      |
  5. Verifica limites del tenant:
     - COUNT agents del tenant vs tenant.max_agents
     - Si >= max -> REJECT "Agent limit reached"
      |
  6. Crea agent en BD:
     - INSERT agents: id=uuid, tenant_id, name, hostname, fingerprint, os_info,
       version, status='pending', api_key_hash=hash(generated_key)
     - INSERT agent_configurations: defaults
     - Si one-use token: marca como usado
     - Si multi-use token: incrementa use_count
      |
  7. Genera respuesta:
     {
       agent_id: "uuid",
       api_key: "generated-key-plain",  // Solo se envia una vez
       tenant_id: "uuid",
       config: { heartbeat_interval_ms, enabled_collectors, ... }
     }
      |
  8. Envia respuesta al agent via Service Bus (reply-to o topic dedicado)
      |
  9. Log evento: "Agent registered: {agent_id} for tenant {tenant_id}"
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
+-- services/
|   +-- registration/
|   |   +-- index.ts                      # Re-exporta
|   |   +-- registration-processor.ts     # Listener del topic + orquestacion
|   |   +-- registration-validator.ts     # Validaciones: token, fingerprint, limites
|   |   +-- api-key-generator.ts          # Genera API keys seguras
+-- repositories/
|   +-- agent-repository.ts              # CRUD de agents en BD
|   +-- tenant-repository.ts             # Queries de tenants
|   +-- registration-token-repository.ts # Queries de tokens
+-- __tests__/
    +-- services/
    |   +-- registration/
    |       +-- registration-processor.test.ts
    |       +-- registration-validator.test.ts
    |       +-- api-key-generator.test.ts
    +-- repositories/
        +-- agent-repository.test.ts
```

</details>

---

## Fuera de Alcance

- Generacion de registration tokens desde el dashboard (HIST-052)
- Autenticacion del agent post-registro (API key + fingerprint) - otra HU
- Re-registro de un agent ya registrado (update de datos)
- Envio del heartbeat tras registro (HIST-014)
- Configuracion de los topics de Service Bus (HIST-015)
- Notificacion al dashboard de nuevo agent registrado (requiere WebSocket, HIST-029)

---

## Acceptance Criteria

- [ ] Cloud escucha mensajes de registro en el topic `agent-registration` de Service Bus
- [ ] Valida `registration_token`: existe, pertenece a tenant activo, no expirado
- [ ] Valida `registration_token` one-use: rechaza si ya fue usado
- [ ] Valida `registration_token` multi-use: rechaza si alcanzo `max_uses`
- [ ] Valida fingerprint: rechaza duplicados dentro del mismo tenant
- [ ] Verifica limites del tenant: rechaza si `count(agents) >= tenant.max_agents`
- [ ] Crea registro del agent en BD con estado `pending`
- [ ] Genera API key unica y segura (crypto random, min 32 bytes)
- [ ] Almacena solo el hash de la API key en BD (nunca la key en claro)
- [ ] Crea `agent_configurations` con valores por defecto
- [ ] Responde al agent con: `agent_id`, `api_key` (plain, unica vez), `tenant_id`, configuracion
- [ ] Loguea evento de registro exitoso y fallido con contexto
- [ ] Mensajes de error descriptivos para cada caso de rechazo
- [ ] Mensaje de registro duplicado por retry de Service Bus -> idempotente (si fingerprint ya existe, retorna datos existentes sin crear duplicado)

---

## Notas Tecnicas

- **Registration token**: El agent recibe un `registration_token` como parte de su configuracion de instalacion. Este token fue generado previamente por un admin del tenant (HIST-052). El token vincula al agent con un tenant especifico. El token puede ser one-use (para un solo agent) o multi-use (para despliegues masivos de muchos agents).
- **API key generation**: Usar `crypto.randomBytes(32).toString('hex')` para generar API keys de 64 caracteres hex. Almacenar en BD solo el hash SHA-256 de la key. La key en claro solo se envia una vez en la respuesta de registro.
- **Idempotencia en registro**: Service Bus puede re-entregar mensajes por retries. Si llega un mensaje de registro con un fingerprint que ya existe en el tenant, retornar los datos del agent existente sin crear un duplicado. NO regenerar la API key (el agent ya la tiene almacenada de la primera respuesta).
- **Transaccionalidad**: La creacion del agent, la configuracion y la actualizacion del token deben estar en una unica transaccion de BD. Si alguna falla, rollback completo.
- **Fingerprint collision**: Aunque improbable, dos machines fisicas podrian generar el mismo fingerprint. Tratarlo como duplicado (rechazar). El admin puede revocar el agent anterior si es necesario.
- **Race condition en limites**: Dos agents registrandose simultaneamente podrian superar el limite si se verifica antes de insertar. Usar `SELECT ... FOR UPDATE` en el tenant o un constraint check a nivel de BD.
- **BD no disponible**: Si PostgreSQL esta caido durante el procesamiento, el mensaje debe ir a dead-letter queue (no hacer ack). Service Bus reintentara segun MaxDeliveryCount.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/services/registration/registration-processor.ts` [POR CREAR] | CREAR | Listener del topic + orquestacion del flujo de registro |
| `packages/cloud-api/src/services/registration/registration-validator.ts` [POR CREAR] | CREAR | Validaciones: token, fingerprint, limites del tenant |
| `packages/cloud-api/src/services/registration/api-key-generator.ts` [POR CREAR] | CREAR | Genera API keys seguras con crypto.randomBytes |
| `packages/cloud-api/src/services/registration/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/repositories/agent-repository.ts` [POR CREAR] | CREAR | CRUD de agents en BD con tenant context |
| `packages/cloud-api/src/repositories/tenant-repository.ts` [POR CREAR] | CREAR | Queries de tenants (limites, existencia) |
| `packages/cloud-api/src/repositories/registration-token-repository.ts` [POR CREAR] | CREAR | Queries de tokens (validacion, uso) |
| `packages/cloud-api/src/__tests__/services/registration/registration-processor.test.ts` [POR CREAR] | CREAR | Tests del procesador de registro |
| `packages/cloud-api/src/__tests__/services/registration/registration-validator.test.ts` [POR CREAR] | CREAR | Tests de validaciones |
| `packages/cloud-api/src/__tests__/services/registration/api-key-generator.test.ts` [POR CREAR] | CREAR | Tests de generacion de API keys |
| `packages/cloud-api/src/__tests__/repositories/agent-repository.test.ts` [POR CREAR] | CREAR | Tests del repositorio de agents |
| `packages/cloud-api/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencia @azure/service-bus (cloud side) |

</details>

---

## Tareas

### Tarea 1: Implementar validador de registro y generador de API keys

**Bloqueada por**: ninguna (HIST-011 y HIST-005 deben estar completadas)

#### Branch Strategy
```
feature/HIST-013-registro-agents                <- branch de la HU
 └── feature/HIST-013-T1-validator              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `registration-validator.ts` con funciones puras que validen: token valido y no expirado, token no agotado (one-use/multi-use), fingerprint unico en tenant, limites del tenant no excedidos. Implementar `api-key-generator.ts` que genera API keys seguras y retorna tanto la key en claro como su hash SHA-256. Crear repositories para agents, tenants y registration tokens.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `registration-validator.test.ts` - `validateToken(token)` con token expirado -> retorna `{ valid: false, reason: "TOKEN_EXPIRED" }` |
| RED 2 | Escribir test: `registration-validator.test.ts` - `validateToken(token)` con one-use token ya usado -> retorna `{ valid: false, reason: "TOKEN_ALREADY_USED" }` |
| RED 3 | Escribir test: `registration-validator.test.ts` - `validateToken(token)` con multi-use token que alcanzo max_uses -> retorna `{ valid: false, reason: "TOKEN_MAX_USES_REACHED" }` |
| RED 4 | Escribir test: `registration-validator.test.ts` - `validateFingerprint(tenantId, fingerprint)` con fingerprint duplicado -> retorna `{ valid: false, reason: "FINGERPRINT_DUPLICATE" }` |
| RED 5 | Escribir test: `registration-validator.test.ts` - `validateTenantLimits(tenantId)` con max_agents alcanzado -> retorna `{ valid: false, reason: "AGENT_LIMIT_REACHED" }` |
| RED 6 | Escribir test: `api-key-generator.test.ts` - `generateApiKey()` retorna `{ plain, hash }` donde hash es SHA-256 de plain, y plain tiene 64 caracteres hex |
| GREEN | Implementar validator y generator |
| REFACTOR | Extraer tipos de resultado de validacion, asegurar que todas las funciones son puras y testeables |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de validator y generator pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- N/A (funciones puras, testing automatico es suficiente)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-013-T1-validator` desde `feature/HIST-013-registro-agents`
2. **Usar skill `/brainstorming`** -> explorar patron de validacion, API key security best practices
3. **Entrar en plan mode** -> disenar interfaces de validator y generator
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-013-registro-agents`

---

### Tarea 2: Implementar procesador de registro con listener de Service Bus

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-013-registro-agents                     <- branch de la HU
 └── feature/HIST-013-T2-processor                   <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `registration-processor.ts` que escucha el topic `agent-registration` en Service Bus, orquesta el flujo completo de validacion (usando el validator de T1), crea el agent en BD dentro de una transaccion, genera la API key, y responde al agent. Manejar idempotencia para retries de Service Bus. Manejar errores y dead-letter para mensajes irrecuperables.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `registration-processor.test.ts` - mensaje de registro valido -> crea agent en BD con estado `pending`, genera API key, responde con agent_id + api_key + config |
| RED 2 | Escribir test: `registration-processor.test.ts` - mensaje con registration_token invalido -> no crea agent, responde con error, loguea evento |
| RED 3 | Escribir test: `registration-processor.test.ts` - mensaje con fingerprint duplicado (retry de Service Bus) -> retorna datos del agent existente sin crear duplicado ni regenerar API key |
| RED 4 | Escribir test: `registration-processor.test.ts` - mensaje con tenant que alcanzo max_agents -> rechaza con error "AGENT_LIMIT_REACHED" |
| RED 5 | Escribir test: `registration-processor.test.ts` - error de BD durante creacion -> no hace ack del mensaje (Service Bus reintentara), loguea error |
| RED 6 | Escribir test: `registration-processor.test.ts` - la creacion del agent, la config y la actualizacion del token estan en una transaccion (si una falla, rollback) |
| GREEN | Implementar processor con listener de Service Bus |
| REFACTOR | Separar orquestacion de logica de negocio, verificar logging completo |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del processor pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar mensaje de registro via Azure Portal al topic `agent-registration` -> verificar que agent se crea en BD
- Enviar mensaje con token invalido -> verificar que se rechaza y loguea
- Enviar mismo mensaje dos veces -> verificar idempotencia (no crea duplicado)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-013-T2-processor` desde `feature/HIST-013-registro-agents`
2. **Usar skill `/brainstorming`** -> explorar patron de procesamiento, idempotencia, transaccionalidad
3. **Entrar en plan mode** -> disenar flujo del processor, manejo de errores
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-013-registro-agents`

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
