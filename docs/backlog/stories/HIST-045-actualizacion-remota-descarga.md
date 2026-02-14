# HIST-045: Actualizacion remota de agents: notificacion y descarga

> **Estado**: Pendiente de sprint planning
> **Fase**: 8 - Polish y produccion
> **Depende de**: [HIST-017](./HIST-017-ejecucion-comandos-agent.md)
> **Tamano**: M
> **Story Points**: 8

## Historia de Usuario

**Como** admin **quiero** notificar a agents de nuevas versiones y que las descarguen **para** preparar actualizaciones remotas sin interrumpir el servicio

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-017 el agent puede recibir y ejecutar comandos via Service Bus. No existe mecanismo de actualizacion remota: las actualizaciones del agent se hacen manualmente accediendo a cada servidor. Con decenas o cientos de agents, esto no escala.

### Objetivo
Implementar la primera mitad del flujo de actualizacion remota:
1. **Cloud-API**: Endpoints para disparar updates a agents individuales o en bulk
2. **Cloud-API**: Enviar notificacion de update via Service Bus con URL de descarga y checksum SHA-256
3. **Agent**: Recibir notificacion de update, descargar el paquete, validar checksum
4. **Agent**: Reportar estado de descarga al cloud (downloading, downloaded, download_failed)
5. **Cloud-API**: Almacenar y exponer estado de update por agent

La aplicacion del update (restart + rollback) se implementa en HIST-046.

### Integracion con OpenCode

OpenCode se ejecuta como subproceso del agent. Durante la descarga de una actualizacion, OpenCode sigue funcionando normalmente (la descarga no afecta la ejecucion). OpenCode no participa en el flujo de descarga ni actualizacion - es codigo TypeScript nativo del agent.

**Decision tecnica**: La descarga se implementa como un `UpdateDownloadService` independiente. El paquete descargado se almacena en un directorio temporal (`~/.it-agents/updates/`) hasta que HIST-046 lo aplique. Si hay una descarga en curso y llega otra notificacion de update, la descarga anterior se cancela.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo completo:**
```
Admin en dashboard (o via API)
      |
  POST /agents/:id/update { version, download_url, checksum_sha256 }
  o POST /agents/update { agent_ids: [...], version, download_url, checksum_sha256 }
      |
  Cloud-API:
    1. Valida que el agent existe y esta online
    2. Crea registro en tabla agent_updates: { agent_id, version, status: 'notified', ... }
    3. Envia mensaje via Service Bus al topic agent-commands:
       { type: 'update', version, download_url, checksum_sha256, update_id }
      |
  Agent recibe mensaje de update via Service Bus:
    1. Verifica que no esta ejecutando un comando (si busy, encola update)
    2. Reporta estado 'downloading' al cloud
    3. Descarga el paquete desde download_url a ~/.it-agents/updates/<version>/
    4. Calcula SHA-256 del fichero descargado
    5. Compara con checksum_sha256 esperado
      |
  ┌────────────────────────┐     ┌────────────────────────────┐
  │ Checksum OK            │     │ Checksum FALLO             │
  │ Reporta 'downloaded'   │     │ Elimina fichero corrupto   │
  │ al cloud               │     │ Reporta 'download_failed'  │
  │ Listo para HIST-046    │     │ con motivo del error        │
  └────────────────────────┘     └────────────────────────────┘
      |
  Cloud-API actualiza agent_updates con estado reportado
  Dashboard muestra estado de update por agent
```

**Flujo bulk update:**
```
POST /agents/update
  { agent_ids: ['uuid-1', 'uuid-2', ...], version, download_url, checksum_sha256 }
      |
  Cloud-API para CADA agent:
    1. Valida agent existe
    2. Crea registro agent_updates
    3. Envia mensaje individual via Service Bus
      |
  Respuesta: { update_batch_id, results: [{ agent_id, status, update_id }] }
  (algunos pueden fallar si agent no existe o esta offline)
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── routes/
│   └── updates.ts                       # POST /agents/:id/update, POST /agents/update
├── services/
│   └── updates/
│       ├── update-service.ts            # Logica: crear update, notificar, procesar estado
│       └── index.ts
├── db/
│   └── migrations/
│       └── 0XX_create_agent_updates.sql # Tabla agent_updates
├── __tests__/
│   └── services/
│       └── updates/
│           └── update-service.test.ts

packages/agent/src/
├── services/
│   └── update/
│       ├── index.ts                     # Re-exporta
│       ├── update-download-service.ts   # Orquesta descarga y validacion
│       ├── checksum-validator.ts        # Calcula y compara SHA-256
│       └── download-client.ts           # Descarga HTTP con progreso
├── __tests__/
│   └── services/
│       └── update/
│           ├── update-download-service.test.ts
│           ├── checksum-validator.test.ts
│           └── download-client.test.ts
```

</details>

