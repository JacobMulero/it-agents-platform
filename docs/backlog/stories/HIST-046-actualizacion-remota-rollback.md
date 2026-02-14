# HIST-046: Actualizacion remota de agents: restart y rollback

> **Estado**: Pendiente de sprint planning
> **Fase**: 8 - Polish y produccion
> **Depende de**: [HIST-045](./HIST-045-actualizacion-remota-descarga.md)
> **Tamano**: M
> **Story Points**: 8

## Historia de Usuario

**Como** agent **quiero** aplicar una actualizacion descargada con graceful restart y rollback automatico **para** actualizar sin perder servicio ni quedar inaccesible

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-045 el agent puede recibir notificaciones de update, descargar el paquete y validar el checksum. El paquete descargado queda en `~/.it-agents/updates/<version>/`. Falta la segunda mitad: aplicar el update con un restart graceful y, si la nueva version falla, hacer rollback automatico a la version anterior.

### Objetivo
Implementar el flujo de aplicacion de update en el agent:
1. **Graceful shutdown**: Esperar a que comandos en ejecucion terminen (con timeout), detener heartbeat, cerrar conexiones
2. **Swap de binarios**: Reemplazar la version actual con la descargada, guardar backup de la anterior
3. **Restart**: Lanzar la nueva version como proceso hijo y monitorizar
4. **Health check**: Verificar que la nueva version arranca correctamente en 30 segundos
5. **Rollback**: Si no arranca en 30s, restaurar la version anterior y reiniciar
6. **Reporte**: Informar al cloud del resultado (success, rollback, failed)

### Integracion con OpenCode

OpenCode se ejecuta como subproceso del agent. Durante un update, OpenCode sera detenido como parte del graceful shutdown (el agent principal se detiene, lo que implica que OpenCode tambien se detiene). Al reiniciar con la nueva version, OpenCode se relanzara automaticamente.

**Decision tecnica**: El update se gestiona via un script wrapper (`update-runner.sh` / `update-runner.ps1`) que:
1. Recibe la senal del agent principal de que debe aplicar el update
2. Detiene el agent principal (graceful)
3. Hace swap de binarios
4. Arranca la nueva version
5. Espera health check (30s)
6. Si falla: rollback y restart version anterior
7. El script wrapper persiste independientemente del agent (es el unico componente que NO se actualiza)

**Importante**: OpenCode no participa en el flujo de update/rollback. Es codigo nativo del agent y del script wrapper.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo de aplicacion de update:**
```
HIST-045 completa: paquete descargado y validado en ~/.it-agents/updates/<version>/
      |
  Agent decide aplicar update:
    - Si esta idle (online): aplica inmediatamente
    - Si esta busy: espera a que el comando actual termine (max 60s), luego aplica
      |
  Fase 1: Graceful Shutdown
    1. Agent reporta estado 'applying' al cloud
    2. Deja de aceptar nuevos comandos
    3. Espera a que comandos en ejecucion terminen (max 60s)
    4. Detiene heartbeat
    5. Cierra conexion Service Bus
    6. Guarda estado pre-update: { version_anterior, timestamp, pending_tasks }
    7. Senal al update-runner.sh: "apply update"
      |
  Fase 2: Swap de Binarios (update-runner.sh)
    1. Copia version actual a ~/.it-agents/backup/<version>/
    2. Extrae paquete descargado
    3. Reemplaza binarios
    4. Arranca nueva version
      |
  Fase 3: Health Check (update-runner.sh, 30s timeout)
    1. Espera a que la nueva version arranque
    2. Verifica: proceso corriendo, heartbeat enviado, Service Bus conectado
      |
  ┌────────────────────────┐     ┌────────────────────────────┐
  │ Health Check OK        │     │ Health Check FALLO         │
  │  (< 30s)               │     │  (timeout o crash)         │
  │                        │     │                            │
  │ Agent nueva version:   │     │ update-runner.sh:          │
  │  1. Reporta 'success'  │     │  1. Mata proceso nueva ver │
  │  2. Limpia backup      │     │  2. Restaura backup        │
  │  3. Operacion normal   │     │  3. Arranca version ant.   │
  │                        │     │  4. Agent reporta 'rollback'│
  └────────────────────────┘     └────────────────────────────┘
                                          |
                                  ┌───────+────────┐
                                  │ Rollback OK?    │
                                  ├────────┬────────┤
                                  │  SI    │   NO   │
                                  │ Agent  │ Agent  │
                                  │ opera  │ queda  │
                                  │ con ver│ inacces│
                                  │ ant.   │ ible   │
                                  │ Reporta│ Alerta │
                                  │'rollbk'│'failed'│
                                  └────────┴────────┘
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   └── update/
│       ├── update-apply-service.ts      # Orquesta: shutdown, senal a runner, health check
│       ├── graceful-shutdown.ts         # Detiene servicios ordenadamente
│       ├── health-checker.ts            # Verifica que la nueva version arranca OK
│       └── update-state.ts             # Persiste estado pre/post update
├── scripts/
│   ├── update-runner.sh                # Script wrapper Linux/macOS
│   └── update-runner.ps1              # Script wrapper Windows
├── __tests__/
│   └── services/
│       └── update/
│           ├── update-apply-service.test.ts
│           ├── graceful-shutdown.test.ts
│           ├── health-checker.test.ts
│           └── update-state.test.ts
```

