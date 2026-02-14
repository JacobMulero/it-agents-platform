# HIST-002: Definir tipos compartidos en shared package

> **Estado**: Pendiente de sprint planning
> **Fase**: 0 - Fundacion
> **Depende de**: [HIST-001](./HIST-001-inicializar-monorepo.md)
> **Tamano**: S
> **Story Points**: 3

## Historia de Usuario

**Como** desarrollador **quiero** tipos TypeScript compartidos **para** tener contratos tipados entre agent y cloud-api

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. El monorepo ya existira tras HIST-001 con el package `@it-agents/shared` creado pero vacio (solo placeholder).

### Objetivo
Definir los tipos TypeScript fundamentales del dominio en el package `shared` para que agent y cloud-api compartan contratos tipados. Estos tipos representan las estructuras de datos que viajaran por Azure Service Bus y se persistiran en PostgreSQL.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Actual (tras HIST-001):**
```
packages/shared/src/index.ts  -> export vacio o placeholder
```

**Objetivo:**
```
packages/shared/src/
├── index.ts                   # re-exporta todo
├── types/
│   ├── index.ts               # re-exporta tipos
│   ├── agent.ts               # AgentStatus, AgentInfo, AgentRegistration
│   ├── heartbeat.ts           # HeartbeatPayload
│   ├── command.ts             # CommandPayload, CommandResult
│   ├── metric.ts              # MetricPayload, MetricType
│   └── approval.ts            # ApprovalRequest, ApprovalDecision
└── enums/
    ├── index.ts               # re-exporta enums
    └── agent-status.ts        # AgentStatusEnum
```

</details>

---

## Fuera de Alcance

- Implementacion de logica de negocio (solo tipos/interfaces/enums)
- Tipos de la API REST (se definiran en cloud-api)
- Tipos de la BD/ORM (se definiran en cloud-api)
- Tipos del dashboard/UI (se definiran en dashboard)
- Validacion runtime de tipos (zod schemas se pueden anadir despues si se necesitan)
- Versionado de tipos (se abordara cuando haya deploys independientes)

---

## Acceptance Criteria

- [ ] Tipos definidos: `AgentStatus`, `AgentInfo`, `AgentRegistrationRequest`, `AgentRegistrationResponse`
- [ ] Tipos definidos: `HeartbeatPayload` con agent_id, timestamp y metricas basicas
- [ ] Tipos definidos: `CommandPayload`, `CommandResult` con status, output, exit_code y duracion
- [ ] Tipos definidos: `MetricPayload`, `MetricType`, `MetricBatch`
- [ ] Tipos definidos: `ApprovalRequest`, `ApprovalDecision`, `ApprovalStatus`
- [ ] Enum `AgentStatusEnum` con valores: online, offline, busy, error, maintenance, pending
- [ ] Todos los tipos exportados desde `@it-agents/shared` y consumibles desde agent y cloud-api
- [ ] Tests de compilacion que validen que los tipos son consistentes (un fichero de test que importa y usa todos los tipos)
- [ ] Cada tipo tiene JSDoc con descripcion breve de su proposito

---

## Notas Tecnicas

