# HIST-041: Flujo completo de diagnostico en dashboard

> **Estado**: Pendiente de sprint planning
> **Fase**: 7 - Diagnostico IA
> **Depende de**: [HIST-039](./HIST-039-integracion-azure-openai.md), [HIST-040](./HIST-040-recoleccion-contexto-diagnostico.md), [HIST-030](./HIST-030-detalle-agent-metricas.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** solicitar y ver diagnosticos IA desde el dashboard **para** entender la causa raiz de problemas y ejecutar acciones recomendadas con un flujo guiado

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield - monorepo pnpm. Tras HIST-039 el cloud puede enviar contexto a Azure OpenAI y recibir diagnosticos estructurados. Tras HIST-040 el cloud puede recolectar snapshots del agent bajo demanda. Tras HIST-030 existe la pagina de detalle del agent con metricas. Falta la interfaz de usuario que conecte todo: el operador solicita un diagnostico, ve el analisis, y puede actuar sobre las recomendaciones.

### Objetivo
Implementar el flujo completo de diagnostico en el dashboard:
1. Boton "Diagnosticar" en la pagina de detalle del agent y en las alertas
2. Vista de progreso mientras se recolecta contexto y se analiza
3. Vista de resultados con root cause, acciones recomendadas y nivel de confianza
4. El operador puede aceptar (ejecutar accion), modificar (editar comando) o descartar la recomendacion
5. Si acepta, el flujo continua como un comando normal (con aprobacion si aplica segun politica del tenant)
6. Historial de diagnosticos por agent visible en la pagina de detalle

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Operador en detalle de agent          Operador en lista de alertas
      |                                       |
  Click "Diagnosticar"                 Click "Diagnosticar"
      |                                en una alerta activa
      └──────────────┬─────────────────────────┘
                     |
            POST /agents/:id/diagnostics
            (body: { alert_id? })
                     |
              ┌──────┴──────┐
              │  Estado UI: │
              │  "loading"  │
              │  Stepper:   │
              │  1. Recolectando contexto...
              │  2. Analizando con IA...
              └──────┬──────┘
                     |
            Cloud ejecuta HIST-039 + HIST-040
                     |
              ┌──────┴──────┐
              │  Estado UI: │
              │  "results"  │
              │             │
              │ Root Cause  │
              │ [card]      │
              │             │
              │ Acciones    │
              │ Recomendadas│
              │ [lista]     │
              │             │
              │ Confianza   │
              │ [badge]     │
              └──────┬──────┘
                     |
         Operador elige por cada accion:
         ┌───────────┼───────────────┐
      Aceptar    Modificar      Descartar
         |          |               |
    POST /agents   Modal         Loguear
    /:id/commands  editar        como
    con comando    comando       descartado
    de la accion   -> Aceptar
         |          |
         └────┬─────┘
              |
    [Politica requiere aprobacion?]
         |            |
        SI           NO
         |            |
    Flujo normal  Ejecutar
    de approval   directamente
    (HIST-036)
```

**API endpoints nuevos:**
```
POST   /agents/:id/diagnostics         -> Inicia diagnostico, retorna diagnostic_id
GET    /agents/:id/diagnostics          -> Lista diagnosticos del agent
GET    /diagnostics/:id                 -> Detalle de un diagnostico
PATCH  /diagnostics/:id/actions/:idx    -> Actualizar estado de accion (accepted/modified/dismissed)
```

**Estructura de ficheros:**
```
packages/dashboard/src/
├── pages/
│   └── diagnostics/
│       ├── DiagnosticPage.tsx            # Pagina de diagnostico (loading/results/error)
│       └── components/
│           ├── DiagnosticTriggerButton.tsx  # Boton "Diagnosticar" reutilizable
│           ├── DiagnosticProgress.tsx       # Stepper de progreso
│           ├── DiagnosticResults.tsx        # Vista de resultados completa
│           ├── RootCauseCard.tsx            # Card de root cause con confianza
│           ├── ActionCard.tsx              # Card de accion recomendada
│           ├── ActionModifyModal.tsx       # Modal para modificar comando
│           └── DiagnosticHistory.tsx       # Lista de diagnosticos previos
├── hooks/
│   └── useDiagnostic.ts                  # Hook para API de diagnosticos
├── services/
│   └── diagnostics-api.ts               # Llamadas API de diagnosticos
└── __tests__/
    └── pages/
        └── diagnostics/
            ├── DiagnosticPage.test.tsx
            ├── DiagnosticTriggerButton.test.tsx
            ├── DiagnosticResults.test.tsx
            ├── RootCauseCard.test.tsx
            ├── ActionCard.test.tsx
            └── ActionModifyModal.test.tsx

packages/cloud-api/src/
├── routes/
│   └── diagnostics.ts                    # Endpoints REST de diagnosticos
├── services/
│   └── diagnostics/
│       └── diagnostic-orchestrator.ts    # Orquesta recoleccion + analisis + persistencia
├── db/
│   └── migrations/
│       └── XXX_create_diagnostics.sql    # Tabla diagnostics y diagnostic_actions
└── __tests__/
    └── routes/
        └── diagnostics.test.ts
    └── services/
        └── diagnostics/
            └── diagnostic-orchestrator.test.ts
```

</details>

---

## Fuera de Alcance

- Diagnosticos automaticos disparados por alertas sin intervencion (fase futura)
- Diagnosticos programados via cron (fase futura)
- Feedback post-resolucion y aprendizaje (HIST-042)
- Notificaciones push/email cuando un diagnostico completa
- Comparacion side-by-side de multiples diagnosticos
- Export de diagnosticos a PDF

---

## Acceptance Criteria

- [ ] Boton "Diagnosticar" visible en la pagina de detalle del agent (HIST-030) cuando el agent esta online
- [ ] Boton "Diagnosticar" visible en cada alerta activa de la lista de alertas
- [ ] Al pulsar "Diagnosticar": muestra stepper de progreso con pasos "Recolectando contexto" y "Analizando con IA"
- [ ] Al completar: muestra vista de resultados con root cause (summary + details), nivel de confianza (badge visual), y lista de acciones recomendadas
- [ ] Cada accion recomendada muestra: descripcion, comando (si aplica), risk level (badge de color), resultado esperado
- [ ] Operador puede aceptar una accion recomendada: inicia flujo de comando normal (POST /agents/:id/commands)
- [ ] Operador puede modificar una accion: modal de edicion del comando, tras confirmar inicia flujo de comando
- [ ] Operador puede descartar una accion: se registra como descartada en el diagnostico
- [ ] Si la accion aceptada requiere aprobacion segun politica del tenant: redirige al flujo de approval existente (HIST-036/037)
- [ ] Historial de diagnosticos visible en la pagina de detalle del agent (lista con fecha, trigger, estado, confianza)
- [ ] API: POST /agents/:id/diagnostics retorna diagnostic_id y estado 202 (asincrono)
- [ ] API: GET /agents/:id/diagnostics retorna lista paginada de diagnosticos del agent
- [ ] API: GET /diagnostics/:id retorna detalle completo del diagnostico
- [ ] Estado del diagnostico en BD: pending, analyzing, completed, failed, timeout
- [ ] Boton "Diagnosticar" deshabilitado si el agent esta offline (tooltip explicativo)
- [ ] Boton "Diagnosticar" deshabilitado si ya hay un diagnostico en curso para ese agent

---

## Notas de Interface Design

### Jerarquia de Informacion

1. **Nivel primario**: Root cause summary + badge de confianza - lo primero que ve el operador
2. **Nivel secundario**: Acciones recomendadas ordenadas por prioridad - lista accionable
3. **Nivel terciario**: Detalles expandibles (root cause details, related patterns, datos del snapshot)
4. **Nivel contextual**: Historial de diagnosticos previos del mismo agent

### Estados de UI

| Estado | Visual | Interacciones |
|--------|--------|---------------|
| `idle` | Boton "Diagnosticar" visible | Click inicia diagnostico |
| `loading` | Stepper con spinner en paso actual | Boton deshabilitado, no cancelable |
| `results` | Card root cause + lista acciones | Aceptar/Modificar/Descartar por accion |
| `error` | Banner de error con motivo | Boton "Reintentar" |
| `timeout` | Banner "Agent no respondio" | Boton "Reintentar" |
| `offline` | Boton deshabilitado con tooltip | Ninguna (tooltip explica por que) |
| `in-progress` | Boton deshabilitado "Diagnostico en curso" | Ninguna, link al diagnostico activo |

### Componentes Clave

- **DiagnosticTriggerButton**: Boton reutilizable que verifica estado del agent y diagnosticos en curso antes de permitir click. Usado en detalle de agent y en alertas.
- **DiagnosticProgress**: Stepper de 2 pasos con spinner animado. Paso 1: "Recolectando datos del servidor" (icono servidor). Paso 2: "Analizando con inteligencia artificial" (icono cerebro). Transicion automatica entre pasos basada en estado del backend.
- **RootCauseCard**: Card destacada con summary en texto grande, badge de confianza (verde >0.8, amarillo 0.5-0.8, rojo <0.5), details en texto colapsable.
- **ActionCard**: Card por accion con risk level badge (colores: low=verde, medium=amarillo, high=naranja, critical=rojo), comando en monospace, tres botones de accion (aceptar, modificar, descartar). Las acciones criticas muestran warning visual adicional.
- **ActionModifyModal**: Modal con textarea pre-rellena con el comando original, campo de texto para justificacion de la modificacion, botones confirmar/cancelar.
- **DiagnosticHistory**: Tabla compacta con columnas: fecha, trigger (manual/alerta), estado (badge), confianza, link a detalle. Paginacion client-side (max 20 por pagina).

### Interacciones

- **Polling**: Mientras el diagnostico esta en estado `pending` o `analyzing`, el dashboard hace polling cada 2s al endpoint GET /diagnostics/:id para actualizar el stepper.
- **Transicion a resultados**: Cuando el estado cambia a `completed`, la vista transiciona automaticamente del stepper a los resultados con animacion suave.
- **Aceptar accion**: Click en "Aceptar" -> confirmacion inline ("Ejecutar este comando?") -> si confirma, POST al endpoint de comandos con source: "diagnostic".
- **Modificar accion**: Click en "Modificar" -> abre modal -> editar comando -> confirmar -> POST al endpoint de comandos con source: "diagnostic_modified".
- **Descartar accion**: Click en "Descartar" -> PATCH al endpoint de acciones con status: "dismissed" -> accion se atenua visualmente.

### Workflow de Interface Design

Antes de implementar la UI:
1. Leer `.interface-design/system.md` para directrices de diseno del sistema
2. Invocar `/interface-design:critique` para validar la propuesta de UI

---

## Notas Tecnicas

- **Tabla diagnostics**: `id`, `agent_id`, `tenant_id`, `alert_id` (nullable), `trigger` (manual/alert), `status`, `context_snapshot` (JSONB), `ai_response` (JSONB), `created_at`, `completed_at`. RLS con FORCE.
- **Tabla diagnostic_actions**: `id`, `diagnostic_id`, `tenant_id`, `order`, `description`, `command`, `risk_level`, `expected_outcome`, `status` (pending/accepted/modified/dismissed/executed), `modified_command` (nullable), `command_id` (FK nullable a commands), `decided_at`. RLS con FORCE.
- **Diagnostic Orchestrator**: Servicio en cloud-api que coordina el flujo completo: 1) crear registro en BD con status=pending, 2) recolectar contexto (HIST-040), 3) actualizar status=analyzing, 4) enviar a OpenAI (HIST-039), 5) actualizar status=completed con resultado, 6) si falla, status=failed.
- **Concurrencia**: Solo un diagnostico activo por agent a la vez. Check con `SELECT ... WHERE agent_id = $1 AND status IN ('pending', 'analyzing') FOR UPDATE SKIP LOCKED`.
- **Source tracking en comandos**: Cuando una accion se ejecuta desde un diagnostico, el comando creado debe tener `source: 'diagnostic'` y `diagnostic_action_id` para trazabilidad.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/src/pages/diagnostics/DiagnosticPage.tsx` [POR CREAR] | CREAR | Pagina principal de diagnostico (loading/results/error) |
| `packages/dashboard/src/pages/diagnostics/components/DiagnosticTriggerButton.tsx` [POR CREAR] | CREAR | Boton reutilizable "Diagnosticar" |
| `packages/dashboard/src/pages/diagnostics/components/DiagnosticProgress.tsx` [POR CREAR] | CREAR | Stepper de progreso con 2 pasos |
| `packages/dashboard/src/pages/diagnostics/components/DiagnosticResults.tsx` [POR CREAR] | CREAR | Vista de resultados completa |
| `packages/dashboard/src/pages/diagnostics/components/RootCauseCard.tsx` [POR CREAR] | CREAR | Card de root cause con badge de confianza |
| `packages/dashboard/src/pages/diagnostics/components/ActionCard.tsx` [POR CREAR] | CREAR | Card de accion recomendada con botones |
| `packages/dashboard/src/pages/diagnostics/components/ActionModifyModal.tsx` [POR CREAR] | CREAR | Modal para editar comando antes de ejecutar |
| `packages/dashboard/src/pages/diagnostics/components/DiagnosticHistory.tsx` [POR CREAR] | CREAR | Lista de diagnosticos previos del agent |
| `packages/dashboard/src/hooks/useDiagnostic.ts` [POR CREAR] | CREAR | Hook React para API de diagnosticos con polling |
| `packages/dashboard/src/services/diagnostics-api.ts` [POR CREAR] | CREAR | Funciones de llamadas API de diagnosticos |
| `packages/cloud-api/src/routes/diagnostics.ts` [POR CREAR] | CREAR | Endpoints REST de diagnosticos |
| `packages/cloud-api/src/services/diagnostics/diagnostic-orchestrator.ts` [POR CREAR] | CREAR | Orquesta recoleccion + analisis + persistencia |
| `packages/cloud-api/src/db/migrations/XXX_create_diagnostics.sql` [POR CREAR] | CREAR | Tablas diagnostics y diagnostic_actions con RLS |
| `packages/dashboard/src/__tests__/pages/diagnostics/DiagnosticPage.test.tsx` [POR CREAR] | CREAR | Tests de la pagina de diagnostico |
| `packages/dashboard/src/__tests__/pages/diagnostics/DiagnosticTriggerButton.test.tsx` [POR CREAR] | CREAR | Tests del boton trigger |
| `packages/dashboard/src/__tests__/pages/diagnostics/DiagnosticResults.test.tsx` [POR CREAR] | CREAR | Tests de la vista de resultados |
| `packages/dashboard/src/__tests__/pages/diagnostics/RootCauseCard.test.tsx` [POR CREAR] | CREAR | Tests del root cause card |
| `packages/dashboard/src/__tests__/pages/diagnostics/ActionCard.test.tsx` [POR CREAR] | CREAR | Tests del action card |
| `packages/dashboard/src/__tests__/pages/diagnostics/ActionModifyModal.test.tsx` [POR CREAR] | CREAR | Tests del modal de modificacion |
| `packages/cloud-api/src/__tests__/routes/diagnostics.test.ts` [POR CREAR] | CREAR | Tests de endpoints REST |
| `packages/cloud-api/src/__tests__/services/diagnostics/diagnostic-orchestrator.test.ts` [POR CREAR] | CREAR | Tests del orchestrator |
| `packages/shared/src/types/diagnostics.ts` | MODIFICAR | Anadir tipos de estado, acciones UI |
| Pagina de detalle de agent (HIST-030) | MODIFICAR | Integrar DiagnosticTriggerButton y DiagnosticHistory |
| Pagina/componente de alertas (HIST-025) | MODIFICAR | Integrar DiagnosticTriggerButton en cada alerta activa |

</details>

---

## Tareas

### Tarea 1: Crear tabla de diagnosticos y endpoints API en cloud-api

**Bloqueada por**: ninguna (HIST-039, HIST-040, HIST-030 deben estar completadas)

#### Branch Strategy
```
feature/HIST-041-diagnostic-dashboard                <- branch de la HU
 └── feature/HIST-041-T1-api-diagnostics             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la migracion SQL para las tablas `diagnostics` y `diagnostic_actions` con RLS+FORCE. Implementar los endpoints REST: POST /agents/:id/diagnostics (inicia diagnostico), GET /agents/:id/diagnostics (lista), GET /diagnostics/:id (detalle), PATCH /diagnostics/:id/actions/:idx (actualizar accion). Implementar el `diagnostic-orchestrator.ts` que coordina recoleccion (HIST-040), analisis (HIST-039) y persistencia.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `diagnostics.test.ts` - POST /agents/:id/diagnostics con agent online -> retorna 202 con diagnostic_id |
| RED 2 | Escribir test: POST /agents/:id/diagnostics con agent offline -> retorna 409 "agent offline" |
| RED 3 | Escribir test: POST /agents/:id/diagnostics con diagnostico ya en curso -> retorna 409 "diagnostic in progress" |
| RED 4 | Escribir test: GET /diagnostics/:id con diagnostico completado -> retorna diagnostico completo con acciones |
| RED 5 | Escribir test: PATCH /diagnostics/:id/actions/:idx con status "accepted" -> actualiza accion, retorna 200 |
| RED 6 | Escribir test: `diagnostic-orchestrator.test.ts` - `run(agentId, alertId?)` -> ejecuta secuencia completa: collect context -> analyze -> persist |
| RED 7 | Escribir test: orchestrator con timeout en recoleccion -> diagnostico con status "failed" y motivo |
| GREEN | Implementar migracion, endpoints y orchestrator |
| REFACTOR | Extraer validaciones a middleware, mejorar tipado de respuestas |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "diagnostics"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- POST diagnostico con agent online -> polling hasta completado -> GET detalle con resultado
- POST diagnostico con agent offline -> 409 inmediato

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-041-T1-api-diagnostics` desde `feature/HIST-041-diagnostic-dashboard`
2. **Usar skill `/brainstorming`** -> explorar esquema de tablas, orchestrator pattern, endpoints
3. **Entrar en plan mode** -> disenar API, migraciones, orchestrator
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-041-diagnostic-dashboard`

---

### Tarea 2: Implementar componentes de UI del diagnostico

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-041-diagnostic-dashboard                     <- branch de la HU
 └── feature/HIST-041-T2-diagnostic-ui                    <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear los componentes React de la UI de diagnostico: `DiagnosticTriggerButton` (boton reutilizable), `DiagnosticProgress` (stepper de progreso), `RootCauseCard` (root cause con confianza), `ActionCard` (accion recomendada con botones), `ActionModifyModal` (modal de edicion). Crear el hook `useDiagnostic` con polling cada 2s y transiciones de estado.

**IMPORTANTE - Antes de implementar:**
1. Leer `.interface-design/system.md` para directrices de diseno
2. Invocar `/interface-design:critique` para validar propuesta de componentes

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `DiagnosticTriggerButton.test.tsx` - renderiza boton habilitado cuando agent esta online y sin diagnostico en curso |
| RED 2 | Escribir test: `DiagnosticTriggerButton.test.tsx` - renderiza boton deshabilitado con tooltip cuando agent esta offline |
| RED 3 | Escribir test: `DiagnosticProgress.test.tsx` - renderiza stepper con paso 1 activo cuando status = "pending" |
| RED 4 | Escribir test: `DiagnosticProgress.test.tsx` - renderiza stepper con paso 2 activo cuando status = "analyzing" |
| RED 5 | Escribir test: `RootCauseCard.test.tsx` - renderiza summary, details y badge de confianza verde (>0.8) |
| RED 6 | Escribir test: `RootCauseCard.test.tsx` - renderiza badge rojo cuando confianza < 0.5 |
| RED 7 | Escribir test: `ActionCard.test.tsx` - renderiza accion con botones aceptar/modificar/descartar y badge de risk level |
| RED 8 | Escribir test: `ActionCard.test.tsx` - click en "Aceptar" muestra confirmacion inline |
| RED 9 | Escribir test: `ActionModifyModal.test.tsx` - renderiza modal con comando pre-relleno, textarea editable |
| RED 10 | Escribir test: `ActionModifyModal.test.tsx` - confirmar modificacion llama callback con comando editado |
| GREEN | Implementar todos los componentes |
| REFACTOR | Verificar accesibilidad (aria labels, keyboard nav), extraer estilos compartidos |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "Diagnostic"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a detalle de agent online -> boton "Diagnosticar" visible
- Click en boton -> stepper aparece con animacion
- Mock de resultado -> vista de resultados con acciones

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-041-T2-diagnostic-ui` desde `feature/HIST-041-diagnostic-dashboard`
2. **Leer** `.interface-design/system.md` para directrices del sistema de diseno
3. **Invocar** `/interface-design:critique` para validar la propuesta de componentes
4. **Usar skill `/brainstorming`** -> explorar layout de componentes, estados de UI
5. **Entrar en plan mode** -> disenar componentes, props, estados
6. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
7. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-041-diagnostic-dashboard`

---

### Tarea 3: Integrar pagina de diagnostico y flujo completo

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-041-diagnostic-dashboard                     <- branch de la HU
 └── feature/HIST-041-T3-integration                      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `DiagnosticPage.tsx` que compone todos los componentes y gestiona el flujo completo. Crear `DiagnosticHistory.tsx` para la lista de diagnosticos previos. Integrar `DiagnosticTriggerButton` en la pagina de detalle del agent (HIST-030) y en la lista de alertas. Crear la ruta de navegacion. Conectar la aceptacion de acciones con el endpoint de comandos existente (POST /agents/:id/commands). Integrar con el flujo de aprobacion si aplica.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `DiagnosticPage.test.tsx` - renderiza stepper cuando diagnostico esta en estado "pending" |
| RED 2 | Escribir test: `DiagnosticPage.test.tsx` - transiciona de stepper a resultados cuando polling retorna "completed" |
| RED 3 | Escribir test: `DiagnosticPage.test.tsx` - muestra error banner cuando diagnostico falla |
| RED 4 | Escribir test: aceptar accion -> llama POST /agents/:id/commands con source "diagnostic" |
| RED 5 | Escribir test: aceptar accion con risk_level "high" y politica "critical-only" -> redirige a flujo de aprobacion |
| RED 6 | Escribir test: `DiagnosticHistory.test.tsx` - renderiza lista paginada de diagnosticos previos |
| RED 7 | Escribir test: boton "Diagnosticar" integrado en pagina de detalle de agent -> click navega a DiagnosticPage |
| GREEN | Implementar DiagnosticPage, DiagnosticHistory, integracion con detalle de agent y alertas |
| REFACTOR | Verificar flujo E2E, mejorar transiciones, cleanup de polling en unmount |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "DiagnosticPage\|DiagnosticHistory"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Flujo E2E: detalle agent -> diagnosticar -> ver progreso -> ver resultados -> aceptar accion -> comando enviado
- Flujo desde alerta: alertas -> diagnosticar en alerta -> ver resultados
- Historial: detalle agent -> seccion diagnosticos -> ver lista -> click en uno -> ver detalle

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-041-T3-integration` desde `feature/HIST-041-diagnostic-dashboard`
2. **Usar skill `/brainstorming`** -> explorar integracion de flujos, routing, estado global
3. **Entrar en plan mode** -> disenar composicion de pagina, integracion con flujos existentes
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-041-diagnostic-dashboard`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de UI | Leer `.interface-design/system.md` | Directrices de diseno del sistema |
| Antes de UI | `/interface-design:critique` | Validar propuesta de componentes |
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