</details>

---

## Fuera de Alcance

- Descarga del paquete (HIST-045)
- Updates diferenciales/parciales (siempre paquete completo)
- Rollback manual desde el dashboard (solo rollback automatico)
- Update del script wrapper update-runner.sh (se considera inmutable)
- Canary updates (actualizar un porcentaje de agents primero)
- Dependencias entre versiones de agent (cada version es independiente)
- Notificacion push al dashboard del resultado (se usa polling o el WebSocket existente de HIST-029)

---

## Acceptance Criteria

- [ ] Agent realiza graceful shutdown antes de aplicar update: detiene heartbeat, cierra Service Bus, espera comandos en ejecucion (max 60s)
- [ ] Update-runner.sh/ps1 hace backup de la version actual en ~/.it-agents/backup/<version>/
- [ ] Update-runner extrae paquete descargado y reemplaza binarios del agent
- [ ] Update-runner arranca la nueva version y espera health check (30s timeout)
- [ ] Health check verifica: proceso corriendo, heartbeat enviado al cloud, conexion Service Bus establecida
- [ ] Si la nueva version arranca OK en < 30s: agent reporta estado 'success' al cloud
- [ ] Si la nueva version NO arranca en 30s: rollback automatico a version anterior
- [ ] Rollback restaura binarios desde backup, arranca version anterior
- [ ] Tras rollback exitoso: agent reporta estado 'rollback' al cloud con motivo del fallo
- [ ] Si rollback tambien falla: agent queda inaccesible, se escribe log local con estado 'failed' para diagnostico manual
- [ ] Si llega notificacion de update mientras se esta aplicando otro: se rechaza con estado 'busy_updating'
- [ ] Si el agent esta ejecutando un comando: espera a que termine (max 60s) antes de aplicar, si no termina fuerza kill y aplica
- [ ] Estado de update visible en GET /agents/:id (campo current_version y last_update_status)
- [ ] El estado pre-update se persiste en disco para recovery: { version_anterior, timestamp, pending_tasks }

---

## Notas Tecnicas

- **Script wrapper (update-runner.sh)**: Es critico que este script sea simple y robusto. NO se actualiza nunca. Debe manejar:
  - Senales del agent principal (via fichero de control o socket Unix)
  - Backup/restore de binarios con `cp -r` y verificacion
  - Arranque de proceso con `nohup` o equivalente
  - Health check via HTTP a un endpoint local del agent (`http://localhost:<port>/health`)
  - Timeout con `timeout` de coreutils o equivalente
  - Logging a fichero independiente (`~/.it-agents/logs/update-runner.log`)

