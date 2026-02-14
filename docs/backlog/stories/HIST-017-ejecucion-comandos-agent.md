# HIST-017: Agent: recepcion y ejecucion de comandos

> **Estado**: Pendiente de sprint planning
> **Fase**: 3 - Ejecucion de comandos y tareas
> **Depende de**: [HIST-016](./HIST-016-cola-comandos.md), [HIST-009](./HIST-009-reconexion-agent.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** agent **quiero** recibir y ejecutar comandos de la cola **para** realizar tareas solicitadas por el operador

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-016 el cloud puede encolar comandos y publicarlos al topic `agent-commands` de Service Bus. El agent tiene conexion a Service Bus (HIST-005), reconexion robusta (HIST-009) y recibe mensajes tipados. Falta que el agent procese los comandos recibidos: validarlos, ejecutarlos de forma segura, capturar output y reportar resultados.

### Objetivo
Modulo de ejecucion de comandos en el package `agent` que permita:
- Recibir comandos del topic `agent-commands` via Service Bus
- Verificar idempotency key contra registro local (no re-ejecutar comandos ya procesados)
- Ejecutar comandos usando OpenCode como runtime
- Enforcer timeout configurable con kill del proceso si excede
- Capturar stdout y stderr con limite de tamano configurable
- Ejecutar con usuario de privilegios minimos (no root/admin)
- Prevenir command injection
- Reportar resultado al cloud via Service Bus
- Transicionar estado del agent: online -> busy -> online

### Integracion con OpenCode

El agent se ejecuta como un proceso que usa **OpenCode** como runtime. OpenCode soporta:
- **SDK TypeScript** (`@opencode-ai/sdk`) con `session.command()` y `session.shell()` para ejecutar comandos del sistema
- **`opencode run [message]`** para ejecucion no-interactiva
- **Server mode** (`opencode serve`) para API REST headless
- **MCP servers** para integraciones externas

**Decision tecnica**: La ejecucion de comandos se implementa usando el **SDK de OpenCode** (`@opencode-ai/sdk`). Se usa `session.shell()` para ejecutar comandos de sistema y `session.command()` para comandos estructurados de OpenCode. Razon: el SDK proporciona una interfaz programatica tipada que permite capturar output, manejar timeouts y controlar el contexto de ejecucion de forma mas precisa que `opencode run` via subprocess.

**Alternativa evaluada y descartada**: Usar `child_process.spawn()` directamente de Node.js. Descartada porque OpenCode proporciona sandboxing adicional, logging integrado y gestion de sesiones que serian costosas de reimplementar.

**Investigacion necesaria antes de implementar**:
- Revisar documentacion de `@opencode-ai/sdk` para confirmar API de `session.shell()` y `session.command()`
- Verificar si OpenCode soporta limitar el usuario de ejecucion (runas/sudo -u)
- Verificar si OpenCode soporta timeout nativo en `session.shell()` o si hay que implementar externamente
- Verificar como capturar stdout/stderr por separado desde el SDK
- Verificar limites de output del SDK y si trunca automaticamente

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent recibe mensaje de topic agent-commands
      |
  Deserializar: CommandPayload (@it-agents/shared)
      |
  Verificar idempotency_key en registro local
      |           |
  Ya procesado   Nuevo
      |           |
  ACK mensaje    Registrar idempotency_key
  (skip)              |
                 Validar payload: command no vacio, timeout > 0
                      |
                 Sanitizar comando: prevenir injection
                      |
                 Transicionar estado: online -> busy
                      |
                 Notificar cloud: status = 'running'
                      |
                 Ejecutar via OpenCode SDK:
                   session.shell(command, {
                     timeout: timeout_seconds * 1000,
                     user: 'it-agent-executor'  // privilegios minimos
                   })
                      |
                 Capturar stdout + stderr (max 1MB configurable)
                      |
                 ┌────────────┬──────────────┐
                 |            |              |
              Exito       Fallo          Timeout
                 |            |              |
              exit=0     exit!=0      Kill proceso
                 |            |              |
                 └────────────┴──────────────┘
                      |
                 Construir CommandResult:
                   exit_code, stdout, stderr, duration_ms, status
                      |
                 Truncar output si > max_output_size
                      |
                 Enviar resultado al cloud via Service Bus
                 topic: agent-results
                      |
                 Transicionar estado: busy -> online
                      |
                 ACK mensaje original
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   ├── command-executor/
│   │   ├── index.ts                     # Re-exporta
│   │   ├── command-handler.ts           # Recibe y orquesta
│   │   ├── command-executor.ts          # Ejecuta via OpenCode SDK
│   │   ├── command-sanitizer.ts         # Sanitizacion y validacion
│   │   ├── idempotency-store.ts         # Registro local de keys
│   │   └── output-limiter.ts            # Truncado de output
│   └── index.ts
├── config/
│   └── command-config.ts                # Constantes: MAX_OUTPUT, DEFAULT_TIMEOUT
└── __tests__/
    └── services/
        └── command-executor/
            ├── command-handler.test.ts
            ├── command-executor.test.ts
            ├── command-sanitizer.test.ts
            ├── idempotency-store.test.ts
            └── output-limiter.test.ts
```

</details>

---

## Fuera de Alcance

- Cola de comandos en el cloud (HIST-016 - ya implementada)
- API REST para enviar comandos (HIST-019)
- Recepcion de resultados en el cloud (HIST-018)
- Sistema de aprobacion antes de ejecucion (Fase 6)
- Streaming de output en tiempo real
- Ejecucion de scripts multi-linea (solo comandos simples para MVP)
- Ejecucion concurrente de multiples comandos (un comando a la vez)
- Priorizacion de comandos

---

## Acceptance Criteria

- [ ] Agent recibe comando via Service Bus del topic `agent-commands`
- [ ] Agent verifica idempotency_key contra registro local antes de ejecutar; si ya fue procesado, ACK y skip
- [ ] Agent transiciona a estado `busy` al iniciar ejecucion y notifica al cloud
- [ ] Ejecucion con timeout configurable: si el proceso excede el timeout, se envia SIGTERM seguido de SIGKILL (grace period 5s)
- [ ] Captura de stdout y stderr por separado
- [ ] Output limitado a max configurable (default 1MB); si excede, se trunca con indicador `[OUTPUT TRUNCATED - exceeded {max_size}]`
- [ ] Ejecucion con usuario de sistema con privilegios minimos (no root/admin) - configurable via `AGENT_EXECUTOR_USER`
- [ ] Command injection prevenida: no se permite encadenamiento con `;`, `&&`, `||`, backticks, `$()`, pipes `|` ni redirecciones `>`, `<` salvo que el comando venga de un template validado (HIST-022)
- [ ] Reporte de resultado al cloud via Service Bus: command_id, exit_code, stdout (truncado), stderr (truncado), duration_ms, status (success/failure/timeout)
- [ ] Agent vuelve a estado `online` tras ejecucion y notifica al cloud
- [ ] Si el reporte de resultado falla (Service Bus no disponible), se almacena localmente y se reintenta al reconectar
- [ ] Registro local de idempotency keys con TTL (limpia keys mas antiguas que 24h)
- [ ] Tests unitarios y de integracion pasan

---

## Notas Tecnicas

- **Seguridad critica**: La ejecucion de comandos remotos es el vector de ataque principal. Considerar:
  - Sanitizar TODO input: no confiar en el payload del comando
  - El usuario `it-agent-executor` debe existir en el sistema con permisos minimos (no sudoers, home directory restringido, sin login shell)
  - Denylist de comandos peligrosos: `rm -rf /`, `mkfs`, `dd`, `shutdown`, `reboot` (configurable por tenant)
  - Logging de cada comando ejecutado con full audit trail
- **OpenCode SDK**: Consultar docs en https://opencode.ai para confirmar API exacta de `session.shell()` antes de implementar
- **Idempotency store**: Usar fichero local JSON o SQLite ligero para persistir keys procesadas. No depender de memoria RAM (se pierde al reiniciar)
- **Output limiter**: Leer output en streaming (no acumular todo en memoria). Usar un Transform stream que cuente bytes y corte al alcanzar el limite
- **Timeout**: Usar `AbortController` con signal si el SDK lo soporta; si no, `setTimeout` + kill manual del proceso
- **Estado busy**: Si el agent crashea durante ejecucion, al reiniciar debe detectar que el ultimo comando no reporto resultado y reportar `failure` con motivo "agent crashed during execution"
- Riesgo: el agent queda en estado `busy` permanentemente si el reporte de resultado falla y no hay reconexion. Mitigar con TTL en el estado busy (max 2x el timeout del comando)

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/command-executor/command-handler.ts` [POR CREAR] | CREAR | Orquestador: recibe mensaje, valida, ejecuta, reporta |
| `packages/agent/src/services/command-executor/command-executor.ts` [POR CREAR] | CREAR | Ejecucion via OpenCode SDK con timeout |
| `packages/agent/src/services/command-executor/command-sanitizer.ts` [POR CREAR] | CREAR | Validacion y sanitizacion de comandos |
| `packages/agent/src/services/command-executor/idempotency-store.ts` [POR CREAR] | CREAR | Registro local de idempotency keys |
| `packages/agent/src/services/command-executor/output-limiter.ts` [POR CREAR] | CREAR | Transform stream para limitar output |
| `packages/agent/src/services/command-executor/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/config/command-config.ts` [POR CREAR] | CREAR | Constantes y config de ejecucion |
| `packages/agent/src/__tests__/services/command-executor/command-handler.test.ts` [POR CREAR] | CREAR | Tests del handler |
| `packages/agent/src/__tests__/services/command-executor/command-executor.test.ts` [POR CREAR] | CREAR | Tests del executor |
| `packages/agent/src/__tests__/services/command-executor/command-sanitizer.test.ts` [POR CREAR] | CREAR | Tests del sanitizer |
| `packages/agent/src/__tests__/services/command-executor/idempotency-store.test.ts` [POR CREAR] | CREAR | Tests del store |
| `packages/agent/src/__tests__/services/command-executor/output-limiter.test.ts` [POR CREAR] | CREAR | Tests del limiter |
| `packages/agent/package.json` [MODIFICAR] | MODIFICAR | Anadir dependencia @opencode-ai/sdk |
| `packages/shared/src/types/command.ts` [MODIFICAR] | MODIFICAR | Anadir CommandResult type si no existe |

</details>

---

## Tareas

### Tarea 1: Implementar sanitizador de comandos y store de idempotency

**Bloqueada por**: ninguna (HIST-016 y HIST-009 deben estar completadas)

#### Branch Strategy
```
feature/HIST-017-ejecucion-comandos            <- branch de la HU
 └── feature/HIST-017-T1-sanitizer-idempotency <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar dos modulos independientes:
1. `CommandSanitizer`: valida y sanitiza comandos entrantes. Previene command injection detectando caracteres peligrosos (`;`, `&&`, `||`, backticks, `$()`, pipes, redirecciones). Denylist de comandos peligrosos configurable.
2. `IdempotencyStore`: registro local persistente (fichero JSON o SQLite) de idempotency keys procesadas. Soporta TTL para auto-limpieza de keys antiguas (default 24h).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-sanitizer.test.ts` - comando simple `ls -la /tmp` -> debe pasar validacion |
| RED 2 | Escribir test: `command-sanitizer.test.ts` - comando con `;` (`ls; rm -rf /`) -> debe rechazar con error de injection |
| RED 3 | Escribir test: `command-sanitizer.test.ts` - comando con `$(...)` (`echo $(whoami)`) -> debe rechazar |
| RED 4 | Escribir test: `command-sanitizer.test.ts` - comando en denylist (`rm -rf /`) -> debe rechazar |
| RED 5 | Escribir test: `idempotency-store.test.ts` - registrar key y verificar existencia -> debe retornar true |
| RED 6 | Escribir test: `idempotency-store.test.ts` - verificar key no registrada -> debe retornar false |
| RED 7 | Escribir test: `idempotency-store.test.ts` - registrar key con TTL expirado -> cleanup debe eliminarla |
| GREEN | Implementar CommandSanitizer e IdempotencyStore |
| REFACTOR | Extraer regex patterns a constantes, verificar persistencia del store |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests de sanitizer e idempotency store pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar sanitizer con comandos peligrosos variados -> todos rechazados
- Reiniciar proceso del agent -> idempotency store mantiene keys del fichero

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-017-T1-sanitizer-idempotency` desde `feature/HIST-017-ejecucion-comandos`
2. **Usar skill `/brainstorming`** -> explorar patrones de sanitizacion, command injection vectors
3. **Entrar en plan mode** -> disenar regex patterns, estructura del store
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-017-ejecucion-comandos`

---

### Tarea 2: Implementar executor con OpenCode SDK y output limiter

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-017-ejecucion-comandos              <- branch de la HU
 └── feature/HIST-017-T2-executor-opencode       <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `CommandExecutor` que usa el SDK de OpenCode (`@opencode-ai/sdk`) para ejecutar comandos de sistema. Incluye:
1. Ejecucion via `session.shell()` con captura de stdout/stderr
2. Timeout enforcement: SIGTERM + SIGKILL tras grace period
3. Ejecucion con usuario de privilegios minimos (`AGENT_EXECUTOR_USER`)
4. `OutputLimiter`: Transform stream que limita output a max configurable (default 1MB)

**Investigacion previa obligatoria**: Leer documentacion de `@opencode-ai/sdk` para confirmar:
- API exacta de `session.shell()`
- Soporte de timeout nativo
- Captura de stdout/stderr separados
- Ejecucion como otro usuario

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-executor.test.ts` - ejecutar `echo hello` -> debe capturar stdout "hello\n", exit_code 0, status 'success' |
| RED 2 | Escribir test: `command-executor.test.ts` - ejecutar comando que falla (`exit 1`) -> debe capturar exit_code 1, status 'failure' |
| RED 3 | Escribir test: `command-executor.test.ts` - ejecutar comando con timeout 1s que dura 10s -> debe matar proceso y retornar status 'timeout' |
| RED 4 | Escribir test: `output-limiter.test.ts` - escribir 2MB en el limiter con max 1MB -> debe truncar a 1MB con indicador de truncamiento |
| RED 5 | Escribir test: `output-limiter.test.ts` - escribir 500KB con max 1MB -> no debe truncar |
| RED 6 | Escribir test: `command-executor.test.ts` - ejecutar comando que genera output a stderr -> debe capturar stderr separado de stdout |
| GREEN | Implementar CommandExecutor con OpenCode SDK (o mock si SDK no disponible), OutputLimiter |
| REFACTOR | Verificar cleanup de procesos, no memory leaks en streams |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del executor y output limiter pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar comando real via executor -> verificar output capturado
- Ejecutar comando que excede timeout -> verificar que se mata el proceso
- Ejecutar comando con output > 1MB -> verificar truncamiento

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-017-T2-executor-opencode` desde `feature/HIST-017-ejecucion-comandos`
2. **Investigar documentacion OpenCode SDK** -> https://opencode.ai -> confirmar API de session.shell()
3. **Usar skill `/brainstorming`** -> explorar approach de ejecucion, timeout, output limiting
4. **Entrar en plan mode** -> disenar interfaz del executor, adaptador para OpenCode SDK
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-017-ejecucion-comandos`

---

### Tarea 3: Implementar command handler (orquestacion completa)

**Bloqueada por**: Tarea 1, Tarea 2

#### Branch Strategy
```
feature/HIST-017-ejecucion-comandos              <- branch de la HU
 └── feature/HIST-017-T3-command-handler         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `CommandHandler` que orquesta el flujo completo: recibir mensaje de Service Bus, verificar idempotency, sanitizar, ejecutar via executor, construir resultado, reportar al cloud via Service Bus, y gestionar transiciones de estado del agent (online -> busy -> online).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `command-handler.test.ts` - recibir comando valido -> debe ejecutar y reportar resultado con status 'success' al cloud (mock SB sender) |
| RED 2 | Escribir test: `command-handler.test.ts` - recibir comando con idempotency_key ya procesada -> debe skip sin ejecutar y ACK el mensaje |
| RED 3 | Escribir test: `command-handler.test.ts` - recibir comando que falla sanitizacion -> debe reportar 'failure' sin ejecutar, con motivo en stderr |
| RED 4 | Escribir test: `command-handler.test.ts` - ejecucion exitosa pero reporte a SB falla -> debe almacenar resultado localmente para reintento |
| RED 5 | Escribir test: `command-handler.test.ts` - verificar que estado del agent cambia a 'busy' durante ejecucion y vuelve a 'online' al terminar |
| GREEN | Implementar CommandHandler con inyeccion de sanitizer, executor, idempotency store, SB sender, state manager |
| REFACTOR | Verificar manejo de errores en cada paso, logging, cleanup |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test` -> tests del handler pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar comando via Service Bus -> agent lo recibe, ejecuta, reporta resultado
- Enviar mismo comando 2 veces (misma idempotency_key) -> segunda vez se ignora
- Enviar comando peligroso -> rechazado por sanitizer

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-017-T3-command-handler` desde `feature/HIST-017-ejecucion-comandos`
2. **Usar skill `/brainstorming`** -> explorar orquestacion, manejo de fallos parciales
3. **Entrar en plan mode** -> disenar flujo del handler, puntos de fallo
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-017-ejecucion-comandos`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de Tarea 2 | Investigar OpenCode SDK docs | Confirmar API de session.shell() |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
