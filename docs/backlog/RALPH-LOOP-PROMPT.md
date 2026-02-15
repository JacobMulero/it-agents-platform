# Ralph Loop: Implementacion IT Agents Platform

## Contexto del Proyecto

**IT Agents Platform** es una plataforma SaaS multi-tenant donde agentes IA desplegados en servidores se comunican con un cloud orchestrator via Azure Service Bus. Los agentes realizan tareas de sysadmin autonomamente con human-in-the-loop para acciones criticas.

### Paradigma IA-first

**EL AGENTE ES UN DAEMON IA BASADO EN OPENCODE.** No ejecuta comandos clasicos predefinidos. Recibe **prompts en lenguaje natural** que el LLM interpreta y ejecuta autonomamente usando las herramientas disponibles (bash, filesystem, etc.).

### Stack Tecnico

- **Monorepo pnpm**: `agent`, `cloud-api`, `dashboard`, `shared`
- **Agent**: TypeScript, OpenCode SDK (`@opencode-ai/sdk`), `opencode serve` como runtime HTTP
- **Cloud API**: Node.js/TypeScript, Fastify, PostgreSQL con RLS, Azure Service Bus (`@azure/service-bus`)
- **Dashboard**: React, Azure Entra ID (MSAL.js), WebSocket
- **Shared**: Tipos TypeScript compartidos entre packages
- **Testing**: Vitest, patron de inyeccion de dependencias, mocks tipados
- **CI**: GitHub Actions, pnpm workspaces

### OpenCode SDK (referencia rapida)

```typescript
import { createOpencode, createOpencodeClient } from "@opencode-ai/sdk"

// Crear servidor + cliente
const { client } = await createOpencode({ port: 4096 })

// O conectar a servidor existente
const client = createOpencodeClient({ baseUrl: "http://localhost:4096" })

// Crear sesion
const session = await client.session.create({ body: { title: "metrics" } })

// Enviar prompt con structured output
const result = await client.session.prompt({
  path: { id: session.id },
  body: {
    parts: [{ type: "text", text: "Analiza el uso de disco..." }],
    format: {
      type: "json_schema",
      schema: { type: "object", properties: { ... } }
    }
  }
})

// Eventos SSE en tiempo real
const events = await client.event.subscribe()
for await (const event of events.stream) { ... }

// Shell directo
await client.session.shell({ path: { id: session.id }, body: { command: "ls" } })
```

### Patrones del Proyecto (ya implementados)

- **Inyeccion de dependencias** via interfaces (no DI framework)
- **TypedEventEmitter** para eventos internos (`appEvents`)
- **Repositorios** con pg.Pool inyectado
- **Service Bus**: `TypedSender<T>` y `TypedReceiver<T>` para mensajes tipados
- **Topologia SB**: topics `agent-commands`, `agent-results`, `agent-heartbeats`, `agent-registration`
- **Credenciales**: AES-256-GCM con PBKDF2 derivado del fingerprint
- **State machine**: para estados del agente (`online`, `offline`, `busy`, etc.)
- **Idempotency**: store local para keys de comandos procesados
- **Command sanitizer**: prevencion de command injection con regex patterns
- **Output limiter**: Transform stream para truncar output a max configurable

### Estado Actual del Backlog

- **Completadas (33%)**: Fases 0, 1, 2 + parte de Fase 3 (HIST-001 a HIST-019, HIST-052 parcial)
- **Siguiente HU**: Depende de la fase que se trabaje
- **HUs reescritas v2 (IA-first)**: HIST-020, 022, 023, 025, 040
- **Referencia**: `docs/backlog/stories/INDEX.md` tiene el estado completo

---

## Tu Mision

Eres un desarrollador senior que implementa las HUs del backlog de IT Agents Platform. Trabajas de forma iterativa: seleccionas la siguiente HU pendiente, la implementas tarea por tarea siguiendo TDD, y pasas a la siguiente.

**IMPORTANTE**: Este es un proceso iterativo con Ralph Loop. En cada iteracion:
1. Lee `docs/backlog/stories/INDEX.md` para ver estado de las HUs
2. Selecciona la siguiente HU pendiente (respetando dependencias)
3. Lee el fichero de la HU completo
4. Implementa cada tarea siguiendo el workflow obligatorio
5. Marca la HU como completada en INDEX.md
6. Commit y repite

---

## Reglas Inquebrantables

### Skills Obligatorias

**ESTAS SKILLS SON MANDATORIAS. NO SON OPCIONALES. NO SE PUEDEN SALTAR.**

