# HIST-071: Refinamiento MVP - Bugs, completitud y estabilidad

> **Estado**: Pendiente de sprint planning
> **Fase**: 5-8 (transversal a todas las fases implementadas)
> **Depende de**: Todas las HU de Fases 0-8 (ya marcadas como Done)
> **Tamano**: XL
> **Story Points**: 21
> **Prioridad**: CRITICA - Bloqueante para continuar con Fase 9+

## Historia de Usuario

**Como** equipo de desarrollo **quiero** revisar, corregir y completar todas las funcionalidades implementadas en las Fases 0-8 **para** tener un MVP realmente funcional y estable antes de continuar con nuevas fases

---

## Contexto y Motivacion

Al probar el MVP completo (48 HUs marcadas como Done), se han detectado multiples problemas transversales:

1. **Comandos sin respuesta visible**: Comandos como `mkdir` que no producen stdout muestran "Waiting for output..." permanentemente aunque hayan completado con exito
2. **Comandos no contemplados**: La sanitizacion bloquea pipes, redirecciones y chaining, pero el dashboard no comunica esto al usuario. Comandos validos pero sin output no dan feedback adecuado
3. **OpenCode/Pi-Nano sin configuracion**: El paradigma IA-first requiere configurar un proveedor de IA (OpenCode o alternativa) pero no existe UI ni flujo para hacerlo
4. **Frontend con datos mock**: Settings, Users y Diagnostics usan datos hardcodeados en lugar de llamar a la API
5. **WebSocket no conectado**: La infraestructura existe pero no esta wired - cero updates en tiempo real
6. **Error handling silencioso**: Errores de API se tragan sin informar al usuario
7. **Inconsistencia de idioma**: Mezcla espanol/ingles en la UI sin i18n

---

## Descripcion Tecnica

### Inventario de defectos por area

<details>
<summary>A. COMMANDS - Envio y visualizacion de comandos (HIST-017, HIST-019, HIST-031)</summary>

#### A1. Output vacio no diferenciado de "esperando"
- **Problema**: `TerminalViewer` muestra "Waiting for output..." cuando `content` es falsy. Comandos como `mkdir`, `touch`, `cp` completan con exit_code=0 y stdout vacio, pero el visor sigue mostrando "Waiting..."
- **Impacto**: El operador no sabe si el comando termino o sigue ejecutandose
- **Ficheros**: `packages/dashboard/src/components/shared/TerminalViewer.tsx`, `packages/dashboard/src/components/commands/CommandOutput.tsx`
- **Fix**: Cuando `status !== 'running'` y `output === ''`, mostrar "Command completed successfully (no output)" o similar, con el exit code

#### A2. Error_message no se muestra
- **Problema**: `CommandOutput` solo muestra `output` (stdout). El campo `error_message` (stderr) del resultado no se pasa ni se renderiza
- **Impacto**: Comandos que fallan no muestran el motivo (ej: `mkdir /root/test` -> "Permission denied" en stderr, pero el dashboard muestra output vacio)
- **Ficheros**: `packages/dashboard/src/hooks/useCommands.ts` (linea 94-98, solo mapea `output`), `packages/dashboard/src/components/commands/CommandOutput.tsx`
- **Fix**: Mapear `error_message` en el hook, mostrar stderr en rojo en CommandOutput

#### A3. Comandos bloqueados por sanitizacion sin feedback
- **Problema**: El agent bloquea comandos con pipes (`|`), redirecciones (`>`), o chaining (`&&`). La API retorna error pero el dashboard no muestra un mensaje explicativo
- **Impacto**: El operador no entiende por que `ps aux | grep nginx` no funciona
- **Ficheros**: `packages/agent/src/services/command-executor/command-sanitizer.ts`, `packages/dashboard/src/components/commands/CommandForm.tsx`
- **Fix**: Mostrar tooltip/nota en el formulario con restricciones. Mostrar mensaje claro si el comando es rechazado