---

## Fuera de Alcance

- Aplicacion del update, restart y rollback (HIST-046)
- Hosting del paquete de update (se asume URL externa valida, ej: Azure Blob Storage, GitHub Releases)
- Firma digital del paquete (checksum SHA-256 es suficiente para MVP)
- Actualizaciones diferenciales/parciales (siempre paquete completo)
- Auto-update sin intervencion del admin (siempre requiere trigger manual)
- Dashboard de estado de updates (se usa la lista de agents existente con campo de version)
- Rollback de descarga parcial (si falla, se borra y se reporta error)

---

## Acceptance Criteria

- [ ] API: POST /agents/:id/update acepta { version, download_url, checksum_sha256 } y envia notificacion via Service Bus
- [ ] API: POST /agents/update (bulk) acepta { agent_ids, version, download_url, checksum_sha256 } y notifica a multiples agents
- [ ] Bulk update retorna resultado parcial: agents notificados exitosamente y agents fallidos (no existe, offline)
- [ ] Tabla agent_updates creada con: id, agent_id, tenant_id, version, status, download_url, checksum_sha256, error_message, created_at, updated_at
- [ ] Agent recibe notificacion de update via Service Bus y descarga el paquete a ~/.it-agents/updates/<version>/
- [ ] Agent calcula SHA-256 del fichero descargado y lo compara con el checksum esperado
- [ ] Si checksum no coincide: agent elimina fichero, reporta estado 'download_failed' con error "checksum mismatch"
- [ ] Si descarga falla (timeout, 404, error de red): agent reporta estado 'download_failed' con motivo
- [ ] Si agent no tiene espacio en disco suficiente: reporta 'download_failed' con error "insufficient disk space"
- [ ] Agent reporta estados al cloud: 'downloading', 'downloaded', 'download_failed'
- [ ] Cloud-API actualiza tabla agent_updates con el estado reportado por el agent
- [ ] Si llega nueva notificacion de update mientras hay descarga en curso, la anterior se cancela
- [ ] Si agent esta ejecutando un comando (busy), la descarga se encola y se ejecuta cuando termine
- [ ] API: GET /agents/:id/updates devuelve historial de updates del agent

---

## Notas Tecnicas

- **Descarga HTTP**: Usar `node:https` nativo o `undici` para descargar el paquete. Implementar timeout de descarga (configurable, default 5 minutos). Soportar descarga con reintentos (3 intentos con backoff).
- **Checksum SHA-256**: Usar `crypto.createHash('sha256')` de Node.js. Calcular sobre el stream de descarga para no cargar todo en memoria.
- **Espacio en disco**: Antes de descargar, verificar espacio disponible con `fs.statfs()` (Node.js 18.15+). Comparar con Content-Length del response si esta disponible.
- **Directorio de updates**: `~/.it-agents/updates/<version>/agent-<version>.tar.gz`. Limpiar versiones antiguas (mantener solo la actual y la anterior).
- **Mensaje de Service Bus**: `{ type: 'agent_update', update_id, version, download_url, checksum_sha256, timestamp }`. Usar el topic `agent-commands` existente.
- **Tabla agent_updates**: Estados del update: `notified`, `downloading`, `downloaded`, `download_failed`, `applying`, `success`, `rollback`, `failed` (los ultimos 3 para HIST-046).
- **Bulk update**: Limitar a 100 agents por request para evitar sobrecarga. Enviar mensajes de Service Bus en paralelo con `Promise.allSettled`.
- **Seguridad**: La download_url debe ser HTTPS. Validar que la URL es de un dominio confiable (configurable por tenant) para evitar ataques de supply chain.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/db/migrations/0XX_create_agent_updates.sql` [POR CREAR] | CREAR | Tabla agent_updates con RLS |
| `packages/cloud-api/src/routes/updates.ts` [POR CREAR] | CREAR | Endpoints POST /agents/:id/update, POST /agents/update, GET /agents/:id/updates |
| `packages/cloud-api/src/services/updates/update-service.ts` [POR CREAR] | CREAR | Logica: crear update record, enviar notificacion Service Bus, procesar estado |
| `packages/cloud-api/src/services/updates/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/__tests__/services/updates/update-service.test.ts` [POR CREAR] | CREAR | Tests de logica de negocio |
| `packages/cloud-api/src/__tests__/routes/updates.test.ts` [POR CREAR] | CREAR | Tests de integracion de endpoints |
| `packages/agent/src/services/update/update-download-service.ts` [POR CREAR] | CREAR | Orquesta descarga, validacion y reporte de estado |
| `packages/agent/src/services/update/checksum-validator.ts` [POR CREAR] | CREAR | Calcula SHA-256 y compara |
| `packages/agent/src/services/update/download-client.ts` [POR CREAR] | CREAR | Descarga HTTP con timeout, reintentos y progreso |
| `packages/agent/src/services/update/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/update/update-download-service.test.ts` [POR CREAR] | CREAR | Tests de orquestacion de descarga |
| `packages/agent/src/__tests__/services/update/checksum-validator.test.ts` [POR CREAR] | CREAR | Tests de validacion de checksum |
| `packages/agent/src/__tests__/services/update/download-client.test.ts` [POR CREAR] | CREAR | Tests de descarga HTTP |
| `packages/shared/src/types/update.ts` [POR CREAR] | CREAR | Tipos compartidos: UpdateNotification, UpdateStatus |

</details>

---

## Tareas

### Tarea 1: Implementar tabla agent_updates y servicio de updates en cloud-api

**Bloqueada por**: ninguna (HIST-017 debe estar completada)

#### Branch Strategy
```
feature/HIST-045-remote-update                     <- branch de la HU
 └── feature/HIST-045-T1-cloud-update-service      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la migracion SQL para la tabla `agent_updates` con RLS. Implementar `update-service.ts` en cloud-api que crea registros de update, envia notificaciones via Service Bus y procesa reportes de estado de los agents. Crear endpoints POST /agents/:id/update, POST /agents/update (bulk) y GET /agents/:id/updates.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `update-service.test.ts` - `triggerUpdate(agentId, { version, downloadUrl, checksumSha256 })` -> crea registro en BD con status 'notified' y envia mensaje via Service Bus mock |
