# HIST-010: Almacenamiento local seguro de credenciales del agent

> **Estado**: Pendiente de sprint planning
> **Fase**: 1 - Agent Core
> **Depende de**: [HIST-007](./HIST-007-registro-agent-cloud.md)
> **Tamano**: S
> **Story Points**: 3

## Historia de Usuario

**Como** agent **quiero** almacenar mis credenciales de forma cifrada localmente **para** que no sean accesibles en texto plano

---

## Descripcion Tecnica

### Contexto Actual
HIST-007 implementa un cifrado basico (AES-256-GCM con clave del fingerprint) para las credenciales. HIST-010 mejora la seguridad usando el keystore nativo del sistema operativo cuando este disponible, y hardening adicional.

### Objetivo
Mejorar el almacenamiento de credenciales del agent con:
- Uso de keystore del OS cuando disponible (macOS Keychain, Windows Credential Manager, Linux secret-tool/libsecret)
- Fallback a cifrado AES-256-GCM (lo existente de HIST-007) cuando no hay keystore
- Permisos de fichero restrictivos (600)
- Proteccion contra logging accidental de credenciales
- Deteccion de fichero corrupto con re-registro automatico

### Integracion con OpenCode

OpenCode almacena sus propias credenciales de MCP OAuth en `~/.local/share/opencode/mcp-auth.json`. El agent no reutiliza este mecanismo porque:
1. Son credenciales diferentes (agent API key vs MCP OAuth tokens)
2. OpenCode no expone API para almacenar credenciales arbitrarias
3. El agent necesita acceder a sus credenciales sin que OpenCode este corriendo

**Decision tecnica**: Credenciales del agent gestionadas independientemente de OpenCode. Se usa `keytar` (o similar) para keystores nativos con fallback al cifrado de HIST-007.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent necesita credenciales
      |
  Keystore nativo disponible?
      |
  ┌─────┐     ┌──────────────────────────────┐
  │ SI  │     │ NO -> Fallback:              │
  │     │     │   Lee ~/.it-agents/creds.enc │
  │ Lee │     │   Descifra con AES-256-GCM   │
  │ de  │     │   (clave del fingerprint)    │
  │ key │     └──────────────┬───────────────┘
  │store│                    │
  └──┬──┘                    │
     │                       │
     └───────────┬───────────┘
                 │
  Credenciales validas?
      |
  ┌─────┐     ┌──────────────────────────────┐
  │ SI  │     │ NO (corrupto/invalido):      │
  │     │     │   Log warning                │
  │ Usa │     │   Intentar re-registro       │
  │     │     │   (si REGISTRATION_TOKEN     │
  │     │     │    disponible)               │
  └─────┘     └──────────────────────────────┘
```

</details>

---

## Fuera de Alcance

- Rotacion de API keys
- Certificados client-side TLS
- Hardware Security Modules (HSM)
- Gestion de credenciales en el cloud (eso es del cloud-api)
- Azure Key Vault integration
- Multi-factor authentication para el agent

---

## Acceptance Criteria

- [ ] API key y agent_id cifrados en disco con clave derivada del sistema (keystore nativo o AES-256-GCM)
- [ ] En macOS: usa Keychain (via keytar o Security framework)
- [ ] En Linux: usa libsecret/secret-tool si disponible, sino fallback a cifrado fichero
- [ ] En Windows: usa Credential Manager (via keytar)
- [ ] Fichero de credenciales (fallback) con permisos restrictivos (600 en Unix)
- [ ] Si fichero corrupto o credenciales invalidas: agent intenta re-registrarse si tiene REGISTRATION_TOKEN
- [ ] No se loguean credenciales en ningun nivel de log (ni debug, ni trace)
- [ ] Sanitizacion de logs: cualquier log que contenga api_key, connection_string u otros secretos se redacta con `***`
- [ ] Tests que verifican que credenciales nunca aparecen en log output

---

## Notas Tecnicas

- `keytar` es la libreria mas popular para keystores nativos, pero requiere compilacion nativa (N-API). Alternativa: `node-keychain` (macOS only)
- Si keytar no esta disponible (ej: servidor headless sin GUI), el fallback es el cifrado AES-256-GCM de HIST-007
- Riesgo AWX: CVEs por loguear credenciales en texto plano. Mitigacion: log sanitizer global
- El log sanitizer debe aplicarse a nivel de logger (middleware/transport) no por cada log call
- Patron: wrap el logger con un sanitizer que reemplaza patrones de secretos antes de escribir
- Patrones a sanitizar: strings que parecen API keys (uuid-like), connection strings, tokens JWT

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/registration/credentials-store.ts` [MODIFICAR] | MODIFICAR | Anadir soporte keystore nativo y fallback |
| `packages/agent/src/services/security/index.ts` [POR CREAR] | CREAR | Re-exporta modulo de seguridad |
| `packages/agent/src/services/security/log-sanitizer.ts` [POR CREAR] | CREAR | Sanitizador de logs para redactar secretos |
| `packages/agent/src/services/security/keystore-adapter.ts` [POR CREAR] | CREAR | Abstraccion sobre keystores nativos + fallback |
| `packages/agent/src/__tests__/services/security/log-sanitizer.test.ts` [POR CREAR] | CREAR | Tests del sanitizador |
| `packages/agent/src/__tests__/services/security/keystore-adapter.test.ts` [POR CREAR] | CREAR | Tests del keystore adapter |