#### A4. No hay TemplateSelector
- **Problema**: La HU HIST-031 especifica un tab "Template" en CommandForm con selector de templates y formulario de parametros dinamico. No esta implementado - solo existe el input libre
- **Impacto**: Los prompt templates (HIST-022) no son accesibles desde el dashboard
- **Ficheros**: Falta crear `packages/dashboard/src/components/commands/TemplateSelector.tsx`
- **Fix**: Implementar TemplateSelector con carga de templates via API y formulario de parametros

#### A5. Sin warning para agent offline
- **Problema**: Al enviar un comando a un agent offline, no hay advertencia previa. El comando se encola silenciosamente
- **Impacto**: El operador espera una respuesta que no llegara hasta que el agent se reconecte
- **Ficheros**: `packages/dashboard/src/pages/commands/CommandsPage.tsx`, `packages/dashboard/src/components/commands/CommandForm.tsx`
- **Fix**: Verificar estado del agent antes de enviar, mostrar warning "Agent offline - el comando se encolara"

#### A6. Polling sin limite de reintentos
- **Problema**: El polling de estado del comando (`useCommands.ts` linea 85-112) reintenta indefinidamente cada 2s si el servidor no responde
- **Impacto**: Fuga de recursos, requests inutiles si el backend cayo
- **Ficheros**: `packages/dashboard/src/hooks/useCommands.ts`
- **Fix**: Anadir max retries (ej: 30 intentos = 1 minuto), luego mostrar error

#### A7. Errores de submit silenciosos
- **Problema**: `submitCommand` y `submitBulk` no capturan errores de la API (no hay catch). Si falla, el error se propaga sin feedback
- **Impacto**: El operador no sabe que el comando no se envio
- **Ficheros**: `packages/dashboard/src/hooks/useCommands.ts` (linea 119-144, 146-178)
- **Fix**: Anadir try-catch con estado de error y mostrarlo en la UI

</details>

<details>
<summary>B. WEBSOCKET - Actualizaciones en tiempo real (HIST-029)</summary>

#### B1. WebSocket Provider no instanciado
- **Problema**: `ws-client.ts`, `ws-context.tsx` y `useRealtimeEvent.ts` estan implementados, pero el `RealtimeProvider` nunca se monta en el arbol de componentes
- **Impacto**: Cero actualizaciones en tiempo real. Todo funciona por polling
- **Ficheros**: `packages/dashboard/src/realtime/ws-context.tsx`, `packages/dashboard/src/main.tsx` o `App.tsx`
- **Fix**: Montar RealtimeProvider en el arbol de la app

#### B2. WebSocket no integrado en el servidor
- **Problema**: `ws-handler.ts` existe en cloud-api pero no esta conectado al servidor HTTP. No hay upgrade handler para WebSocket
- **Impacto**: Aunque el frontend intente conectar, el servidor no aceptara la conexion
- **Ficheros**: `packages/cloud-api/src/websocket/ws-handler.ts`, `packages/cloud-api/src/server.ts` (o equivalente)
- **Fix**: Integrar ws-handler en el servidor HTTP con upgrade handler y autenticacion

#### B3. Eventos no conectados a WebSocket
- **Problema**: Los servicios emiten eventos via `appEvents.emit()` (ej: `command_completed`) pero no hay listener que los reenvie via WebSocket
- **Impacto**: Aunque WebSocket estuviera conectado, no recibiria eventos
- **Ficheros**: `packages/cloud-api/src/services/command-result-service.ts`, `packages/cloud-api/src/websocket/ws-handler.ts`
- **Fix**: Crear bridge entre appEvents y WsHandler.broadcast()

#### B4. Paginas no suscritas a eventos WebSocket
- **Problema**: Ninguna pagina usa `useRealtimeEvent` para suscribirse a updates
- **Impacto**: Aun con WebSocket funcional, las paginas no reaccionarian
- **Ficheros**: Todas las paginas (CommandsPage, AgentsListPage, ApprovalsPage, etc.)
- **Fix**: Integrar useRealtimeEvent en paginas clave para actualizar estado en tiempo real

</details>

<details>
<summary>C. SETTINGS Y CONFIGURACION (HIST-048, HIST-043)</summary>

