# HIST-007: Registro del agent en el cloud

> **Estado**: Pendiente de sprint planning
> **Fase**: 1 - Agent Core
> **Depende de**: [HIST-005](./HIST-005-conexion-service-bus.md), [HIST-006](./HIST-006-device-fingerprint.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** agent **quiero** registrarme en el cloud la primera vez que arranco **para** obtener un ID, API key y configuracion inicial

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-005 el agent puede comunicarse via Service Bus y tras HIST-006 puede generar un fingerprint unico. Falta el flujo de registro inicial: el agent se presenta al cloud con su fingerprint y un registration token, y recibe credenciales para operar.

### Objetivo
Implementar el flujo de registro del agent en el lado del agent:
1. Primera ejecucion: detectar que no tiene credenciales almacenadas
2. Enviar registration request con fingerprint, metadata y registration_token
3. Recibir respuesta con agent_id, api_key, tenant_id y config
4. Almacenar credenciales localmente (cifrado basico, se mejora en HIST-010)
5. En arranques posteriores: autenticarse con api_key + fingerprint

### Integracion con OpenCode

OpenCode almacena sus propias credenciales en `~/.local/share/opencode/`. El agent almacenara sus credenciales en `~/.it-agents/credentials.json`, separado de OpenCode. OpenCode no participa en el flujo de registro - es codigo TypeScript nativo.

**Decision tecnica**: El registration_token se configura como variable de entorno (`REGISTRATION_TOKEN`) o se pasa como argumento CLI al primer arranque. No se almacena despues del registro exitoso.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent arranca
      |
  Existen credenciales locales? (~/.it-agents/credentials.json)
      |
  ┌─────┐     ┌──────────────────────────────────────┐
  │ SI  │     │ NO -> Flujo de registro:             │
  │     │     │   1. Lee REGISTRATION_TOKEN de env   │
  │ Auth│     │   2. Genera/lee fingerprint (HIST-006)│
  │ con │     │   3. Recolecta metadata OS           │
  │ API │     │   4. Envia via Service Bus (HIST-005) │
  │ key │     │      {fingerprint, metadata, version, │
  │  +  │     │       hostname, registration_token}   │
  │ fp  │     │   5. Espera respuesta del cloud       │
  │     │     │   6. Recibe: agent_id, api_key,       │
  │     │     │      tenant_id, config                │
  │     │     │   7. Almacena credenciales cifradas   │
  └──┬──┘     └──────────────┬───────────────────────┘
     │                       │
     └───────────┬───────────┘
                 │
          Agent listo para operar
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   ├── registration/
│   │   ├── index.ts                  # Re-exporta
│   │   ├── registration-service.ts   # Orquesta el flujo de registro
│   │   ├── credentials-store.ts      # CRUD de credenciales locales
│   │   └── os-metadata.ts            # Recoleccion de metadata del OS
│   └── ...
└── __tests__/
    └── services/
        └── registration/
            ├── registration-service.test.ts
            ├── credentials-store.test.ts
            └── os-metadata.test.ts
```

</details>

---

## Fuera de Alcance

- Procesamiento del registro en el cloud (HIST-013)
- Generacion de registration tokens (HIST-052)
- Cifrado robusto de credenciales (HIST-010 - aqui se usa cifrado basico)
- Re-registro automatico si credenciales corruptas (se limitara a intentar re-registrar con el token original, si aun esta en env)
- Autenticacion post-registro en cada mensaje (se incluye api_key en headers de cada mensaje pero la validacion es del cloud)

---

## Acceptance Criteria

- [ ] Agent detecta si tiene credenciales almacenadas en `~/.it-agents/credentials.json`
- [ ] Si no tiene credenciales: envia registration request con fingerprint, OS metadata, version, hostname y registration_token
- [ ] Si tiene credenciales: se autentica con api_key + fingerprint sin re-registrar
- [ ] Registration request se envia via Service Bus al topic de registro
- [ ] Agent espera respuesta del cloud con timeout configurable (default 30s)
- [ ] Al recibir respuesta exitosa: almacena agent_id, api_key, tenant_id y config inicial
- [ ] Credenciales almacenadas con cifrado basico (AES-256 con clave derivada del fingerprint)
- [ ] Si el cloud rechaza el registro (fingerprint duplicado, token invalido): log de error claro y exit
- [ ] Si timeout sin respuesta del cloud: retry con backoff, max 3 intentos, luego exit con error
- [ ] Fichero de credenciales con permisos 600 en Unix

---

## Notas Tecnicas

- El registration_token lo genera un admin desde el dashboard (HIST-052) y se configura en el agent via env var `REGISTRATION_TOKEN`
- Cifrado basico: AES-256-GCM con clave derivada del fingerprint via PBKDF2. Se mejorara en HIST-010 con keystore del sistema
- Race condition si agent arranca dos veces rapido: mitigar con lockfile durante el registro
- OS metadata a enviar: `{ platform, arch, release, hostname, cpus, totalMemory, nodeVersion, agentVersion }`
- Usar los tipos de `@it-agents/shared`: `AgentRegistrationRequest` y `AgentRegistrationResponse`
- El agent debe almacenar tambien la config inicial del cloud (intervalos de heartbeat, collectors habilitados, etc.)

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/registration/registration-service.ts` [POR CREAR] | CREAR | Orquesta registro: detecta estado, envia request, procesa respuesta |
| `packages/agent/src/services/registration/credentials-store.ts` [POR CREAR] | CREAR | CRUD cifrado de credenciales en disco |
| `packages/agent/src/services/registration/os-metadata.ts` [POR CREAR] | CREAR | Recoleccion de metadata del OS |
| `packages/agent/src/services/registration/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/registration/registration-service.test.ts` [POR CREAR] | CREAR | Tests del flujo de registro |
| `packages/agent/src/__tests__/services/registration/credentials-store.test.ts` [POR CREAR] | CREAR | Tests de credenciales |
| `packages/agent/src/__tests__/services/registration/os-metadata.test.ts` [POR CREAR] | CREAR | Tests de metadata |

</details>

---

## Tareas

### Tarea 1: Implementar credentials store con cifrado basico

**Bloqueada por**: ninguna (HIST-005 y HIST-006 deben estar completadas)

#### Branch Strategy
```
feature/HIST-007-registration                   <- branch de la HU
 └── feature/HIST-007-T1-credentials-store      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `credentials-store.ts` que gestiona el CRUD de credenciales del agent en disco. Las credenciales se cifran con AES-256-GCM usando una clave derivada del fingerprint del dispositivo (PBKDF2). El fichero se almacena en `~/.it-agents/credentials.json` con permisos 600.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `credentials-store.test.ts` - `save(credentials, fingerprint)` -> debe crear fichero cifrado en la ubicacion correcta |
| RED 2 | Escribir test: `load(fingerprint)` tras save -> debe devolver las credenciales originales descifradas |
| RED 3 | Escribir test: `load(wrongFingerprint)` -> debe lanzar error (clave incorrecta no descifra) |
| RED 4 | Escribir test: `exists()` cuando no hay fichero -> false; tras save -> true |
| GREEN | Implementar credentials-store con crypto de Node.js |
| REFACTOR | Verificar permisos de fichero, limpiar manejo de errores |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "credentials-store"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Guardar credenciales, leer fichero raw -> contenido cifrado (no legible)
- Cargar credenciales -> datos originales recuperados

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-007-T1-credentials-store` desde `feature/HIST-007-registration`
2. **Usar skill `/brainstorming`** -> explorar opciones de cifrado, formato de almacenamiento
3. **Entrar en plan mode** -> disenar API de credentials store
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-007-registration`

---

### Tarea 2: Implementar flujo de registro del agent

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-007-registration                      <- branch de la HU
 └── feature/HIST-007-T2-registration-flow         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `registration-service.ts` que orquesta el flujo completo: detecta si tiene credenciales, si no las tiene envia registration request via Service Bus y espera respuesta, almacena credenciales al recibirlas. Crear `os-metadata.ts` para recolectar metadata del sistema. Incluir manejo de errores (rechazo, timeout, retry).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `registration-service.test.ts` - `register()` sin credenciales existentes -> envia AgentRegistrationRequest via Service Bus mock con fingerprint y metadata |
| RED 2 | Escribir test: respuesta exitosa del cloud mock -> almacena credenciales via credentials-store |
| RED 3 | Escribir test: `register()` con credenciales existentes -> no envia request, devuelve credenciales almacenadas |
| RED 4 | Escribir test: cloud rechaza con error "fingerprint_duplicate" -> lanza error especifico |
| RED 5 | Escribir test: timeout sin respuesta (30s) -> reintenta hasta 3 veces, luego lanza error |
| GREEN | Implementar registration-service y os-metadata |
| REFACTOR | Extraer constantes (timeout, max retries), verificar tipos de shared |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "registration"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Arrancar agent sin credenciales con REGISTRATION_TOKEN valido -> se registra correctamente
- Arrancar agent con credenciales existentes -> no re-registra, log de auth exitosa
- Arrancar agent sin REGISTRATION_TOKEN ni credenciales -> error claro

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-007-T2-registration-flow` desde `feature/HIST-007-registration`
2. **Usar skill `/brainstorming`** -> explorar flujo de registro, manejo de errores
3. **Entrar en plan mode** -> disenar orchestracion del registro
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-007-registration`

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