</details>

---

## Tareas

### Tarea 1: Implementar keystore adapter con fallback a cifrado fichero

**Bloqueada por**: ninguna (HIST-007 debe estar completada)

#### Branch Strategy
```
feature/HIST-010-secure-storage                   <- branch de la HU
 └── feature/HIST-010-T1-keystore-adapter         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `keystore-adapter.ts` con interfaz `IKeystoreAdapter` y dos implementaciones: `NativeKeystoreAdapter` (usa keytar para keychain/credential manager) y `FileKeystoreAdapter` (cifrado AES-256-GCM, refactorizado de HIST-007). Factory que detecta la disponibilidad de keystore nativo y usa fallback si no hay.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `keystore-adapter.test.ts` - `FileKeystoreAdapter.save('key', 'value')` y `load('key')` -> devuelve 'value' |
| RED 2 | Escribir test: `NativeKeystoreAdapter` con keytar mock -> save y load funcionan via mock |
| RED 3 | Escribir test: factory `createKeystoreAdapter()` -> detecta si keytar esta disponible, devuelve la implementacion correcta |
| RED 4 | Escribir test: `FileKeystoreAdapter` con fichero corrupto -> lanza `CredentialsCorruptedError` |
| GREEN | Implementar adapter, refactorizar credentials-store de HIST-007 |
| REFACTOR | Verificar que la interfaz es consistente entre ambas implementaciones |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "keystore"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- En macOS: verificar que Keychain Access muestra la entrada del agent
- En Linux headless: verificar que usa fichero cifrado como fallback

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-010-T1-keystore-adapter` desde `feature/HIST-010-secure-storage`
2. **Usar skill `/brainstorming`** -> explorar keytar vs alternativas, fallback strategy
3. **Entrar en plan mode** -> disenar interfaz IKeystoreAdapter
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-010-secure-storage`

---

### Tarea 2: Implementar log sanitizer para proteger secretos

**Bloqueada por**: ninguna (puede ir en paralelo con T1)

#### Branch Strategy
```
feature/HIST-010-secure-storage                  <- branch de la HU
 └── feature/HIST-010-T2-log-sanitizer           <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `log-sanitizer.ts` que actua como middleware del logger y redacta cualquier string que parezca un secreto (API keys, connection strings, tokens). Se integra a nivel de transport del logger para que aplique globalmente.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `log-sanitizer.test.ts` - sanitize string con UUID (api_key) -> reemplaza con `[REDACTED]` |
| RED 2 | Escribir test: sanitize connection string de Service Bus -> reemplaza con `[REDACTED]` |
| RED 3 | Escribir test: sanitize string sin secretos -> no modifica |
| RED 4 | Escribir test: integrar con logger mock -> output nunca contiene secretos |
| GREEN | Implementar sanitizer con regex patterns |
| REFACTOR | Optimizar regex, verificar que no hay false positives excesivos |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "log-sanitizer"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Logear intencionalmente un api_key -> verificar que aparece como `[REDACTED]` en output

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-010-T2-log-sanitizer` desde `feature/HIST-010-secure-storage`
2. **Usar skill `/brainstorming`** -> explorar patrones regex para detectar secretos
3. **Entrar en plan mode** -> disenar API del sanitizer
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-010-secure-storage`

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