#### C1. Settings con datos mock
- **Problema**: `SettingsPageWrapper.tsx` retorna un objeto mock hardcodeado. No llama a la API
- **Impacto**: Cambios en settings no se guardan ni persisten
- **Ficheros**: `packages/dashboard/src/pages/settings/SettingsPageWrapper.tsx`
- **Fix**: Reemplazar mock con llamadas a la API real (`GET/PUT /tenant/settings/approval-policy`, etc.)

#### C2. Users con datos mock
- **Problema**: `UsersPageWrapper.tsx` retorna un usuario mock. No llama a la API
- **Impacto**: No se ven los usuarios reales, no se pueden invitar ni gestionar
- **Ficheros**: `packages/dashboard/src/pages/settings/UsersPageWrapper.tsx`
- **Fix**: Conectar con `GET /users`, `POST /users`, `PUT /users/:id`, `DELETE /users/:id`

#### C3. Sin configuracion de agente IA
- **Problema**: El paradigma IA-first (OpenCode/pi-nano) requiere que cada tenant configure su proveedor IA. No existe pagina de configuracion ni endpoints
- **Impacto**: No hay forma de configurar OpenCode desde el dashboard. La integracion IA no funciona sin configuracion manual en el servidor
- **Ficheros**: No existen - hay que crear pagina de settings de IA + endpoints de API
- **Fix**: Crear seccion "AI Provider" en Settings con:
  - Seleccion de provider (OpenCode, pi-nano, custom)
  - URL del servicio / API key
  - Modelo por defecto (fast/standard/deep)
  - Test de conexion
  - Endpoint API: `GET/PUT /tenant/settings/ai-provider`

#### C4. Callbacks de Settings vacios
- **Problema**: Los callbacks `onSave` en las secciones de settings (ApprovalSettingsSection, RetentionSettingsSection, AlertSettingsSection) no persisten los cambios
- **Impacto**: El usuario cree que guardo pero nada cambia
- **Ficheros**: `packages/dashboard/src/pages/settings/SettingsPageWrapper.tsx`
- **Fix**: Implementar llamadas PUT a la API en cada callback onSave

</details>

<details>
<summary>D. DIAGNOSTICOS (HIST-040, HIST-041, HIST-042)</summary>

#### D1. DiagnosticPageWrapper completamente stubbed
- **Problema**: El componente tiene status hardcodeado a `'pending'`, todos los handlers vacios (handleRetry, handleAcceptAction, handleModifyAction, handleDismissAction)
- **Impacto**: La pagina de diagnosticos es completamente no funcional
- **Ficheros**: `packages/dashboard/src/pages/diagnostics/DiagnosticPageWrapper.tsx`
- **Fix**: Implementar flujo completo:
  1. Llamar `POST /agents/:id/diagnostics` para iniciar
  2. Polling o WebSocket para estado
  3. Mostrar resultados (root cause, actions)
  4. Handlers para aceptar/modificar/descartar acciones
  5. Feedback post-diagnostico

#### D2. Diagnostico no wired en el agent
- **Problema**: `diagnostic-handler.ts` existe en el agent pero no esta conectado al flujo principal en `main.ts`
- **Impacto**: Aunque el cloud envie una solicitud de diagnostico, el agent no la procesara
- **Ficheros**: `packages/agent/src/main.ts`, `packages/agent/src/services/diagnostics/diagnostic-handler.ts`
- **Fix**: Registrar handler de diagnostico en la suscripcion de Service Bus del agent

#### D3. Historial de diagnosticos no conectado
- **Problema**: `DiagnosticsListPage` y `DiagnosticHistory` existen pero el flujo de crear diagnostico no alimenta el historial
- **Impacto**: Diagnosticos completados no aparecen en el historial
- **Ficheros**: `packages/dashboard/src/pages/diagnostics/components/DiagnosticsListPage.tsx`
- **Fix**: Conectar con `GET /agents/:id/diagnostics` y actualizar tras completar

</details>

<details>
<summary>E. APROBACIONES (HIST-036, HIST-037)</summary>

#### E1. Errores silenciosos en AprovalsPage
- **Problema**: El `catch` en la carga de aprobaciones (linea 19-20) hace `// ignore` sin mostrar error
- **Impacto**: Si la API falla, lista vacia sin explicacion
- **Ficheros**: `packages/dashboard/src/pages/approvals/ApprovalsPage.tsx`
- **Fix**: Mostrar estado de error con retry

