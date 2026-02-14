# HIST-031: Pagina de envio de comandos

> **Estado**: Pendiente de sprint planning
> **Fase**: 5 - Dashboard MVP
> **Depende de**: [HIST-029](./HIST-029-websocket-realtime.md), [HIST-019](./HIST-019-api-enviar-comandos.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** enviar comandos a agents desde el dashboard **para** ejecutar tareas remotamente sin acceder directamente a los servidores

---

## Descripcion Tecnica

### Contexto Actual
La API de comandos (HIST-019) permite enviar comandos via `POST /agents/:id/commands` y `POST /commands/bulk`. El WebSocket (HIST-029) emite eventos `command_completed` para notificar resultados en tiempo real. Falta la interfaz del dashboard para que el operador seleccione agents, escriba comandos y vea el output en tiempo real.

### Objetivo
Crear la pagina de envio de comandos con: selector de agent(s) destino (individual o multi-select), input libre de comando o seleccion de template predefinido, configuracion de timeout, visualizacion del output en streaming via WebSocket, e historial de comandos enviados con posibilidad de ver el output de cada uno.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Operador navega a /commands
      |
  Pagina con dos secciones: [Enviar Comando] [Historial]
      |
  === Enviar Comando ===
  1. Selector de agent(s): dropdown con busqueda, multi-select
  2. Input de comando:
     - Tab "Libre": textarea con placeholder
     - Tab "Template": dropdown de templates con parametros
  3. Timeout: input numerico (default 60s)
  4. Boton [Ejecutar]
      |
  POST /agents/:id/commands (o /commands/bulk si multi)
      |
  Respuesta con command_id
      |
  === Output Streaming ===
  Panel de output aparece debajo
  WebSocket: escuchar command_completed para este command_id
  Output se muestra linea por linea en un terminal-like viewer
      |
  Al completar: badge de estado (success/failure/timeout)
      |
  === Historial ===
  Tabla: comando, agent(s), estado, fecha, duracion
  Click en fila -> expandir/ver output completo
```

**Estructura de ficheros:**
```
packages/dashboard/src/
├── pages/
│   └── commands/
│       ├── CommandsPage.tsx                # Pagina principal de comandos
│       └── CommandsPage.test.tsx
├── components/
│   ├── commands/
│   │   ├── CommandForm.tsx                 # Formulario de envio
│   │   ├── CommandForm.test.tsx
│   │   ├── AgentSelector.tsx              # Selector de agents (multi-select con busqueda)
│   │   ├── AgentSelector.test.tsx
│   │   ├── TemplateSelector.tsx           # Selector de templates con params
│   │   ├── TemplateSelector.test.tsx
│   │   ├── CommandOutput.tsx              # Viewer de output tipo terminal
│   │   ├── CommandOutput.test.tsx
│   │   ├── CommandHistory.tsx             # Tabla de historial
│   │   └── CommandHistory.test.tsx
│   └── shared/
│       └── TerminalViewer.tsx             # Componente de terminal reutilizable
├── hooks/
│   ├── useSendCommand.ts                  # Hook para enviar comandos
│   ├── useCommandOutput.ts               # Hook para recibir output via WS
│   └── useCommandHistory.ts              # Hook para historial de comandos
└── api/
    └── api-client.ts                      # Anadir sendCommand, sendBulkCommand, getCommandHistory, getTemplates
```

</details>

---

## Fuera de Alcance

- CRUD de templates de comandos (HIST-022 - la pagina solo usa los templates existentes)
- Aprobacion de comandos (HIST-036/HIST-037 - se integrara en Fase 6)
- Scripting multi-paso (encadenar comandos)
- Upload de scripts al agent
- Autocompletado de comandos del OS del agent
- Guardar comando como nuevo template

---

## Acceptance Criteria

- [ ] Pagina accesible en ruta `/commands` protegida por autenticacion
- [ ] Selector de agent(s) destino: dropdown con busqueda por nombre/hostname, seleccion multiple, chips visibles por cada agent seleccionado
- [ ] Input de comando libre: textarea con placeholder "Escribe un comando..." y monospace font
- [ ] Seleccion de template: dropdown con templates disponibles, formulario de parametros dinamico segun template seleccionado
- [ ] Configuracion de timeout: input numerico con default 60 segundos, minimo 5s, maximo 3600s
- [ ] Boton "Ejecutar" deshabilitado hasta que haya al menos un agent y un comando
- [ ] Al ejecutar: envio via API, panel de output aparece con indicador "Ejecutando..."
- [ ] Output del comando se muestra en streaming via WebSocket (evento `command_completed`)
- [ ] Viewer de output con aspecto de terminal (fondo oscuro, font monospace, scroll automatico)
- [ ] Al completar: badge de estado (success verde, failure rojo, timeout amarillo) con exit code y duracion
- [ ] Historial de comandos: tabla con columnas comando (truncado), agent(s), estado, fecha, duracion
- [ ] Click en comando del historial expande para ver output completo
- [ ] Paginacion en el historial
- [ ] Enviar comando a agent offline: mensaje de advertencia antes de enviar ("El agent esta offline. El comando se encolara.")
- [ ] Multiples comandos simultaneos al mismo agent: cada uno con su panel de output

---

## Notas de Interface Design

### Jerarquia de Informacion

| Nivel | Elemento | Descripcion |
|-------|----------|-------------|
| Primario | Formulario de envio de comando | La accion principal que el operador viene a realizar |
| Secundario | Panel de output del comando en ejecucion | Feedback en tiempo real de lo que esta pasando |
| Terciario | Historial de comandos pasados | Referencia y auditoria |

### Estados de UI

| Estado | Comportamiento |
|--------|---------------|
| **Vacio (historial)** | "No has enviado ningun comando aun. Selecciona un agent y escribe un comando para empezar." |
| **Vacio (templates)** | Si no hay templates: tab de templates deshabilitado con tooltip "No hay templates configurados" |
| **Cargando** | Al enviar comando: boton cambia a spinner + "Enviando...". Panel de output con cursor parpadeante esperando datos |
| **Error** | Error al enviar: toast de error + formulario mantiene datos para reintentar. Error de API: mensaje descriptivo |
| **Saturado** | Multiples comandos ejecutandose: lista de paneles de output apilados, cada uno con su header (agent + comando). Max 5 visibles, scroll para mas |

### Componentes Clave

| Componente | Responsabilidad |
|------------|----------------|
| `CommandsPage` | Layout de la pagina: formulario arriba, output activo en medio, historial abajo |
| `CommandForm` | Formulario completo: selector agents, tabs libre/template, timeout, boton ejecutar |
| `AgentSelector` | Multi-select searchable con chips. Lista de agents con estado (dot de color) |
| `TemplateSelector` | Dropdown de templates + formulario dinamico de parametros (inputs generados segun template.params) |
| `CommandOutput` | Panel de output individual: header (agent, comando, estado), body (TerminalViewer), footer (duracion, exit code) |
| `TerminalViewer` | Componente con aspecto de terminal: fondo oscuro, font monospace, auto-scroll, seleccion de texto |
| `CommandHistory` | Tabla con filas expandibles para ver output de comandos pasados |

### Interacciones

| Interaccion | Comportamiento |
|-------------|---------------|
| Escribir en selector de agents | Filtra agents por nombre/hostname. Muestra estado (dot) al lado de cada opcion |
| Seleccionar agent | Aparece como chip removible. Si agent offline, chip muestra warning icon |
| Cambiar tab Libre/Template | Limpia el contenido del input/template anterior |
| Seleccionar template | Muestra formulario de parametros dinamico. Pre-rellena el comando preview |
| Click "Ejecutar" | Deshabilita boton, envia a API, abre panel de output. Si multi-agent, envia bulk |
| Output streaming recibido | Append al TerminalViewer con auto-scroll. Texto aparece linea por linea |
| Comando completado | Header del output cambia a verde/rojo. Muestra exit code y duracion |
| Click en fila de historial | Expande la fila para mostrar output completo en TerminalViewer inline |
| Ctrl+C en terminal viewer | No aplica (solo lectura). Seleccion de texto para copiar |

---

## Notas Tecnicas

- **Streaming de output**: El evento `command_completed` de WebSocket contiene el output completo al finalizar. Para streaming real durante ejecucion, se necesitaria un evento intermedio `command_output_chunk` (no implementado en HIST-029, se puede considerar como mejora). En MVP, el output aparece completo al terminar
- **Templates**: `GET /templates` devuelve templates del tenant. Cada template tiene `{ id, name, command, params: [{ name, type, required, default }], timeout }`. El comando se renderiza con placeholders reemplazados por los valores del formulario
- **Bulk commands**: `POST /commands/bulk` con body `{ agentIds: [...], command, timeout }`. Cada agent recibe su propio `command_id` en la respuesta
- **Timeout validation**: Min 5s, max 3600s (1 hora). Default 60s. Mostrar advertencia si timeout > 300s
- **TerminalViewer**: Usar `<pre>` con overflow-y scroll. Considerar library `xterm.js` si se quiere mas fidelidad de terminal (puede ser overkill para MVP)
- **Output largo**: Truncar output a 10,000 lineas en el viewer. Si mas, mostrar "Output truncado. Ver completo..." con link a descarga
- **Accesibilidad**: TerminalViewer con `role="log"` y `aria-live="polite"` para lectores de pantalla
- **Seguridad**: No ejecutar el output como HTML. Siempre text content, escapar caracteres especiales

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/src/pages/commands/CommandsPage.tsx` [POR CREAR] | CREAR | Pagina principal de comandos |
| `packages/dashboard/src/pages/commands/CommandsPage.test.tsx` [POR CREAR] | CREAR | Tests de la pagina |
| `packages/dashboard/src/components/commands/CommandForm.tsx` [POR CREAR] | CREAR | Formulario de envio |
| `packages/dashboard/src/components/commands/CommandForm.test.tsx` [POR CREAR] | CREAR | Tests del formulario |
| `packages/dashboard/src/components/commands/AgentSelector.tsx` [POR CREAR] | CREAR | Multi-select de agents |
| `packages/dashboard/src/components/commands/AgentSelector.test.tsx` [POR CREAR] | CREAR | Tests del selector |
| `packages/dashboard/src/components/commands/TemplateSelector.tsx` [POR CREAR] | CREAR | Selector de templates |
| `packages/dashboard/src/components/commands/TemplateSelector.test.tsx` [POR CREAR] | CREAR | Tests del selector |
| `packages/dashboard/src/components/commands/CommandOutput.tsx` [POR CREAR] | CREAR | Panel de output |
| `packages/dashboard/src/components/commands/CommandOutput.test.tsx` [POR CREAR] | CREAR | Tests del output |
| `packages/dashboard/src/components/commands/CommandHistory.tsx` [POR CREAR] | CREAR | Tabla de historial |
| `packages/dashboard/src/components/commands/CommandHistory.test.tsx` [POR CREAR] | CREAR | Tests del historial |
| `packages/dashboard/src/components/shared/TerminalViewer.tsx` [POR CREAR] | CREAR | Componente terminal reutilizable |
| `packages/dashboard/src/hooks/useSendCommand.ts` [POR CREAR] | CREAR | Hook de envio de comandos |
| `packages/dashboard/src/hooks/useCommandOutput.ts` [POR CREAR] | CREAR | Hook de output via WS |
| `packages/dashboard/src/hooks/useCommandHistory.ts` [POR CREAR] | CREAR | Hook de historial |
| `packages/dashboard/src/api/api-client.ts` | MODIFICAR | Anadir sendCommand, sendBulkCommand, getCommandHistory, getTemplates |
| `packages/dashboard/src/router/index.tsx` | MODIFICAR | Anadir ruta /commands |

</details>

---

## Tareas

### Tarea 1: AgentSelector, TerminalViewer y componentes base

**Bloqueada por**: ninguna (HIST-029 y HIST-019 deben estar completadas)

#### Branch Strategy
```
feature/HIST-031-commands-page                      <- branch de la HU
 └── feature/HIST-031-T1-base-components           <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `AgentSelector` como multi-select con busqueda y chips removibles que muestra el estado de cada agent. Crear `TerminalViewer` como componente reutilizable con aspecto de terminal (fondo oscuro, monospace, auto-scroll). Estos componentes son la base para el formulario y el output.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `AgentSelector.test.tsx` - renderiza dropdown con agents, busqueda filtra por nombre |
| RED 2 | Escribir test: `AgentSelector.test.tsx` - seleccionar agent agrega chip, click en X del chip lo remueve |
| RED 3 | Escribir test: `AgentSelector.test.tsx` - agents offline muestran dot gris y warning icon |
| RED 4 | Escribir test: `TerminalViewer.test.tsx` - renderiza texto con font monospace y fondo oscuro |
| RED 5 | Escribir test: `TerminalViewer.test.tsx` - nuevo contenido hace auto-scroll al fondo |
| GREEN | Implementar AgentSelector y TerminalViewer |
| REFACTOR | Verificar accesibilidad (aria-labels, keyboard navigation en selector), optimizar renders |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "AgentSelector|TerminalViewer"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- AgentSelector: buscar agents, seleccionar multiples, remover con chip X
- TerminalViewer: texto renderizado con aspecto de terminal, auto-scroll funciona

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-031-T1-base-components` desde `feature/HIST-031-commands-page`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar UX de multi-select, accesibilidad
4. **Entrar en plan mode** -> disenar API de cada componente
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar AgentSelector y TerminalViewer
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-031-commands-page`

---

### Tarea 2: CommandForm con tabs Libre/Template y CommandOutput

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-031-commands-page                      <- branch de la HU
 └── feature/HIST-031-T2-form-output               <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `CommandForm` con tabs para comando libre (textarea) y template (TemplateSelector con parametros dinamicos). Crear `TemplateSelector` que carga templates de la API y genera formulario de parametros. Crear `CommandOutput` que muestra el header (agent, estado) y body (TerminalViewer con output). Crear hooks `useSendCommand` y `useCommandOutput`. Conectar el flujo: formulario -> enviar API -> panel output -> recibir via WS.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `CommandForm.test.tsx` - boton ejecutar disabled sin agent ni comando |
| RED 2 | Escribir test: `CommandForm.test.tsx` - con agent y comando, click ejecutar llama onSubmit con datos correctos |
| RED 3 | Escribir test: `TemplateSelector.test.tsx` - seleccionar template renderiza parametros como inputs |
| RED 4 | Escribir test: `TemplateSelector.test.tsx` - preview del comando final con parametros sustituidos |
| RED 5 | Escribir test: `CommandOutput.test.tsx` - muestra "Ejecutando..." con spinner mientras espera |
| RED 6 | Escribir test: `CommandOutput.test.tsx` - al completar, muestra badge success/failure y exit code |
| GREEN | Implementar CommandForm, TemplateSelector, CommandOutput, useSendCommand, useCommandOutput |
| REFACTOR | Validacion de formulario, UX de advertencia agent offline, edge cases |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "CommandForm|TemplateSelector|CommandOutput"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Seleccionar agent, escribir comando, ejecutar -> output aparece en panel
- Seleccionar template -> parametros aparecen, preview del comando visible
- Enviar a agent offline -> mensaje de advertencia visible antes de enviar
- Comando completa -> badge de estado y duracion visible

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-031-T2-form-output` desde `feature/HIST-031-commands-page`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar UX de formularios con tabs, streaming
4. **Entrar en plan mode** -> disenar flujo de datos formulario -> API -> WS -> output
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar CommandForm y CommandOutput
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-031-commands-page`

---

### Tarea 3: CommandHistory y CommandsPage completa

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-031-commands-page                      <- branch de la HU
 └── feature/HIST-031-T3-history-page              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `CommandHistory` como tabla de historial con filas expandibles para ver output. Crear hook `useCommandHistory` para fetch paginado. Componer la `CommandsPage` completa con formulario, output activo y historial. Anadir ruta `/commands` al router.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `CommandHistory.test.tsx` - renderiza tabla con columnas comando, agent, estado, fecha, duracion |
| RED 2 | Escribir test: `CommandHistory.test.tsx` - click en fila expande y muestra output en TerminalViewer |
| RED 3 | Escribir test: `CommandHistory.test.tsx` - sin historial -> muestra estado vacio |
| RED 4 | Escribir test: `CommandsPage.test.tsx` - renderiza formulario y historial |
| RED 5 | Escribir test: `CommandsPage.test.tsx` - tras enviar comando, output aparece entre formulario e historial |
| GREEN | Implementar CommandHistory, useCommandHistory, CommandsPage |
| REFACTOR | Paginacion del historial, responsive, accesibilidad |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "CommandHistory|CommandsPage"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a /commands -> formulario y historial visibles
- Enviar comando -> panel de output aparece en medio
- Historial muestra comandos pasados, click expande output
- Paginacion funciona en historial

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-031-T3-history-page` desde `feature/HIST-031-commands-page`
2. **Leer `.interface-design/system.md`** antes de implementar
3. **Usar skill `/brainstorming`** -> explorar layout de pagina, UX de filas expandibles
4. **Entrar en plan mode** -> disenar composicion final de la pagina
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Invocar `/interface-design:critique`** al terminar CommandsPage completa
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-031-commands-page`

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
