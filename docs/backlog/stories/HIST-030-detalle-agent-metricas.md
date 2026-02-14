# HIST-030: Pagina de detalle de agent con metricas

> **Estado**: Pendiente de sprint planning
> **Fase**: 5 - Dashboard MVP
> **Depende de**: [HIST-028](./HIST-028-pagina-lista-agents.md), [HIST-024](./HIST-024-ingesta-metricas-cloud.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** ver el detalle de un agent con sus metricas **para** diagnosticar problemas y entender el estado de la maquina

---

## Descripcion Tecnica

### Contexto Actual
La pagina de lista de agents (HIST-028) permite ver todos los agents y navegar al detalle haciendo click. La API de metricas (HIST-024) expone `GET /agents/:id/metrics?from=&to=&type=` con datos de CPU, memoria, disco y red. Faltan la pagina de detalle del agent y la visualizacion de metricas con graficas.

### Objetivo
Crear la pagina de detalle de un agent que muestre: informacion general del agent (nombre, hostname, OS, IP, version, estado, uptime), graficas interactivas de metricas (CPU, memoria, disco, red) con selector de rango temporal, lista de comandos recientes con su estado, y lista de tareas cron activas. Las graficas muestran las ultimas 24 horas por defecto y permiten seleccionar rangos de 1h, 6h, 24h, 3d y 7d.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Operador navega a /agents/:id (desde lista o URL directa)
      |
  Parallel fetch:
    1. GET /agents/:id              -> info general
    2. GET /agents/:id/metrics?from=24h&type=cpu,mem,disk,net -> metricas
    3. GET /agents/:id/commands?limit=10&sort=desc  -> comandos recientes
    4. GET /agents/:id/tasks        -> tareas cron activas
      |
  +--------+     +-----------------------+
  | 200 OK |     | 404 / Error           |
  |        |     | -> "Agent no encontrado"|
  +---+----+     +-----------------------+
      |
  Layout de pagina:
  +-----------------------------------------+
  |  [<- Volver]   Agent: web-server-01     |
  |  Estado: Online    Uptime: 15d 3h       |
  +-----------------------------------------+
  |  Info General     | Metricas            |
  |  - Hostname       | [1h] [6h] [24h*]   |
  |  - OS: Ubuntu     |   [3d] [7d]        |
  |  - IP: 10.0.1.5   |                    |
  |  - Version: 1.2.3 | [-- CPU chart --]  |
  |  - Registrado:    | [-- Mem chart --]  |
  |    2026-01-15     | [-- Disk chart -]  |
  |                   | [-- Net chart --]  |
  +-----------------------------------------+
  |  Comandos Recientes    | Tareas Cron   |
  |  - uptime (ok, 2m ago) | - backup (*)  |
  |  - df -h (ok, 1h ago)  | - cleanup     |
  |  - restart (fail, 3h)  | - monitoring  |
  +-----------------------------------------+
```

**Estructura de ficheros:**
```
packages/dashboard/src/
├── pages/
│   └── agents/
│       ├── AgentDetailPage.tsx              # Pagina completa de detalle
│       └── AgentDetailPage.test.tsx
├── components/
│   ├── agents/
│   │   ├── AgentInfoCard.tsx               # Card con info general del agent
│   │   ├── AgentInfoCard.test.tsx
│   │   ├── AgentMetricsPanel.tsx           # Panel con graficas de metricas
│   │   ├── AgentMetricsPanel.test.tsx
│   │   ├── MetricChart.tsx                 # Componente de grafica individual
│   │   ├── MetricChart.test.tsx
│   │   ├── TimeRangeSelector.tsx           # Selector de rango temporal
│   │   ├── TimeRangeSelector.test.tsx
│   │   ├── RecentCommandsList.tsx          # Lista de comandos recientes
│   │   ├── RecentCommandsList.test.tsx
│   │   ├── AgentTasksList.tsx              # Lista de tareas cron
│   │   └── AgentTasksList.test.tsx
│   └── charts/
│       ├── LineChart.tsx                    # Componente de line chart reutilizable
│       └── LineChart.test.tsx
├── hooks/
│   ├── useAgent.ts                         # Hook para fetch de un agent
│   ├── useAgentMetrics.ts                  # Hook para fetch de metricas
│   └── useAgentCommands.ts                 # Hook para fetch de comandos recientes
└── api/
    └── api-client.ts                       # Anadir getAgent, getAgentMetrics, getAgentCommands, getAgentTasks
```

</details>

---

## Fuera de Alcance

- Envio de comandos desde el detalle (HIST-031)
- Diagnostico IA desde el detalle (HIST-041)
- Graficas customizables (Fase Futura)
- Comparacion de metricas entre agents
- Export de metricas a CSV
- Historial de conexiones (online/offline transitions)
- Alertas del agent en el detalle (se podra anadir como iteracion)

---

## Acceptance Criteria

- [ ] Pagina accesible en ruta `/agents/:id` protegida por autenticacion
- [ ] Muestra informacion general del agent: nombre, hostname, OS, IP(s), version, estado (badge color), uptime, fecha de registro
- [ ] Graficas de metricas: CPU (% uso), memoria (used/total GB), disco (uso por mount point), red (bandwidth in/out)
- [ ] Rango temporal por defecto: ultimas 24 horas
- [ ] Selector de rango temporal: 1h, 6h, 24h, 3d, 7d. Cambiar rango refetcha metricas
- [ ] Graficas interactivas: hover muestra tooltip con valor exacto y timestamp
- [ ] Lista de ultimos 10 comandos recientes: comando (truncado), estado (success/failure/running/timeout), hace cuanto, duracion
- [ ] Lista de tareas cron activas: nombre, schedule (legible), ultimo resultado, proxima ejecucion
- [ ] Si el agent no existe (404): pagina "Agent no encontrado" con boton para volver a la lista
- [ ] Si el agent no tiene metricas aun: mensaje "Sin datos de metricas" con explicacion
- [ ] Si hay gaps en las metricas (desconexiones): la grafica los muestra como discontinuidades (no interpola)
- [ ] Estado de carga: skeleton loader para cada seccion independientemente
- [ ] Actualizaciones en tiempo real del estado del agent via WebSocket (si HIST-029 completada)
- [ ] Responsive: en mobile las secciones se apilan verticalmente

---

## Notas de Interface Design

### Jerarquia de Informacion

| Nivel | Elemento | Descripcion |
|-------|----------|-------------|
| Primario | Estado del agent (badge prominente) y nombre | El operador necesita saber inmediatamente si hay un problema |
| Secundario | Graficas de metricas | Vision del rendimiento y tendencias de la maquina |
| Terciario | Info general, comandos recientes, tareas cron | Contexto detallado y acciones recientes |

### Estados de UI

| Estado | Comportamiento |
|--------|---------------|
| **Vacio (sin metricas)** | Seccion de metricas muestra placeholder con icono de grafica + "Este agent aun no ha enviado metricas. Las metricas apareceran automaticamente cuando el agent este online." |
| **Vacio (sin comandos)** | Lista de comandos muestra "No se han enviado comandos a este agent" |
| **Vacio (sin tareas)** | Lista de tareas muestra "No hay tareas programadas" con enlace a crear una |
| **Cargando** | Skeleton loader independiente por seccion (info, metricas, comandos, tareas). Permite render parcial: si info carga primero, se muestra mientras metricas aun cargan |
| **Error** | Si falla el fetch del agent (404): pagina completa "Agent no encontrado". Si falla metricas: solo seccion de metricas muestra error con retry. Errores por seccion, no bloqueo global |
| **Saturado** | Graficas con 7 dias de datos a resolucion de 30s (~20,000 puntos): downsampling client-side a max 500 puntos por grafica. Muchos mount points de disco: mostrar los 5 mas usados con opcion "Ver todos" |

### Componentes Clave

| Componente | Responsabilidad |
|------------|----------------|
| `AgentDetailPage` | Orquesta fetches paralelos y compone las secciones |
| `AgentInfoCard` | Card con datos estaticos del agent: nombre, hostname, OS, IP, version, estado, uptime, fecha registro |
| `AgentMetricsPanel` | Contenedor de graficas con TimeRangeSelector. Gestiona el rango temporal compartido |
| `MetricChart` | Wrapper que combina titulo, LineChart y leyenda para un tipo de metrica |
| `LineChart` | Componente de line chart generico (library: recharts o chart.js) |
| `TimeRangeSelector` | Grupo de botones toggle: 1h, 6h, 24h, 3d, 7d. Estado activo resaltado |
| `RecentCommandsList` | Lista compacta de comandos con estado iconizado y tiempo relativo |
| `AgentTasksList` | Lista de tareas cron con schedule legible y ultimo resultado |

### Interacciones

| Interaccion | Comportamiento |
|-------------|---------------|
| Click en selector de rango temporal | Refetch de metricas con nuevo rango. Boton activo cambia de estilo. Loading indicator en graficas |
| Hover sobre punto en grafica | Tooltip con valor exacto, timestamp, y unidad. Linea vertical indicando posicion |
| Click en comando reciente | Expande inline para ver output completo (o navega a pagina de comandos) |
| Click en tarea cron | Navega a pagina de tareas programadas (HIST-033) |
| Click "Volver a la lista" | Navega a /agents manteniendo filtros previos (via query params) |
| Evento WS `agent_status_changed` | Badge de estado se actualiza in-place |
| Resize de ventana | Graficas se redimensionan responsivamente. En mobile, graficas ocupan ancho completo |

---

## Notas Tecnicas

- **Library de graficas**: Usar `recharts` (React-nativa, declarativa, buen soporte TypeScript) o `chart.js` con `react-chartjs-2`. Recharts es preferida por ser mas idiomatica en React. Evaluar con brainstorming
- **Downsampling**: Para rangos largos (7d), la API puede devolver miles de puntos. Implementar LTTB (Largest Triangle Three Buckets) client-side para reducir a ~500 puntos sin perder forma visual
- **Fetches paralelos**: Usar `Promise.all` o multiples hooks independientes con estados de carga separados
- **Gaps en metricas**: Cuando hay un gap > 2x el intervalo normal de coleccion (60s), dibujar discontinuidad en la grafica (`connectNulls={false}` en recharts, insertar `null` en los datos)
- **Tipos de shared**: Usar `Agent`, `AgentMetric`, `Command`, `ScheduledTask` de `@it-agents/shared`
- **Cache**: Considerar cache de metricas por rango temporal para evitar refetch innecesario al cambiar entre rangos ya cargados
- **Accesibilidad**: Graficas deben tener `aria-label` descriptivo y alternativa textual (tabla de datos accesible via "Ver datos" toggle)
- **React Router**: Usar `useParams()` para obtener el `agentId` de la URL

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/src/pages/agents/AgentDetailPage.tsx` [POR CREAR] | CREAR | Pagina de detalle del agent |
| `packages/dashboard/src/pages/agents/AgentDetailPage.test.tsx` [POR CREAR] | CREAR | Tests de la pagina |
| `packages/dashboard/src/components/agents/AgentInfoCard.tsx` [POR CREAR] | CREAR | Card de informacion general |
| `packages/dashboard/src/components/agents/AgentInfoCard.test.tsx` [POR CREAR] | CREAR | Tests del card |
| `packages/dashboard/src/components/agents/AgentMetricsPanel.tsx` [POR CREAR] | CREAR | Panel con graficas |
| `packages/dashboard/src/components/agents/AgentMetricsPanel.test.tsx` [POR CREAR] | CREAR | Tests del panel |
| `packages/dashboard/src/components/agents/MetricChart.tsx` [POR CREAR] | CREAR | Wrapper de grafica individual |
| `packages/dashboard/src/components/agents/MetricChart.test.tsx` [POR CREAR] | CREAR | Tests del chart |
| `packages/dashboard/src/components/agents/TimeRangeSelector.tsx` [POR CREAR] | CREAR | Selector de rango temporal |
| `packages/dashboard/src/components/agents/TimeRangeSelector.test.tsx` [POR CREAR] | CREAR | Tests del selector |
| `packages/dashboard/src/components/agents/RecentCommandsList.tsx` [POR CREAR] | CREAR | Lista de comandos recientes |
| `packages/dashboard/src/components/agents/RecentCommandsList.test.tsx` [POR CREAR] | CREAR | Tests de la lista |
| `packages/dashboard/src/components/agents/AgentTasksList.tsx` [POR CREAR] | CREAR | Lista de tareas cron |
| `packages/dashboard/src/components/agents/AgentTasksList.test.tsx` [POR CREAR] | CREAR | Tests de tareas |
| `packages/dashboard/src/components/charts/LineChart.tsx` [POR CREAR] | CREAR | Componente line chart reutilizable |
| `packages/dashboard/src/components/charts/LineChart.test.tsx` [POR CREAR] | CREAR | Tests del chart |
| `packages/dashboard/src/hooks/useAgent.ts` [POR CREAR] | CREAR | Hook fetch de agent individual |
| `packages/dashboard/src/hooks/useAgentMetrics.ts` [POR CREAR] | CREAR | Hook fetch de metricas |
| `packages/dashboard/src/hooks/useAgentCommands.ts` [POR CREAR] | CREAR | Hook fetch de comandos |
| `packages/dashboard/src/api/api-client.ts` | MODIFICAR | Anadir getAgent, getAgentMetrics, getAgentCommands, getAgentTasks |
| `packages/dashboard/src/router/index.tsx` | MODIFICAR | Anadir ruta /agents/:id |

</details>

---

## Tareas

### Tarea 1: Componente LineChart reutilizable y TimeRangeSelector

**Bloqueada por**: ninguna (HIST-028 debe estar completada)

#### Branch Strategy
```
feature/HIST-030-agent-detail                    <- branch de la HU
 └── feature/HIST-030-T1-charts                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Evaluar y elegir library de graficas (recharts vs chart.js). Crear componente `LineChart` reutilizable que renderiza una grafica de linea temporal con soporte para tooltip, leyenda, responsive resize, y discontinuidades (gaps). Crear `TimeRangeSelector` como grupo de botones toggle. Ambos componentes son presentacionales puros.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `LineChart.test.tsx` - renderiza SVG/canvas con datos proporcionados |
| RED 2 | Escribir test: `LineChart.test.tsx` - renderiza con array vacio -> muestra placeholder "Sin datos" |
| RED 3 | Escribir test: `LineChart.test.tsx` - datos con gaps (nulls) -> no conecta puntos a traves del gap |
| RED 4 | Escribir test: `TimeRangeSelector.test.tsx` - renderiza opciones 1h, 6h, 24h, 3d, 7d con activo marcado |
| RED 5 | Escribir test: `TimeRangeSelector.test.tsx` - click en opcion emite onChange con el rango seleccionado |
| GREEN | Instalar recharts (o chart.js), implementar LineChart y TimeRangeSelector |
| REFACTOR | Optimizar para responsive, verificar accesibilidad (aria-labels en graficas) |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "LineChart|TimeRangeSelector"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Renderizar LineChart con datos mock -> grafica visible y responsive
- Hover sobre punto -> tooltip con valor y timestamp
- TimeRangeSelector: click cambia seleccion visual

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-030-T1-charts` desde `feature/HIST-030-agent-detail`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> evaluar recharts vs chart.js vs uplot para este caso de uso
4. **Entrar en plan mode** -> disenar API de LineChart (props interface)
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar LineChart y TimeRangeSelector
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-030-agent-detail`

---

### Tarea 2: AgentInfoCard y AgentMetricsPanel

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-030-agent-detail                        <- branch de la HU
 └── feature/HIST-030-T2-info-metrics               <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `AgentInfoCard` que muestra la informacion general del agent con badge de estado. Crear `AgentMetricsPanel` que combina `TimeRangeSelector` con 4 `MetricChart` (CPU, memoria, disco, red). Crear `MetricChart` como wrapper que une titulo, leyenda y `LineChart`. Crear hooks `useAgent` y `useAgentMetrics`. Anadir metodos al api-client.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `AgentInfoCard.test.tsx` - renderiza nombre, hostname, OS, IP, version, estado con badge correcto |
| RED 2 | Escribir test: `AgentInfoCard.test.tsx` - muestra uptime formateado ("15d 3h 22m") |
| RED 3 | Escribir test: `AgentMetricsPanel.test.tsx` - renderiza 4 graficas (CPU, mem, disk, net) con datos mock |
| RED 4 | Escribir test: `AgentMetricsPanel.test.tsx` - cambiar rango temporal re-fetcha metricas con nuevos params |
| RED 5 | Escribir test: `AgentMetricsPanel.test.tsx` - sin metricas -> muestra placeholder por cada grafica |
| GREEN | Implementar AgentInfoCard, MetricChart, AgentMetricsPanel, useAgent, useAgentMetrics |
| REFACTOR | Downsampling de datos largos, verificar responsive |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "AgentInfoCard|AgentMetricsPanel|MetricChart"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a /agents/:id -> card de info muestra datos del agent
- 4 graficas visibles con datos de 24h
- Cambiar a rango 1h -> graficas se actualizan
- Agent sin metricas -> placeholders visibles

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-030-T2-info-metrics` desde `feature/HIST-030-agent-detail`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar layout de metricas, downsampling
4. **Entrar en plan mode** -> disenar composicion de componentes y hooks
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar AgentInfoCard y AgentMetricsPanel
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-030-agent-detail`

---

### Tarea 3: RecentCommandsList, AgentTasksList y AgentDetailPage completa

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-030-agent-detail                        <- branch de la HU
 └── feature/HIST-030-T3-detail-page                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `RecentCommandsList` que muestra los ultimos 10 comandos del agent con estado, tiempo relativo y duracion. Crear `AgentTasksList` con las tareas cron activas, schedule legible y ultimo resultado. Crear `AgentDetailPage` que compone todas las secciones con fetches paralelos, estados de carga independientes, y manejo del caso 404. Anadir ruta `/agents/:id` al router. Integrar actualizaciones en tiempo real via WebSocket si HIST-029 esta disponible.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `RecentCommandsList.test.tsx` - renderiza lista de comandos con estado y tiempo relativo |
| RED 2 | Escribir test: `RecentCommandsList.test.tsx` - sin comandos -> "No se han enviado comandos" |
| RED 3 | Escribir test: `AgentTasksList.test.tsx` - renderiza tareas con nombre, schedule legible, ultimo resultado |
| RED 4 | Escribir test: `AgentDetailPage.test.tsx` - renderiza todas las secciones con datos mock |
| RED 5 | Escribir test: `AgentDetailPage.test.tsx` - agent no encontrado (404) -> pagina de error con boton volver |
| RED 6 | Escribir test: `AgentDetailPage.test.tsx` - error en metricas no bloquea info ni comandos (estados independientes) |
| GREEN | Implementar componentes, hooks restantes, pagina completa |
| REFACTOR | Verificar responsive (mobile), optimizar fetches paralelos |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "RecentCommands|AgentTasks|AgentDetailPage"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar desde lista a detalle de agent -> pagina completa renderizada
- ID invalido en URL -> pagina "Agent no encontrado"
- En mobile -> secciones apiladas verticalmente
- Metricas con gaps -> discontinuidades visibles en graficas

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-030-T3-detail-page` desde `feature/HIST-030-agent-detail`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar layout de pagina de detalle, manejo de errores parciales
4. **Entrar en plan mode** -> disenar composicion final y fetches paralelos
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar AgentDetailPage completa
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-030-agent-detail`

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