#### E2. Tab historial placeholder
- **Problema**: El tab "Historial" muestra "proximamente" en lugar de datos reales
- **Impacto**: No hay forma de revisar decisiones pasadas
- **Ficheros**: `packages/dashboard/src/pages/approvals/ApprovalsPage.tsx`
- **Fix**: Conectar con `GET /audit/approvals` para mostrar historial

#### E3. Sin try-catch en rutas de approval del backend
- **Problema**: Los endpoints de approval-requests no tienen try-catch
- **Impacto**: Errores no manejados provocan 500 sin mensaje util
- **Ficheros**: `packages/cloud-api/src/routes/approval-requests.ts`
- **Fix**: Anadir try-catch con respuestas de error apropiadas

#### E4. Timeout de aprobaciones no enforced
- **Problema**: Las approval requests tienen `timeout_minutes` pero no se verifica si ya expiraron al hacer decide
- **Impacto**: Se pueden aprobar/rechazar requests que ya deberian haber expirado
- **Ficheros**: `packages/cloud-api/src/services/approval-flow-service.ts`
- **Fix**: Verificar expiracion antes de permitir decision

</details>

<details>
<summary>F. HOME PAGE Y METRICAS (HIST-030, HIST-032)</summary>

#### F1. HomePage con valores hardcodeados
- **Problema**: "Active Alerts" y "Pending Approvals" estan hardcodeados a 0
- **Impacto**: El overview dashboard no refleja la realidad
- **Ficheros**: `packages/dashboard/src/pages/home/HomePage.tsx`
- **Fix**: Llamar a `GET /alerts?status=active` y `GET /approval-requests` para contar

#### F2. ActivityFeed vacio
- **Problema**: El componente ActivityFeed existe pero recibe array vacio hardcodeado
- **Impacto**: El timeline de actividad no muestra nada
- **Ficheros**: `packages/dashboard/src/pages/home/HomePage.tsx`, `packages/dashboard/src/components/home/ActivityFeed.tsx`
- **Fix**: Crear endpoint de actividad reciente o agregar eventos de multiples fuentes

#### F3. Metricas fallan silenciosamente
- **Problema**: `useAgentMetrics` hace `// silently fail` en el catch
- **Impacto**: Graficas de metricas vacias sin explicacion
- **Ficheros**: `packages/dashboard/src/hooks/useAgentMetrics.ts`
- **Fix**: Mostrar estado de error con opcion de retry

</details>

<details>
<summary>G. BACKEND - Error handling y seguridad (transversal)</summary>

#### G1. Rutas sin try-catch
- **Problema**: diagnostics.ts, approval-requests.ts, audit-routes.ts, users.ts (GET), updates.ts carecen de try-catch
- **Impacto**: Errores no manejados causan 500 generico sin informacion
- **Ficheros**: Multiples en `packages/cloud-api/src/routes/`
- **Fix**: Anadir try-catch consistente o middleware de error global

#### G2. Validacion de tenant debil en updates
- **Problema**: Las rutas de updates no validan tenantId correctamente
- **Impacto**: Posible acceso cross-tenant a informacion de updates
- **Ficheros**: `packages/cloud-api/src/routes/updates.ts`
- **Fix**: Validar tenantId en todas las rutas, devolver 403 si falta

#### G3. Health check minimo
- **Problema**: `GET /health` solo retorna `{ status: 'ok' }` sin verificar dependencias
- **Impacto**: Indica "ok" aunque DB o Service Bus esten caidos
- **Ficheros**: Health check route
- **Fix**: Verificar conectividad a PostgreSQL y Service Bus

</details>

<details>
<summary>H. TAREAS PROGRAMADAS (HIST-020, HIST-021, HIST-033)</summary>

#### H1. Sin edicion de tareas existentes
- **Problema**: ScheduledTaskForm solo permite crear nuevas tareas. No hay modo edicion
- **Impacto**: Para modificar una tarea hay que borrarla y recrearla
- **Ficheros**: `packages/dashboard/src/pages/ScheduledTasks/ScheduledTaskForm.tsx`
- **Fix**: Reutilizar formulario en modo edicion, pre-poblar campos, PUT al guardar

