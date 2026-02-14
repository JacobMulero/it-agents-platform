# HIST-032: Pagina Home / Overview

> **Estado**: Pendiente de sprint planning
> **Fase**: 5 - Dashboard MVP
> **Depende de**: [HIST-028](./HIST-028-pagina-lista-agents.md), [HIST-025](./HIST-025-sistema-alertas.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** un dashboard resumen **para** ver el estado general de mi infraestructura de un vistazo al entrar en la plataforma

---

## Descripcion Tecnica

### Contexto Actual
La pagina de lista de agents (HIST-028) permite ver agents individuales. El sistema de alertas (HIST-025) genera alertas basadas en metricas. El WebSocket (HIST-029) puede enviar eventos en tiempo real. Falta una pagina home que agregue toda esta informacion en una vista resumen, dando al operador una radiografia instantanea de su infraestructura.

### Objetivo
Crear la pagina Home/Overview como landing page del dashboard (ruta `/`). Muestra cards de resumen con KPIs clave (total agents, online/offline, alertas activas, aprobaciones pendientes), un feed de actividad reciente (ultimas acciones, alertas, aprobaciones), y un indicador de health general agregado. Esta pagina se actualiza en tiempo real via WebSocket.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Operador accede a / (ruta root, post-login)
      |
  Parallel fetch:
    1. GET /dashboard/summary   -> contadores y health
    2. GET /dashboard/activity  -> feed de actividad reciente
    3. GET /alerts?status=active -> alertas activas
      |
  Layout de pagina:
  +--------------------------------------------------+
  |  Bienvenido, Juan           [Conectado via WS]   |
  +--------------------------------------------------+
  |  +----------+ +----------+ +----------+ +------+ |
  |  | Agents   | | Online   | | Alertas  | | Aprob| |
  |  |   47     | |   42     | |    3     | |   1  | |
  |  | Total    | |  89%     | | activas  | | pend.| |
  |  +----------+ +----------+ +----------+ +------+ |
  +--------------------------------------------------+
  |  Health General                                   |
  |  [===========================--------] 89% OK     |
  |  CPU avg: 34%  | Mem avg: 61%  | Disco avg: 45%  |
  +--------------------------------------------------+
  |  Actividad Reciente                               |
  |  - 14:32 web-01 cambio a offline                  |
  |  - 14:30 Alerta: CPU > 90% en db-server           |
  |  - 14:28 Comando completado en app-01             |
  |  - 14:25 Aprobacion concedida para backup         |
  |  [Ver toda la actividad ->]                       |
  +--------------------------------------------------+
```

**Estructura de ficheros:**
```
packages/dashboard/src/
├── pages/
│   └── home/
│       ├── HomePage.tsx                    # Pagina Home completa
│       └── HomePage.test.tsx
├── components/
│   ├── home/
│   │   ├── SummaryCards.tsx               # Grid de cards resumen
│   │   ├── SummaryCards.test.tsx
│   │   ├── SummaryCard.tsx                # Card individual de KPI
│   │   ├── SummaryCard.test.tsx
│   │   ├── HealthOverview.tsx             # Barra de health + metricas agregadas
│   │   ├── HealthOverview.test.tsx
│   │   ├── ActivityFeed.tsx               # Feed de actividad reciente
│   │   ├── ActivityFeed.test.tsx
│   │   └── ActivityItem.tsx               # Item individual del feed
├── hooks/
│   ├── useDashboardSummary.ts             # Hook para fetch de resumen
│   └── useActivityFeed.ts                 # Hook para fetch de actividad
└── api/
    └── api-client.ts                      # Anadir getDashboardSummary, getActivityFeed
```

</details>

---

## Fuera de Alcance

- Graficas detalladas de metricas (eso es HIST-030 en el detalle del agent)
- Acciones sobre alertas desde el home (se hara en pagina de alertas)
- Widgets configurables / dashboard customizable (Fase Futura)
- Notificaciones push (browser notifications)
- Pagina de alertas dedicada (se podra anadir como iteracion post-MVP)
- Seleccion de rango temporal para metricas agregadas

---

## Acceptance Criteria

- [ ] Pagina accesible en ruta `/` (root) protegida por autenticacion. Es la pagina por defecto tras login
- [ ] Card "Total Agents": muestra numero total de agents registrados del tenant
- [ ] Card "Online": muestra numero y porcentaje de agents online
- [ ] Card "Alertas Activas": muestra numero de alertas con estado `active`. Color rojo si > 0, verde si 0
- [ ] Card "Aprobaciones Pendientes": muestra numero de aprobaciones pendientes. Badge naranja si > 0
- [ ] Health General: barra de progreso con porcentaje de agents online. Metricas agregadas: CPU promedio, memoria promedio, disco promedio del fleet
- [ ] Feed de actividad: lista de los ultimos 20 eventos ordenados por timestamp descendente
- [ ] Cada item del feed: icono segun tipo, timestamp relativo, descripcion con link al agent/recurso
- [ ] Feed se actualiza en tiempo real via WebSocket (nuevos eventos aparecen arriba)
- [ ] Cards se actualizan en tiempo real cuando llegan eventos WS (ej: agent cambia de estado -> card online se actualiza)
- [ ] Enlace "Ver toda la actividad" al final del feed (navega a pagina futura o muestra mas)
- [ ] Estado vacio (tenant nuevo sin agents): mensaje de bienvenida con guia de primeros pasos
- [ ] Estado de carga: skeleton loaders en cards y feed
- [ ] Estado de error: si falla el fetch, mostrar error con boton reintentar

---

## Notas de Interface Design

### Jerarquia de Informacion

| Nivel | Elemento | Descripcion |
|-------|----------|-------------|
| Primario | Cards de KPIs (agents, alertas, aprobaciones) | Numeros grandes y claros que el operador lee en 1 segundo |
| Secundario | Health general agregado | Vision del estado del fleet como porcentaje/barra |
| Terciario | Feed de actividad reciente | Detalle cronologico de lo que esta pasando |

### Estados de UI

| Estado | Comportamiento |
|--------|---------------|
| **Vacio (tenant nuevo)** | En vez de cards con "0", mostrar pantalla de bienvenida: "Bienvenido a IT Agents Platform. Registra tu primer agent para empezar." + pasos: 1. Genera un token de registro, 2. Instala el agent, 3. Conecta. Link a documentacion |
| **Cargando** | Skeleton loaders para cada card (rectangulo gris pulsante del tamano del card). Skeleton para cada item del feed (3 lineas grises pulsantes). Health bar en estado indeterminado |
| **Error** | Si falla summary: cards muestran "--" con icono de error. Si falla activity: feed muestra error con retry. Errores independientes por seccion |
| **Saturado** | Muchas alertas (>10): card muestra numero con fondo rojo intenso + pulsante. Feed con muchos eventos: solo 20 mas recientes + "Ver todos". Metricas agregadas calculadas server-side |

### Componentes Clave

| Componente | Responsabilidad |
|------------|----------------|
| `HomePage` | Orquesta fetches y compone las secciones. Conecta con WebSocket para updates |
| `SummaryCards` | Grid responsive de 4 cards (2x2 en mobile, 4x1 en desktop) |
| `SummaryCard` | Card individual: icono, titulo, valor numerico grande, subtitulo/porcentaje. Props: icon, title, value, subtitle, color, onClick |
| `HealthOverview` | Barra de progreso segmentada + metricas agregadas debajo (CPU, mem, disco como mini-values) |
| `ActivityFeed` | Lista de items con scroll. Auto-append nuevos items arriba con animacion suave |
| `ActivityItem` | Icono + timestamp relativo + descripcion. Tipos: status_change, alert, approval, command |

### Interacciones

| Interaccion | Comportamiento |
|-------------|---------------|
| Click en card "Total Agents" | Navega a `/agents` |
| Click en card "Alertas Activas" | Navega a pagina de alertas (o `/agents` con filtro estado=error en MVP) |
| Click en card "Aprobaciones" | Navega a pagina de aprobaciones (HIST-037, placeholder por ahora) |
| Click en item de actividad | Navega al recurso relacionado (agent, alerta, comando) |
| Evento WS recibido | Animacion suave: nuevo item aparece arriba del feed con fade-in. Cards actualizan valor con transicion numerica |
| Scroll en feed | Scroll suave dentro del contenedor de feed. No scroll de toda la pagina |
| Hover en card | Sutil elevacion (box-shadow) para indicar que es clickable |

---

## Notas Tecnicas

- **API endpoints**: Se asume que la API expone `GET /dashboard/summary` y `GET /dashboard/activity`. Si no existen, crearlos como parte de esta HU (o documentar deuda tecnica). Alternativa: componer los datos desde endpoints existentes (`GET /agents` para counts, `GET /alerts?status=active` para alertas)
- **Metricas agregadas**: El health general (CPU/mem/disco promedio) puede calcularse: (1) server-side con un endpoint dedicado, (2) client-side sumando metricas de cada agent. Para MVP, client-side es aceptable si hay pocos agents (<50)
- **Feed de actividad**: Puede componerse desde multiples fuentes: cambios de estado de agents, alertas, resultados de comandos, aprobaciones. Un endpoint dedicado `GET /dashboard/activity` es ideal; alternativa: combinar multiples queries en el frontend
- **WebSocket integration**: Usar `useRealtimeEvent` de HIST-029 para suscribirse a todos los tipos de evento y actualizar cards y feed
- **Transiciones numericas**: Para los contadores de cards, usar CSS transition o una pequeña animacion JS para que el numero no salte abruptamente (ej: contador anima de 42 a 43)
- **Accesibilidad**: Cards clickables deben ser `<button>` o `<a>` con `role="link"`. Feed con `role="feed"` y items con `role="article"`. Timestamps con `<time datetime="...">`
- **Responsive**: Cards en grid CSS: `grid-template-columns: repeat(auto-fit, minmax(200px, 1fr))`. Feed ocupa ancho completo debajo de las cards

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/src/pages/home/HomePage.tsx` [POR CREAR] | CREAR | Pagina Home completa |
| `packages/dashboard/src/pages/home/HomePage.test.tsx` [POR CREAR] | CREAR | Tests de la pagina |
| `packages/dashboard/src/components/home/SummaryCards.tsx` [POR CREAR] | CREAR | Grid de cards resumen |
| `packages/dashboard/src/components/home/SummaryCards.test.tsx` [POR CREAR] | CREAR | Tests del grid |
| `packages/dashboard/src/components/home/SummaryCard.tsx` [POR CREAR] | CREAR | Card individual de KPI |
| `packages/dashboard/src/components/home/SummaryCard.test.tsx` [POR CREAR] | CREAR | Tests del card |
| `packages/dashboard/src/components/home/HealthOverview.tsx` [POR CREAR] | CREAR | Health general con barra y metricas |
| `packages/dashboard/src/components/home/HealthOverview.test.tsx` [POR CREAR] | CREAR | Tests del health |
| `packages/dashboard/src/components/home/ActivityFeed.tsx` [POR CREAR] | CREAR | Feed de actividad reciente |
| `packages/dashboard/src/components/home/ActivityFeed.test.tsx` [POR CREAR] | CREAR | Tests del feed |
| `packages/dashboard/src/components/home/ActivityItem.tsx` [POR CREAR] | CREAR | Item individual del feed |
| `packages/dashboard/src/hooks/useDashboardSummary.ts` [POR CREAR] | CREAR | Hook para fetch de resumen |
| `packages/dashboard/src/hooks/useActivityFeed.ts` [POR CREAR] | CREAR | Hook para fetch de actividad |
| `packages/dashboard/src/api/api-client.ts` | MODIFICAR | Anadir getDashboardSummary, getActivityFeed |
| `packages/dashboard/src/router/index.tsx` | MODIFICAR | Configurar / como HomePage (en vez de DashboardPage placeholder) |

</details>

---

## Tareas

### Tarea 1: SummaryCard, SummaryCards y HealthOverview

**Bloqueada por**: ninguna (HIST-028 y HIST-025 deben estar completadas)

#### Branch Strategy
```
feature/HIST-032-home-overview                      <- branch de la HU
 └── feature/HIST-032-T1-summary-health            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `SummaryCard` como componente presentacional de KPI con icono, valor numerico grande, titulo y subtitulo. Crear `SummaryCards` como grid de 4 cards (agents, online, alertas, aprobaciones). Crear `HealthOverview` con barra de progreso y metricas agregadas (CPU, mem, disco promedio). Los componentes son presentacionales; reciben datos via props.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `SummaryCard.test.tsx` - renderiza icono, valor "47", titulo "Total Agents" |
| RED 2 | Escribir test: `SummaryCard.test.tsx` - click en card llama onClick handler |
| RED 3 | Escribir test: `SummaryCard.test.tsx` - aplica color de acento segun prop (rojo para alertas, verde para online) |
| RED 4 | Escribir test: `SummaryCards.test.tsx` - renderiza grid de 4 cards con datos proporcionados |
| RED 5 | Escribir test: `HealthOverview.test.tsx` - renderiza barra al 89% y metricas CPU/mem/disco |
| RED 6 | Escribir test: `HealthOverview.test.tsx` - sin datos de metricas -> muestra "Sin datos de metricas" |
| GREEN | Implementar SummaryCard, SummaryCards, HealthOverview |
| REFACTOR | Responsive grid, accesibilidad (cards como links/buttons), transiciones |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "SummaryCard|HealthOverview"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Renderizar cards con diferentes valores -> se ven correctamente en diferentes tamanos de pantalla
- Health bar con diferentes porcentajes -> visualmente correcto
- Cards clickables -> cursor pointer, hover effect

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-032-T1-summary-health` desde `feature/HIST-032-home-overview`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar diseno de KPI cards, accesibilidad
4. **Entrar en plan mode** -> disenar API de componentes y layout responsivo
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar SummaryCards y HealthOverview
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-032-home-overview`

---

### Tarea 2: ActivityFeed, HomePage y integracion WebSocket

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-032-home-overview                          <- branch de la HU
 └── feature/HIST-032-T2-feed-homepage                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `ActivityFeed` con lista de items cronologicos y `ActivityItem` con icono, timestamp relativo y descripcion segun tipo de evento. Crear hooks `useDashboardSummary` y `useActivityFeed`. Componer `HomePage` que conecta todo: cards, health, feed. Integrar con WebSocket para updates en tiempo real (nuevos items en feed, actualizacion de contadores en cards). Manejar estado vacio (tenant nuevo sin agents) con pantalla de bienvenida.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ActivityItem.test.tsx` - renderiza icono de tipo correcto, timestamp relativo, descripcion |
| RED 2 | Escribir test: `ActivityFeed.test.tsx` - renderiza lista de items ordenados por timestamp |
| RED 3 | Escribir test: `ActivityFeed.test.tsx` - sin items -> no muestra nada (feed vacio silencioso) |
| RED 4 | Escribir test: `HomePage.test.tsx` - renderiza cards, health y feed con datos mock |
| RED 5 | Escribir test: `HomePage.test.tsx` - sin agents -> muestra pantalla de bienvenida con pasos |
| RED 6 | Escribir test: `HomePage.test.tsx` - evento WS recibido -> nuevo item aparece en feed y card se actualiza |
| GREEN | Implementar ActivityFeed, ActivityItem, HomePage, hooks |
| REFACTOR | Animaciones de aparicion de nuevos items, optimizar re-renders con WebSocket |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "ActivityFeed|ActivityItem|HomePage"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a / -> home page renderizada con datos reales
- Tenant nuevo sin agents -> pantalla de bienvenida
- Simular evento WS -> feed se actualiza en tiempo real
- Cards clickables -> navegan a la pagina correspondiente
- Responsive: cards se reorganizan en mobile

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-032-T2-feed-homepage` desde `feature/HIST-032-home-overview`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar UX de feeds en tiempo real, onboarding de tenant nuevo
4. **Entrar en plan mode** -> disenar composicion de la pagina y flujo de datos WS
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar HomePage completa
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-032-home-overview`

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