- **Health check del agent**: El agent debe exponer un endpoint HTTP local (solo localhost, no expuesto a red) que retorne 200 cuando este listo: heartbeat activo, Service Bus conectado. Puerto configurable (default 9999).

- **Persistencia de estado**: Fichero `~/.it-agents/update-state.json` con:
  ```json
  {
    "status": "applying",
    "previous_version": "1.2.3",
    "target_version": "1.3.0",
    "started_at": "2026-02-14T10:00:00Z",
    "backup_path": "~/.it-agents/backup/1.2.3/"
  }
  ```
  Este fichero permite que el update-runner sepa el estado si el proceso principal muere.

- **Edge case - cascading rollback**: Si la version anterior tambien falla al arrancar (por ej: dependencia externa cambio), el agent queda inaccesible. Mitigacion: el update-runner escribe un fichero `~/.it-agents/FAILED_UPDATE` con detalles para diagnostico manual. El cloud marca el agent como 'error' tras no recibir heartbeat.

- **Edge case - update durante comando**: Si el agent esta ejecutando un comando, espera hasta 60s. Si el comando no termina, lo mata con SIGTERM (5s grace), luego SIGKILL, y procede con el update. El resultado del comando se reporta como 'interrupted_by_update'.

- **Windows**: `update-runner.ps1` usa equivalentes de PowerShell: `Start-Process`, `Wait-Process`, `Copy-Item`. Health check via `Invoke-WebRequest`.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/update/update-apply-service.ts` [POR CREAR] | CREAR | Orquesta: decide cuando aplicar, senal a runner, maneja resultado |
| `packages/agent/src/services/update/graceful-shutdown.ts` [POR CREAR] | CREAR | Detiene servicios en orden: commands -> heartbeat -> service bus |
| `packages/agent/src/services/update/health-checker.ts` [POR CREAR] | CREAR | Verifica que la nueva version arranca OK (HTTP health endpoint local) |
| `packages/agent/src/services/update/update-state.ts` [POR CREAR] | CREAR | Persistencia de estado pre/post update en disco |
| `packages/agent/scripts/update-runner.sh` [POR CREAR] | CREAR | Script wrapper para Linux/macOS |
| `packages/agent/scripts/update-runner.ps1` [POR CREAR] | CREAR | Script wrapper para Windows |
| `packages/agent/src/__tests__/services/update/update-apply-service.test.ts` [POR CREAR] | CREAR | Tests de orquestacion de update |
| `packages/agent/src/__tests__/services/update/graceful-shutdown.test.ts` [POR CREAR] | CREAR | Tests de shutdown ordenado |
| `packages/agent/src/__tests__/services/update/health-checker.test.ts` [POR CREAR] | CREAR | Tests de health check |
| `packages/agent/src/__tests__/services/update/update-state.test.ts` [POR CREAR] | CREAR | Tests de persistencia de estado |
| `packages/agent/src/services/update/update-download-service.ts` [MODIFICAR] | MODIFICAR | Integrar con update-apply-service para disparar aplicacion tras descarga exitosa |

</details>

---

## Tareas

### Tarea 1: Implementar graceful shutdown y persistencia de estado de update

**Bloqueada por**: ninguna (HIST-045 debe estar completada)

#### Branch Strategy
```
feature/HIST-046-update-rollback                    <- branch de la HU
 └── feature/HIST-046-T1-graceful-shutdown          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `graceful-shutdown.ts` que detiene los servicios del agent en orden: deja de aceptar comandos, espera a que comandos en ejecucion terminen (con timeout), detiene heartbeat, cierra Service Bus. Crear `update-state.ts` que persiste el estado del update en disco para recovery.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `graceful-shutdown.test.ts` - `shutdown()` sin comandos en ejecucion -> detiene heartbeat y service bus en orden |