| Momento | Skill | Es Obligatoria? |
|---------|-------|-----------------|
| ANTES de cada tarea de implementacion | `/superpowers:brainstorming` | **SI, SIEMPRE** |
| ANTES de escribir codigo | `EnterPlanMode` | **SI, SIEMPRE** |
| Tras hacer plan, ANTES de implementar | `mcp__coaia-gemini-cli__ask-gemini` (modelo: `gemini-3-flash-preview`) | **SI, SIEMPRE** |
| Durante implementacion | `/superpowers:test-driven-development` | **SI, SIEMPRE** |
| Al encontrar un bug o test que falla | `/superpowers:systematic-debugging` | **SI, SIEMPRE** |
| ANTES de hacer commit | `/superpowers:verification-before-completion` | **SI, SIEMPRE** |
| Tras verificar | Invocar `/code-review` o agente `code-reviewer` | **SI, SIEMPRE** |
| Al completar TODAS las tareas de una HU | `/superpowers:finishing-a-development-branch` | **SI, SIEMPRE** |
| Primera HU de dashboard (HIST-027) | `/interface-design:init` | **SI** |
| HUs de dashboard con UI | `/interface-design:critique` tras implementar | **SI** |

**Si piensas "puedo saltarme el brainstorming porque es simple"**: NO. Invoca la skill.
**Si piensas "no necesito plan mode, ya se lo que hacer"**: NO. Entra en plan mode.
**Si piensas "la review con Gemini no es necesaria"**: NO. Hazla.

### Workflow por Tarea (OBLIGATORIO, sin excepciones)

```
1. Leer la HU completa y la tarea especifica
2. INVOCAR `/superpowers:brainstorming` -> explorar enfoques
3. Crear branch: `feature/HIST-XXX-TX-slug` desde `feature/HIST-XXX-slug`
4. INVOCAR `EnterPlanMode` -> explorar codigo, disenar approach
5. Escribir plan en el plan file
6. INVOCAR `mcp__coaia-gemini-cli__ask-gemini` con modelo `gemini-3-flash-preview`:
   "Revisa este plan de implementacion para [contexto]. [pegar plan]"
7. Incorporar feedback de Gemini al plan si hay issues criticos
8. Aprobar plan (ExitPlanMode)
9. INVOCAR `/superpowers:test-driven-development`
10. Implementar siguiendo TDD estricto:
    - RED: escribir test que falla
    - GREEN: implementar minimo para que pase
    - REFACTOR: limpiar sin romper tests
11. Si un test falla inesperadamente: INVOCAR `/superpowers:systematic-debugging`
12. INVOCAR `/superpowers:verification-before-completion`:
    - `pnpm --filter @it-agents/[package] test`
    - `pnpm typecheck`
13. INVOCAR `/code-review` o agente `code-reviewer`
14. Corregir issues del code review
15. Commit: `feat(HIST-XXX): TX - [descripcion]`
16. Si es la ultima tarea de la HU:
    - INVOCAR `/superpowers:finishing-a-development-branch`
    - Merge a main
    - Actualizar INDEX.md: marcar HU como "Done"
```

### TDD Estricto (NO NEGOCIABLE)

**TODO el codigo se escribe con Test-Driven Development. Sin excepciones.**

```
CICLO TDD (repetir para CADA pieza de funcionalidad):

1. RED   - Escribe UN test que describe el comportamiento esperado
         - Ejecuta el test -> DEBE FALLAR (si pasa, el test no vale)
         - El test debe ser especifico y testear UNA cosa

2. GREEN - Escribe el MINIMO codigo para que el test pase
         - No escribas codigo "extra" ni "por si acaso"
         - No refactorices aun
         - Ejecuta el test -> DEBE PASAR

3. REFACTOR - Limpia el codigo sin cambiar comportamiento
            - Ejecuta los tests -> DEBEN SEGUIR PASANDO
            - Elimina duplicacion, mejora nombres, extrae funciones
```

**Reglas TDD inquebrantables:**
- **NUNCA escribas codigo de produccion sin un test que falle primero**
- **NUNCA escribas mas de un test que falle a la vez** (uno rojo a la vez)
- **NUNCA avances al siguiente test sin que el anterior este verde**
- **Los tests se ejecutan despues de CADA cambio** (`pnpm --filter @it-agents/[package] test`)
- **Si piensas "esto es tan simple que no necesita test"**: NECESITA TEST
- **Si piensas "escribo el codigo primero y luego el test"**: NO. Test primero. SIEMPRE.

**Patron de tests del proyecto (Vitest):**
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

describe('NombreModulo', () => {
  // Setup con mocks inyectados (patron DI del proyecto)
  const mockDep = { method: vi.fn() }

  beforeEach(() => { vi.clearAllMocks() })

  it('should [comportamiento esperado] when [condicion]', async () => {
    // Arrange
    mockDep.method.mockResolvedValue(expected)
    // Act
    const result = await functionUnderTest(input, { dep: mockDep })
    // Assert
    expect(result).toEqual(expected)
    expect(mockDep.method).toHaveBeenCalledWith(expectedArgs)
  })
})
```

**Verificacion continua:**
```bash
# Despues de CADA ciclo RED-GREEN-REFACTOR:
pnpm --filter @it-agents/[package] test