#### H2. Cron invalido no bloquea submit
- **Problema**: `describeCron()` muestra "Invalid cron" pero el boton de submit sigue habilitado
- **Impacto**: Se pueden crear tareas con cron invalido que nunca se ejecutaran
- **Ficheros**: `packages/dashboard/src/pages/ScheduledTasks/ScheduledTaskForm.tsx`
- **Fix**: Deshabilitar submit si cron es invalido

#### H3. Resultados de ejecucion no visibles
- **Problema**: ScheduledTaskDetail muestra historial de ejecuciones (success/failure) pero no el output/resultado
- **Impacto**: No se puede ver que devolvio la ejecucion de la tarea
- **Ficheros**: `packages/dashboard/src/pages/ScheduledTasks/ScheduledTaskDetail.tsx`
- **Fix**: Mostrar output de cada ejecucion expandible (similar a CommandHistory)

</details>

---

## Fuera de Alcance

- Nuevas funcionalidades de Fase 9+ (self-healing, runbooks, inventario)
- Localizacion completa (i18n) - se hara como HU separada
- Tests e2e completos - se hara como HU separada
- Output streaming real durante ejecucion de comandos (requiere nuevo evento WS `command_output_chunk`)
- Bulk approval de multiples requests
- Busqueda/filtrado en lista de agents

---

## Acceptance Criteria

### Commands (A)
- [ ] Comandos sin stdout (mkdir, touch, cp) muestran "Comando ejecutado correctamente (sin output)" con exit code 0 al completar
- [ ] El campo `error_message` (stderr) se muestra en rojo debajo del output cuando existe
- [ ] El formulario de comandos muestra nota informativa sobre restricciones (sin pipes, sin redirecciones)
- [ ] Si un comando es rechazado por sanitizacion, se muestra mensaje claro al usuario
- [ ] TemplateSelector implementado: carga templates via API, muestra parametros dinamicos, preview del comando
- [ ] Advertencia visible al enviar comando a agent offline
- [ ] Polling de comandos tiene limite de reintentos (max 30) con mensaje de timeout
- [ ] Errores de submit se capturan y muestran en la UI

### WebSocket (B)
- [ ] RealtimeProvider montado en el arbol de componentes
- [ ] Servidor cloud-api acepta conexiones WebSocket con autenticacion
- [ ] Eventos de appEvents se redirigen a clientes WebSocket del tenant
- [ ] CommandsPage se actualiza via WebSocket al completar comandos
- [ ] AgentsListPage refleja cambios de estado de agents en tiempo real

### Settings (C)
- [ ] SettingsPage carga datos reales via API
- [ ] Cambios en settings se persisten via PUT
- [ ] UsersPage muestra usuarios reales del tenant
- [ ] Invitar, cambiar rol y eliminar usuarios funciona via API
- [ ] Seccion "AI Provider" en Settings permite configurar proveedor (OpenCode/pi-nano), URL, modelo por defecto
- [ ] Boton "Test Connection" verifica conectividad con el proveedor IA

### Diagnosticos (D)
- [ ] DiagnosticPageWrapper inicia diagnostico real via API
- [ ] Muestra progreso de analisis (pending -> analyzing -> completed)
- [ ] Handlers de acciones funcionan (accept, modify, dismiss)
- [ ] Historial de diagnosticos carga datos reales
- [ ] Agent procesa solicitudes de diagnostico recibidas via Service Bus

### Aprobaciones (E)
- [ ] Errores de carga de aprobaciones se muestran con retry
- [ ] Tab historial muestra decisiones pasadas via API
- [ ] Endpoints de aprobaciones tienen try-catch con mensajes de error utiles
- [ ] Requests expiradas no pueden ser aprobadas/rechazadas

### Home (F)
- [ ] Contadores de alertas activas y aprobaciones pendientes son reales
- [ ] ActivityFeed muestra actividad reciente (o seccion oculta si no hay datos)
- [ ] Metricas de agent muestran error con retry si la API falla

### Backend (G)
- [ ] Todas las rutas tienen try-catch o middleware de error consistente
- [ ] Validacion de tenant en todas las rutas de updates
- [ ] Health check verifica DB y Service Bus