| RED 2 | Escribir test: `shutdown()` con comando en ejecucion -> espera a que termine (max 60s) antes de detener servicios |
| RED 3 | Escribir test: `shutdown()` con comando que no termina en 60s -> mata el comando y procede |
| RED 4 | Escribir test: `update-state.test.ts` - `save(state)` -> escribe fichero JSON en ~/.it-agents/ |
| RED 5 | Escribir test: `load()` -> lee estado guardado, retorna null si no existe |
| GREEN | Implementar graceful-shutdown y update-state |
| REFACTOR | Verificar que el orden de shutdown es correcto, limpiar timeouts |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "graceful-shutdown"` -> pasan
- `pnpm --filter @it-agents/agent test -- --grep "update-state"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Iniciar shutdown con comando en ejecucion -> espera visible en logs
- Verificar que update-state.json se crea correctamente en disco

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-046-T1-graceful-shutdown` desde `feature/HIST-046-update-rollback`
2. **Consultar docs de OpenCode** -> verificar como detener subproceso OpenCode de forma segura
3. **Usar skill `/brainstorming`** -> explorar orden de shutdown, manejo de timeouts
4. **Entrar en plan mode** -> disenar API de shutdown, dependencias entre servicios
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-046-update-rollback`

---

### Tarea 2: Implementar scripts de update-runner y health checker

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-046-update-rollback                      <- branch de la HU
 └── feature/HIST-046-T2-update-runner                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `update-runner.sh` (Linux/macOS) y `update-runner.ps1` (Windows) que orquestan el swap de binarios, arranque de nueva version, health check y rollback si falla. Crear `health-checker.ts` que expone un endpoint HTTP local para verificar que el agent esta listo. Crear `update-apply-service.ts` que coordina todo: dispara graceful shutdown, senal al runner, procesa resultado.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `health-checker.test.ts` - endpoint `/health` en localhost retorna 200 cuando agent esta listo (heartbeat activo + Service Bus conectado) |
| RED 2 | Escribir test: `/health` retorna 503 cuando agent NO esta listo |
| RED 3 | Escribir test: `update-apply-service.test.ts` - `apply()` con agent idle -> llama graceful-shutdown, senal a runner, espera resultado |
| RED 4 | Escribir test: `apply()` runner reporta success -> agent reporta 'success' al cloud |
| RED 5 | Escribir test: `apply()` runner reporta rollback -> agent reporta 'rollback' al cloud con motivo |
| RED 6 | Escribir test: `apply()` durante update en curso -> rechaza con 'busy_updating' |
| GREEN | Implementar scripts, health-checker y update-apply-service |
| REFACTOR | Verificar scripts en entorno Linux, limpiar manejo de senales |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "health-checker"` -> pasan
- `pnpm --filter @it-agents/agent test -- --grep "update-apply"` -> pasan
- `pnpm typecheck` -> sin errores
- Script update-runner.sh pasa shellcheck (si disponible)

#### Tests Manuales
- Simular update exitoso end-to-end: descarga -> apply -> health check OK -> success reportado
- Simular update fallido: descarga -> apply -> nueva version crashea -> rollback automatico -> version anterior operativa
- Verificar que update-runner.log contiene trazas de cada paso

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-046-T2-update-runner` desde `feature/HIST-046-update-rollback`
2. **Consultar docs de OpenCode** -> verificar comportamiento de OpenCode al reiniciar agent host
3. **Usar skill `/brainstorming`** -> explorar mecanismo de comunicacion agent <-> runner, health check
4. **Entrar en plan mode** -> disenar scripts, protocolo de comunicacion, health check endpoint
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-046-update-rollback`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Antes de tareas agent | Consultar docs OpenCode | Verificar comportamiento de OpenCode durante update |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
