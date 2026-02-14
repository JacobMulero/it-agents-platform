# HIST-036: Flujo de aprobacion: agent solicita, cloud gestiona

> **Estado**: Pendiente de sprint planning
> **Fase**: 6 - Human-in-the-loop
> **Depende de**: [HIST-034](./HIST-034-modelo-approval-requests.md), [HIST-017](./HIST-017-ejecucion-comandos-agent.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** agent **quiero** solicitar aprobacion antes de ejecutar acciones criticas **para** que un operador valide la accion

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-034 existira la tabla `approval_requests` con RLS, el repository y el job de expiracion. Tras HIST-017 el agent puede recibir y ejecutar comandos via Service Bus. Tras HIST-035 existiran las politicas de aprobacion configurables por tenant. El agent necesita un flujo end-to-end para evaluar la politica local, solicitar aprobacion cuando sea necesario, y esperar la decision antes de ejecutar.

### Objetivo
Implementar el flujo completo de aprobacion bidireccional entre agent y cloud:
1. Agent evalua la politica del tenant localmente antes de ejecutar una accion
2. Si requiere aprobacion: envia request al cloud via Service Bus con what, why, where, risk_level, timeout
3. Cloud crea `approval_request` en BD y emite evento WebSocket al dashboard
4. Operador aprueba/rechaza desde el dashboard (API existente de HIST-034)
5. Cloud notifica la decision al agent via Service Bus
6. Agent ejecuta o cancela segun la decision
7. Si timeout local (sin respuesta), agent cancela la accion

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo completo end-to-end:**
```
Agent quiere ejecutar accion
        |
  Lee politica local del tenant (cacheada)
        |
  ┌─────────────────────────────┐
  │ Evalua contra politica:     │
  │  autonomous -> ejecutar     │
  │  always-ask -> solicitar    │
  │  critical-only ->           │
  │    risk >= high? solicitar  │
  │    risk < high? ejecutar   │
  │  allowlist ->               │
  │    action in list? ejecutar │
  │    action not in? solicitar │
  └──────────────┬──────────────┘
                 |
         Necesita aprobacion?
           |            |
          NO           SI
           |            |
        Ejecutar   Construir ApprovalRequest:
        accion     {action, context, risk_level,
           |        timeout, agent_info}
           |            |
           |     Enviar a cloud via Service Bus
           |     topic: agent-approval-requests
           |            |
           |     Iniciar timeout local
           |     (configurable, default 60 min)
           |            |
           |     ┌──────────────────────────┐
           |     │ CLOUD recibe request     │
           |     │ Crea approval_request BD │
           |     │ Emite WS: approval_req   │
           |     └────────────┬─────────────┘
           |                  |
           |     Operador decide
           |     (approve/reject via API)
           |                  |
           |     ┌────────────┴─────────────┐
           |     │ CLOUD notifica agent     │
           |     │ via Service Bus           │
           |     │ topic: agent-commands     │
           |     │ type: approval_decision   │
           |     └────────────┬─────────────┘
           |                  |
           |     Agent recibe decision
           |                  |
           |         ┌───────┼───────┐
           |      approved rejected  timeout
           |         |       |         |
           |      Ejecutar  Cancelar  Cancelar
           |      accion    accion    accion
           |         |       |         |
           └─────────┴───────┴─────────┘
                     |
              Reportar resultado al cloud
```

**Edge case - Agent pierde conexion mientras espera:**
```
Agent solicita aprobacion
        |
  Timeout local = 60 min
        |
  Pierde conexion a Service Bus
        |
  ┌─────────────────────────────────────┐
  │ Timeout local expira                │
  │ -> Agent cancela accion            │
  │ -> Marca internamente como timeout │
  └──────────────────┬──────────────────┘
                     |
  Agent reconecta (HIST-009)
        |
  Recibe decision tardia del cloud
        |
  ┌─────────────────────────────────────┐
  │ Correlaciona por request_id         │
  │ Si ya cancelo por timeout:          │
  │   -> Ignora decision               │
  │   -> Reporta: "action_cancelled    │
  │      (timeout_before_decision)"    │
  └─────────────────────────────────────┘
```

**Edge case - Aprobacion llega pero agent ya cancelo:**
```
Cloud aprueba solicitud (status = approved)
        |
  Envia decision al agent via Service Bus
        |
  Agent ya cancelo por timeout local
        |
  Agent responde: "action_cancelled, reason: local_timeout"
        |
  Cloud actualiza approval_request con nota de cancelacion
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   └── approval/
│       ├── index.ts                            # Re-exporta
│       ├── policy-evaluator.ts                 # Evalua politica local
│       ├── approval-requester.ts               # Envia request, espera decision
│       └── approval-cache.ts                   # Cache local de politica del tenant
└── __tests__/
    └── services/
        └── approval/
            ├── policy-evaluator.test.ts
            ├── approval-requester.test.ts
            └── approval-cache.test.ts

packages/cloud-api/src/
├── services/
│   └── approval-flow.service.ts                # Orquesta: recibir request, crear BD, emitir WS, notificar agent
├── handlers/
│   └── approval-request.handler.ts             # Handler de mensajes Service Bus de approval
└── __tests__/
    ├── services/
    │   └── approval-flow.service.test.ts
    └── handlers/
        └── approval-request.handler.test.ts
```

</details>

---

## Fuera de Alcance

- UI de aprobaciones en dashboard (HIST-037)
- Audit trail inmutable (HIST-038)
- Aprobacion en cadena (multiples aprobadores)
- Escalado automatico a otro operador si no se atiende
- Notificaciones externas (email, Slack, Teams)
- Aprobacion desde dispositivo movil
- Aprobacion automatica basada en historial de decisiones
- Bulk approval desde el agent (solo aplica en dashboard)

---

## Acceptance Criteria

- [ ] Agent evalua la politica del tenant localmente antes de cada accion
- [ ] Politica `autonomous`: agent ejecuta directamente sin solicitar aprobacion
- [ ] Politica `always-ask`: agent solicita aprobacion para toda accion
- [ ] Politica `critical-only`: agent solicita aprobacion solo si `risk_level >= high`
- [ ] Politica `allowlist`: agent solicita aprobacion si la accion NO esta en la allowlist (soporta wildcards)
- [ ] Al solicitar aprobacion, agent envia: action (what), context (why), agent_info (where), risk_level, timeout
- [ ] Cloud recibe request via Service Bus, crea `approval_request` en BD con estado `pending`
- [ ] Cloud emite evento WebSocket `approval_requested` con datos de la solicitud
- [ ] Al recibir decision (approve/reject) via API, cloud notifica al agent via Service Bus
- [ ] Agent recibe decision y ejecuta (si approved) o cancela (si rejected)
- [ ] Agent implementa timeout local: si no recibe decision en el tiempo configurado, cancela la accion
- [ ] Si agent pierde conexion esperando y luego reconecta, ignora decisiones tardias sobre acciones ya canceladas por timeout
- [ ] Si aprobacion llega pero agent ya cancelo por timeout, agent reporta `action_cancelled` con reason
- [ ] Correlacion por `request_id`: cada solicitud tiene un UUID unico que el agent y el cloud usan para correlacionar mensajes
- [ ] Agent cachea la politica del tenant localmente y la actualiza al recibir mensaje `policy_changed` (HIST-035)
- [ ] Si la politica local no esta cacheada (primer arranque), agent asume `critical-only` como fallback seguro
- [ ] Tests unitarios para cada tipo de politica con diferentes risk_levels y acciones
- [ ] Tests de integracion para el flujo completo: solicitar -> aprobar -> ejecutar
- [ ] Tests del edge case de timeout local con decision tardia

---

## Notas Tecnicas

- **Correlacion de mensajes**: Cada approval request tiene un `request_id` (UUID) generado por el agent. Este ID se usa en el mensaje de Service Bus y se almacena en la tabla `approval_requests`. Cuando el cloud notifica la decision, incluye el `request_id`. El agent mantiene un mapa en memoria `Map<request_id, PendingApproval>` para correlacionar las respuestas.

- **Timeout local del agent**: Implementar con `setTimeout` o `AbortController`. El timeout debe ser configurable por request (viene del campo `timeout` de la solicitud). Default: 60 minutos. Cuando expira:
  1. Eliminar del mapa de pendientes
  2. Loguear `Approval request ${request_id} timed out locally`
  3. Cancelar la accion asociada
  4. Reportar al cloud (best-effort, puede estar desconectado)

- **Cache de politica en el agent**: Almacenar la politica del tenant en memoria y en disco (fallback para reinicios). Al recibir mensaje `policy_changed` de Service Bus, actualizar ambos. Al arrancar, cargar de disco. Si no existe en disco, usar default `critical-only`.

- **Orden de evaluacion de politica**: La funcion `shouldRequestApproval(action, riskLevel, policy)` debe ser pura (sin side effects) para facilitar testing. Retorna `{ needsApproval: boolean, reason: string }`.

- **Mensaje de Service Bus - approval_request:**
  ```json
  {
    "type": "approval_request",
    "request_id": "uuid",
    "agent_id": "uuid",
    "tenant_id": "uuid",
    "action": "disk-cleanup /tmp",
    "context": {
      "trigger": "cron",
      "task_name": "daily-cleanup",
      "related_metrics": { "disk_usage_pct": 92 }
    },
    "risk_level": "medium",
    "timeout_minutes": 60,
    "agent_info": {
      "hostname": "srv-prod-01",
      "ip": "10.0.1.15",
      "os": "Ubuntu 22.04"
    }
  }
  ```

- **Mensaje de Service Bus - approval_decision:**
  ```json
  {
    "type": "approval_decision",
    "request_id": "uuid",
    "decision": "approved",
    "decided_by": "user-name",
    "comment": "Approved, disk is indeed full"
  }
  ```

- **Resiliencia**: El agent no debe bloquear su event loop esperando aprobacion. Usar promesas o callbacks. Otras tareas (heartbeats, metricas, otras ejecuciones no bloqueadas) deben seguir funcionando mientras espera.

- **Risk level auto-assessment**: Para MVP, el risk_level se asigna basandose en reglas simples:
  - Comandos con `rm`, `delete`, `drop` -> `high`
  - Comandos con `restart`, `reboot`, `shutdown` -> `critical`
  - Comandos de lectura (`ls`, `cat`, `df`, `top`) -> `low`
  - Otros -> `medium`
  Estas reglas son configurables en el futuro.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/approval/policy-evaluator.ts` [POR CREAR] | CREAR | Evalua politica local, funcion pura shouldRequestApproval |
| `packages/agent/src/services/approval/approval-requester.ts` [POR CREAR] | CREAR | Envia request a cloud, espera decision, maneja timeout |
| `packages/agent/src/services/approval/approval-cache.ts` [POR CREAR] | CREAR | Cache local de politica (memoria + disco) |
| `packages/agent/src/services/approval/index.ts` [POR CREAR] | CREAR | Re-exporta modulo de approval |
| `packages/agent/src/__tests__/services/approval/policy-evaluator.test.ts` [POR CREAR] | CREAR | Tests de evaluacion de politicas |
| `packages/agent/src/__tests__/services/approval/approval-requester.test.ts` [POR CREAR] | CREAR | Tests de solicitud y espera de decision |
| `packages/agent/src/__tests__/services/approval/approval-cache.test.ts` [POR CREAR] | CREAR | Tests de cache de politica |
| `packages/cloud-api/src/services/approval-flow.service.ts` [POR CREAR] | CREAR | Orquesta flujo: recibir request, crear en BD, emitir WS |
| `packages/cloud-api/src/handlers/approval-request.handler.ts` [POR CREAR] | CREAR | Handler de mensajes approval_request de Service Bus |
| `packages/cloud-api/src/__tests__/services/approval-flow.service.test.ts` [POR CREAR] | CREAR | Tests del servicio de flujo |
| `packages/cloud-api/src/__tests__/handlers/approval-request.handler.test.ts` [POR CREAR] | CREAR | Tests del handler |
| `packages/shared/src/types/approval-messages.ts` [POR CREAR] | CREAR | Tipos para mensajes SB de approval |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de mensajes |

</details>

---

## Tareas

### Tarea 1: Implementar evaluador de politicas en el agent

**Bloqueada por**: ninguna (HIST-034 y HIST-035 T1 deben estar completadas)

#### Branch Strategy
```
feature/HIST-036-approval-flow                    <- branch de la HU
 └── feature/HIST-036-T1-policy-evaluator         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `policy-evaluator.ts` con la funcion pura `shouldRequestApproval(action: string, riskLevel: ApprovalRiskLevel, policy: ApprovalPolicy): { needsApproval: boolean, reason: string }`. Evalua las 4 politicas: `autonomous` siempre retorna false, `always-ask` siempre true, `critical-only` true si risk >= high, `allowlist` true si la accion no matchea ninguna entrada (usando `wildcardMatch` de shared). Tambien implementar `approval-cache.ts` para cache de politica en memoria y disco.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `policy-evaluator.test.ts` - politica `autonomous`, cualquier accion y risk -> `needsApproval: false` |
| RED 2 | Escribir test: politica `always-ask`, accion con risk `low` -> `needsApproval: true` |
| RED 3 | Escribir test: politica `critical-only`, risk `medium` -> `needsApproval: false` |
| RED 4 | Escribir test: politica `critical-only`, risk `high` -> `needsApproval: true` |
| RED 5 | Escribir test: politica `critical-only`, risk `critical` -> `needsApproval: true` |
| RED 6 | Escribir test: politica `allowlist` con `['check-*']`, accion `check-disk` -> `needsApproval: false` |
| RED 7 | Escribir test: politica `allowlist` con `['check-*']`, accion `restart-nginx` -> `needsApproval: true` |
| RED 8 | Escribir test: `approval-cache.test.ts` - guardar y leer politica de cache -> retorna politica guardada |
| RED 9 | Escribir test: leer cache sin politica guardada -> retorna default `critical-only` |
| GREEN | Implementar policy-evaluator y approval-cache |
| REFACTOR | Verificar cobertura de todos los risk levels con todas las politicas, extraer constantes |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "policy-evaluator"` -> pasan
- `pnpm --filter @it-agents/agent test -- --grep "approval-cache"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Verificar en una sesion interactiva que shouldRequestApproval retorna valores correctos

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-036-T1-policy-evaluator` desde `feature/HIST-036-approval-flow`
2. **Usar skill `/brainstorming`** -> explorar evaluacion de politicas, risk level ordering, cache strategy
3. **Entrar en plan mode** -> disenar funcion pura, enum ordering para comparacion de risk levels
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-036-approval-flow`

---

### Tarea 2: Implementar approval requester en el agent

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-036-approval-flow                       <- branch de la HU
 └── feature/HIST-036-T2-approval-requester          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `approval-requester.ts` que orquesta el flujo del lado del agent: construye el mensaje de `approval_request`, lo envia via Service Bus, registra en el mapa de pendientes, inicia timeout local, espera decision, y ejecuta o cancela segun el resultado. Integrar con el modulo de ejecucion de comandos (HIST-017) para ejecutar/cancelar la accion. Manejar edge cases: timeout local, decision tardia tras reconexion, desconexion durante espera.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `approval-requester.test.ts` - `requestApproval(action, context)` -> envia mensaje a Service Bus con formato correcto |
| RED 2 | Escribir test: recibir decision `approved` -> resuelve promesa con decision, llama a ejecutar accion |
| RED 3 | Escribir test: recibir decision `rejected` -> resuelve promesa con decision, cancela accion |
| RED 4 | Escribir test: timeout local expira sin decision -> cancela accion, reporta timeout |
| RED 5 | Escribir test: decision tardia despues de timeout -> ignora decision, reporta `action_cancelled` |
| RED 6 | Escribir test: multiples requests simultaneas -> cada una correlacionada por request_id independiente |
| GREEN | Implementar approval-requester con mapa de pendientes, timeout, correlacion |
| REFACTOR | Verificar que no hay memory leaks en el mapa de pendientes (cleanup en timeout/decision), no bloquea event loop |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "approval-requester"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar agent con politica `always-ask` -> solicitar ejecucion de comando -> verificar que espera aprobacion
- Aprobar desde API -> verificar que el agent ejecuta el comando

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-036-T2-approval-requester` desde `feature/HIST-036-approval-flow`
2. **Usar skill `/brainstorming`** -> explorar patron de correlacion, manejo de promesas con timeout, cleanup
3. **Entrar en plan mode** -> disenar API del requester, manejo de estados, memory management
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-036-approval-flow`

---

### Tarea 3: Implementar flujo de aprobacion en el cloud

**Bloqueada por**: Tarea 2 (puede ejecutarse en paralelo si se acuerdan interfaces)

#### Branch Strategy
```
feature/HIST-036-approval-flow                       <- branch de la HU
 └── feature/HIST-036-T3-cloud-flow                  <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `approval-request.handler.ts` que escucha mensajes `approval_request` del topic de Service Bus, crea el registro en BD via repository (HIST-034), y emite evento WebSocket `approval_requested`. Crear `approval-flow.service.ts` que orquesta el flujo: al recibir una decision (approve/reject) via API, actualiza BD y envia mensaje `approval_decision` al agent via Service Bus. Manejar edge case de decision sobre request ya expirada.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `approval-request.handler.test.ts` - recibir mensaje `approval_request` valido -> crea registro en BD con status 'pending' |
| RED 2 | Escribir test: handler emite evento WebSocket `approval_requested` tras crear registro |
| RED 3 | Escribir test: `approval-flow.service.test.ts` - `processDecision(requestId, decision)` con request pendiente -> actualiza BD a 'approved', envia mensaje SB al agent |
| RED 4 | Escribir test: `processDecision()` con request ya expirada -> retorna error 'request_expired' |
| RED 5 | Escribir test: `processDecision()` con request ya decidida -> retorna error 'already_decided' (race condition) |
| RED 6 | Escribir test: handler con mensaje malformado -> loguea error, no crashea, no crea registro |
| GREEN | Implementar handler, servicio de flujo, integracion con repository y WebSocket |
| REFACTOR | Verificar manejo de errores consistente, logging de cada paso del flujo |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "approval-flow"` -> pasan
- `pnpm --filter @it-agents/cloud-api test -- --grep "approval-request.handler"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar mensaje approval_request a Service Bus -> verificar registro creado en BD
- Aprobar via API -> verificar que mensaje approval_decision llega al agent topic

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-036-T3-cloud-flow` desde `feature/HIST-036-approval-flow`
2. **Usar skill `/brainstorming`** -> explorar orquestacion del flujo, WebSocket events, error handling
3. **Entrar en plan mode** -> disenar handler, servicio, integracion con HIST-034 repository
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-036-approval-flow`

---

### Tarea 4: Test de integracion end-to-end del flujo de aprobacion

**Bloqueada por**: Tarea 2, Tarea 3

#### Branch Strategy
```
feature/HIST-036-approval-flow                       <- branch de la HU
 └── feature/HIST-036-T4-e2e-tests                   <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear tests de integracion que validen el flujo completo: agent evalua politica -> solicita aprobacion -> cloud crea request -> operador aprueba -> cloud notifica -> agent ejecuta. Incluir test de timeout local y test de decision tardia. Usar mocks de Service Bus pero BD real (o testcontainers) para validar el flujo end-to-end.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test e2e: flujo completo con aprobacion -> agent ejecuta accion |
| RED 2 | Escribir test e2e: flujo completo con rechazo -> agent cancela accion |
| RED 3 | Escribir test e2e: flujo con timeout local -> agent cancela sin decision del cloud |
| RED 4 | Escribir test e2e: politica `autonomous` -> agent ejecuta sin solicitar aprobacion |
| GREEN | Ajustar implementacion si los tests revelan gaps |
| REFACTOR | Eliminar duplicacion en tests, mejorar helpers de test |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "e2e.*approval"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Flujo completo con agent y cloud corriendo localmente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-036-T4-e2e-tests` desde `feature/HIST-036-approval-flow`
2. **Usar skill `/brainstorming`** -> explorar estrategia de tests e2e, mocks vs testcontainers
3. **Entrar en plan mode** -> disenar test fixtures, helpers, escenarios
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-036-approval-flow`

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