### Tareas Programadas (H)
- [ ] Formulario soporta modo edicion para tareas existentes
- [ ] Cron invalido deshabilita submit
- [ ] Output de ejecuciones pasadas visible en el detalle de la tarea

---

## Tareas

### Tarea 1: Commands - Output y error handling (A1, A2, A3, A6, A7)

**Branch**: `fix/HIST-071-T1-commands-output`

#### Descripcion
Corregir TerminalViewer para diferenciar "esperando" de "sin output". Mostrar error_message (stderr) en CommandOutput. Anadir nota de restricciones en CommandForm. Limitar polling y capturar errores de submit.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `TerminalViewer.tsx` | Anadir prop `status` para diferenciar running de completed-empty |
| `CommandOutput.tsx` | Aceptar y renderizar `errorMessage` (stderr en rojo) |
| `useCommands.ts` | Mapear `error_message` del API. Anadir max retries al polling. Try-catch en submit con estado error |
| `CommandForm.tsx` | Nota informativa de restricciones. Estado de error de submit |
| `CommandsPage.tsx` | Mostrar error de submit al usuario |

---

### Tarea 2: Commands - TemplateSelector y warning agent offline (A4, A5)

**Branch**: `fix/HIST-071-T2-templates-offline-warning`

#### Descripcion
Implementar TemplateSelector con carga de templates via API y formulario de parametros. Anadir warning al enviar a agent offline.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `TemplateSelector.tsx` | CREAR - Selector de templates con parametros dinamicos |
| `CommandForm.tsx` | Integrar tabs Libre/Template, warning agent offline |
| `useCommands.ts` o nuevo hook | Carga de templates via `GET /templates` |

---

### Tarea 3: WebSocket end-to-end (B1, B2, B3, B4)

**Branch**: `fix/HIST-071-T3-websocket-integration`

#### Descripcion
Integrar WebSocket en servidor, montar provider en frontend, crear bridge de eventos, suscribir paginas clave.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `cloud-api/src/server.ts` | Integrar ws-handler con upgrade handler |
| `cloud-api/src/websocket/ws-handler.ts` | Conectar con appEvents para broadcast |
| `dashboard/src/main.tsx` o `App.tsx` | Montar RealtimeProvider |
| `CommandsPage.tsx` | Suscribir a command_completed via useRealtimeEvent |
| `AgentsListPage.tsx` | Suscribir a agent_status_changed |
| `ApprovalsPage.tsx` | Suscribir a approval_created |

---

### Tarea 4: Settings y Users reales (C1, C2, C4)

**Branch**: `fix/HIST-071-T4-settings-users-api`

#### Descripcion
Reemplazar datos mock en Settings y Users con llamadas API reales.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `SettingsPageWrapper.tsx` | Fetch real + callbacks con PUT |
| `UsersPageWrapper.tsx` | Fetch real + CRUD usuarios via API |
| Hooks nuevos | `useSettings.ts`, `useUsers.ts` |

---

### Tarea 5: Configuracion de AI Provider (C3)

**Branch**: `fix/HIST-071-T5-ai-provider-settings`

#### Descripcion
Crear seccion de configuracion de proveedor IA en Settings. Crear endpoints API para guardar configuracion.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `AiProviderSettingsSection.tsx` | CREAR - Formulario de configuracion IA |
| `SettingsPage.tsx` | Integrar nueva seccion |
| `cloud-api/routes/tenant-settings.ts` | Endpoints GET/PUT ai-provider |
| `cloud-api/migrations/` | Tabla o columna para ai_provider config |

---

### Tarea 6: Diagnosticos funcionales (D1, D2, D3)

**Branch**: `fix/HIST-071-T6-diagnostics-flow`

#### Descripcion
Conectar el flujo completo de diagnosticos: dashboard -> API -> Service Bus -> agent -> respuesta -> dashboard.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `DiagnosticPageWrapper.tsx` | Implementar flujo real con API calls y handlers |
| `agent/src/main.ts` | Registrar diagnostic-handler en suscripcion Service Bus |
| `DiagnosticsListPage.tsx` | Conectar con API para historial |
| `cloud-api/routes/diagnostics.ts` | Anadir try-catch |