| RED 2 | Escribir test: `triggerUpdate` para agent que no existe -> lanza AgentNotFoundError |
| RED 3 | Escribir test: `triggerBulkUpdate(agentIds, ...)` -> crea registros para cada agent, retorna resultados parciales |
| RED 4 | Escribir test: `processStatusReport(updateId, status)` -> actualiza registro en BD |
| RED 5 | Escribir test: bulk update con mas de 100 agents -> lanza BulkLimitExceededError |
| GREEN | Implementar migracion SQL, update-service y routes |
| REFACTOR | Extraer validaciones, unificar formato de respuesta |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "update-service"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- POST /agents/:id/update con datos validos -> 200 con update_id
- GET /agents/:id/updates -> historial de updates

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-045-T1-cloud-update-service` desde `feature/HIST-045-remote-update`
2. **Usar skill `/brainstorming`** -> explorar esquema de tabla, formato de mensaje Service Bus
3. **Entrar en plan mode** -> disenar API de updates, flujo de bulk update
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-045-remote-update`

---

### Tarea 2: Implementar descarga y validacion de checksum en agent

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-045-remote-update                      <- branch de la HU
 └── feature/HIST-045-T2-agent-download             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear en el agent: `download-client.ts` para descargar el paquete por HTTP con timeout y reintentos, `checksum-validator.ts` para calcular SHA-256 y comparar, y `update-download-service.ts` que orquesta todo el flujo: recibir notificacion, verificar espacio en disco, descargar, validar checksum, reportar estado al cloud. Gestionar cancelacion si llega nueva notificacion de update.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `checksum-validator.test.ts` - `validate(filePath, expectedSha256)` con fichero correcto -> retorna true |
| RED 2 | Escribir test: `validate` con checksum incorrecto -> retorna false |
| RED 3 | Escribir test: `download-client.test.ts` - `download(url, destPath)` con servidor mock -> descarga fichero correctamente |
| RED 4 | Escribir test: `download` con URL que retorna 404 -> lanza DownloadError |
| RED 5 | Escribir test: `download` con timeout -> lanza DownloadTimeoutError |
| RED 6 | Escribir test: `update-download-service.test.ts` - recibe notificacion de update -> descarga, valida checksum OK, reporta 'downloaded' |
| RED 7 | Escribir test: descarga con checksum invalido -> elimina fichero, reporta 'download_failed' con motivo |
| RED 8 | Escribir test: nueva notificacion mientras descarga en curso -> cancela descarga anterior |
| RED 9 | Escribir test: agent esta busy -> encola update, ejecuta cuando termina comando |
| GREEN | Implementar download-client, checksum-validator, update-download-service |
| REFACTOR | Verificar limpieza de ficheros temporales, manejo de AbortController |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "update"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar update a agent con URL valida y checksum correcto -> descarga exitosa
- Enviar update con checksum incorrecto -> agent reporta download_failed
- Enviar dos updates seguidos -> primera descarga se cancela

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-045-T2-agent-download` desde `feature/HIST-045-remote-update`
2. **Consultar docs de OpenCode** -> verificar si hay consideraciones especiales para updates del host process
3. **Usar skill `/brainstorming`** -> explorar manejo de descarga, AbortController, limpieza
4. **Entrar en plan mode** -> disenar flujo de descarga con cancelacion y reintentos
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-045-remote-update`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Antes de tarea agent | Consultar docs OpenCode | Verificar compatibilidad con updates |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