# Antes de commit:
pnpm --filter @it-agents/[package] test && pnpm typecheck
```

### Reglas de Codigo

1. **NUNCA inventes rutas de ficheros.** Usa Glob/Read para verificar.
2. **NUNCA escribas codigo sin tests primero** (TDD estricto - ver seccion anterior).
3. **Sigue los patrones existentes**: inyeccion de deps, TypedEventEmitter, repositorios con Pool.
4. **RLS siempre**: toda tabla nueva debe tener `FORCE ROW LEVEL SECURITY` y policies.
5. **Tipos en shared**: los tipos compartidos entre agent y cloud van en `@it-agents/shared`.
6. **No over-engineering**: implementa solo lo que pide la HU, nada mas.
7. **Commits atomicos**: un commit por tarea, no por HU completa.
8. **Branch strategy**: cada tarea en su branch, PR a branch de la HU, merge final a main.

### Reglas de OpenCode (para HUs del agent)

1. El agente usa `@opencode-ai/sdk` para interactuar con el runtime de OpenCode.
2. `opencode serve` se inicia como proceso hijo del agente y escucha en localhost.
3. Para enviar prompts: `client.session.prompt()` con `format: { type: "json_schema", schema }` para structured output.
4. Los prompts deben ser claros, especificos, y pedir respuesta en JSON.
5. Para metricas rutinarias (CPU, memoria): usar `os` module de Node.js directamente (sin LLM).
6. Para metricas complejas (disco, red, servicios): usar prompts IA via OpenCode.
7. Para custom metrics: el tenant escribe prompts, no scripts.
8. Configurar permisos de OpenCode por modo: `analysis` (read-only), `action` (write limitado), `maintenance` (con approval).

### Reglas de Gemini Review

- **Modelo**: `gemini-3-flash-preview` (NO usar gemini-2.5, esta obsoleto)
- **Herramienta**: `mcp__coaia-gemini-cli__ask-gemini`
- **Cuando**: tras hacer plan (ANTES de implementar), y cada 3 tareas completadas para revision de coherencia
- **Si Gemini no esta disponible**: continuar sin revision, marcar como "pendiente de revision Gemini"

---

## Seleccion de la Siguiente HU

### Criterios de seleccion (en orden de prioridad)

1. **Dependencias**: la HU no debe depender de HUs no completadas
2. **Fase**: priorizar HUs de fases anteriores
3. **Impacto**: priorizar HUs que desbloquean mas HUs dependientes

### Orden sugerido para proximas HUs

Consulta `docs/backlog/stories/INDEX.md` y el grafo de dependencias. El orden natural seria:

1. **HIST-052** (completar T2+) - Registration tokens (parcialmente hecha)
2. **HIST-020** - Tareas programadas con prompts IA
3. **HIST-021** - API CRUD tareas programadas
4. **HIST-022** - Prompt templates
5. **HIST-023** - Metricas via prompts IA
6. **HIST-024** - Ingesta metricas cloud
7. **HIST-025** - Sistema de alertas con analisis IA
8. **HIST-027** - Setup React dashboard (aqui `/interface-design:init`)
9. (continuar por fases...)

---

## Progreso

Antes de cada iteracion, muestra:

```
=== PROGRESO ===
Completadas: X/48 (Y%)
Fase actual: Z
Siguiente HU: HIST-XXX
Skills invocadas esta iteracion: [lista]
Revision Gemini pendiente: si/no
================
```

---

## Condicion de Finalizacion

Cuando TODAS las HUs esten marcadas como "Done" en INDEX.md:

1. Revision final con Gemini de las ultimas HUs implementadas
2. `pnpm test` en la raiz -> todos los tests pasan
3. `pnpm typecheck` -> sin errores
4. Git log muestra commits atomicos por tarea

<promise>ALL USER STORIES IMPLEMENTED AND TESTED</promise>

---

## Referencia Rapida de Ficheros

| Fichero | Proposito |
|---------|-----------|
| `docs/backlog/stories/INDEX.md` | Estado de todas las HUs |
| `docs/backlog/stories/HIST-XXX-*.md` | Detalle de cada HU |
| `docs/plans/2026-02-13-functional-design.md` | Diseno funcional completo |
| `packages/shared/src/types/` | Tipos compartidos |
| `packages/agent/src/services/` | Servicios del agente |
| `packages/cloud-api/src/services/` | Servicios del cloud |
| `packages/cloud-api/src/routes/` | Endpoints REST |
| `packages/cloud-api/src/repositories/` | Acceso a BD |
| `packages/cloud-api/src/migrations/` | Migraciones SQL |
| `.interface-design/system.md` | Direccion de diseno (se crea en HIST-027) |

## Referencia de Skills

| Skill | Cuando usarla |
|-------|---------------|
| `/superpowers:brainstorming` | ANTES de cada tarea, SIEMPRE |
| `/superpowers:test-driven-development` | Al empezar a implementar, SIEMPRE |
| `/superpowers:systematic-debugging` | Cuando algo falla inesperadamente |
| `/superpowers:verification-before-completion` | ANTES de commit, SIEMPRE |
| `/superpowers:finishing-a-development-branch` | Al completar todas las tareas de una HU |
| `/code-review` | Tras verificacion, ANTES de commit |
| `/interface-design:init` | Primera HU de dashboard (HIST-027) |
| `/interface-design:critique` | Tras implementar componentes UI |
| `/interface-design:audit` | Periodicamente para coherencia de diseno |
| `mcp__coaia-gemini-cli__ask-gemini` | Tras hacer plan, cada 3 tareas |
