# HIST-028: Pagina de lista de agents

> **Estado**: Pendiente de sprint planning
> **Fase**: 5 - Dashboard MVP
> **Depende de**: [HIST-027](./HIST-027-setup-react-auth.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** ver todos mis agents con su estado **para** saber el estado de mi infraestructura de un vistazo

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-027 el dashboard tiene React + Vite + MSAL.js configurado con rutas protegidas y un HttpClient que adjunta el token JWT. La API (HIST-012) expone `GET /agents` que devuelve la lista de agents del tenant autenticado. Falta la pagina que muestra estos agents al operador.

### Objetivo
Crear la pagina de lista de agents con una tabla que muestre nombre, hostname, OS, estado, ultimo heartbeat y version de cada agent. Cada fila tiene un indicador visual de estado (color). La tabla soporta busqueda, filtrado por estado/OS y paginacion. Click en un agent navega a su pagina de detalle (HIST-030).

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Operador navega a /agents
      |
  HttpClient GET /agents?page=1&limit=20
      |
  +--------+     +-----------------------+
  | 200 OK |     | Error / Loading       |
  |        |     | -> Mostrar estado     |
  | Render |     |    apropiado          |
  | tabla  |     +-----------------------+
  +---+----+
      |
  Tabla con columnas:
  [Estado] [Nombre] [Hostname] [OS] [Heartbeat] [Version]
      |
  Busqueda: input de texto filtra por nombre/hostname
  Filtros: dropdown estado (online/offline/busy/error/maintenance)
  Filtros: dropdown OS (Windows/Linux/macOS)
      |
  Paginacion: 20 items por pagina, anterior/siguiente
      |
  Click en fila -> navegar a /agents/:id (HIST-030)
```

**Estructura de ficheros:**
```
packages/dashboard/src/
├── pages/
│   └── agents/
│       ├── AgentsListPage.tsx          # Pagina completa de lista
│       └── AgentsListPage.test.tsx     # Tests de la pagina
├── components/
│   ├── agents/
│   │   ├── AgentStatusBadge.tsx        # Badge de estado con color
│   │   ├── AgentStatusBadge.test.tsx
│   │   ├── AgentsTable.tsx             # Tabla de agents
│   │   ├── AgentsTable.test.tsx
│   │   ├── AgentsFilters.tsx           # Barra de busqueda + filtros
│   │   └── AgentsFilters.test.tsx
│   └── shared/
│       ├── Pagination.tsx              # Componente de paginacion reutilizable
│       ├── Pagination.test.tsx
│       ├── EmptyState.tsx              # Estado vacio reutilizable
│       └── ErrorState.tsx              # Estado de error reutilizable
├── hooks/
│   └── useAgents.ts                    # Hook para fetch + estado de agents
└── api/
    └── api-client.ts                   # Anadir metodo getAgents()
```

</details>

---

## Fuera de Alcance

- Detalle de agent con metricas (HIST-030)
- Actualizaciones en tiempo real via WebSocket (HIST-029 - se integrara despues)
- Acciones bulk sobre agents (fase 8)
- Drag & drop o reordenar columnas
- Export a CSV
- Grupos de agents (Fase Futura)

---

## Acceptance Criteria

- [ ] Pagina accesible en ruta `/agents` protegida por autenticacion
- [ ] Tabla muestra columnas: indicador de estado (color), nombre, hostname, OS, estado (texto), ultimo heartbeat (relativo: "hace 2 min"), version
- [ ] Indicador visual de estado por colores: `online` verde, `offline` gris, `busy` azul, `error` rojo, `maintenance` amarillo, `pending` naranja
- [ ] Input de busqueda filtra por nombre y hostname (filtrado client-side para MVP)
- [ ] Dropdown de filtro por estado (multi-select)
- [ ] Dropdown de filtro por OS
- [ ] Paginacion con 20 items por pagina (parametros `page` y `limit` enviados a la API)
- [ ] Click en fila navega a `/agents/:id`
- [ ] Estado vacio: cuando no hay agents, muestra mensaje amigable con ilustracion
- [ ] Estado de carga: skeleton loader o spinner mientras se cargan los datos
- [ ] Estado de error: mensaje de error con boton "Reintentar"
- [ ] Responsive: tabla se adapta a pantallas pequenas (scroll horizontal o vista de cards en mobile)
- [ ] Ultimo heartbeat muestra tiempo relativo y timestamp completo en tooltip

---

## Notas de Interface Design

### Jerarquia de Informacion

| Nivel | Elemento | Descripcion |
|-------|----------|-------------|
| Primario | Estado del agent (badge de color) y nombre | El operador identifica rapidamente que agents tienen problemas |
| Secundario | Hostname, OS, ultimo heartbeat | Contexto para identificar y evaluar cada agent |
| Terciario | Version, paginacion, filtros | Herramientas de navegacion y detalle secundario |

### Estados de UI

| Estado | Comportamiento |
|--------|---------------|
| **Vacio** | Ilustracion centrada + titulo "No hay agents registrados" + subtitulo "Registra tu primer agent para empezar a monitorizar tu infraestructura" + boton/enlace a documentacion |
| **Cargando** | Skeleton loader que simula la tabla (filas placeholder con animacion pulse). Mantener filtros visibles pero deshabilitados |
| **Error** | Icono de error + mensaje "No se pudieron cargar los agents" + detalle tecnico colapsable + boton "Reintentar" |
| **Saturado** | Con 500+ agents la tabla pagina correctamente. Mostrar total "Mostrando 1-20 de 547 agents". Busqueda/filtros reducen el set visible |

### Componentes Clave

| Componente | Responsabilidad |
|------------|----------------|
| `AgentsListPage` | Pagina completa: orquesta fetch, filtros y tabla |
| `AgentsTable` | Tabla con columnas configuradas, sorting por click en header, rows clickables |
| `AgentStatusBadge` | Dot de color + texto de estado. Mapeo de estado a color y label |
| `AgentsFilters` | Barra horizontal: input busqueda + dropdowns filtro. Emite onChange con filtros activos |
| `Pagination` | Componente reutilizable: pagina actual, total paginas, anterior/siguiente, saltar a pagina |
| `EmptyState` | Componente generico para estados vacios con icono, titulo, subtitulo y accion opcional |
| `ErrorState` | Componente generico para estados de error con retry |

### Interacciones

| Interaccion | Comportamiento |
|-------------|---------------|
| Escribir en busqueda | Filtrado debounced (300ms) por nombre/hostname. Resalta matches en la tabla |
| Cambiar filtro de estado | Filtra inmediatamente. Multiples estados seleccionables. Chip visible por cada filtro activo |
| Click en header de columna | Ordena ascendente/descendente por esa columna. Icono de flecha indica direccion |
| Click en fila de agent | Navegacion a `/agents/:id`. Hover cambia background de la fila |
| Click "Reintentar" en error | Re-ejecuta la peticion a la API |
| Click pagina en paginacion | Carga la pagina correspondiente. Scroll to top |

---

## Notas Tecnicas

- **API paginada**: `GET /agents?page=1&limit=20&status=online&search=web-server`. Verificar que la API de HIST-012 soporta estos query params; si no, documentar como deuda tecnica
- **Filtrado client vs server**: Para MVP, busqueda y filtrado se pueden hacer client-side si el numero de agents es bajo (<100). Si la API ya soporta filtrado server-side, usarlo
- **Tiempo relativo**: Usar una utilidad que convierta timestamps a "hace 2 min", "hace 1 hora", etc. Actualizar cada 30 segundos sin refetch
- **Tipos de shared**: Usar `Agent` type de `@it-agents/shared` para tipar la respuesta de la API
- **Accesibilidad**: Tabla con `role="grid"`, celdas con `role="gridcell"`, headers con `scope="col"`. Badges de estado con `aria-label` descriptivo (no solo color)
- **URL state**: Sincronizar filtros y pagina con query params de la URL para que sean bookmarkables
- **React Router**: Usar `useSearchParams` para leer/escribir query params

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/src/pages/agents/AgentsListPage.tsx` [POR CREAR] | CREAR | Pagina de lista de agents |
| `packages/dashboard/src/pages/agents/AgentsListPage.test.tsx` [POR CREAR] | CREAR | Tests de la pagina |
| `packages/dashboard/src/components/agents/AgentStatusBadge.tsx` [POR CREAR] | CREAR | Badge de estado con color |
| `packages/dashboard/src/components/agents/AgentStatusBadge.test.tsx` [POR CREAR] | CREAR | Tests del badge |
| `packages/dashboard/src/components/agents/AgentsTable.tsx` [POR CREAR] | CREAR | Tabla de agents |
| `packages/dashboard/src/components/agents/AgentsTable.test.tsx` [POR CREAR] | CREAR | Tests de la tabla |
| `packages/dashboard/src/components/agents/AgentsFilters.tsx` [POR CREAR] | CREAR | Barra de filtros |
| `packages/dashboard/src/components/agents/AgentsFilters.test.tsx` [POR CREAR] | CREAR | Tests de filtros |
| `packages/dashboard/src/components/shared/Pagination.tsx` [POR CREAR] | CREAR | Componente reutilizable de paginacion |
| `packages/dashboard/src/components/shared/Pagination.test.tsx` [POR CREAR] | CREAR | Tests de paginacion |
| `packages/dashboard/src/components/shared/EmptyState.tsx` [POR CREAR] | CREAR | Estado vacio generico |
| `packages/dashboard/src/components/shared/ErrorState.tsx` [POR CREAR] | CREAR | Estado error generico |
| `packages/dashboard/src/hooks/useAgents.ts` [POR CREAR] | CREAR | Hook de fetch de agents |
| `packages/dashboard/src/api/api-client.ts` | MODIFICAR | Anadir metodo getAgents con paginacion y filtros |
| `packages/dashboard/src/router/index.tsx` | MODIFICAR | Anadir ruta /agents |

</details>

---

## Tareas

### Tarea 1: Componentes base reutilizables (Pagination, EmptyState, ErrorState, StatusBadge)

**Bloqueada por**: ninguna (HIST-027 debe estar completada)

#### Branch Strategy
```
feature/HIST-028-agents-list                    <- branch de la HU
 └── feature/HIST-028-T1-base-components       <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear los componentes reutilizables que se usaran en la pagina de lista y en otras paginas futuras: `Pagination`, `EmptyState`, `ErrorState` y `AgentStatusBadge`. Estos componentes son presentacionales puros, sin logica de fetch ni estado global.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `AgentStatusBadge.test.tsx` - renderiza dot verde y texto "Online" para estado `online` |
| RED 2 | Escribir test: `AgentStatusBadge.test.tsx` - renderiza dot rojo y texto "Error" para estado `error`; verificar aria-label |
| RED 3 | Escribir test: `Pagination.test.tsx` - muestra "Pagina 1 de 5", botones anterior (disabled) y siguiente |
| RED 4 | Escribir test: `Pagination.test.tsx` - click siguiente emite onPageChange(2) |
| RED 5 | Escribir test: `EmptyState.test.tsx` - renderiza titulo, subtitulo y boton de accion |
| RED 6 | Escribir test: `ErrorState.test.tsx` - renderiza mensaje de error y boton reintentar, click llama onRetry |
| GREEN | Implementar los 4 componentes |
| REFACTOR | Unificar estilos, verificar accesibilidad (aria-labels, roles) |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "StatusBadge|Pagination|EmptyState|ErrorState"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Verificar visualmente cada componente con diferentes props en el browser

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-028-T1-base-components` desde `feature/HIST-028-agents-list`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar patrones de componentes reutilizables, accesibilidad
4. **Entrar en plan mode** -> disenar API de cada componente (props interface)
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar cada componente visual
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-028-agents-list`

---

### Tarea 2: AgentsTable, AgentsFilters y hook useAgents

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-028-agents-list                     <- branch de la HU
 └── feature/HIST-028-T2-table-filters          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `AgentsTable` con columnas configuradas (estado, nombre, hostname, OS, heartbeat, version), filas clickables, y sorting por headers. Crear `AgentsFilters` con input de busqueda debounced y dropdowns de filtro por estado y OS. Crear hook `useAgents` que encapsula el fetch paginado y filtrado de agents via `api-client`. Conectar todo en `AgentsListPage`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `AgentsTable.test.tsx` - renderiza filas con datos de agents mock, columnas correctas |
| RED 2 | Escribir test: `AgentsTable.test.tsx` - click en fila emite onAgentClick con agent.id |
| RED 3 | Escribir test: `AgentsTable.test.tsx` - click en header "Nombre" emite onSort("name", "asc") |
| RED 4 | Escribir test: `AgentsFilters.test.tsx` - escribir en busqueda emite onChange despues de 300ms debounce |
| RED 5 | Escribir test: `AgentsFilters.test.tsx` - seleccionar estado "online" emite onChange con filtro aplicado |
| RED 6 | Escribir test: `AgentsListPage.test.tsx` - renderiza tabla con agents del API mock; muestra EmptyState si array vacio; muestra ErrorState si fetch falla |
| GREEN | Implementar AgentsTable, AgentsFilters, useAgents, AgentsListPage |
| REFACTOR | Optimizar renders con useMemo/useCallback, verificar accesibilidad de tabla |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "AgentsTable|AgentsFilters|AgentsListPage"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a /agents -> tabla muestra agents del API
- Buscar por nombre -> filtra correctamente con debounce
- Filtrar por estado -> muestra solo agents con ese estado
- Click en agent -> navega a /agents/:id
- Sin agents -> muestra estado vacio
- API caida -> muestra estado de error con boton reintentar
- Paginacion funciona correctamente

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-028-T2-table-filters` desde `feature/HIST-028-agents-list`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar patrones de tablas con filtros, paginacion server-side vs client-side
4. **Entrar en plan mode** -> disenar interaccion entre componentes y hook
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar AgentsListPage completa
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-028-agents-list`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Antes de implementar UI | Leer `.interface-design/system.md` | Seguir la direccion de diseno establecida |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Al terminar componente visual | `/interface-design:critique` | Evaluar calidad visual del componente |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