- Los tipos deben ser interfaces (no types) donde sea posible, para mejor extensibilidad
- Usar `readonly` en propiedades que no deben mutar despues de creacion (ej: `agent_id`, `fingerprint`)
- Timestamps como `string` (ISO 8601) en payloads de Service Bus, `Date` solo en logica interna
- UUIDs como `string` con tipo branded si se quiere type safety extra (ej: `type AgentId = string & { __brand: 'AgentId' }`)
- `MetricPayload` debe ser generico para soportar diferentes tipos de metricas
- Considerar union types discriminados para `CommandResult.status`: `'success' | 'failure' | 'timeout' | 'expired'`
- Riesgo: breaking changes en tipos compartidos rompen agent y cloud-api simultaneamente. Mitigacion: tests de compilacion en CI

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/shared/src/types/agent.ts` [POR CREAR] | CREAR | Tipos de agent: status, info, registration |
| `packages/shared/src/types/heartbeat.ts` [POR CREAR] | CREAR | HeartbeatPayload |
| `packages/shared/src/types/command.ts` [POR CREAR] | CREAR | CommandPayload, CommandResult |
| `packages/shared/src/types/metric.ts` [POR CREAR] | CREAR | MetricPayload, MetricType, MetricBatch |
| `packages/shared/src/types/approval.ts` [POR CREAR] | CREAR | ApprovalRequest, ApprovalDecision |
| `packages/shared/src/enums/agent-status.ts` [POR CREAR] | CREAR | AgentStatusEnum |
| `packages/shared/src/types/index.ts` [POR CREAR] | CREAR | Re-exporta todos los tipos |
| `packages/shared/src/enums/index.ts` [POR CREAR] | CREAR | Re-exporta todos los enums |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exporta types/ y enums/ |
| `packages/shared/src/__tests__/types.test.ts` [POR CREAR] | CREAR | Tests de compilacion |

</details>

---

## Tareas

### Tarea 1: Definir tipos del dominio core (agent, heartbeat, command)

**Bloqueada por**: ninguna (HIST-001 debe estar completada)

#### Branch Strategy
```
feature/HIST-002-shared-types              <- branch de la HU
 └── feature/HIST-002-T1-core-types        <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear los ficheros de tipos para agent (`AgentStatus`, `AgentInfo`, `AgentRegistrationRequest`, `AgentRegistrationResponse`), heartbeat (`HeartbeatPayload`) y command (`CommandPayload`, `CommandResult`, `CommandStatus`). Incluir el enum `AgentStatusEnum`. Todos los tipos deben estar documentados con JSDoc y exportados desde `@it-agents/shared`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `packages/shared/src/__tests__/agent-types.test.ts` - crea objetos que cumplan las interfaces y verifica que compilan. Test que asigna un valor invalido a `AgentStatusEnum` debe fallar en compilacion |
| RED 2 | Escribir test: `packages/shared/src/__tests__/command-types.test.ts` - crea CommandPayload y CommandResult, verifica discriminated union de status |
| GREEN | Implementar tipos en ficheros separados, configurar exports |
| REFACTOR | Verificar que todos los tipos son accesibles via `import { ... } from '@it-agents/shared'` |

#### Tests Automaticos
- `pnpm typecheck` -> sin errores en todos los packages
- `pnpm --filter @it-agents/shared test` -> tests de compilacion pasan
- Importar tipos en `packages/agent/src/index.ts` -> compila sin errores

#### Tests Manuales
- Cambiar un tipo en shared (ej: renombrar campo) -> typecheck en agent/cloud-api falla

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-002-T1-core-types` desde `feature/HIST-002-shared-types`
2. **Usar skill `/brainstorming`** -> explorar estructura de tipos, naming conventions
3. **Entrar en plan mode** -> revisar diseno funcional para extraer tipos correctos
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-002-shared-types`

---

### Tarea 2: Definir tipos de metricas y aprobaciones

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-002-shared-types                    <- branch de la HU
 └── feature/HIST-002-T2-metric-approval-types   <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear los ficheros de tipos para metricas (`MetricPayload`, `MetricType`, `MetricBatch`, `MetricCollectorConfig`) y aprobaciones (`ApprovalRequest`, `ApprovalDecision`, `ApprovalStatus`, `ApprovalPolicy`). Configurar el barrel export desde `@it-agents/shared` para incluir todos los tipos.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `packages/shared/src/__tests__/metric-types.test.ts` - crea MetricBatch con diferentes MetricType, verifica que el tipo generico funciona |
| RED 2 | Escribir test: `packages/shared/src/__tests__/approval-types.test.ts` - crea ApprovalRequest, verifica que ApprovalStatus es union type restrictivo |
| GREEN | Implementar tipos, actualizar barrel exports en index.ts |
| REFACTOR | Verificar coherencia entre tipos (ej: `agent_id` es del mismo tipo en todos los payloads) |

#### Tests Automaticos
- `pnpm typecheck` -> sin errores en todos los packages
- `pnpm --filter @it-agents/shared test` -> todos los tests de tipos pasan
- Import completo desde `@it-agents/shared` en agent y cloud-api -> compila

#### Tests Manuales
- Verificar que la documentacion JSDoc aparece en el IDE al hacer hover sobre un tipo

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-002-T2-metric-approval-types` desde `feature/HIST-002-shared-types`
2. **Usar skill `/brainstorming`** -> explorar estructura de tipos de metricas
3. **Entrar en plan mode** -> revisar diseno funcional seccion 5 (metricas) y 3 (approvals)
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-002-shared-types`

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
