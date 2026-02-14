# HIST-006: Generacion de device fingerprint

> **Estado**: Pendiente de sprint planning
> **Fase**: 1 - Agent Core
> **Depende de**: [HIST-001](./HIST-001-inicializar-monorepo.md)
> **Tamano**: S
> **Story Points**: 3

## Historia de Usuario

**Como** agent **quiero** generar un fingerprint unico del dispositivo **para** identificarme de forma persistente ante el cloud

---

## Descripcion Tecnica

### Contexto Actual
Proyecto sin codigo - greenfield. El agent necesita una identidad unica y persistente por maquina para que el cloud pueda identificarlo de forma univoca, incluso tras reinicios.

### Objetivo
Modulo de generacion de device fingerprint que combine multiples fuentes de identidad del hardware/OS para producir un hash unico y determinista. El fingerprint se almacena localmente para evitar recalcularlo.

### Integracion con OpenCode

OpenCode no tiene mecanismos nativos de fingerprinting de dispositivo. El fingerprint sera generado por codigo TypeScript nativo en el package `agent`. OpenCode almacena credenciales en `~/.local/share/opencode/`, pero el fingerprint del agent se almacenara en una ubicacion propia del agent para no depender de internals de OpenCode.

**Decision tecnica**: El fingerprint se implementa como modulo independiente en el agent, sin dependencia en OpenCode. Se usa Node.js `os` module y utilidades nativas del sistema para recoger datos de hardware.

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Agent arranca
      |
  Existe fingerprint local? (.it-agents/fingerprint)
      |
  ┌─────┐     ┌──────────────────────────────────┐
  │ SI  │     │ NO -> Generar nuevo:              │
  │ Lee │     │   1. Hardware ID (dmidecode/ioreg)│
  │ del │     │   2. Hostname                     │
  │ disco│     │   3. OS info (platform, arch)     │
  │     │     │   4. MAC address primaria          │
  │     │     │   Hash SHA-256 de todos -> fp     │
  │     │     │   Guardar en disco                │
  └──┬──┘     └──────────────┬───────────────────┘
     │                       │
     └───────────┬───────────┘
                 │
          Usa fingerprint para registro/auth
```

**Estructura de ficheros:**
```
packages/agent/src/
├── services/
│   ├── fingerprint/
│   │   ├── index.ts                  # Re-exporta
│   │   ├── fingerprint-generator.ts  # Logica de generacion
│   │   ├── hardware-info.ts          # Recoleccion de datos HW
│   │   └── storage.ts                # Lectura/escritura en disco
│   └── ...
└── __tests__/
    └── services/
        └── fingerprint/
            ├── fingerprint-generator.test.ts
            ├── hardware-info.test.ts
            └── storage.test.ts
```

</details>

---

## Fuera de Alcance

- Registro en el cloud con el fingerprint (HIST-007)
- Cifrado del fingerprint almacenado (HIST-010 cubre cifrado de credenciales)
- Deteccion de VMs clonadas (se detecta en el cloud como fingerprint duplicado)
- Rotacion de fingerprint

---

## Acceptance Criteria

- [ ] Fingerprint generado a partir de: hardware ID, hostname, OS info, MAC address primaria
- [ ] Fingerprint es determinista (misma maquina = mismo fingerprint en ejecuciones distintas)
- [ ] Fingerprint se almacena localmente en `~/.it-agents/fingerprint` para reutilizacion
- [ ] Funciona en Linux (dmidecode para hardware ID), macOS (ioreg) y Windows (wmic)
- [ ] Si no se puede obtener hardware ID (ej: permisos insuficientes), usa fallback (hostname + MAC + OS)
- [ ] El fingerprint es un hash SHA-256 representado como string hexadecimal de 64 caracteres
- [ ] Fichero de fingerprint tiene permisos restrictivos (600 en Unix)
- [ ] Si el fichero de fingerprint esta corrupto (formato invalido), lo regenera con warning

---

## Notas Tecnicas

- Usar `node:os` para hostname, platform, arch
- Usar `node:crypto` para SHA-256
- Para hardware ID:
  - Linux: `dmidecode -s system-uuid` (requiere root) o `/sys/class/dmi/id/product_uuid` o fallback a `/etc/machine-id`
  - macOS: `ioreg -rd1 -c IOPlatformExpertDevice | grep IOPlatformUUID`
  - Windows: `wmic csproduct get UUID`
- Para MAC address: `os.networkInterfaces()`, filtrar por primera interfaz no-loopback
- Edge cases documentados en backlog:
  - VMs clonadas con mismo hardware ID -> cloud rechaza duplicado (HIST-007)
  - Cambio de hostname -> fingerprint cambia (problema aceptado, el cloud tratara como nuevo agent)
  - Contenedores Docker -> sin hardware ID accesible, usa fallback
  - Maquinas sin permiso para hardware ID -> usa fallback
- Riesgo: en SaltStack, fingerprints duplicados causan conflictos silenciosos. Mitigacion: el cloud valida unicidad en registro

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/fingerprint/fingerprint-generator.ts` [POR CREAR] | CREAR | Logica principal de generacion |
| `packages/agent/src/services/fingerprint/hardware-info.ts` [POR CREAR] | CREAR | Recoleccion de datos del hardware por OS |
| `packages/agent/src/services/fingerprint/storage.ts` [POR CREAR] | CREAR | Lectura/escritura del fingerprint en disco |
| `packages/agent/src/services/fingerprint/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/fingerprint/fingerprint-generator.test.ts` [POR CREAR] | CREAR | Tests de generacion |
| `packages/agent/src/__tests__/services/fingerprint/hardware-info.test.ts` [POR CREAR] | CREAR | Tests de recoleccion HW |
| `packages/agent/src/__tests__/services/fingerprint/storage.test.ts` [POR CREAR] | CREAR | Tests de almacenamiento |

