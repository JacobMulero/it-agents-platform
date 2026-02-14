# HIST-037: Pagina de aprobaciones en dashboard

> **Estado**: Pendiente de sprint planning
> **Fase**: 6 - Human-in-the-loop
> **Depende de**: [HIST-029](./HIST-029-websocket-realtime.md), [HIST-036](./HIST-036-flujo-aprobacion.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** ver y gestionar solicitudes de aprobacion **para** autorizar o rechazar acciones de los agents

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-029 el dashboard tiene conexion WebSocket para updates en tiempo real, incluyendo el evento `approval_requested`. Tras HIST-036 el flujo completo de aprobacion funciona entre agent y cloud via API. El dashboard necesita una pagina dedicada para que los operadores gestionen las solicitudes de aprobacion.

### Objetivo
Crear la pagina `/approvals` en el dashboard React con:
- Lista de solicitudes pendientes ordenadas por prioridad (risk_level DESC, created_at ASC)
- Vista de detalle con informacion completa del contexto de la solicitud
- Botones de approve/reject con comentario opcional
- Bulk actions para aprobar/rechazar multiples solicitudes
- Historial de decisiones pasadas con filtros
- Actualizaciones en tiempo real via WebSocket (nuevas solicitudes, expirations)
- Badge de notificacion en la navegacion con el count de pendientes

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo del operador en la pagina de aprobaciones:**
```
Operador navega a /approvals
        |
  GET /api/approval-requests?status=pending
        |
  Muestra lista de pendientes
  (ordenada por risk_level DESC, created_at ASC)
        |
  ┌─────────────────────────────────────┐
  │ WebSocket: nuevas solicitudes       │
  │ aparecen en la lista en tiempo real │
  │ con animacion de highlight          │
  └──────────────┬──────────────────────┘
                 |
  Operador selecciona una solicitud
        |
  Muestra detalle: agent, accion, contexto,
  risk level, tiempo restante (countdown)
        |
  Operador decide:
    ├── Approve (con comentario opcional)
    │     |
    │   PUT /api/approval-requests/:id/decide
    │   { decision: 'approved', comment: '...' }
    │     |
    │   Solicitud se mueve a historial
    │
    ├── Reject (con comentario opcional)
    │     |
    │   PUT /api/approval-requests/:id/decide
    │   { decision: 'rejected', comment: '...' }
    │     |
    │   Solicitud se mueve a historial
    │
    └── Bulk action (seleccionar multiples)
          |
        Confirmacion: "Aprobar 5 solicitudes?"
          |
        PUT /api/approval-requests/bulk-decide
        { ids: [...], decision: 'approved' }
```

**Tabs de la pagina:**
```
┌──────────────────────────────────────────────┐
│  [Pendientes (12)]  |  [Historial]           │
├──────────────────────────────────────────────┤
│                                              │
│  Tab Pendientes:                             │
│  - Lista con risk_level badge (color)        │
│  - Countdown del tiempo restante             │
│  - Checkbox para bulk select                 │
│  - Click abre detalle lateral/modal          │
│                                              │
│  Tab Historial:                              │
│  - Lista con filtros: fecha, agent, decision │
│  - Quien aprobo/rechazo y cuando             │
│  - Busqueda por accion                       │
│                                              │
└──────────────────────────────────────────────┘
```

**Estructura de ficheros:**
```
packages/dashboard/src/
├── pages/
│   └── approvals/
│       ├── ApprovalsPage.tsx                     # Pagina principal con tabs
│       ├── PendingApprovalsList.tsx              # Lista de pendientes
│       ├── ApprovalDetail.tsx                    # Detalle de solicitud
│       ├── ApprovalHistoryList.tsx               # Historial con filtros
│       ├── BulkActionsBar.tsx                    # Barra de acciones bulk
│       └── ApprovalCountdown.tsx                # Countdown de tiempo restante
├── components/
│   └── approvals/
│       ├── RiskLevelBadge.tsx                   # Badge de color por risk level
│       ├── ApprovalDecisionDialog.tsx           # Dialog para comentario
│       └── BulkConfirmDialog.tsx                # Dialog de confirmacion bulk
├── hooks/
│   ├── useApprovalRequests.ts                   # Hook para fetch + WebSocket updates
│   ├── useApprovalDecision.ts                   # Hook para approve/reject
│   └── usePendingCount.ts                       # Hook para badge de navegacion
├── api/
│   └── approval-requests.api.ts                 # Llamadas a la API
└── __tests__/
    ├── pages/
    │   └── approvals/
    │       ├── ApprovalsPage.test.tsx
    │       ├── PendingApprovalsList.test.tsx
    │       └── ApprovalDetail.test.tsx
    ├── hooks/
    │   ├── useApprovalRequests.test.ts
    │   └── useApprovalDecision.test.ts
    └── components/
        └── approvals/
            ├── RiskLevelBadge.test.tsx
            └── ApprovalCountdown.test.tsx
```

</details>

---

## Notas de Interface Design

### Jerarquia de Informacion

1. **Nivel 1 - Vista rapida (lista)**: Risk level badge (color), nombre del agent, accion resumida, tiempo restante (countdown), checkbox para bulk
2. **Nivel 2 - Vista detalle (panel lateral o modal)**: Informacion completa del agent (hostname, IP, OS), accion completa, contexto (trigger, datos relacionados), risk level con explicacion, countdown con barra de progreso, botones de accion
3. **Nivel 3 - Historial**: Decision tomada, por quien, cuando, comentario, solicitud original colapsable

### Estados de UI

- **Estado vacio (zero-state)**: "No hay solicitudes pendientes. Los agents estan operando de forma autonoma o no hay acciones que requieran aprobacion." Icono ilustrativo (check/shield). No mostrar acciones innecesarias.
- **Estado cargando**: Skeleton loader en la lista (3-5 filas skeleton). No bloquear la navegacion entre tabs.
- **Estado error**: Banner de error con boton de reintentar. Si el error es de red, mostrar indicador de "offline" con polling de reconexion. No borrar datos ya cargados.
- **Estado saturado (>50 pendientes)**: Agrupar por risk_level con contadores por grupo. Mostrar aviso: "Hay muchas solicitudes pendientes. Considera usar acciones en lote." Habilitar paginacion o scroll infinito.
- **Estado tiempo real**: Nuevas solicitudes aparecen con highlight transitorio (2-3s) en la parte superior de la lista. Solicitudes que expiran se mueven a historial con animacion de fadeout. Badge en navegacion se actualiza automaticamente.

### Componentes Clave

- **RiskLevelBadge**: Badge con color semantico (low=green, medium=yellow, high=orange, critical=red). Accesible: incluir texto ademas de color.
- **ApprovalCountdown**: Muestra tiempo restante con formato inteligente: ">1h" -> "45 min" -> "5:23" -> "0:30" (parpadea). Barra de progreso visual que se reduce. Cuando llega a 0, se marca como expired automaticamente en la UI.
- **ApprovalDecisionDialog**: Modal/dialog que muestra resumen de la solicitud, textarea para comentario (opcional), botones Approve (verde) y Reject (rojo). Si es bulk, muestra resumen de las N solicitudes seleccionadas.
- **PendingApprovalsList**: Tabla/lista con checkbox, risk badge, agent name, action (truncada), countdown. Sorteable por risk_level y created_at. Filtrable por risk_level.

### Interacciones

- **Click en fila**: Abre panel de detalle lateral (no navega a otra pagina) para no perder contexto de la lista
- **Approve/Reject inline**: Botones visibles en hover sobre la fila para decision rapida sin abrir detalle
- **Bulk select**: Checkbox en cada fila + "Select all visible" en header. Al seleccionar, aparece barra sticky en la parte inferior con acciones bulk y contador
- **Tab switching**: Mantener estado de scroll y seleccion al cambiar entre Pendientes e Historial
- **Keyboard shortcuts**: `a` para approve, `r` para reject (cuando hay una solicitud seleccionada/enfocada). `Escape` para cerrar detalle
- **Notificacion sonora**: Opcion (desactivable) de sonido al recibir solicitud con risk_level `critical`

---

## Fuera de Alcance

- Configuracion de politicas de aprobacion en el dashboard (HIST-048)
- Notificaciones push/email/Slack (fase futura)
- Aprobacion desde dispositivo movil con app nativa
- Filtros avanzados (por comando regex, por hora del dia)
- Export de historial a CSV
- Graficas de tendencias de aprobaciones

---

## Acceptance Criteria

- [ ] Pagina `/approvals` accesible desde la navegacion principal del dashboard
- [ ] Tab "Pendientes" muestra solicitudes con status `pending` ordenadas por risk_level DESC y created_at ASC
- [ ] Cada solicitud muestra: risk level badge (color), nombre del agent, accion (truncada), tiempo restante (countdown)
- [ ] Click en solicitud abre panel de detalle con: agent (nombre, hostname, IP, OS), accion completa, contexto (trigger, datos relacionados), risk level, countdown con barra de progreso
- [ ] Botones Approve y Reject con dialog para comentario opcional
- [ ] Al aprobar/rechazar, la solicitud desaparece de la lista de pendientes
- [ ] Bulk select con checkboxes y barra de acciones bulk (approve/reject N seleccionadas)
- [ ] Bulk actions requieren confirmacion ("Aprobar 5 solicitudes?")
- [ ] Tab "Historial" muestra decisiones pasadas con filtros por: fecha, agent, decision (approved/rejected/expired)
- [ ] Historial muestra: quien decidio, cuando, la solicitud original, el comentario
- [ ] WebSocket: nuevas solicitudes aparecen en la lista en tiempo real con highlight
- [ ] WebSocket: solicitudes que expiran se actualizan automaticamente en la UI
- [ ] Badge en la navegacion muestra el count de solicitudes pendientes (actualizado en tiempo real)
- [ ] Estado vacio: mensaje amigable cuando no hay solicitudes pendientes
- [ ] Estado cargando: skeleton loaders en la lista
- [ ] Estado error: banner con boton de reintentar
- [ ] Responsive: usable en pantallas >= 768px
- [ ] Accesibilidad: risk level badges tienen texto alternativo, no solo color

---

## Notas Tecnicas

- **Framework UI**: Usar la libreria de componentes que se haya elegido en HIST-027 (ej: shadcn/ui, Ant Design, MUI). No introducir una libreria diferente.

- **Hooks pattern**: Separar logica de datos (hooks) de presentacion (componentes). `useApprovalRequests` combina el fetch inicial (REST) con updates en tiempo real (WebSocket) usando un reducer o state manager.

- **Optimistic updates**: Al aprobar/rechazar, mover la solicitud a historial inmediatamente (optimistic) y revertir si la API falla. Esto da sensacion de rapidez.

- **Countdown precision**: Usar `requestAnimationFrame` o un interval de 1 segundo para actualizar los countdowns. No recalcular en cada render (performance). Memoizar los componentes de la lista.

- **Paginacion de historial**: Implementar cursor-based pagination para el historial (no offset-based) para evitar problemas con datos que cambian frecuentemente.

- **WebSocket events esperados:**
  - `approval_requested` -> anadir a lista de pendientes
  - `approval_decided` -> mover de pendientes a historial
  - `approval_expired` -> mover de pendientes a historial con status expired

- **Endpoint API esperado (HIST-036):**
  - `GET /api/approval-requests?status=pending&page=...` -> lista paginada
  - `GET /api/approval-requests?status=approved,rejected,expired&from=...&to=...` -> historial
  - `PUT /api/approval-requests/:id/decide` -> aprobar/rechazar
  - `PUT /api/approval-requests/bulk-decide` -> bulk approve/reject

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/src/pages/approvals/ApprovalsPage.tsx` [POR CREAR] | CREAR | Pagina principal con tabs Pendientes/Historial |
| `packages/dashboard/src/pages/approvals/PendingApprovalsList.tsx` [POR CREAR] | CREAR | Lista de solicitudes pendientes |
| `packages/dashboard/src/pages/approvals/ApprovalDetail.tsx` [POR CREAR] | CREAR | Panel de detalle lateral |
| `packages/dashboard/src/pages/approvals/ApprovalHistoryList.tsx` [POR CREAR] | CREAR | Historial con filtros |
| `packages/dashboard/src/pages/approvals/BulkActionsBar.tsx` [POR CREAR] | CREAR | Barra de acciones bulk |
| `packages/dashboard/src/pages/approvals/ApprovalCountdown.tsx` [POR CREAR] | CREAR | Countdown de tiempo restante |
| `packages/dashboard/src/components/approvals/RiskLevelBadge.tsx` [POR CREAR] | CREAR | Badge de color por risk level |
| `packages/dashboard/src/components/approvals/ApprovalDecisionDialog.tsx` [POR CREAR] | CREAR | Dialog para approve/reject con comentario |
| `packages/dashboard/src/components/approvals/BulkConfirmDialog.tsx` [POR CREAR] | CREAR | Dialog de confirmacion bulk |
| `packages/dashboard/src/hooks/useApprovalRequests.ts` [POR CREAR] | CREAR | Hook: fetch + WebSocket updates |
| `packages/dashboard/src/hooks/useApprovalDecision.ts` [POR CREAR] | CREAR | Hook: approve/reject con optimistic update |
| `packages/dashboard/src/hooks/usePendingCount.ts` [POR CREAR] | CREAR | Hook: count de pendientes para badge |
| `packages/dashboard/src/api/approval-requests.api.ts` [POR CREAR] | CREAR | Funciones de llamada a API |
| `packages/dashboard/src/__tests__/pages/approvals/ApprovalsPage.test.tsx` [POR CREAR] | CREAR | Tests de la pagina principal |
| `packages/dashboard/src/__tests__/pages/approvals/PendingApprovalsList.test.tsx` [POR CREAR] | CREAR | Tests de la lista de pendientes |
| `packages/dashboard/src/__tests__/pages/approvals/ApprovalDetail.test.tsx` [POR CREAR] | CREAR | Tests del detalle |
| `packages/dashboard/src/__tests__/hooks/useApprovalRequests.test.ts` [POR CREAR] | CREAR | Tests del hook de datos |
| `packages/dashboard/src/__tests__/hooks/useApprovalDecision.test.ts` [POR CREAR] | CREAR | Tests del hook de decision |
| `packages/dashboard/src/__tests__/components/approvals/RiskLevelBadge.test.tsx` [POR CREAR] | CREAR | Tests del badge |
| `packages/dashboard/src/__tests__/components/approvals/ApprovalCountdown.test.tsx` [POR CREAR] | CREAR | Tests del countdown |
| `packages/dashboard/src/layouts/MainLayout.tsx` [MODIFICAR] | MODIFICAR | Anadir link a /approvals en navegacion + badge |
| `packages/dashboard/src/router.tsx` [MODIFICAR] | MODIFICAR | Anadir ruta /approvals |

</details>

---

## Tareas

### Tarea 1: Implementar hooks y API layer para approval requests

**Bloqueada por**: ninguna (HIST-029 y HIST-036 deben estar completadas)

#### Branch Strategy
```
feature/HIST-037-approvals-page                   <- branch de la HU
 └── feature/HIST-037-T1-hooks-api                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `approval-requests.api.ts` con funciones para llamar a la API REST (fetchPending, fetchHistory, decide, bulkDecide). Crear `useApprovalRequests.ts` que combina fetch REST con updates WebSocket usando un reducer. Crear `useApprovalDecision.ts` con optimistic updates. Crear `usePendingCount.ts` para el badge de navegacion.

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-037-T1-hooks-api` desde `feature/HIST-037-approvals-page`
2. **Leer** `.interface-design/system.md` para contexto del design system
3. **Usar skill `/brainstorming`** -> explorar patron de hooks, WebSocket + REST merge, optimistic updates
4. **Entrar en plan mode** -> disenar API layer, hooks, tipos de estado
5. **Invocar** `/interface-design:critique` para validar approach de datos
6. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
7. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-037-approvals-page`

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `useApprovalRequests.test.ts` - hook retorna estado inicial loading, luego data con solicitudes mockeadas |
| RED 2 | Escribir test: hook recibe evento WebSocket `approval_requested` -> anade solicitud a la lista |
| RED 3 | Escribir test: hook recibe evento WebSocket `approval_expired` -> mueve solicitud a historial |
| RED 4 | Escribir test: `useApprovalDecision.test.ts` - `approve(id, comment)` -> actualiza estado optimisticamente, llama a API |
| RED 5 | Escribir test: `approve()` falla en API -> revierte estado optimistico |
| RED 6 | Escribir test: `usePendingCount.test.ts` - retorna count de pendientes actualizado via WebSocket |
| GREEN | Implementar hooks, API layer, tipos |
| REFACTOR | Extraer logica compartida, verificar manejo de errores |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "useApproval"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- En browser console: verificar que el hook retorna datos despues del fetch

---

### Tarea 2: Implementar componentes de la pagina de aprobaciones

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-037-approvals-page                     <- branch de la HU
 └── feature/HIST-037-T2-components                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear los componentes de presentacion: `RiskLevelBadge` (badge con color semantico por risk level), `ApprovalCountdown` (countdown con barra de progreso), `ApprovalDecisionDialog` (dialog con textarea para comentario y botones approve/reject), `BulkConfirmDialog` (confirmacion de acciones en lote). Implementar `PendingApprovalsList` (lista con checkboxes, sort, filter), `ApprovalDetail` (panel lateral con informacion completa), `BulkActionsBar` (barra sticky con acciones bulk), y `ApprovalHistoryList` (historial con filtros). Componer todo en `ApprovalsPage` con tabs.

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-037-T2-components` desde `feature/HIST-037-approvals-page`
2. **Leer** `.interface-design/system.md` para tokens del design system (colores, espaciado, tipografia)
3. **Usar skill `/brainstorming`** -> explorar layout, componentes, flujo de interaccion
4. **Entrar en plan mode** -> disenar componentes, props, composicion
5. **Invocar** `/interface-design:critique` para validar la UI propuesta contra los criterios del design system
6. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
7. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-037-approvals-page`

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `RiskLevelBadge.test.tsx` - render con risk='critical' -> muestra badge rojo con texto "Critical" |
| RED 2 | Escribir test: `RiskLevelBadge.test.tsx` - badge tiene aria-label para accesibilidad |
| RED 3 | Escribir test: `ApprovalCountdown.test.tsx` - render con timeout 30 min en el futuro -> muestra "30:00" |
| RED 4 | Escribir test: `ApprovalCountdown.test.tsx` - render con timeout en el pasado -> muestra "Expired" |
| RED 5 | Escribir test: `PendingApprovalsList.test.tsx` - render con 3 solicitudes -> muestra 3 filas ordenadas por risk |
| RED 6 | Escribir test: `PendingApprovalsList.test.tsx` - render con 0 solicitudes -> muestra estado vacio |
| RED 7 | Escribir test: `ApprovalDetail.test.tsx` - render con solicitud -> muestra agent info, accion, contexto |
| RED 8 | Escribir test: `ApprovalsPage.test.tsx` - render con tabs -> tab Pendientes activo por defecto |
| RED 9 | Escribir test: `BulkActionsBar.test.tsx` - render con 3 seleccionados -> muestra "3 seleccionados" con botones |
| GREEN | Implementar todos los componentes |
| REFACTOR | Verificar accesibilidad (axe), responsive, performance (memoizacion) |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "Approval"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a /approvals en browser -> pagina renderiza correctamente
- Aprobar una solicitud -> desaparece de la lista, aparece en historial
- Redimensionar browser -> layout responsive funciona

---

### Tarea 3: Integrar pagina en navegacion y routing

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-037-approvals-page                     <- branch de la HU
 └── feature/HIST-037-T3-routing                    <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Anadir la ruta `/approvals` al router del dashboard. Anadir link en la navegacion principal con icono y badge de pendientes (usando `usePendingCount`). Verificar que la pagina esta protegida (requiere autenticacion). Verificar flujo completo end-to-end en browser.

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-037-T3-routing` desde `feature/HIST-037-approvals-page`
2. **Leer** `.interface-design/system.md` para convenciones de navegacion
3. **Usar skill `/brainstorming`** -> explorar integracion en navegacion, posicion del link
4. **Invocar** `/interface-design:critique` para validar posicion del badge y navegacion
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-037-approvals-page`

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: navegar a /approvals -> renderiza ApprovalsPage |
| RED 2 | Escribir test: /approvals sin auth -> redirige a login |
| RED 3 | Escribir test: navegacion principal contiene link a Approvals con badge |
| GREEN | Anadir ruta y link en navegacion |
| REFACTOR | Verificar lazy loading de la pagina, consistencia con otras rutas |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "routing.*approval"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a /approvals -> pagina carga correctamente
- Badge de navegacion muestra count correcto
- Sin auth -> redirige a login

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de UI | Leer `.interface-design/system.md` | Contexto del design system |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Validar UI | `/interface-design:critique` | Validar la UI propuesta contra el design system |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