---

### Tarea 7: Aprobaciones completas (E1, E2, E3, E4)

**Branch**: `fix/HIST-071-T7-approvals-complete`

#### Descripcion
Error handling en frontend y backend de aprobaciones. Implementar tab historial. Enforcement de timeout.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `ApprovalsPage.tsx` | Error handling, tab historial con datos reales |
| `approval-requests.ts` (cloud-api) | Try-catch en todas las rutas |
| `approval-flow-service.ts` | Verificar expiracion antes de decide |

---

### Tarea 8: Home overview y metricas reales (F1, F2, F3)

**Branch**: `fix/HIST-071-T8-home-metrics`

#### Descripcion
Conectar contadores de HomePage con datos reales. Corregir error handling de metricas.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `HomePage.tsx` | Fetch contadores reales de alertas y aprobaciones |
| `ActivityFeed.tsx` | Conectar o desactivar si no hay endpoint |
| `useAgentMetrics.ts` | Mostrar error con retry en lugar de silenciar |

---

### Tarea 9: Backend error handling y seguridad (G1, G2, G3)

**Branch**: `fix/HIST-071-T9-backend-hardening`

#### Descripcion
Anadir error handling consistente, validacion de tenant, health check completo.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `diagnostics.ts`, `audit-routes.ts`, `users.ts`, `updates.ts` | Try-catch |
| `updates.ts` | Validacion de tenantId |
| Health check | Verificar DB + Service Bus |

---

### Tarea 10: Tareas programadas - edicion y validacion (H1, H2, H3)

**Branch**: `fix/HIST-071-T10-scheduled-tasks-polish`

#### Descripcion
Modo edicion en formulario, validacion de cron que bloquea submit, output de ejecuciones visible.

#### Cambios
| Fichero | Cambio |
|---------|--------|
| `ScheduledTaskForm.tsx` | Modo edicion, cron invalido deshabilita submit |
| `ScheduledTaskDetail.tsx` | Output expandible por ejecucion |
| `ScheduledTasksList.tsx` | Boton editar por tarea |

---

## Criterio de Verificacion Final

Antes de marcar esta HU como Done:
1. `pnpm typecheck` pasa sin errores en todos los packages
2. `pnpm test` pasa en todos los packages
3. `pnpm build` genera artefactos sin errores
4. Test manual del flujo completo:
   - Enviar `hostname` a un agent -> output visible
   - Enviar `mkdir /tmp/test` -> "Completado sin output" + exit code 0
   - Enviar `ls /nonexistent` -> stderr visible en rojo
   - Abrir Settings -> datos reales cargados
   - Cambiar setting -> persiste tras refresh
   - Iniciar diagnostico -> progreso visible -> resultado con acciones
   - Aprobar un request de aprobacion -> estado cambia
   - Crear tarea programada -> editar -> pausar -> eliminar

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `EnterPlanMode` | Disenar fix sin tocar codigo |
| Antes de UI | Leer `.interface-design/system.md` | Seguir direction de diseno |
| Al terminar tarea | `pnpm typecheck && pnpm test` | Verificar que no se rompio nada |
| Al completar T3 (WebSocket) | Test manual E2E | Verificar actualizaciones en tiempo real |
| Al completar HU | Test manual completo | Verificar todos los acceptance criteria |

---

## Estimacion

| Tarea | SP | Dependencias |
|-------|----|-------------|
| T1: Commands output | 2 | Ninguna |
| T2: Templates + offline warning | 3 | T1 |
| T3: WebSocket E2E | 3 | Ninguna |
| T4: Settings + Users API | 2 | Ninguna |
| T5: AI Provider config | 3 | T4 |
| T6: Diagnosticos | 3 | T3, T5 |
| T7: Aprobaciones | 2 | T3 |
| T8: Home + metricas | 1 | T4 |
| T9: Backend hardening | 1 | Ninguna |
| T10: Tareas programadas | 1 | Ninguna |
| **Total** | **21** | |

Tareas T1, T3, T4, T9 y T10 pueden ejecutarse **en paralelo** (sin dependencias entre si).