</details>

---

## Tareas

### Tarea 1: Implementar recoleccion de hardware info multiplataforma

**Bloqueada por**: ninguna (HIST-001 debe estar completada)

#### Branch Strategy
```
feature/HIST-006-fingerprint               <- branch de la HU
 └── feature/HIST-006-T1-hardware-info     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `hardware-info.ts` que recolecte datos del sistema: hardware UUID (especifico por OS), hostname, platform, arch, MAC address primaria. Debe manejar fallos gracefully (no todos los datos estaran disponibles en todos los entornos).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `hardware-info.test.ts` - `getHardwareInfo()` en el OS actual -> debe devolver objeto con al menos `hostname`, `platform` y `arch` (siempre disponibles) |
| RED 2 | Escribir test: mock `child_process.execSync` para simular dmidecode fallido -> debe devolver objeto sin `hardwareId` pero con `fallbackId` basado en hostname+MAC |
| RED 3 | Escribir test: `getMacAddress()` -> debe devolver MAC de primera interfaz no-loopback, o null si no hay |
| GREEN | Implementar getHardwareInfo con deteccion de OS y ejecucion de comandos nativos |
| REFACTOR | Extraer comandos por OS a constantes, mejorar manejo de errores |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "hardware-info"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar en la maquina local -> log muestra datos recolectados correctamente
- Ejecutar en Docker (sin dmidecode) -> usa fallback sin error

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-006-T1-hardware-info` desde `feature/HIST-006-fingerprint`
2. **Usar skill `/brainstorming`** -> explorar fuentes de identidad por OS, fallback strategy
3. **Entrar en plan mode** -> disenar getHardwareInfo API
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-006-fingerprint`

---

### Tarea 2: Implementar generador de fingerprint con almacenamiento persistente

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-006-fingerprint                     <- branch de la HU
 └── feature/HIST-006-T2-generator-storage       <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `fingerprint-generator.ts` que combina los datos de hardware-info en un hash SHA-256 determinista. Crear `storage.ts` que persiste el fingerprint en `~/.it-agents/fingerprint` con permisos 600. La funcion principal `getOrCreateFingerprint()` lee del disco si existe, o genera y guarda si no.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `fingerprint-generator.test.ts` - generar fingerprint con datos fijos -> debe producir siempre el mismo hash SHA-256 de 64 chars hex |
| RED 2 | Escribir test: `storage.test.ts` - `getOrCreateFingerprint()` cuando no existe fichero -> debe crear `~/.it-agents/fingerprint` con contenido valido |
| RED 3 | Escribir test: `storage.test.ts` - `getOrCreateFingerprint()` cuando fichero existe con fp valido -> debe devolver el fp almacenado sin recalcular |
| RED 4 | Escribir test: `storage.test.ts` - fichero existe pero contenido corrupto (no 64 hex chars) -> debe regenerar y sobreescribir con warning |
| GREEN | Implementar generador y storage |
| REFACTOR | Verificar permisos de fichero en Unix, limpiar tests |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "fingerprint"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar getOrCreateFingerprint dos veces -> mismo resultado
- Borrar fichero, ejecutar de nuevo -> genera nuevo (puede ser distinto si algo cambio)
- Verificar permisos: `ls -la ~/.it-agents/fingerprint` -> `-rw-------`

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-006-T2-generator-storage` desde `feature/HIST-006-fingerprint`
2. **Usar skill `/brainstorming`** -> explorar formato de almacenamiento, directorio de datos
3. **Entrar en plan mode** -> disenar API de storage y generador
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-006-fingerprint`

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
